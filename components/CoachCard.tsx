import { useAuth } from "@clerk/clerk-expo";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TouchableOpacity, View,
} from "react-native";
import { useColors } from "@/hooks/useColors";
import { useSettings } from "@/contexts/SettingsContext";
import { useT } from "@/lib/i18n";
import { callCoach } from "@/lib/ai";
import { F, Card, SectionLabel } from "@/components/ui";
import type { AggregateData } from "@/lib/types";

type CoachInsight = {
  icon: string;
  headline: string;
  detail: string;
  saving?: string;
};

type Phase = "idle" | "loading" | "done" | "error";

function buildSummary(data: AggregateData, currency: string) {
  const now = new Date();
  const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevPrefix = `${prevMonth.getFullYear()}-${String(prevMonth.getMonth() + 1).padStart(2, "0")}`;

  const monthTx = data.transactions.filter((t) => t.createdAt.startsWith(prefix));
  const prevTx = data.transactions.filter((t) => t.createdAt.startsWith(prevPrefix));

  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

  const monthIncome = monthTx.filter((t) => t.type === "income").reduce((s, t) => s + n(t.amount), 0);
  const monthExpenses = monthTx.filter((t) => t.type === "expense").reduce((s, t) => s + n(t.amount), 0);
  const prevIncome = prevTx.filter((t) => t.type === "income").reduce((s, t) => s + n(t.amount), 0);
  const prevExpenses = prevTx.filter((t) => t.type === "expense").reduce((s, t) => s + n(t.amount), 0);

  const catMap: Record<string, number> = {};
  monthTx.filter((t) => t.type === "expense").forEach((t) => {
    catMap[t.category] = (catMap[t.category] ?? 0) + n(t.amount);
  });
  const topCategories = Object.entries(catMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([category, amount]) => ({ category, amount }));

  const totalDebt = data.loans.reduce((s, l) => {
    const paid = (l.payments ?? []).reduce((a: number, p: { amount: unknown }) => a + n(p.amount), 0);
    return s + Math.max(n(l.totalAmount) - paid, 0);
  }, 0);

  const budgetPerformance = data.budgetGoals.map((bg) => {
    const spent = monthTx
      .filter((t) => t.type === "expense" && t.category === bg.category)
      .reduce((s, t) => s + n(t.amount), 0);
    return { category: bg.category, limit: bg.monthlyLimit, spent, overBudget: spent > bg.monthlyLimit };
  });

  const savingsGoals = data.savingsGoals.map((g) => ({
    name: g.name,
    current: n(g.currentAmount),
    target: n(g.targetAmount),
    progressPct: n(g.targetAmount) > 0
      ? +((n(g.currentAmount) / n(g.targetAmount)) * 100).toFixed(1)
      : 0,
  }));

  return {
    currency,
    currentMonth: now.toLocaleString("default", { month: "long", year: "numeric" }),
    income: { current: monthIncome, previous: prevIncome },
    expenses: { current: monthExpenses, previous: prevExpenses },
    savingsRate: monthIncome > 0
      ? +((monthIncome - monthExpenses) / monthIncome * 100).toFixed(1)
      : 0,
    netBalance: data.transactions.reduce(
      (s, t) => t.type === "income" ? s + n(t.amount) : s - n(t.amount), 0
    ),
    topSpendingCategories: topCategories,
    totalDebt,
    activeLoans: data.loans.length,
    budgetPerformance,
    savingsGoals,
    recurringBillsTotal: data.recurring
      .filter((r) => r.active)
      .reduce((s, r) => s + n(r.amount), 0),
  };
}

export function CoachCard({
  data,
  currency,
  isSubscribed,
  onUpgrade,
}: {
  data: AggregateData | undefined;
  currency: string;
  isSubscribed: boolean;
  onUpgrade: () => void;
}) {
  const colors = useColors();
  const { getToken } = useAuth();
  const { t } = useT();
  const { language } = useSettings();

  const [phase, setPhase] = useState<Phase>("idle");
  const [insights, setInsights] = useState<CoachInsight[]>([]);
  const [errMsg, setErrMsg] = useState("");
  const dataRef = useRef(data);
  dataRef.current = data;

  const load = useCallback(async () => {
    const d = dataRef.current;
    if (!d || !d.transactions.length) return;
    setPhase("loading");
    setErrMsg("");
    try {
      const token = await getToken();
      const summary = buildSummary(d, currency);
      const result = await callCoach(summary, language, token);
      setInsights(result.insights ?? []);
      setPhase("done");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: unknown) {
      setErrMsg(e instanceof Error ? e.message : "Failed to generate insights.");
      setPhase("error");
    }
  }, [currency, getToken, language]);

  const prevLangRef = useRef(language);
  useEffect(() => {
    if (prevLangRef.current !== language) {
      prevLangRef.current = language;
      setPhase("idle");
    }
  }, [language]);

  useEffect(() => {
    if (isSubscribed && data && data.transactions.length > 0 && phase === "idle") {
      load();
    }
  }, [isSubscribed, data, phase, load]);

  if (!isSubscribed) {
    return (
      <Card style={cc.upgradeCard}>
        <View style={[cc.upgradeIconBox, { backgroundColor: colors.accentBg }]}>
          <Text style={cc.upgradeEmoji}>🤖</Text>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[cc.upgradeTitle, { color: colors.foreground }]}>{t("aiCoach")}</Text>
          <Text style={[cc.upgradeSub, { color: colors.mutedForeground }]}>{t("aiCoachUpgrade")}</Text>
        </View>
        <Pressable
          onPress={onUpgrade}
          style={[cc.upgradeBtn, { backgroundColor: colors.accent }]}
          hitSlop={8}
        >
          <Feather name="zap" size={12} color="#fff" />
          <Text style={cc.upgradeBtnText}>Pro</Text>
        </Pressable>
      </Card>
    );
  }

  if (!data || data.transactions.length === 0) return null;

  return (
    <Card style={cc.card}>
      <View style={cc.header}>
        <View style={{ flex: 1, gap: 1 }}>
          <SectionLabel>{t("aiCoach")}</SectionLabel>
          <Text style={[cc.subtitle, { color: colors.mutedForeground }]}>{t("aiCoachSubtitle")}</Text>
        </View>
        {phase !== "loading" && (
          <TouchableOpacity
            onPress={load}
            activeOpacity={0.7}
            style={[cc.refreshBtn, { backgroundColor: colors.muted }]}
            hitSlop={8}
          >
            <Feather name="refresh-cw" size={12} color={colors.mutedForeground} />
          </TouchableOpacity>
        )}
      </View>

      {phase === "loading" && (
        <View style={cc.loadingRow}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={[cc.loadingText, { color: colors.mutedForeground }]}>{t("aiCoachLoading")}</Text>
        </View>
      )}

      {phase === "done" && insights.map((ins, i) => (
        <View
          key={i}
          style={[
            cc.insightRow,
            i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSoft },
          ]}
        >
          <View style={[cc.insightIcon, { backgroundColor: colors.accentBg }]}>
            <Text style={cc.insightEmoji}>{ins.icon}</Text>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={[cc.headline, { color: colors.foreground }]}>{ins.headline}</Text>
            <Text style={[cc.detail, { color: colors.mutedForeground }]}>{ins.detail}</Text>
            {!!ins.saving && (
              <View style={[cc.savingChip, { backgroundColor: colors.greenBg }]}>
                <Feather name="trending-up" size={10} color={colors.green} />
                <Text style={[cc.savingText, { color: colors.green }]}>{ins.saving}</Text>
              </View>
            )}
          </View>
        </View>
      ))}

      {phase === "error" && (
        <View style={cc.errorRow}>
          <View style={[cc.errorBox, { backgroundColor: colors.redBg }]}>
            <Feather name="alert-circle" size={14} color={colors.red} />
            <Text style={[cc.errorText, { color: colors.red }]}>{t("aiCoachError")}</Text>
          </View>
          <TouchableOpacity
            onPress={load}
            activeOpacity={0.75}
            style={[cc.retryBtn, { backgroundColor: colors.muted }]}
          >
            <Feather name="refresh-cw" size={13} color={colors.foreground} />
            <Text style={[cc.retryText, { color: colors.foreground }]}>{t("aiCoachRetry")}</Text>
          </TouchableOpacity>
        </View>
      )}
    </Card>
  );
}

const cc = StyleSheet.create({
  card: { overflow: "hidden" },
  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 14, paddingTop: 13, paddingBottom: 10, gap: 10,
  },
  subtitle: { fontSize: 11, fontFamily: F.regular, marginTop: 1 },
  refreshBtn: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 14 },
  loadingText: { fontSize: 13, fontFamily: F.regular },
  insightRow: { flexDirection: "row", gap: 12, paddingHorizontal: 14, paddingVertical: 11, alignItems: "flex-start" },
  insightIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 },
  insightEmoji: { fontSize: 16 },
  headline: { fontSize: 13.5, fontFamily: F.semibold, lineHeight: 18 },
  detail: { fontSize: 12, fontFamily: F.regular, lineHeight: 17 },
  savingChip: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, marginTop: 2 },
  savingText: { fontSize: 11, fontFamily: F.semibold },
  errorRow: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 10 },
  errorText: { fontSize: 12.5, fontFamily: F.medium, flex: 1 },
  retryBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingVertical: 10, borderRadius: 10 },
  retryText: { fontSize: 13, fontFamily: F.semibold },
  upgradeCard: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  upgradeIconBox: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  upgradeEmoji: { fontSize: 20 },
  upgradeTitle: { fontSize: 14, fontFamily: F.semibold },
  upgradeSub: { fontSize: 11.5, fontFamily: F.regular, lineHeight: 16 },
  upgradeBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
  upgradeBtnText: { fontSize: 12, fontFamily: F.bold, color: "#fff" },
});
