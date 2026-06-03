import { Feather } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { isLiquidGlassAvailable } from "expo-glass-effect";
import { Tabs } from "expo-router";
import { Icon, Label, NativeTabs } from "expo-router/unstable-native-tabs";
import { SymbolView } from "expo-symbols";
import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { useT } from "@/lib/i18n";

function NativeTabLayout() {
  const { t } = useT();
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <Icon sf={{ default: "house", selected: "house.fill" }} />
        <Label>{t("overview")}</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="expenses">
        <Icon sf={{ default: "creditcard", selected: "creditcard.fill" }} />
        <Label>{t("expenses")}</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="savings">
        <Icon sf={{ default: "arrow.down.left.circle", selected: "arrow.down.left.circle.fill" }} />
        <Label>{t("income")}</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="loans">
        <Icon sf={{ default: "doc.text", selected: "doc.text.fill" }} />
        <Label>{t("loans")}</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <Icon sf={{ default: "gearshape", selected: "gearshape.fill" }} />
        <Label>{t("settings")}</Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

function ClassicTabLayout() {
  const colors = useColors();
  const { t } = useT();
  const isDark = colors.isDark;
  const isIOS = Platform.OS === "ios";
  const isWeb = Platform.OS === "web";

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: {
          position: "absolute",
          backgroundColor: isIOS ? "transparent" : colors.background,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          elevation: 0,
          ...(isWeb ? { height: 84 } : {}),
        },
        tabBarBackground: () =>
          isIOS ? (
            <BlurView
              intensity={80}
              tint={isDark ? "dark" : "light"}
              style={StyleSheet.absoluteFill}
            />
          ) : isWeb ? (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />
          ) : null,
      }}
    >
      <Tabs.Screen name="index" options={{
        title: t("overview"),
        tabBarIcon: ({ color }) =>
          isIOS ? <SymbolView name="house" tintColor={color} size={22} />
            : <Feather name="home" size={21} color={color} />,
      }} />
      <Tabs.Screen name="expenses" options={{
        title: t("expenses"),
        tabBarIcon: ({ color }) =>
          isIOS ? <SymbolView name="creditcard" tintColor={color} size={22} />
            : <Feather name="credit-card" size={21} color={color} />,
      }} />
      <Tabs.Screen name="bills" options={{ href: null }} />
      <Tabs.Screen name="savings" options={{
        title: t("income"),
        tabBarIcon: ({ color }) =>
          isIOS ? <SymbolView name="arrow.down.left.circle" tintColor={color} size={22} />
            : <Feather name="arrow-down-left" size={21} color={color} />,
      }} />
      <Tabs.Screen name="loans" options={{
        title: t("loans"),
        tabBarIcon: ({ color }) =>
          isIOS ? <SymbolView name="doc.text" tintColor={color} size={22} />
            : <Feather name="file-text" size={21} color={color} />,
      }} />
      <Tabs.Screen name="settings" options={{
        title: t("settings"),
        tabBarIcon: ({ color }) =>
          isIOS ? <SymbolView name="gearshape" tintColor={color} size={22} />
            : <Feather name="settings" size={21} color={color} />,
      }} />
    </Tabs>
  );
}

export default function TabLayout() {
  if (isLiquidGlassAvailable()) return <NativeTabLayout />;
  return <ClassicTabLayout />;
}
