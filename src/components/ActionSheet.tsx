/**
 * The app's own bottom sheet, in place of `Alert.alert`.
 *
 * Every question the document flow asks a rider used to be a system alert:
 * a grey box with three left-aligned green words in the platform's font, in
 * the platform's order, with no mark, no colour and no sense of which answer
 * the screen expects. Three of them in a row — pick a source, then a
 * permission, then a failure — and the flow stops looking like AYP RIDE at
 * the exact moment a rider is being asked to hand over their Ghana Card.
 *
 * So the question is drawn here, in the auth sheet's idiom: the same white
 * sheet, the same 28px top radius, the same brand blue on the option the
 * screen expects. It is also **interactive** in a way an alert cannot be —
 * each option is a target the size of a thumb, with its own icon and a line
 * saying what it does, and the backdrop dismisses.
 *
 * ### Why the animation is held in state, not a ref
 *
 * The React Compiler rejects reading a ref during render, and an
 * `Animated.Value` has to be read during render to be handed to a style.
 * `useState(() => new Animated.Value(0))` gives the same once-per-mount
 * value through a channel the compiler is happy to read. Starting the
 * animation inside an effect is fine: it sets no state.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, Modal, Pressable, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme";

/* ------------------------------------------------------------------ icons */

export function CameraIcon({ size = 22, colour }: { size?: number; colour?: string }) {
  const t = useTheme();
  const c = colour ?? t.brand.blue;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 9.6A2.1 2.1 0 0 1 5.1 7.5h2.3l1.1-1.9A1.5 1.5 0 0 1 9.8 4.9h4.4a1.5 1.5 0 0 1 1.3.7l1.1 1.9h2.3A2.1 2.1 0 0 1 21 9.6v7.4a2.1 2.1 0 0 1-2.1 2.1H5.1A2.1 2.1 0 0 1 3 17V9.6Z"
        stroke={c}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={13.1} r={3.4} stroke={c} strokeWidth={1.7} />
    </Svg>
  );
}

export function GalleryIcon({ size = 22, colour }: { size?: number; colour?: string }) {
  const t = useTheme();
  const c = colour ?? t.brand.cyan;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 6.6A1.6 1.6 0 0 1 5.6 5h12.8A1.6 1.6 0 0 1 20 6.6v10.8a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 17.4V6.6Z"
        stroke={c}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <Circle cx={9} cy={9.8} r={1.5} stroke={c} strokeWidth={1.6} />
      <Path
        d="M4.4 16.6 8.6 12.6a1.4 1.4 0 0 1 1.95 0l2.45 2.35 1.6-1.5a1.4 1.4 0 0 1 1.95 0L19.6 16.2"
        stroke={c}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ChevronRight({ colour }: { colour: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9.5 5.5 16 12l-6.5 6.5"
        stroke={colour}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/* ----------------------------------------------------------------- shell */

/**
 * The sheet itself: backdrop, slide-up, safe-area foot.
 *
 * `onClose` is called **after** the exit animation, so the caller's state
 * change and the movement are not fighting each other.
 */
export function SheetShell({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: (close: (then?: () => void) => void) => ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [visible, anim]);

  const close = useCallback(
    (then?: () => void) => {
      Animated.timing(anim, {
        toValue: 0,
        duration: 150,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        onClose();
        then?.();
      });
    },
    [anim, onClose],
  );

  if (!visible) return null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={() => close()}>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Animated.View
          style={{
            ...StyleSheetAbsolute,
            backgroundColor: "#060C1C",
            opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55] }),
          }}
        >
          {/* The backdrop is the second way out, and the one a thumb finds
              first. An alert has no equivalent. */}
          <Pressable
            accessibilityLabel="Close"
            onPress={() => close()}
            style={{ flex: 1 }}
          />
        </Animated.View>

        <Animated.View
          style={{
            transform: [
              {
                translateY: anim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [360, 0],
                }),
              },
            ],
            backgroundColor: t.surface,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            paddingHorizontal: 18,
            paddingTop: 10,
            paddingBottom: Math.max(insets.bottom, 14) + 6,
            gap: 12,
            ...t.shadow.sheet,
          }}
        >
          {/* The grab handle says "this came up from the bottom and can go
              back down", before any word is read. */}
          <View
            style={{
              alignSelf: "center",
              width: 42,
              height: 5,
              borderRadius: 3,
              backgroundColor: t.borderSoft,
              marginBottom: 2,
            }}
          />
          {children(close)}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Spread rather than `StyleSheet.absoluteFillObject`, to keep the import list short. */
const StyleSheetAbsolute = {
  position: "absolute" as const,
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
};

/* ----------------------------------------------------------------- parts */

export function SheetTitle({ title, note }: { title: string; note?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 4, paddingHorizontal: 2 }}>
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: 17,
          lineHeight: 23,
          color: t.ink,
        }}
      >
        {title}
      </Text>
      {note ? (
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: 12,
            lineHeight: 18,
            color: t.muted,
          }}
        >
          {note}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * One choice: an icon tile, a label, a line saying what it does.
 *
 * `tone` tints the tile and, when pressed, the whole row — the sheet's way of
 * saying which answer the screen expects without greying out the other.
 */
export function SheetOption({
  icon,
  label,
  note,
  tint,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  note?: string;
  /** The icon tile's colour. Defaults to brand blue. */
  tint?: string;
  onPress: () => void;
}) {
  const t = useTheme();
  const colour = tint ?? t.brand.blue;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 13,
        paddingHorizontal: 13,
        paddingVertical: 12,
        borderRadius: t.radius.panel,
        borderWidth: 1.5,
        borderColor: pressed ? colour : t.borderSoft,
        backgroundColor: pressed ? `${colour}14` : t.surface,
      })}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 14,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: `${colour}1A`,
        }}
      >
        {icon}
      </View>

      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: 13.5,
            color: t.ink,
          }}
        >
          {label}
        </Text>
        {note ? (
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: 11,
              lineHeight: 15,
              color: t.muted,
            }}
          >
            {note}
          </Text>
        ) : null}
      </View>

      <ChevronRight colour={t.faint} />
    </Pressable>
  );
}

/** The way out, drawn as a target rather than a word in a corner. */
export function SheetDismiss({ label = "Cancel", onPress }: { label?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        height: 48,
        borderRadius: t.radius.panel,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? t.border : t.surfaceSunken,
      })}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: 13,
          color: t.muted,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** The brand-filled button, for a sheet whose only answer is "understood". */
export function SheetPrimary({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        height: 50,
        borderRadius: t.radius.panel,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? t.brand.blueMid : t.brand.blue,
      })}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: 13.5,
          color: t.brand.onBrand,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * A banner at the head of a notice sheet, in the signal colour of what
 * happened. A rider reading "Upload failed" wants to know it is a problem
 * before they have read the sentence.
 */
export function SheetBadge({ label, tone }: { label: string; tone: "warn" | "bad" | "ok" | "info" }) {
  const t = useTheme();
  // `info` is brand blue: the signal palette counted off the boards has no
  // info pair, and inventing one here is how a sixth colour gets into a
  // design that was measured to have five.
  const fg =
    tone === "warn" ? t.warn : tone === "bad" ? t.bad : tone === "ok" ? t.ok : t.brand.blue;
  const bg =
    tone === "warn"
      ? t.warnTint
      : tone === "bad"
        ? t.badTint
        : tone === "ok"
          ? t.okTint
          : `${t.brand.blue}1A`;

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: t.radius.pill,
        backgroundColor: bg,
      }}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: 10,
          letterSpacing: 0.4,
          color: fg,
        }}
      >
        {label.toUpperCase()}
      </Text>
    </View>
  );
}
