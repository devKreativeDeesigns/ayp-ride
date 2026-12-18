/**
 * The rider tab bar. Five tabs, exactly the `tabs` loop on board 09
 * (Main.dc.html): home, earnings, performance, profile, help.
 */
import type { ComponentProps } from "react";
import type { ColorValue } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

/**
 * The tab bar types `color` as RN's `ColorValue`, which is nullable, while
 * @expo/vector-icons wants a definite string. One coercion here beats five at
 * the call sites.
 */
function tabIcon(name: IconName) {
  const TabIcon = ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={name} color={(color as string | undefined) ?? undefined} size={size} />
  );
  TabIcon.displayName = `TabIcon(${String(name)})`;
  return TabIcon;
}

export default function RiderTabsLayout() {
  const t = useTheme();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.brand.blue,
        tabBarInactiveTintColor: t.faint,
        tabBarStyle: {
          backgroundColor: t.surface,
          borderTopColor: t.divider,
          borderTopWidth: 1,
        },
        tabBarLabelStyle: {
          fontFamily: t.fontFamily.montserrat,
          fontSize: t.fontSize.xs,
          letterSpacing: 0.3,
        },
      }}
    >
      <Tabs.Screen name="home" options={{ title: "HOME", tabBarIcon: tabIcon("map") }} />
      <Tabs.Screen name="earnings" options={{ title: "EARNINGS", tabBarIcon: tabIcon("wallet") }} />
      <Tabs.Screen
        name="performance"
        options={{ title: "SCORE", tabBarIcon: tabIcon("trending-up") }}
      />
      <Tabs.Screen name="profile" options={{ title: "PROFILE", tabBarIcon: tabIcon("person") }} />
      <Tabs.Screen name="help" options={{ title: "HELP", tabBarIcon: tabIcon("help-buoy") }} />
    </Tabs>
  );
}
