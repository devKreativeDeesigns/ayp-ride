/**
 * The rider tab bar.
 *
 * Five tabs, and now **the five the board actually names**. Board 09's `tabs`
 * loop, read out of `Main.dc.html`'s logic block, is:
 *
 *   Home → Main · Jobs → OrderRequest · Earnings → Earnings ·
 *   Help → Help · Me → Profile
 *
 * This bar used to read HOME · EARNINGS · SCORE · PROFILE · HELP: the right
 * count and the wrong set. **"Jobs" was a screen that did not exist** — the
 * offer and delivery history a rider needs to answer "what did I do today" and
 * "what is going out now" — and Score sat on the bar in its place.
 *
 * Performance keeps its route and comes off the bar, reached from Me, which is
 * where the board puts it. `href: null` hides a tab without unregistering the
 * route, so every existing link to `/performance` still resolves.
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
      <Tabs.Screen name="jobs" options={{ title: "JOBS", tabBarIcon: tabIcon("briefcase") }} />
      <Tabs.Screen name="earnings" options={{ title: "EARNINGS", tabBarIcon: tabIcon("wallet") }} />
      <Tabs.Screen name="help" options={{ title: "HELP", tabBarIcon: tabIcon("help-buoy") }} />
      <Tabs.Screen name="profile" options={{ title: "ME", tabBarIcon: tabIcon("person") }} />
      {/* Routed, not on the bar — board 09 reaches Score from Me. */}
      <Tabs.Screen name="performance" options={{ href: null, title: "SCORE" }} />
    </Tabs>
  );
}
