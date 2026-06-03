import { useSignUp } from "@clerk/clerk-expo";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useT } from "@/lib/i18n";

export default function SignUpScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const { signUp, setActive, isLoaded } = useSignUp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"form" | "verify">("form");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSignUp = async () => {
    if (!isLoaded || !email || !password) return;
    setLoading(true); setError("");
    try {
      await signUp.create({ emailAddress: email, password });
      await signUp.prepareEmailAddressVerification({ strategy: "email_code" });
      setStep("verify");
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e: unknown) {
      const msg = (e as { errors?: { message: string }[] })?.errors?.[0]?.message ?? "Sign up failed";
      setError(msg);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    if (!isLoaded || !code) return;
    setLoading(true); setError("");
    try {
      const result = await signUp.attemptEmailAddressVerification({ code });
      if (result.status === "complete") {
        await setActive({ session: result.createdSessionId });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace("/(tabs)");
      }
    } catch (e: unknown) {
      const msg = (e as { errors?: { message: string }[] })?.errors?.[0]?.message ?? "Verification failed";
      setError(msg);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  };

  const s = makeStyles(colors, insets.top);

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView contentContainerStyle={s.inner} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Pressable style={s.backBtn} onPress={() => router.canGoBack() ? router.back() : router.replace("/(auth)/welcome")}>
          <Feather name="arrow-left" size={20} color={colors.mutedForeground} />
          <Text style={s.backText}>{t("back")}</Text>
        </Pressable>

        <View style={s.logo}>
          <Image source={require("../../assets/images/logo.jpg")} style={s.logoImg} resizeMode="contain" />
        </View>

        <Text style={s.title}>{step === "form" ? t("createAccountTitle") : t("verifyEmailTitle")}</Text>
        <Text style={s.subtitle}>
          {step === "form" ? t("startTracking") : `${t("enterCodeSentTo")} ${email}`}
        </Text>

        <View style={s.form}>
          {step === "form" ? (
            <>
              <TextInput style={s.input} placeholder={t("emailLabel")} placeholderTextColor={colors.mutedForeground}
                value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"
                autoCorrect={false} textContentType="emailAddress" />
              <TextInput style={s.input} placeholder={t("passwordPlaceholder")} placeholderTextColor={colors.mutedForeground}
                value={password} onChangeText={setPassword} secureTextEntry textContentType="newPassword"
                onSubmitEditing={handleSignUp} returnKeyType="go" />
              {!!error && (
                <View style={s.errorBox}>
                  <Feather name="alert-circle" size={13} color={colors.destructive} />
                  <Text style={s.errorText}>{error}</Text>
                </View>
              )}
              <Pressable style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }]} onPress={handleSignUp} disabled={loading}>
                {loading ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={s.btnText}>{t("continueBtn")}</Text>}
              </Pressable>
            </>
          ) : (
            <>
              <TextInput style={s.input} placeholder={t("verificationCodePlaceholder")} placeholderTextColor={colors.mutedForeground}
                value={code} onChangeText={setCode} keyboardType="number-pad" autoFocus
                onSubmitEditing={handleVerify} returnKeyType="go" />
              {!!error && (
                <View style={s.errorBox}>
                  <Feather name="alert-circle" size={13} color={colors.destructive} />
                  <Text style={s.errorText}>{error}</Text>
                </View>
              )}
              <Pressable style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }]} onPress={handleVerify} disabled={loading}>
                {loading ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={s.btnText}>{t("verifyBtn")}</Text>}
              </Pressable>
              <Pressable style={s.forgotLink} onPress={() => { setError(""); setStep("form"); }}>
                <Text style={s.forgotText}>{t("backToSignUp")}</Text>
              </Pressable>
            </>
          )}
        </View>

        <View style={s.footer}>
          <Text style={s.footerText}>{t("alreadyHaveAccount")} </Text>
          <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace("/(auth)/sign-in")}>
            <Text style={s.link}>{t("signInBtn")}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>, topInset: number) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    inner: { paddingHorizontal: 28, paddingTop: (Platform.OS === "web" ? 67 : topInset) + 16, paddingBottom: 40, flexGrow: 1 },
    backBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 32, alignSelf: "flex-start" },
    backText: { fontSize: 15, fontFamily: "Inter_500Medium", color: colors.mutedForeground },
    logo: { marginBottom: 32 },
    logoImg: { width: 68, height: 68, borderRadius: 16 },
    title: { fontSize: 28, fontFamily: "Inter_700Bold", color: colors.foreground, marginBottom: 6 },
    subtitle: { fontSize: 15, color: colors.mutedForeground, fontFamily: "Inter_400Regular", marginBottom: 32 },
    form: { gap: 12 },
    input: { backgroundColor: colors.input, borderRadius: colors.radius, paddingHorizontal: 16, paddingVertical: 14, fontSize: 15, color: colors.foreground, fontFamily: "Inter_400Regular" },
    forgotLink: { alignSelf: "flex-end", paddingVertical: 2 },
    forgotText: { color: colors.accent, fontSize: 13, fontFamily: "Inter_500Medium" },
    errorBox: { flexDirection: "row", alignItems: "flex-start", gap: 7, backgroundColor: colors.redBg, padding: 10, borderRadius: colors.radius - 2 },
    errorText: { flex: 1, color: colors.destructive, fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18 },
    btn: { backgroundColor: colors.primary, borderRadius: colors.radius, paddingVertical: 15, alignItems: "center", marginTop: 4 },
    btnText: { color: colors.primaryForeground, fontSize: 15, fontFamily: "Inter_600SemiBold" },
    footer: { flexDirection: "row", justifyContent: "center", marginTop: 28 },
    footerText: { color: colors.mutedForeground, fontSize: 14, fontFamily: "Inter_400Regular" },
    link: { color: colors.accent, fontSize: 14, fontFamily: "Inter_600SemiBold" },
  });
}
