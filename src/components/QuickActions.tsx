/**
 * Board 09's quick-actions grid — four tiles under the swipe control.
 *
 * Extracted from `Main.dc.html`'s logic block, which names them and gives each
 * its own tint:
 *
 *   Jobs #0087F8 · Earnings #0E8A47 · Help #9A1FB8 · Payout #046E96
 *
 * Those four are in `theme.category`, so the same colour means the same thing
 * on the earnings breakdown as it does here. The home screen did not render
 * this grid at all, which left the sheet below the swipe empty and every one of
 * these screens two taps further away than the board puts them.
 */
import { Pressable, Text } from "react-native";
import { useRouter, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme";
import { MetaLabel, Row } from "@/components/kit";

type Action = {
  label: string;
  href: Href;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  tint: (t: ReturnType<typeof useTheme>) => { fg: string; bg: string };
};

const ACTIONS: Action[] = [
  {
    label: "Jobs",
    href: "/(rider)/jobs",
    icon: "briefcase",
    tint: (t) => ({ fg: t.category.delivery, bg: t.category.deliveryTint }),
  },
  {
    label: "Earnings",
    href: "/(rider)/earnings",
    icon: "wallet",
    tint: (t) => ({ fg: t.category.payout, bg: t.category.payoutTint }),
  },
  {
    label: "Help",
    href: "/(rider)/help",
    icon: "help-buoy",
    tint: (t) => ({ fg: t.category.tip, bg: t.category.tipTint }),
  },
  {
    label: "Payout",
    href: "/payouts/account",
    icon: "card",
    tint: (t) => ({ fg: t.category.express, bg: t.category.expressTint }),
  },
];

export function QuickActions() {
  const t = useTheme();
  const router = useRouter();

  return (
    <Row gap={9} style={{ alignItems: "stretch" }}>
      {ACTIONS.map((action) => {
        const { fg, bg } = action.tint(t);
        return (
          <Pressable
            key={action.label}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => router.push(action.href)}
            style={({ pressed }) => [
              {
                flex: 1,
                gap: 6,
                paddingVertical: 12,
                alignItems: "center",
                borderRadius: t.radius.card,
                backgroundColor: bg,
              },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name={action.icon} size={20} color={fg} />
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.small,
                color: fg,
              }}
            >
              {action.label}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

/** The grid's own heading, when a screen wants one above it. */
export function QuickActionsHeading() {
  return <MetaLabel>QUICK ACTIONS</MetaLabel>;
}
