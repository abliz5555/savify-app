import { useSignIn } from "@clerk/clerk-expo";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Platform,
  Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useT } from "@/lib/i18n";

type Screen = "sign-in" | "forgot-email" | "forgot-code" | "mfa";
type MfaStrategy = "totp" | "phone_code" | "email_code";

export default function SignInScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const { signIn, setActive, isLoaded } = useSignIn();

  const [screen, setScreen] = useState<Screen>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaStrategy, setMfaStrategy] = useState<MfaStrategy>("totp");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem("@savify_remember_me"),
      AsyncStorage.getItem("@savify_last_email"),
    ]).then(([rm, em]) => {
      if (rm !== null) setRememberMe(rm !== "false");
      if (em) setEmail(em);
    }).catch(() => {});
  }, []);

  const extractError = (e: unknown): string => {
    const clerkErrors = (e as { errors?: { message: string }[] })?.errors;
    if (clerkErrors?.length) return clerkErrors[0]!.message;
    if (e instanceof Error) return e.message;
    return "Something went wrong. Please try again.";
  };

  const persistRememberMe = async (value: boolean, emailAddress?: string) => {
    try {
      await AsyncStorage.setItem("@savify_remember_me", String(value));
      if (value && emailAddress) {
        await AsyncStorage.setItem("@savify_last_email", emailAddress);
      } else if (!value) {
        await AsyncStorage.removeItem("@savify_last_email");
      }
    } catch {}
  };

  const handleSignIn = async () => {
    if (!isLoaded || !email.trim() || !password) return;
    setLoading(true);
    setError("");
    try {
      const result = await signIn.create({ identifier: email.trim(), password });
      if (result.status === "complete") {
        await setActive({ session: result.createdSessionId });
        await persistRememberMe(rememberMe, email.trim());
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace("/(tabs)");
      } else if (result.status === "needs_second_factor") {
        const supported = result.supportedSecondFactors ?? [];
        const strategies = supported.map((f) => f.strategy);
        const strategy: MfaStrategy =
          strategies.includes("email_code") ? "email_code" :
          strategies.includes("phone_code") ? "phone_code" : "totp";
        setMfaStrategy(strategy);
        if (strategy === "email_code" || strategy === "phone_code") {
          await signIn.prepareSecondFactor({ strategy } as Parameters<typeof signIn.prepareSecondFactor>[0]);
        }
        setScreen("mfa");
      } else {
        setError(`Sign in incomplete (status: ${result.status}). Please try again.`);
      }
    } catch (e: unknown) {
      setError(extractError(e));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  };

  const handleMfa = async () => {
    if (!isLoaded || !mfaCode.trim()) return;
    setLoading(true);
    setError("");
    try {
      const result = await signIn.attemptSecondFactor({ strategy: mfaStrategy, code: mfaCode.trim() });
      if (result.status === "complete") {
        await setActive({ session: result.createdSessionId });
        await persistRememberMe(rememberMe, email.trim());
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace("/(tabs)");
      } else {
        setError(`Verification incomplete (status: ${result.status}). Please try again.`);
      }
    } catch (e: unknown) {
      setError(extractError(e));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotRequest = async () => {
    if (!isLoaded || !email.trim()) { setError("Please enter your email address"); return; }
    setLoading(true); setError("");
    try {
      await signIn.create({ strategy: "reset_password_email_code", identifier: email.trim() });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setScreen("forgot-code");
    } catch (e: unknown) {
      setError(extractError(e));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotReset = async () => {
    if (!isLoaded || !resetCode || !newPassword) { setError("Please enter the code and a new password"); return; }
    setLoading(true); setError("");
    try {
      const result = await signIn.attemptFirstFactor({
        strategy: "reset_password_email_code",
        code: resetCode,
        password: newPassword,
      });
      if (result.status === "complete") {
        await setActive({ session: result.createdSessionId });
        await persistRememberMe(rememberMe, email.trim());
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace("/(tabs)");
      } else {
        setError(`Reset incomplete (status: ${result.status}). Please try again.`);
      }
    } catch (e: unknown) {
      setError(extractError(e));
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

        {screen === "sign-in" && (
          <>
            <Text style={s.title}>{t("welcomeBack")}</Text>
            <Text style={s.subtitle}>{t("signInSubtitle")}</Text>
            <View style={s.form}>
              <TextInput style={s.input} placeholder={t("emailLabel")} placeholderTextColor={colors.mutedForeground}
                value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"
                autoCorrect={false} textContentType="emailAddress" />
              <TextInput style={s.input} placeholder={t("passwordPlaceholder")} placeholderTextColor={colors.mutedForeground}
                value={password} onChangeText={setPassword} secureTextEntry textContentType="password"
                onSubmitEditing={handleSignIn} returnKeyType="go" />
              <Pressable style={s.forgotLink} onPress={() => { setError(""); setScreen("forgot-email"); }}>
                <Text style={s.forgotText}>{t("forgotPassword")}</Text>
              </Pressable>
              <View style={s.rememberRow}>
                <Text style={s.rememberLabel}>{t("rememberMe")}</Text>
                <Switch value={rememberMe} onValueChange={setRememberMe}
                  trackColor={{ false: colors.border, true: colors.accent + "88" }}
                  thumbColor={rememberMe ? colors.accent : colors.mutedForeground}
                  ios_backgroundColor={colors.border} />
              </View>
              {!!error && <Text style={s.error}>{error}</Text>}
              <Pressable style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }]} onPress={handleSignIn} disabled={loading}>
                {loading ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={s.btnText}>{t("signInBtn")}</Text>}
              </Pressable>
            </View>
            <View style={s.footer}>
              <Text style={s.footerText}>{t("dontHaveAccount")} </Text>
              <Pressable onPress={() => router.push("/(auth)/sign-up")}>
                <Text style={s.link}>{t("signUpBtn")}</Text>
              </Pressable>
            </View>
          </>
        )}

        {screen === "mfa" && (
          <>
            <Text style={s.title}>{t("twoFactorTitle")}</Text>
            <Text style={s.subtitle}>
              {mfaStrategy === "email_code" ? `Enter the code sent to ${email}`
                : mfaStrategy === "phone_code" ? "Enter the code sent to your phone"
                : "Enter the 6-digit code from your authenticator app"}
            </Text>
            <View style={s.form}>
              <TextInput style={s.input} placeholder={t("verificationCodePlaceholder")} placeholderTextColor={colors.mutedForeground}
                value={mfaCode} onChangeText={setMfaCode} keyboardType="number-pad" autoFocus
                onSubmitEditing={handleMfa} returnKeyType="go" />
              {!!error && <Text style={s.error}>{error}</Text>}
              <Pressable style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }]} onPress={handleMfa} disabled={loading}>
                {loading ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={s.btnText}>{t("verifyBtn")}</Text>}
              </Pressable>
              <Pressable style={s.forgotLink} onPress={() => { setError(""); setMfaCode(""); setScreen("sign-in"); }}>
                <Text style={s.forgotText}>{t("backToSignIn")}</Text>
              </Pressable>
            </View>
          </>
        )}

        {screen === "forgot-email" && (
          <>
            <Text style={s.title}>{t("resetPasswordTitle")}</Text>
            <Text style={s.subtitle}>Enter your email to receive a reset code</Text>
            <View style={s.form}>
              <TextInput style={s.input} placeholder={t("emailLabel")} placeholderTextColor={colors.mutedForeground}
                value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"
                autoCorrect={false} textContentType="emailAddress" autoFocus />
              {!!error && <Text style={s.error}>{error}</Text>}
              <Pressable style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }]} onPress={handleForgotRequest} disabled={loading}>
                {loading ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={s.btnText}>{t("sendResetCode")}</Text>}
              </Pressable>
              <Pressable style={s.forgotLink} onPress={() => { setError(""); setScreen("sign-in"); }}>
                <Text style={s.forgotText}>{t("backToSignIn")}</Text>
              </Pressable>
            </View>
          </>
        )}

        {screen === "forgot-code" && (
          <>
            <Text style={s.title}>{t("enterResetCodeTitle")}</Text>
            <Text style={s.subtitle}>Check your email for the code we sent to {email}</Text>
            <View style={s.form}>
              <TextInput style={s.input} placeholder={t("resetCodePlaceholder")} placeholderTextColor={colors.mutedForeground}
                value={resetCode} onChangeText={setResetCode} keyboardType="number-pad" autoFocus />
              <TextInput style={s.input} placeholder={t("newPasswordPlaceholder")} placeholderTextColor={colors.mutedForeground}
                value={newPassword} onChangeText={setNewPassword} secureTextEntry textContentType="newPassword" />
              {!!error && <Text style={s.error}>{error}</Text>}
              <Pressable style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }]} onPress={handleForgotReset} disabled={loading}>
                {loading ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={s.btnText}>{t("setNewPassword")}</Text>}
              </Pressable>
              <Pressable style={s.forgotLink} onPress={() => { setError(""); setScreen("forgot-email"); }}>
                <Text style={s.forgotText}>{t("resendCode")}</Text>
              </Pressable>
            </View>
          </>
        )}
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
    rememberRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 2, paddingVertical: 4 },
    rememberLabel: { fontSize: 14, fontFamily: "Inter_500Medium", color: colors.foreground },
    error: { color: colors.destructive, fontSize: 13, fontFamily: "Inter_400Regular", backgroundColor: colors.redBg, padding: 10, borderRadius: colors.radius - 2 },
    btn: { backgroundColor: colors.primary, borderRadius: colors.radius, paddingVertical: 15, alignItems: "center", marginTop: 4 },
    btnText: { color: colors.primaryForeground, fontSize: 15, fontFamily: "Inter_600SemiBold" },
    footer: { flexDirection: "row", justifyContent: "center", marginTop: 28 },
    footerText: { color: colors.mutedForeground, fontSize: 14, fontFamily: "Inter_400Regular" },
    link: { color: colors.accent, fontSize: 14, fontFamily: "Inter_600SemiBold" },
  });
}
