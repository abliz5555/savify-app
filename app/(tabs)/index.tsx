import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useCallback, useMemo, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable,
  RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAddTransaction, useFinanceData } from "@/contexts/FinanceContext";
import { useSettings } from "@/contexts/SettingsContext";
import { useSubscription } from "@/lib/revenuecat";
import { useColors } from "@/hooks/useColors";
import { formatCurrency, formatShortDate, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { Transaction } from "@/lib/types";
import {
  Badge, Card, CategoryPicker, F, FormError, FormInput, ListCard,
  PrimaryButton, ProgressBar, SectionLabel, StatTile,
} from "@/components/ui";
import { SvgGroupedBarChart } from "@/components/charts";
import type { GroupedBarDataPoint } from "@/components/charts";
import { ScanBillModal, AIAnalysisModal, PDFReportModal } from "@/components/premium-features";
import { CoachCard } from "@/components/CoachCard";
import { FloatingFab } from "@/components/fab-menu";

type TxType = "expense" | "income";

const BAR_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#3b82f6", "#ec4899"];

function getGreeting(name: string, morning: string, afternoon: string, evening: string): string {
  const h = new Date().getHours();
  const time = h < 12 ? morning : h < 17 ? afternoon : evening;
  return name ? `${time}, ${name} 👋` : `${time} 👋`;
}

function monthKey() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
}

function calcHealthScore(
  monthIncome: number, monthExpenses: number,
  totalLoans: number, budgetGoals: { spent: number; monthlyLimit: number }[],
  labels: { savingsRate: string; cashFlow: string; debtLevel: string; budgetGoals: string } = {
    savingsRate: "Savings Rate", cashFlow: "Cash Flow", debtLevel: "Debt Level", budgetGoals: "Budget Goals",
  },
): { score: number; breakdown: { label: string; score: number; max: number }[] } {
  let savings = monthIncome > 0
    ? (() => { const r = (monthIncome - monthExpenses) / monthIncome; return r >= 0.2 ? 25 : r >= 0.1 ? 18 : r >= 0.05 ? 12 : r > 0 ? 6 : 0; })()
    : 10;
  let cashFlow = monthIncome === 0 && monthExpenses === 0 ? 15
    : monthIncome > monthExpenses ? 25
    : monthIncome === 0 ? 5
    : Math.round(Math.max((monthIncome / Math.max(monthExpenses, 1)) * 25, 0));
  let debt = totalLoans === 0 ? 25
    : monthIncome > 0 ? (() => { const m = totalLoans / monthIncome; return m < 3 ? 22 : m < 6 ? 17 : m < 12 ? 12 : 5; })()
    : 10;
  let budget = budgetGoals.length === 0 ? 15
    : Math.round((budgetGoals.filter((g) => g.spent <= g.monthlyLimit).length / budgetGoals.length) * 25);
  return {
    score: Math.min(savings + cashFlow + debt + budget, 100),
    breakdown: [
      { label: labels.savingsRate, score: savings, max: 25 },
      { label: labels.cashFlow, score: cashFlow, max: 25 },
      { label: labels.debtLevel, score: debt, max: 25 },
      { label: labels.budgetGoals, score: budget, max: 25 },
    ],
  };
}

export default function OverviewScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { currency, displayName } = useSettings();
  const { isSubscribed } = useSubscription();
  const { t, tCat } = useT();
  const router = useRouter();
  const { data, isLoading, isError, refetch, isRefetching } = useFinanceData();

  const [actionOpen, setActionOpen] = useState(false);
  const [txSheet, setTxSheet] = useState<TxType | null>(null);

  useFocusEffect(useCallback(() => {
    return () => setActionOpen(false);
  }, []));
  const [scanVisible, setScanVisible] = useState(false);
  const [analysisVisible, setAnalysisVisible] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);

  const prefix = monthKey();

  const stats = useMemo(() => {
    if (!data) return { net: 0, monthIncome: 0, monthExpenses: 0, totalLoans: 0, totalAssets: 0 };
    const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const monthTx = data.transactions.filter((tx) => tx.createdAt.startsWith(prefix));
    const monthIncome = monthTx.filter((tx) => tx.type === "income").reduce((s, tx) => s + n(tx.amount), 0);
    const monthExpenses = monthTx.filter((tx) => tx.type === "expense").reduce((s, tx) => s + n(tx.amount), 0);
    const allIncome = data.transactions.filter((tx) => tx.type === "income").reduce((s, tx) => s + n(tx.amount), 0);
    const allExpenses = data.transactions.filter((tx) => tx.type === "expense").reduce((s, tx) => s + n(tx.amount), 0);
    const net = allIncome - allExpenses;
    const totalLoans = data.loans.reduce((s, l) => {
      const paid = (l.payments ?? []).reduce((a: number, p: { amount: unknown }) => a + n(p.amount), 0);
      return s + Math.max(n(l.totalAmount) - paid, 0);
    }, 0);
    const totalAssets = Math.max(net, 0) + data.savingsGoals.reduce((s, g) => s + n(g.currentAmount), 0);
    return { net, monthIncome, monthExpenses, totalLoans, totalAssets };
  }, [data, prefix]);

  const budgetGoals = useMemo(() => {
    if (!data) return [];
    const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    return data.budgetGoals.map((bg) => {
      const spent = data.transactions
        .filter((tx) => tx.type === "expense" && tx.category === bg.category && tx.createdAt.startsWith(prefix))
        .reduce((s, tx) => s + n(tx.amount), 0);
      return { ...bg, spent };
    });
  }, [data, prefix]);

  const categorySpending = useMemo(() => {
    if (!data) return [];
    const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const map: Record<string, number> = {};
    data.transactions
      .filter((tx) => tx.type === "expense" && tx.createdAt.startsWith(prefix))
      .forEach((tx) => { map[tx.category] = (map[tx.category] ?? 0) + n(tx.amount); });
    return Object.entries(map)
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  }, [data, prefix]);

  const upcomingBills = useMemo(() => {
    if (!data) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return data.recurring
      .filter((r) => r.active)
      .map((r) => {
        let nextDue: Date;
        if (r.nextDueDate) {
          nextDue = new Date(r.nextDueDate + "T00:00:00");
        } else {
          nextDue = new Date(today.getFullYear(), today.getMonth(), r.dueDay);
          if (nextDue <= today) nextDue = new Date(today.getFullYear(), today.getMonth() + 1, r.dueDay);
        }
        const daysUntil = Math.round((nextDue.getTime() - today.getTime()) / 86_400_000);
        return { ...r, daysUntil };
      })
      .filter((r) => r.daysUntil >= -1 && r.daysUntil <= 7)
      .sort((a, b) => a.daysUntil - b.daysUntil)
      .slice(0, 4);
  }, [data]);

  const recentTx = useMemo(() => {
    if (!data) return [];
    return [...data.transactions].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  }, [data]);

  const sixMonthTrend = useMemo<GroupedBarDataPoint[]>(() => {
    if (!data) return [];
    const now = new Date();
    return Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
      const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en", { month: "short" });
      const income = data.transactions
        .filter((tx) => tx.type === "income" && tx.createdAt.startsWith(prefix))
        .reduce((s, tx) => s + tx.amount, 0);
      const expense = data.transactions
        .filter((tx) => tx.type === "expense" && tx.createdAt.startsWith(prefix))
        .reduce((s, tx) => s + tx.amount, 0);
      return { label, income, expense };
    });
  }, [data]);

  const { score, breakdown } = useMemo(
    () => calcHealthScore(stats.monthIncome, stats.monthExpenses, stats.totalLoans, budgetGoals, {
      savingsRate: t("savingsRate"), cashFlow: t("cashFlow"), debtLevel: t("debtLevel"), budgetGoals: t("budgetGoals"),
    }),
    [stats, budgetGoals, t],
  );

  // Header height = safe area top + inner content (greeting ~24 + badge/sub ~20 + padding 10+14)
  const topInsets = Platform.OS === "web" ? 0 : insets.top;
  const bottomInsets = Platform.OS === "web" ? 0 : insets.bottom;
  const fabBottom = Platform.OS === "web" ? 80 : bottomInsets + 68;

  const isPositive = stats.net >= 0;
  const scoreColor = score >= 80 ? colors.green : score >= 60 ? colors.blue : score >= 40 ? colors.amberFill : colors.red;
  const scoreLabel = score >= 80 ? t("scoreExcellent") : score >= 60 ? t("scoreGood") : score >= 40 ? t("scoreFair") : t("scoreNeedsWork");

  const openUpgradePrompt = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setActionOpen(false);
    router.push("/pro");
  };

  const openPremium = (open: () => void) => {
    setActionOpen(false);
    if (!isSubscribed) { openUpgradePrompt(); return; }
    setTimeout(open, 220);
  };

  const actions = [
    {
      icon: "arrow-up-right" as const, label: t("addExpense"), desc: t("addExpenseDesc"),
      iconBg: colors.redBg, iconColor: colors.red, premium: false,
      onPress: () => { setActionOpen(false); setTimeout(() => setTxSheet("expense"), 220); },
    },
    {
      icon: "arrow-down-left" as const, label: t("addIncome"), desc: t("addIncomeDesc"),
      iconBg: colors.greenBg, iconColor: colors.green, premium: false,
      onPress: () => { setActionOpen(false); setTimeout(() => setTxSheet("income"), 220); },
    },
    {
      icon: "camera" as const, label: t("scanReceipt"), desc: t("scanReceiptDesc"),
      iconBg: colors.accentBg, iconColor: colors.accent, premium: !isSubscribed,
      onPress: () => openPremium(() => setScanVisible(true)),
    },
    {
      icon: "cpu" as const, label: t("aiExpenseAnalysis"), desc: t("aiAnalysisDesc"),
      iconBg: colors.blueBg, iconColor: colors.blue, premium: !isSubscribed,
      onPress: () => openPremium(() => setAnalysisVisible(true)),
    },
    {
      icon: "file-text" as const, label: t("expensePdfReport"), desc: t("pdfReportDesc"),
      iconBg: colors.muted, iconColor: colors.mutedForeground, premium: !isSubscribed,
      onPress: () => openPremium(() => setReportVisible(true)),
    },
  ];

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  if (isError) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center", paddingHorizontal: 32, gap: 16 }}>
        <View style={{ width: 60, height: 60, borderRadius: 18, backgroundColor: colors.redBg, alignItems: "center", justifyContent: "center" }}>
          <Feather name="wifi-off" size={26} color={colors.red} />
        </View>
        <Text style={{ fontSize: 18, fontFamily: F.bold, color: colors.foreground, textAlign: "center" }}>{t("loadError")}</Text>
        <Text style={{ fontSize: 13.5, fontFamily: F.regular, color: colors.mutedForeground, textAlign: "center", lineHeight: 20 }}>
          {t("loadErrorHint")}
        </Text>
        <TouchableOpacity
          onPress={() => refetch()}
          style={{ backgroundColor: "#1a1a1a", paddingHorizontal: 28, paddingVertical: 12, borderRadius: 14, marginTop: 4 }}
          activeOpacity={0.8}
        >
          <Text style={{ fontSize: 14, fontFamily: F.semibold, color: "#fff" }}>{t("retry")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>

      {/* ── Sticky header — always visible, solid background, safe area aware ── */}
      <View style={[styles.stickyHeader, {
        paddingTop: topInsets + 10,
        backgroundColor: colors.background,
        borderBottomColor: colors.borderSoft,
      }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.greeting, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
            {getGreeting(displayName, t("greetingMorning"), t("greetingAfternoon"), t("greetingEvening"))}
          </Text>
          {isSubscribed ? (
            <View style={[styles.proBadge, { backgroundColor: colors.accentBg }]}>
              <Feather name="zap" size={10} color={colors.accent} />
              <Text style={[styles.proBadgeText, { color: colors.accent }]}>{t("premiumMember")}</Text>
            </View>
          ) : (
            <Text style={[styles.greetingSub, { color: colors.mutedForeground }]}>
              {t("financialOverview")}
            </Text>
          )}
        </View>
        <View style={[styles.datePill, { backgroundColor: colors.muted }]}>
          <Text style={[styles.datePillText, { color: colors.mutedForeground }]}>
            {new Date().toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" })}
          </Text>
        </View>
      </View>

      {/* ── Scrollable content below the sticky header ── */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.accent} />}
      >
        {/* Net Balance card */}
        <Card style={styles.balanceCard}>
          <View style={styles.balanceTop}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <SectionLabel style={{ marginBottom: 4 }}>{t("netBalance")}</SectionLabel>
              {/* adjustsFontSizeToFit prevents large numbers from overflowing */}
              <Text
                style={[styles.balanceAmount, { color: isPositive ? colors.foreground : colors.destructive }]}
                adjustsFontSizeToFit
                numberOfLines={1}
                minimumFontScale={0.45}
              >
                {formatCurrency(stats.net, currency)}
              </Text>
            </View>
            <View style={[styles.trendIcon, { backgroundColor: isPositive ? colors.greenBg : colors.redBg }]}>
              <Feather name={isPositive ? "trending-up" : "trending-down"} size={20} color={isPositive ? colors.green : colors.red} />
            </View>
          </View>
          {/* Only Income + Spent — savings removed */}
          <View style={[styles.balanceDivider, { borderTopColor: colors.borderSoft }]}>
            <MiniStat label={t("incomeMo2")} value={formatCurrency(stats.monthIncome, currency)} color={colors.green} />
            <View style={[styles.miniDivider, { backgroundColor: colors.borderSoft }]} />
            <MiniStat label={t("spentMo")} value={formatCurrency(stats.monthExpenses, currency)} color={colors.red} />
          </View>
        </Card>

        {/* Stat tiles */}
        <View style={styles.tilesRow}>
          <StatTile icon={<Feather name="briefcase" size={14} color={colors.green} />} iconBg={colors.greenBg}
            label={t("assets")} value={formatCurrency(stats.totalAssets, currency)} valueColor={colors.green} />
          <StatTile icon={<Feather name="credit-card" size={14} color={colors.red} />} iconBg={colors.redBg}
            label={t("debts")} value={formatCurrency(stats.totalLoans, currency)} valueColor={stats.totalLoans > 0 ? colors.red : colors.foreground} />
          <StatTile icon={<Feather name="arrow-down-left" size={14} color={colors.blue} />} iconBg={colors.blueBg}
            label={t("moIncome")} value={formatCurrency(stats.monthIncome, currency)} valueColor={colors.foreground} />
        </View>

        {/* 6-Month Income vs Expense Chart */}
        {sixMonthTrend.some((m) => m.income > 0 || m.expense > 0) && (
          <View style={styles.section}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <SectionLabel>{t("sixMonthTrend")}</SectionLabel>
              <View style={{ flexDirection: "row", gap: 14 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green }} />
                  <Text style={{ fontSize: 10, fontFamily: F.medium, color: colors.mutedForeground }}>{t("income")}</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.red }} />
                  <Text style={{ fontSize: 10, fontFamily: F.medium, color: colors.mutedForeground }}>{t("expenses")}</Text>
                </View>
              </View>
            </View>
            <Card style={{ padding: 16 }}>
              <SvgGroupedBarChart
                data={sixMonthTrend}
                incomeColor={colors.green}
                expenseColor={colors.red}
                colors={colors}
              />
            </Card>
          </View>
        )}

        {/* Financial Health Score */}
        {data && data.transactions.length > 0 && (
          <View style={styles.section}>
            <SectionLabel style={styles.sectionLabel}>{t("financialHealthScore")}</SectionLabel>
            <Card style={styles.scoreCard}>
              <View style={styles.scoreRow}>
                <View style={styles.scoreCircle}>
                  <Text style={[styles.scoreNum, { color: scoreColor }]}>{score}</Text>
                  <Text style={[styles.scoreDenom, { color: colors.mutedForeground }]}>/100</Text>
                  <Text style={[styles.scoreLabel, { color: scoreColor }]}>{scoreLabel}</Text>
                </View>
                <View style={styles.scoreBreakdown}>
                  {breakdown.map((b) => (
                    <View key={b.label} style={styles.breakdownRow}>
                      <View style={styles.breakdownLabelRow}>
                        <Text style={[styles.breakdownLabel, { color: colors.mutedForeground }]}>{b.label}</Text>
                        <Text style={[styles.breakdownScore, { color: colors.foreground }]}>{b.score}/{b.max}</Text>
                      </View>
                      <View style={[styles.breakdownBg, { backgroundColor: colors.muted }]}>
                        <View style={[styles.breakdownBar, { width: `${(b.score / b.max) * 100}%`, backgroundColor: scoreColor }]} />
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            </Card>
          </View>
        )}

        {/* AI Financial Coach */}
        <View style={styles.section}>
          <CoachCard
            data={data}
            currency={currency}
            isSubscribed={isSubscribed}
            onUpgrade={openUpgradePrompt}
          />
        </View>

        {/* Spending by Category */}
        {categorySpending.length > 0 && (
          <View style={styles.section}>
            <SectionLabel style={styles.sectionLabel}>{t("spendingThisMonth")}</SectionLabel>
            <Card style={{ paddingVertical: 6 }}>
              {categorySpending.map((c, i) => {
                const max = categorySpending[0].amount;
                const pct = (c.amount / max) * 100;
                return (
                  <View key={c.category} style={styles.catRow}>
                    <View style={styles.catLabelRow}>
                      <View style={[styles.catDot, { backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }]} />
                      <Text style={[styles.catLabel, { color: colors.foreground }]} numberOfLines={1}>{tCat(c.category)}</Text>
                      <Text style={[styles.catAmt, { color: colors.mutedForeground }]} adjustsFontSizeToFit numberOfLines={1}>
                        {formatCurrency(c.amount, currency)}
                      </Text>
                    </View>
                    <View style={[styles.catTrack, { backgroundColor: colors.muted }]}>
                      <View style={[styles.catBar, { width: `${pct}%`, backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }]} />
                    </View>
                  </View>
                );
              })}
            </Card>
          </View>
        )}

        {/* Upcoming Bills (unpaid only) */}
        {upcomingBills.length > 0 && (
          <View style={styles.section}>
            <SectionLabel style={styles.sectionLabel}>{t("upcomingBills")}</SectionLabel>
            <ListCard>
              {upcomingBills.map((b) => (
                <View key={b.id} style={styles.billRow}>
                  <View style={[styles.billIcon, {
                    backgroundColor: b.daysUntil === 0 ? colors.redBg : b.daysUntil <= 3 ? colors.muted : colors.muted,
                  }]}>
                    <Feather name="clock" size={13} color={b.daysUntil === 0 ? colors.red : b.daysUntil <= 3 ? colors.amberFill : colors.mutedForeground} />
                  </View>
                  <View style={styles.billInfo}>
                    <Text style={[styles.billName, { color: colors.foreground }]} numberOfLines={1}>{b.name}</Text>
                    <Text style={[styles.billMeta, { color: b.daysUntil === 0 ? colors.red : colors.mutedForeground }]}>
                      {b.daysUntil === 0 ? t("dueTodayExclaim") : `${t("dueIn")} ${b.daysUntil} ${b.daysUntil === 1 ? t("daySingular") : t("dayPlural")}`}
                    </Text>
                  </View>
                  <Text style={[styles.billAmt, { color: b.daysUntil === 0 ? colors.red : colors.foreground }]}>
                    {formatCurrency(b.amount, currency)}
                  </Text>
                </View>
              ))}
            </ListCard>
          </View>
        )}

        {/* Budget Goals */}
        {budgetGoals.length > 0 && (
          <View style={styles.section}>
            <SectionLabel style={styles.sectionLabel}>{t("budgetGoals")}</SectionLabel>
            <ListCard>
              {budgetGoals.slice(0, 4).map((bg) => {
                const pct = bg.monthlyLimit > 0 ? (bg.spent / bg.monthlyLimit) * 100 : 0;
                const over = bg.spent > bg.monthlyLimit;
                const fill = over ? colors.red : pct >= 80 ? colors.amberFill : colors.green;
                return (
                  <View key={bg.id} style={styles.budgetRow}>
                    <View style={styles.budgetHead}>
                      <Badge>{bg.category}</Badge>
                      <Text style={[styles.budgetAmt, { color: over ? colors.red : colors.mutedForeground }]}>
                        {formatCurrency(bg.spent, currency)} / {formatCurrency(bg.monthlyLimit, currency)}
                      </Text>
                    </View>
                    <ProgressBar pct={pct} color={fill} />
                  </View>
                );
              })}
            </ListCard>
          </View>
        )}

        {/* Recent Activity */}
        {recentTx.length > 0 && (
          <View style={styles.section}>
            <SectionLabel style={styles.sectionLabel}>{t("recentActivity")}</SectionLabel>
            <ListCard>
              {recentTx.map((tx) => (
                <TxRow key={tx.id} tx={tx} currency={currency} colors={colors} />
              ))}
            </ListCard>
          </View>
        )}

        {/* Empty state */}
        {!data?.transactions.length && (
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.muted }]}>
              <Feather name="bar-chart-2" size={32} color={colors.mutedForeground} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>{t("noTransactionsYet")}</Text>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>{t("noTransactionsHint")}</Text>
          </View>
        )}

      </ScrollView>

      {/* ── Floating Action Menu ── */}
      <FloatingFab
        actions={actions}
        fabBottom={fabBottom}
        isOpen={actionOpen}
        onToggle={() => setActionOpen(v => !v)}
      />

      {/* ── Quick Add Transaction (keyboard-aware) ── */}
      <Modal visible={txSheet !== null} transparent animationType="fade" onRequestClose={() => setTxSheet(null)}>
        <KeyboardAvoidingView style={ms.kvOverlay} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setTxSheet(null)} />
          <View style={[ms.sheet, { backgroundColor: colors.card }]}>
            {/* Drag handle */}
            <View style={[ms.handle, { backgroundColor: colors.borderSoft }]} />
            {/* Sheet header: title + X */}
            <View style={ms.sheetHeader}>
              <Text style={[ms.sheetTitle, { color: colors.foreground }]}>
                {txSheet === "expense" ? t("addExpense") : txSheet === "income" ? t("addIncome") : ""}
              </Text>
              <TouchableOpacity
                onPress={() => setTxSheet(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={[ms.closeBtn, { backgroundColor: colors.muted }]}
              >
                <Feather name="x" size={16} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
            {txSheet !== null && (
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={{ paddingBottom: 12 }}>
                <QuickTxForm type={txSheet} currency={currency} colors={colors} onDone={() => setTxSheet(null)} />
              </ScrollView>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Premium feature modals ── */}
      <ScanBillModal visible={scanVisible} onClose={() => setScanVisible(false)} />
      <AIAnalysisModal visible={analysisVisible} onClose={() => setAnalysisVisible(false)} />
      <PDFReportModal visible={reportVisible} onClose={() => setReportVisible(false)} />
    </View>
  );
}

// ── Mini stat inside balance card ────────────────────────────────────────────

function MiniStat({ label, value, color }: { label: string; value: string; color: string }) {
  const colors = useColors();
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Text style={{ fontSize: 9, fontFamily: F.semibold, color: colors.mutedForeground, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 3 }}>
        {label}
      </Text>
      <Text style={{ fontSize: 13, fontFamily: F.bold, color }} adjustsFontSizeToFit numberOfLines={1}>{value}</Text>
    </View>
  );
}

// ── Quick Transaction Form ────────────────────────────────────────────────────

function QuickTxForm({ type, currency, colors, onDone }: {
  type: TxType; currency: string; colors: ReturnType<typeof useColors>; onDone: () => void;
}) {
  const add = useAddTransaction();
  const { t, tCat } = useT();
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(type === "expense" ? "Other" : "Salary");
  const [error, setError] = useState("");
  const isExpense = type === "expense";
  const accentColor = isExpense ? colors.red : colors.green;

  const submit = async () => {
    const amt = parseFloat(amount);
    if (!description.trim()) { setError("Enter a description"); return; }
    if (!Number.isFinite(amt) || amt <= 0) { setError("Enter a valid amount"); return; }
    setError("");
    try {
      await add.mutateAsync({ type, description: description.trim(), amount: amt, category });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDone();
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "Failed to save"); }
  };

  return (
    <View style={{ gap: 14, paddingBottom: 4 }}>
      <FormInput label={`${t("amountLabel")} (${currency})`} value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" autoFocus />
      <FormInput label={t("descriptionLabel")} value={description} onChangeText={setDescription} placeholder={isExpense ? t("descExpensePlaceholder") : t("descIncomePlaceholder")} />
      <View style={{ gap: 7 }}>
        <SectionLabel>{t("categoryLabel")}</SectionLabel>
        <CategoryPicker categories={isExpense ? EXPENSE_CATEGORIES : INCOME_CATEGORIES} value={category} onChange={setCategory} labelFn={tCat} />
      </View>
      <FormError>{error}</FormError>
      <PrimaryButton label={isExpense ? t("saveExpense") : t("saveIncome")} onPress={submit} loading={add.isPending} color={accentColor} textColor="#fff" />
    </View>
  );
}

// ── Transaction row ───────────────────────────────────────────────────────────

function TxRow({ tx, currency, colors }: { tx: Transaction; currency: string; colors: ReturnType<typeof useColors> }) {
  const { tCat } = useT();
  const isIncome = tx.type === "income";
  return (
    <View style={txS.row}>
      <View style={[txS.icon, { backgroundColor: isIncome ? colors.greenBg : colors.muted }]}>
        <Feather name={isIncome ? "arrow-down-left" : "arrow-up-right"} size={13} color={isIncome ? colors.green : colors.mutedForeground} />
      </View>
      <View style={txS.info}>
        <Text style={[txS.desc, { color: colors.foreground }]} numberOfLines={1}>{tx.description}</Text>
        <Text style={[txS.meta, { color: colors.mutedForeground }]}>{tCat(tx.category)} · {formatShortDate(tx.createdAt)}</Text>
      </View>
      <Text style={[txS.amount, { color: isIncome ? colors.green : colors.foreground }]} adjustsFontSizeToFit numberOfLines={1}>
        {isIncome ? "+" : "-"}{formatCurrency(tx.amount, currency)}
      </Text>
    </View>
  );
}
const txS = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  info: { flex: 1, minWidth: 0 },
  desc: { fontSize: 13.5, fontFamily: F.semibold },
  meta: { fontSize: 11, fontFamily: F.medium, marginTop: 1 },
  amount: { fontSize: 13.5, fontFamily: F.bold, flexShrink: 0, maxWidth: 120 },
});

// ── Modals stylesheet ─────────────────────────────────────────────────────────

const ms = StyleSheet.create({
  kvOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 22, paddingBottom: Platform.OS === "ios" ? 38 : 24, maxHeight: "90%" },
  handle: { width: 38, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 12 },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 18 },
  sheetTitle: { fontSize: 17, fontFamily: F.bold },
  closeBtn: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
});

// ── Main stylesheet ────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  // Sticky header — outside ScrollView, fixed at top
  stickyHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 10,
  },

  greeting: { fontSize: 21, fontFamily: F.extrabold, letterSpacing: -0.3 },
  greetingSub: { fontSize: 12.5, fontFamily: F.regular, marginTop: 3 },
  proBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, alignSelf: "flex-start", marginTop: 5 },
  proBadgeText: { fontSize: 11, fontFamily: F.bold, letterSpacing: 0.3 },
  datePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, marginBottom: 2 },
  datePillText: { fontSize: 11.5, fontFamily: F.medium },

  scroll: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 110 },

  balanceCard: { padding: 18, marginBottom: 12 },
  balanceTop: { flexDirection: "row", alignItems: "flex-start", marginBottom: 16 },
  balanceAmount: { fontSize: 38, fontFamily: F.black, letterSpacing: -1, marginTop: 4 },
  trendIcon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  balanceDivider: { flexDirection: "row", alignItems: "center", paddingTop: 14, borderTopWidth: 1 },
  miniDivider: { width: 1, height: 28, marginHorizontal: 4 },

  tilesRow: { flexDirection: "row", gap: 10, marginBottom: 22 },

  section: { marginBottom: 22 },
  sectionLabel: { marginBottom: 10 },

  scoreCard: { padding: 16 },
  scoreRow: { flexDirection: "row", gap: 16, alignItems: "center" },
  scoreCircle: { alignItems: "center", minWidth: 72 },
  scoreNum: { fontSize: 44, fontFamily: F.black, letterSpacing: -2 },
  scoreDenom: { fontSize: 11, fontFamily: F.medium, marginTop: -4 },
  scoreLabel: { fontSize: 10, fontFamily: F.bold, marginTop: 4, textTransform: "uppercase", letterSpacing: 0.8 },
  scoreBreakdown: { flex: 1, gap: 8 },
  breakdownRow: { gap: 3 },
  breakdownLabelRow: { flexDirection: "row", justifyContent: "space-between" },
  breakdownLabel: { fontSize: 10.5, fontFamily: F.medium },
  breakdownScore: { fontSize: 10.5, fontFamily: F.bold },
  breakdownBg: { height: 4, borderRadius: 2 },
  breakdownBar: { height: 4, borderRadius: 2 },

  catRow: { paddingHorizontal: 14, paddingVertical: 9, gap: 5 },
  catLabelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  catDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  catLabel: { flex: 1, fontSize: 13, fontFamily: F.medium },
  catAmt: { fontSize: 12, fontFamily: F.semibold, maxWidth: 100 },
  catTrack: { height: 5, borderRadius: 3 },
  catBar: { height: 5, borderRadius: 3 },

  billRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  billIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  billInfo: { flex: 1, minWidth: 0 },
  billName: { fontSize: 13.5, fontFamily: F.semibold },
  billMeta: { fontSize: 11, fontFamily: F.medium, marginTop: 1 },
  billAmt: { fontSize: 13.5, fontFamily: F.bold, flexShrink: 0 },

  budgetRow: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  budgetHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  budgetAmt: { fontSize: 12, fontFamily: F.semibold },


  empty: { alignItems: "center", paddingVertical: 52, gap: 12, paddingHorizontal: 24 },
  emptyIcon: { width: 72, height: 72, borderRadius: 20, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyTitle: { fontSize: 19, fontFamily: F.bold },
  emptyText: { fontSize: 14, fontFamily: F.regular, textAlign: "center", lineHeight: 21 },
});
