import { ClerkProvider, useAuth, useClerk } from "@clerk/clerk-expo";
import * as SecureStore from "expo-secure-store";
import * as LocalAuthentication from "expo-local-authentication";

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  Inter_900Black,
  useFonts,
} from "@expo-google-fonts/inter";

import { Feather } from "@expo/vector-icons";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated, AppState, Image, StyleSheet, Text, TouchableOpacity, View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { SettingsProvider, useSettings } from "@/contexts/SettingsContext";
import { initializeRevenueCat, SubscriptionProvider } from "@/lib/revenuecat";
import { F } from "@/components/ui";
import { useColors } from "@/hooks/useColors";

SplashScreen.preventAutoHideAsync();
initializeRevenueCat();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      retryDelay: (attempt) => Math.min(1_000 * 2 ** attempt, 8_000),
      throwOnError: false,
    },
    mutations: {
      throwOnError: false,
    },
  },
});

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";

const CLERK_KEY_MISSING = !publishableKey || (!publishableKey.startsWith("pk_test_") && !publishableKey.startsWith("pk_live_"));

const tokenCache = {
  async getToken(key: string) {
    return SecureStore.getItemAsync(key);
  },
  async saveToken(key: string, value: string) {
    return SecureStore.setItemAsync(key, value);
  },
  async clearToken(key: string) {
    return SecureStore.deleteItemAsync(key);
  },
};

// ─── In-App Splash Screen ────────────────────────────────────────────────────

function AppSplash({ onDone }: { onDone: () => void }) {
  const opacity  = useRef(new Animated.Value(0)).current;
  const scale    = useRef(new Animated.Value(0.82)).current;
  const tagOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 7, tension: 100, useNativeDriver: true }),
    ]).start();

    Animated.timing(tagOpacity, { toValue: 1, duration: 500, delay: 300, useNativeDriver: true }).start();

    const fadeOut = setTimeout(() => {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: 380, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 0.93, duration: 380, useNativeDriver: true }),
      ]).start(() => onDone());
    }, 1300);

    return () => clearTimeout(fadeOut);
  }, []);

  return (
    <View style={ss.splashRoot} pointerEvents="none">
      <Animated.View style={[ss.splashContent, { opacity, transform: [{ scale }] }]}>
        <Image
          source={require("../assets/images/logo.jpg")}
          style={ss.splashLogo}
          resizeMode="contain"
        />
        <Animated.Text style={[ss.splashTag, { opacity: tagOpacity }]}>
          Track. Save. Grow.
        </Animated.Text>
      </Animated.View>
    </View>
  );
}

const ss = StyleSheet.create({
  splashRoot: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#0f0f0f",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 999,
  },
  splashContent: {
    alignItems: "center",
    gap: 18,
  },
  splashLogo: {
    width: 150,
    height: 150,
    borderRadius: 34,
  },
  splashTag: {
    color: "#6b7280",
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    letterSpacing: 1.2,
  },
});

// ─── Auth Gate ───────────────────────────────────────────────────────────────

function AuthGate() {
  const { isSignedIn, isLoaded, userId } = useAuth();
  const { signOut } = useClerk();
  const segments = useSegments();
  const nav = useRouter();
  const qc = useQueryClient();
  const prevUserId = useRef<string | null | undefined>(undefined);

  // Clear React Query cache on user change (data isolation)
  useEffect(() => {
    const current = userId ?? null;
    if (prevUserId.current === undefined) {
      prevUserId.current = current;
      return;
    }
    if (prevUserId.current !== current) {
      qc.clear();
      prevUserId.current = current;
    }
  }, [userId, qc]);

  // Route guard — always send unauthed users to welcome (not directly to sign-in)
  useEffect(() => {
    if (!isLoaded) return;

    const inAuth = segments[0] === "(auth)";

    if (!isSignedIn && !inAuth) {
      nav.replace("/(auth)/welcome");
    } else if (isSignedIn && inAuth) {
      nav.replace("/(tabs)");
    }
  }, [isSignedIn, isLoaded, segments]);

  // "Remember me" — if the user toggled it off, sign out when app backgrounds
  useEffect(() => {
    const sub = AppState.addEventListener("change", async (nextState) => {
      if (!isSignedIn) return;
      if (nextState === "background" || nextState === "inactive") {
        try {
          const val = await AsyncStorage.getItem("@savify_remember_me");
          if (val === "false") {
            await signOut();
          }
        } catch {}
      }
    });
    return () => sub.remove();
  }, [isSignedIn, signOut]);

  return null;
}

// ─── Biometric Gate ──────────────────────────────────────────────────────────

function BiometricGate({ children }: { children: React.ReactNode }) {
  const { biometricsEnabled, setBiometricsEnabled } = useSettings();
  const colors = useColors();
  const [unlocked, setUnlocked] = useState(false);

  const authenticate = useCallback(async () => {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: "Authenticate to access Savify",
        fallbackLabel: "Use Passcode",
      });
      if (result.success) setUnlocked(true);
    } catch {}
  }, []);

  useEffect(() => {
    if (!biometricsEnabled) {
      setUnlocked(true);
      return;
    }

    Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ])
      .then(([hasHardware, isEnrolled]) => {
        if (!hasHardware || !isEnrolled) {
          setBiometricsEnabled(false);
          setUnlocked(true);
        } else {
          setUnlocked(false);
          authenticate();
        }
      })
      .catch(() => setUnlocked(true));
  }, [biometricsEnabled]);

  if (biometricsEnabled && !unlocked) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center", gap: 20 }}>
        <Feather name="lock" size={40} color={colors.mutedForeground} />
        <Text style={{ fontSize: 20, fontFamily: F.bold, color: colors.foreground }}>
          Savify is Locked
        </Text>
        <TouchableOpacity
          onPress={authenticate}
          style={{ backgroundColor: colors.accent, paddingHorizontal: 30, paddingVertical: 12, borderRadius: 12 }}
        >
          <Text style={{ color: "#fff", fontFamily: F.semibold }}>Unlock</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return <>{children}</>;
}

// ─── Nav ─────────────────────────────────────────────────────────────────────

function RootLayoutNav() {
  const colors = useColors();

  return (
    <>
      <StatusBar style={colors.isDark ? "light" : "dark"} />
      <BiometricGate>
        <Stack screenOptions={{ headerShown: false }} />
      </BiometricGate>
    </>
  );
}

// ─── Missing Config Screen ───────────────────────────────────────────────────

function MissingConfigScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: "#0f0f0f", alignItems: "center", justifyContent: "center", padding: 32 }}>
      <Feather name="alert-triangle" size={48} color="#ef4444" />
      <Text style={{ color: "#fff", fontSize: 22, fontWeight: "700", marginTop: 20, textAlign: "center" }}>
        Configuration Error
      </Text>
      <Text style={{ color: "#9ca3af", fontSize: 15, marginTop: 12, textAlign: "center", lineHeight: 22 }}>
        EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is missing or invalid.{"\n\n"}
        Set it as an EAS Secret and rebuild the app.
      </Text>
    </View>
  );
}

// ─── Root Layout ─────────────────────────────────────────────────────────────

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    Inter_900Black,
  });

  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  // While native fonts are still loading, show nothing (native splash is visible)
  if (!fontsLoaded && !fontError) return null;

  if (CLERK_KEY_MISSING) {
    return (
      <SafeAreaProvider>
        <MissingConfigScreen />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
            <SettingsProvider>
              <SubscriptionProvider>
                <GestureHandlerRootView style={{ flex: 1 }}>
                  <KeyboardProvider>
                    <AuthGate />
                    <RootLayoutNav />
                    {/* In-app animated splash — covers content until animation completes,
                        ensuring AuthGate has time to route before anything is visible */}
                    {!splashDone && (
                      <AppSplash onDone={() => setSplashDone(true)} />
                    )}
                  </KeyboardProvider>
                </GestureHandlerRootView>
              </SubscriptionProvider>
            </SettingsProvider>
          </ClerkProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
