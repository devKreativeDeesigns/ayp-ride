/**
 * The blue app bar, and the screen frame built on it.
 *
 * Every AYP RIDE screen that is not the map wears this bar. It is the one
 * place the brand gradient is drawn, so the gradient's direction, its stops
 * and the ink that survives on top of them are decided once rather than on
 * each screen.
 *
 * **The gradient runs dark end first** (`brand.appBar`), and that matters more
 * than it looks. A bar running `blue → blueDeep` puts the light stop under the
 * title, where the 11px meta line measures 2.9:1 against the fill — below the
 * 4.5:1 floor, and not rescuable by switching the text to white, which only
 * reaches 3.6:1 there.
 *
 * **The end point is deliberately past the bottom of the bar** —
 * `x2="0.72" y2="1.8"`, the same direction as `(0.4, 1)` scaled by 1.8. Ending
 * it at the bar's own edge let the fill reach its third stop `#0087F8`, where
 * white is 3.61:1 and a white-glass tile made it 2.96:1: every 9px caps label
 * in `BarTiles` failed, on every screen wearing this bar. Pushed out, the
 * brightest point on screen is 67% along the ramp — white **5.93:1**,
 * `onBrandMuted` **4.75:1**, both over the 4.5:1 floor. The three stops are
 * still board 10's own; what changed is how much of the ramp is shown.
 *
 * Controls that sit on the bar take `brand.glass`, which is **dark** at low
 * alpha for the same reason — see its note in the theme.
 *
 * Board 19 (19 · Rider profile) is the reference for the bar's proportions;
 * the gradient itself is board 10's hero.
 */
import { useEffect, useState, type ReactNode } from "react";
import {
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme";

/** One figure in the bar. Three fit across a phone; four do not. */
export type AppBarTile = {
  value: string;
  label: string;
};

/**
 * The gradient itself, as an absolutely-positioned fill.
 *
 * Drawn with `react-native-svg` rather than `expo-linear-gradient`, which this
 * app does not depend on — the splash and onboarding already draw their
 * gradients this way, and a second gradient library for one rectangle is not
 * worth the native rebuild.
 */
function BarFill() {
  const t = useTheme();
  const [from, mid, to] = t.brand.appBar;
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          {/* Top-left → bottom, carried slightly right: the navy lands under
              the title and the bright stop under the bar's lower edge. */}
          <LinearGradient id="appBar" x1="0" y1="0" x2="0.72" y2="1.8">
            <Stop offset="0" stopColor={from} />
            <Stop offset={String(t.brand.appBarMidStop)} stopColor={mid} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#appBar)" />
      </Svg>
    </View>
  );
}

/** A 36×36 chrome button on the bar — back, close, an overflow. */
export function BarIconButton({
  icon,
  label,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        borderRadius: t.radius.tile,
        backgroundColor: pressed ? t.brand.glassRaised : t.brand.glass,
        alignItems: "center",
        justifyContent: "center",
      })}
    >
      <Ionicons name={icon} size={18} color={t.brand.onBrand} />
    </Pressable>
  );
}

/** A text action on the bar — "Mark all read". */
export function BarAction({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        paddingVertical: 8,
        paddingHorizontal: 11,
        borderRadius: t.radius.xl,
        backgroundColor: pressed ? t.brand.glassRaised : t.brand.glass,
        borderWidth: 1,
        borderColor: t.brand.glassLine,
      })}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserrat,
          fontSize: t.fontSize.small,
          color: t.brand.onBrand,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * The bar's own figures.
 *
 * The 9px caps label is **white**, not `onBrandMuted`: it sits on a translucent
 * tile, which lightens the fill under it, and the tint that passes on the bare
 * gradient does not pass through the tile.
 */
export function BarTiles({ tiles }: { tiles: AppBarTile[] }) {
  const t = useTheme();
  if (tiles.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", gap: 7, marginTop: 14 }}>
      {tiles.map((tile) => (
        <View
          key={tile.label}
          style={{
            flex: 1,
            paddingVertical: 9,
            paddingHorizontal: 6,
            borderRadius: t.radius.pill,
            backgroundColor: t.brand.glass,
            alignItems: "center",
          }}
        >
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.labelLg,
              color: t.brand.onBrand,
              fontVariant: ["tabular-nums"],
            }}
          >
            {tile.value}
          </Text>
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: t.fontSize.xs,
              letterSpacing: 0.4,
              color: t.brand.onBrand,
              marginTop: 2,
            }}
          >
            {tile.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A glass card inside the bar — the vehicle a rider is on, say. */
export function BarCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          marginTop: 14,
          paddingVertical: 12,
          paddingHorizontal: 13,
          borderRadius: t.radius.sheet,
          backgroundColor: t.brand.glass,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export type AppBarProps = {
  title: string;
  subtitle?: string;
  /** Shows the back chip. Omit on a root tab screen. */
  onBack?: () => void;
  action?: { label: string; onPress: () => void };
  tiles?: AppBarTile[];
  /** Anything else inside the bar — a segmented control, a glass card. */
  children?: ReactNode;
};

export function AppBar({ title, subtitle, onBack, action, tiles, children }: AppBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const hasRow = Boolean(onBack || action);

  return (
    <View
      style={{
        paddingTop: insets.top + 14,
        paddingHorizontal: 18,
        paddingBottom: 22,
        overflow: "hidden",
      }}
    >
      <BarFill />
      {/* The bar is dark at the top in every theme, so the clock and battery
          are light in both — this is not a light/dark branch. */}
      <StatusBar style="light" />

      {hasRow ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          {onBack ? <BarIconButton icon="chevron-back" label="Go back" onPress={onBack} /> : null}
          <Text
            style={{
              flexShrink: 1,
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.headingXl,
              letterSpacing: -0.5,
              color: t.brand.onBrand,
            }}
            numberOfLines={1}
          >
            {title}
          </Text>
          {action ? (
            <View style={{ marginLeft: "auto" }}>
              <BarAction label={action.label} onPress={action.onPress} />
            </View>
          ) : null}
        </View>
      ) : (
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: t.fontSize.displayMd,
            letterSpacing: -0.6,
            color: t.brand.onBrand,
          }}
        >
          {title}
        </Text>
      )}

      {subtitle ? (
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: t.fontSize.body,
            lineHeight: 18,
            color: t.brand.onBrandMuted,
            marginTop: 5,
          }}
        >
          {subtitle}
        </Text>
      ) : null}

      {tiles ? <BarTiles tiles={tiles} /> : null}
      {children}
    </View>
  );
}

/**
 * A screen that is an app bar over a scrolling body.
 *
 * **`children` is the body. Bar content goes in `barContent`.**
 *
 * This used to take `AppBarProps` whole, so a caller who passed a `BarCard` or
 * a segmented control as `children` — which `AppBarProps.children` invites, it
 * is documented as "anything else inside the bar" — had it rendered in the
 * scroller instead, on `canvas`. Glass over white is white: the vehicle-class
 * "now you ride" card and two of the three Jobs lanes were **invisible**, white
 * text at 1.06:1 against the paper behind it. Typecheck could not catch it
 * because that prop is optional, and nothing throws when a view is the same
 * colour as its background.
 *
 * `Omit<AppBarProps, "children">` is what makes it uncatchable no longer: the
 * ambiguous spelling no longer compiles, so the only way to put something in
 * the bar is to name the bar.
 *
 * `Screen` in the kit stays as it is for the map and the auth deck; this is
 * the frame for everything with a bar. The bar sits outside the scroller on
 * purpose — a gradient that scrolls away takes the screen's identity with it,
 * and the figures in the bar are the ones a rider glances at mid-shift.
 */
export function AppBarScreen({
  children,
  barContent,
  refreshing,
  onRefresh,
  contentStyle,
  ...bar
}: Omit<AppBarProps, "children"> & {
  /** The scrolling body, on `canvas`. */
  children: ReactNode;
  /** Inside the bar, on the gradient — a segmented control, a glass card. */
  barContent?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();

  /**
   * Room for the keyboard.
   *
   * This app draws edge-to-edge, so Android hands the keyboard over as an
   * inset rather than resizing the window: without this, the field a rider is
   * typing in — and worse, the Save button under it — sits behind the IME with
   * no way to scroll to it. `payouts/account` is the screen that proves it,
   * with four fields and its primary button at the very foot of the scroll.
   * iOS has a built-in answer; Android does not.
   *
   * Listening is right here where a layout effect would not be: this is a
   * subscription to an event, not state set during render or on mount, so the
   * React Compiler's `set-state-in-effect` rule has nothing to object to. Same
   * reasoning, and the same shape, as `AuthSheet` in `auth/AuthChrome.tsx`.
   */
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const shown = Keyboard.addListener("keyboardDidShow", (e) =>
      setKeyboard(e.endCoordinates.height),
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: t.canvas }}>
      <AppBar {...bar}>{barContent}</AppBar>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[
          { padding: 16, paddingBottom: 32 + keyboard, gap: 12 },
          contentStyle,
        ]}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={Boolean(refreshing)}
              onRefresh={onRefresh}
              tintColor={t.brand.blue}
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
    </View>
  );
}
