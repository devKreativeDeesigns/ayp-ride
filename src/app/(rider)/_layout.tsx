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
 *
 * ## Why the missed-request sheet lives here and not on home
 *
 * All five tabs stay mounted. A request can ring out while the rider is
 * reading their earnings, and a sheet owned by home would then be drawn on a
 * screen nobody is looking at — found minutes later, out of context, about a
 * job that has long since gone. Mounted once at the layout it floats over
 * whichever tab is open, which is the only place the sentence is any use.
 *
 * It observes the shared `qk.offers` cache rather than polling: home already
 * drives that query, so this is a second reader of the same answer.
 */
import type { ComponentProps } from "react";
import type { ColorValue } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchActiveRide, fetchLiveOffers } from "@/lib/riderOffersApi";
import { MissedOfferSheet, useMissedOffer } from "@/components/MissedOfferNotice";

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
  const { profile } = useRiderAuth();

  /*
    No `refetchIntervalMs` on either: these are observers on caches home
    already polls. Giving them intervals of their own would double the
    request rate for a reader that only needs to notice when an entry
    disappears.
  */
  const online = profile?.is_online === true;
  const { data: offers } = useApiQuery(qk.offers, fetchLiveOffers, { enabled: online });
  const { data: current } = useApiQuery(qk.ride, fetchActiveRide, { enabled: online });

  /*
    Not while there is a bag in their hands.

    A `Modal` from this layout draws over a pushed route, so without this the
    sheet would appear on the live-delivery screen — a rider in traffic, being
    told about a job they were never going to take, over the directions they
    are actually using. Anything already queued is dropped rather than held
    for the doorstep: see `forgetOffers`.
  */
  const watching = online && !current?.ride;
  const { missed, dismiss } = useMissedOffer(offers, watching);

  return (
    <>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.brand.blue,
        // The boards set an inactive tab in `muted`, not `faint`. `faint` is
        // the ink for a disabled label; using it here made four of the five
        // tabs read as unavailable rather than merely unselected.
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: {
          backgroundColor: t.surface,
          // The bar's own rule is `hair` (#E2E6EC on light), a third border
          // value the boards use only where a bar meets the canvas — not
          // `divider`, which is the rule *between rows inside* a card.
          borderTopColor: t.hair,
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
    <MissedOfferSheet missed={missed} onDismiss={dismiss} />
    </>
  );
}
