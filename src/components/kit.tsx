/**
 * The shared primitives every screen is built from.
 *
 * Shapes, radii, weights and colours come from `src/theme/tokens.ts`, which was
 * extracted from the design boards. If a screen needs a value that is not in
 * the theme, re-extract the board (`npm run design:extract -- <board>`) and add
 * it there — do not inline a hex, or the app will drift from the design one
 * screen at a time.
 */
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme, type Theme } from "@/theme";

/** A screen's outer frame: safe area, canvas colour, optional scroll. */
export function Screen({
  children,
  scroll = true,
  style,
}: {
  children: ReactNode;
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const body = (
    <View style={[{ paddingHorizontal: 16, paddingBottom: 24, gap: 12 }, style]}>{children}</View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.canvas }} edges={["top", "left", "right"]}>
      {scroll ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
        >
          {body}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{body}</View>
      )}
    </SafeAreaView>
  );
}

export function ScreenHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const t = useTheme();
  return (
    <View style={{ paddingTop: 10, paddingBottom: 2, gap: 3 }}>
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: t.fontSize.headingLg,
          letterSpacing: -0.3,
          color: t.ink,
        }}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: t.fontSize.small,
            lineHeight: 17,
            color: t.muted,
          }}
        >
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

export function Card({
  children,
  style,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: t.surface,
          borderRadius: t.radius.panelLg,
          borderWidth: 1,
          borderColor: t.borderSoft,
          padding: padded ? 14 : 0,
          gap: 10,
          ...t.shadow.card,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function CardTitle({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <Text
      style={{
        fontFamily: t.fontFamily.montserratExtraBold,
        fontSize: t.fontSize.bodyLg,
        letterSpacing: -0.2,
        color: t.ink,
      }}
    >
      {children}
    </Text>
  );
}

export function Body({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return (
    <Text
      style={[
        { fontFamily: t.fontFamily.montserrat, fontSize: t.fontSize.body, lineHeight: 19, color: t.muted },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/** The 10.5px uppercase meta label used all over the boards. */
export function MetaLabel({ children, color }: { children: ReactNode; color?: string }) {
  const t = useTheme();
  return (
    <Text
      style={{
        fontFamily: t.fontFamily.montserrat,
        fontSize: t.fontSize.caption,
        letterSpacing: 0.4,
        /*
          `muted`, not `faint`. These are 10px caps — "NET GH₵", "PICK-UP",
          "UNSETTLED BALANCE", the slider's min and max — so they are body
          text held to 4.5:1, and `faint` measures **3.10:1** on a white card,
          2.87:1 on the canvas and 2.77:1 on a sunken row. `muted` is 5.81 /
          5.37 / 5.18 on the same three. `faint` is still right for a label
          that is genuinely disabled; it is not right for the default.
        */
        color: color ?? t.muted,
      }}
    >
      {children}
    </Text>
  );
}

export type Tone = "ok" | "warn" | "bad" | "info" | "pool" | "idle";

/**
 * **The deep ink of each pair, not the primary.**
 *
 * A `Pill` is a 10px caps label on its own tint, which is body text at the
 * 4.5:1 floor. The primaries do not clear it there — `ok` measures 3.98:1 on
 * `okTint`, `warn` 3.76:1 on `warnTint`, `info` 3.23:1 on its pale blue and
 * `faint` 2.77:1 on `surfaceSunken`. Four of the six tones were failing on the
 * component every other screen builds its status chips from.
 *
 * `bad` (6.24:1) and `pool` (5.65:1) already cleared it and are unchanged.
 */
function toneColours(t: Theme, tone: Tone): { fg: string; bg: string } {
  switch (tone) {
    case "ok":
      return { fg: t.okDeep, bg: t.okTint };
    case "warn":
      return { fg: t.warnDeep, bg: t.warnTint };
    case "bad":
      return { fg: t.bad, bg: t.badTint };
    case "pool":
      // Platform-pool magenta. Semantic — see tokens.ts.
      return {
        fg: t.mode === "dark" ? t.brand.poolSoftDark : t.brand.poolInk,
        bg: t.mode === "dark" ? "#2A1430" : "#FBEBFF",
      };
    case "info":
      return {
        fg: t.mode === "dark" ? t.brand.blueSoftDark : t.brand.blueInk,
        bg: t.mode === "dark" ? "#10243A" : "#E8F4FE",
      };
    default:
      return { fg: t.muted, bg: t.surfaceSunken };
  }
}

/**
 * The status chip. The boards draw it as a tight 4×10 rectangle with a 9px
 * radius and 800 weight — **not** a bordered pill with a dot. That difference
 * is the single most visible way an implementation stops looking like the design.
 */
export function Pill({ label, tone = "idle" }: { label: string; tone?: Tone }) {
  const t = useTheme();
  const { fg, bg } = toneColours(t, tone);
  return (
    <View
      style={{
        alignSelf: "flex-start",
        backgroundColor: bg,
        borderRadius: t.radius.chip,
        paddingVertical: 4,
        paddingHorizontal: 10,
      }}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: t.fontSize.caption,
          letterSpacing: 0.3,
          color: fg,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/** Full-width primary action: 50px min height, 16 radius, brand gradient flat fill. */
export function PrimaryButton({
  label,
  onPress,
  disabled,
  loading,
  tone = "brand",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  tone?: "brand" | "danger" | "neutral";
}) {
  const t = useTheme();
  const bg = tone === "danger" ? t.bad : tone === "neutral" ? t.surfaceSunken : t.brand.blue;
  const fg = tone === "neutral" ? t.ink : t.brand.onBrand;
  const off = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => ({
        minHeight: 50,
        borderRadius: t.radius.sheet,
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "row",
        gap: 8,
        opacity: off ? 0.6 : pressed ? 0.88 : 1,
        ...(tone === "brand" ? t.shadow.button : null),
      })}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : null}
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: t.fontSize.bodyLg,
          letterSpacing: 0.2,
          color: fg,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Secondary action: 44px, same radius family, outlined. */
export function SecondaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        minHeight: 44,
        flex: 1,
        borderRadius: t.radius.card,
        borderWidth: 1.5,
        borderColor: t.border,
        backgroundColor: t.surface,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.6 : pressed ? 0.85 : 1,
      })}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserrat,
          fontSize: t.fontSize.body,
          color: t.ink,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** One of the three figures on the home sheet (LIVE · NET GH₵ · ON TIME). */
export function StatTile({ value, label, tone }: { value: string; label: string; tone?: Tone }) {
  const t = useTheme();
  const colour = tone ? toneColours(t, tone).fg : t.ink;
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 2 }}>
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: t.fontSize.heading,
          letterSpacing: -0.4,
          color: colour,
        }}
      >
        {value}
      </Text>
      <MetaLabel>{label}</MetaLabel>
    </View>
  );
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: 1, backgroundColor: t.divider }} />;
}

export function Row({
  children,
  style,
  gap = 9,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
}) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap }, style]}>{children}</View>;
}

/**
 * Shown when a board has nothing to list. Always says what *would* be here and
 * why it is not — "No offers yet" alone leaves a rider wondering if the app is
 * broken.
 */
export function EmptyState({ title, note }: { title: string; note: string }) {
  const t = useTheme();
  return (
    <Card style={{ alignItems: "center", paddingVertical: 28, gap: 6 }}>
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: t.fontSize.title,
          color: t.ink,
          textAlign: "center",
        }}
      >
        {title}
      </Text>
      <Body style={{ textAlign: "center" }}>{note}</Body>
    </Card>
  );
}

/**
 * A failed request. Carries the server's own `message` — the delivery API
 * serves its copy rather than hard-coding it, so showing our own wording here
 * would contradict what the backend actually did.
 */
export function ErrorCard({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useTheme();
  return (
    <Card style={{ borderColor: t.bad, gap: 10 }}>
      <Row gap={8}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.bad }} />
        <CardTitle>That did not work</CardTitle>
      </Row>
      <Body>{message}</Body>
      {onRetry ? <SecondaryButton label="Try again" onPress={onRetry} /> : null}
    </Card>
  );
}

/**
 * A bordered, tinted alert that sits **inside** a panel rather than replacing
 * its content.
 *
 * `ErrorCard` is a whole `Card` — surface, shadow, "That did not work" heading
 * — which is right when a screen has nothing else to show, and wrong for a
 * control that failed while everything around it still works. A bare red line
 * of text under a switch is the other wrong answer: it reads as a caption on
 * the switch, not as something that happened, and on a scrolling sheet it is
 * missed entirely.
 *
 * So: an icon, a border and a tint, carrying the **served** sentence. The
 * tones are the signal palette's own, and the ink is the `*Deep` partner, not
 * the primary — on their own tints `warn` is 3.76:1 and `bad` is the only one
 * that passes at the primary (see the note on `Pill`'s tones).
 */
export function InlineAlert({
  message,
  tone = "bad",
  icon,
}: {
  message: string;
  tone?: "bad" | "warn" | "info";
  /** Overrides the tone's default glyph. */
  icon?: React.ComponentProps<typeof Ionicons>["name"];
}) {
  const t = useTheme();
  // A warning alert is drawn in **red**, like `bad` — only its glyph differs.
  //
  // `signal.warn` is the right amber for a badge ("EXPRESS", "TO SEND", a bonus
  // rung) and this app spends it on dozens of them, so inside an alert box it
  // said nothing: a rider reading "you have no job sources" in the same amber as
  // the EXPRESS pill two rows up reads a label, not a problem. The tone is kept
  // as a separate name because the triangle still distinguishes "something needs
  // attention" from "something failed" — the colour no longer does.
  const palette = {
    bad: { ink: t.bad, tint: t.badTint, glyph: "alert-circle" as const },
    warn: { ink: t.bad, tint: t.badTint, glyph: "warning" as const },
    info: { ink: t.brand.blueInk, tint: t.category.selected, glyph: "information-circle" as const },
  }[tone];

  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 9,
        paddingVertical: 11,
        paddingHorizontal: 12,
        borderRadius: t.radius.card,
        borderWidth: 1,
        borderColor: palette.ink,
        backgroundColor: palette.tint,
      }}
    >
      <Ionicons name={icon ?? palette.glyph} size={17} color={palette.ink} style={{ marginTop: 1 }} />
      {/* Served, verbatim. This component never composes a sentence. */}
      <Body style={{ flex: 1, color: palette.ink }}>{message}</Body>
    </View>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  const t = useTheme();
  return (
    <View style={{ paddingVertical: 36, alignItems: "center", gap: 10 }}>
      <ActivityIndicator color={t.brand.blue} />
      <MetaLabel>{label.toUpperCase()}</MetaLabel>
    </View>
  );
}

export const kitStyles = StyleSheet.create({
  fill: { flex: 1 },
});
