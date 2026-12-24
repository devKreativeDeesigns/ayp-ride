/**
 * The job card — one shape for all three Jobs lanes.
 *
 * A rider reads this card ringing, on the open board and in their history, and
 * the three must be the *same* card: the eye should land on the fee, then the
 * route, then the action, whichever lane it is in. What changes between them is
 * the 4px edge down the left, the kind chip that matches it, and what sits in
 * the action row — never the layout.
 *
 * ## Why a border and not a shadow
 *
 * The boards give a list card `1px #E8EAEE` and reserve the card shadow for
 * things that float — a sheet, the primary button, a chip over the map. Twenty
 * shadowed cards in a scrolling list is a different elevation language from the
 * design's, and it reads as mush at arm's length. `kit`'s `Card` carries the
 * shadow, which is why this is its own surface rather than a `Card` with a
 * stripe bolted on.
 *
 * ## The two React Compiler rules this file is shaped by
 *
 * `reactCompiler: true` rejects reading a ref during render and rejects writing
 * a property on anything a hook returned. So, exactly as `SwipeAction.tsx` does:
 * there are **no refs here**, and every mutable thing lives behind a method on
 * an object a `useState` initializer created once. Render only ever reads the
 * `Animated.Value` itself, which is legal, and calls methods.
 *
 * ## Motion
 *
 * Two animations, both tied to real state:
 *
 * - **Entrance.** Cards fade and rise 14px, staggered 45ms by position and
 *   capped at six, so switching lane *looks* like a new list arriving rather
 *   than the old one being overwritten.
 * - **The ringing pulse.** Only a Live card pulses, and only because it is
 *   actually ringing. Nothing on the board or in the history breathes — a
 *   pulse that pulses when nothing is happening is decoration pretending to be
 *   information.
 *
 * Both ask `AccessibilityInfo.isReduceMotionEnabled()` and jump to the finished
 * position when it is on.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Pressable,
  Text,
  View,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { MetaLabel, Pill, Row, type Tone } from "@/components/kit";
import { useTheme } from "@/theme";

/** Fade-and-rise, driven by methods so the compiler allows it. */
function createEntrance() {
  const progress = new Animated.Value(0);
  return {
    progress,
    play: (delayMs: number) => {
      const animation = Animated.timing(progress, {
        toValue: 1,
        duration: 220,
        delay: delayMs,
        useNativeDriver: true,
      });
      animation.start();
      void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
        if (!reduced) return;
        animation.stop();
        progress.setValue(1);
      });
      return () => animation.stop();
    },
  };
}

/** The ringing breath on the accent edge. Started only while a job is live. */
function createPulse() {
  const level = new Animated.Value(1);
  return {
    level,
    run: () => {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(level, { toValue: 0.4, duration: 850, useNativeDriver: true }),
          Animated.timing(level, { toValue: 1, duration: 850, useNativeDriver: true }),
        ]),
      );
      loop.start();
      void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
        if (!reduced) return;
        loop.stop();
        level.setValue(1);
      });
      return () => {
        loop.stop();
        level.setValue(1);
      };
    },
  };
}

/**
 * The card surface, the coloured edge and the entrance.
 *
 * `accent` is the one colour that varies: platform-pool magenta on a pool job,
 * brand blue on a board job, `ok` on a delivered one. It is never the only
 * thing carrying that distinction — the chip above it says the same word.
 */
export function JobCardShell({
  accent,
  index = 0,
  live = false,
  onPress,
  accessibilityLabel,
  children,
}: {
  accent: string;
  index?: number;
  /** True only while the job is genuinely ringing: starts the edge pulse. */
  live?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  children: ReactNode;
}) {
  const t = useTheme();
  const [entrance] = useState(createEntrance);
  const [pulse] = useState(createPulse);

  useEffect(() => entrance.play(Math.min(index, 6) * 45), [entrance, index]);
  useEffect(() => (live ? pulse.run() : undefined), [live, pulse]);

  return (
    <Animated.View
      style={{
        opacity: entrance.progress,
        transform: [
          {
            translateY: entrance.progress.interpolate({
              inputRange: [0, 1],
              outputRange: [14, 0],
            }),
          },
        ],
      }}
    >
      <Pressable
        accessibilityRole={onPress ? "button" : undefined}
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        disabled={!onPress}
        style={({ pressed }) => ({
          backgroundColor: t.surface,
          borderRadius: t.radius.cardXl,
          borderWidth: 1,
          borderColor: pressed ? accent : t.borderSoft,
          overflow: "hidden",
          transform: [{ scale: pressed ? 0.992 : 1 }],
        })}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: 4,
            backgroundColor: accent,
            opacity: pulse.level,
          }}
        />
        <View style={{ paddingLeft: 18, paddingRight: 14, paddingVertical: 13, gap: 12 }}>
          {children}
        </View>
      </Pressable>
    </Animated.View>
  );
}

/**
 * The top row: what kind of job this is, one line of meta, and the fee.
 *
 * The fee is the heaviest thing on the card by design — it is the question a
 * rider is actually asking — and it is tabular so a column of cards does not
 * dance as the list refreshes. `netGhs` is a served string; this card never
 * does arithmetic on money.
 */
export function JobCardHead({
  chipLabel,
  tone,
  meta,
  badges,
  netGhs,
  caption = "NET GH₵",
}: {
  chipLabel: string;
  tone: Tone;
  meta: string;
  badges?: ReactNode;
  netGhs: string;
  caption?: string;
}) {
  const t = useTheme();
  return (
    <Row gap={10} style={{ alignItems: "flex-start", justifyContent: "space-between" }}>
      <View style={{ flex: 1, gap: 7 }}>
        <Row gap={5} style={{ flexWrap: "wrap" }}>
          <Pill label={chipLabel} tone={tone} />
          {badges}
        </Row>
        {meta ? (
          <Text
            numberOfLines={1}
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: t.fontSize.small,
              color: t.muted,
            }}
          >
            {meta}
          </Text>
        ) : null}
      </View>

      <View style={{ alignItems: "flex-end" }}>
        <MetaLabel>{caption}</MetaLabel>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: t.fontSize.display,
            letterSpacing: -0.6,
            color: t.ink,
            fontVariant: ["tabular-nums"],
          }}
        >
          {netGhs}
        </Text>
      </View>
    </Row>
  );
}

function Ring({ colour }: { colour: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        width: 12,
        height: 12,
        borderRadius: 6,
        borderWidth: 3,
        borderColor: colour,
        backgroundColor: t.surface,
      }}
    />
  );
}

/**
 * Pickup over drop-off, joined by a dashed rail.
 *
 * Dashes rather than a solid line: the rail is the *gap* between two places,
 * and a solid line reads as a drawn route, which this app deliberately does not
 * claim to know (`RiderMap` draws no polyline for the same reason).
 */
export function JobRoute({
  pickupName,
  pickupMeta,
  dropName,
  dropMeta,
}: {
  pickupName: string;
  pickupMeta: string;
  dropName: string;
  dropMeta: string;
}) {
  const t = useTheme();
  const name = {
    fontFamily: t.fontFamily.montserrat,
    fontSize: t.fontSize.bodyLg,
    color: t.ink,
  } as const;
  const meta = {
    fontFamily: t.fontFamily.montserrat,
    fontSize: t.fontSize.small,
    color: t.muted,
  } as const;

  return (
    <View>
      <Row gap={11} style={{ alignItems: "flex-start" }}>
        <View style={{ width: 12, alignItems: "center", paddingTop: 3, gap: 4 }}>
          <Ring colour={t.brand.cyan} />
          {[0, 1, 2, 3].map((dash) => (
            <View
              key={dash}
              style={{ width: 2, height: 4, borderRadius: 1, backgroundColor: t.border }}
            />
          ))}
        </View>
        <View style={{ flex: 1, gap: 2, paddingBottom: 9 }}>
          <Text numberOfLines={1} style={name}>
            {pickupName}
          </Text>
          {pickupMeta ? (
            <Text numberOfLines={1} style={meta}>
              {pickupMeta}
            </Text>
          ) : null}
        </View>
      </Row>

      <Row gap={11} style={{ alignItems: "flex-start" }}>
        <View style={{ width: 12, alignItems: "center", paddingTop: 3 }}>
          {/*
            Navy, **not** `brand.pool`. This ring was magenta on every card,
            branch jobs included, while 300px up the same card's accent uses
            `brand.pool` to mean "this is a platform-pool job". One colour
            meaning two things on one card teaches a rider it means neither.
            Navy is the far end of the brand ramp and is semantic nowhere.
          */}
          <Ring colour={t.brand.blueDeeper} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={name}>
            {dropName}
          </Text>
          {dropMeta ? (
            <Text numberOfLines={2} style={meta}>
              {dropMeta}
            </Text>
          ) : null}
        </View>
      </Row>
    </View>
  );
}

/** The action row, separated from the body by the card's one hairline. */
export function JobActions({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ height: 1, backgroundColor: t.divider }} />
      <Row gap={9}>{children}</Row>
    </View>
  );
}

/** The quiet half of a pair: decline, dismiss, anything reversible. */
export function JobGhostButton({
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
      accessibilityState={{ disabled: Boolean(disabled) }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 46,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: t.radius.card,
        borderWidth: 1,
        borderColor: t.border,
        backgroundColor: pressed ? t.surfaceSunken : "transparent",
        opacity: disabled ? 0.5 : 1,
      })}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserrat,
          fontSize: t.fontSize.bodyLg,
          color: t.muted,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * The committing half: accept, take, claim.
 *
 * **The gradient runs dark end first**, the same decision as `brand.appBar` and
 * for the same reason. Bright pool magenta (`#DE55FA`) carries white text at
 * 3.1:1, under the 4.5:1 floor, so the bright stop is held back to the last
 * 40% — a glow in the bottom-right corner, with no glyph over it. Reverse the
 * stops and the label on every pool job quietly fails contrast.
 */
export function JobFilledButton({
  label,
  onPress,
  tone = "brand",
  busy = false,
  disabled = false,
  grow = 1,
}: {
  label: string;
  onPress: () => void;
  tone?: "brand" | "pool";
  busy?: boolean;
  disabled?: boolean;
  /** Flex weight, so Accept can outweigh Decline beside it. */
  grow?: number;
}) {
  const t = useTheme();
  // `useId()` returns a string with colons, which is not a legal SVG id.
  const gradientId = `jobFill${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const stops =
    tone === "pool"
      ? ([t.brand.poolInk, t.brand.poolInk, t.brand.pool] as const)
      : ([t.brand.blueDeeper, t.brand.blue, t.brand.blue] as const);
  const off = busy || disabled;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => ({
        flex: grow,
        minHeight: 46,
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "row",
        gap: 8,
        borderRadius: t.radius.card,
        overflow: "hidden",
        opacity: off ? 0.55 : pressed ? 0.9 : 1,
      })}
    >
      <View
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        pointerEvents="none"
      >
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={stops[0]} />
              <Stop offset="0.6" stopColor={stops[1]} />
              <Stop offset="1" stopColor={stops[2]} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradientId})`} />
        </Svg>
      </View>
      {busy ? <ActivityIndicator size="small" color={t.brand.onBrand} /> : null}
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: t.fontSize.bodyLg,
          letterSpacing: 0.2,
          color: t.brand.onBrand,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * A routine outcome that is not a failure — "another rider took that one".
 *
 * Deliberately not `ErrorCard`: losing a race is the system working, and a
 * rider who loses three in a row under a red "That did not work" heading
 * concludes the app is broken.
 */
export function JobNotice({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  const t = useTheme();
  const [entrance] = useState(createEntrance);
  useEffect(() => entrance.play(0), [entrance]);

  return (
    <Animated.View
      style={{
        opacity: entrance.progress,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        padding: 13,
        borderRadius: t.radius.cardXl,
        backgroundColor: t.category.deliveryTint,
      }}
    >
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: t.category.delivery,
        }}
      />
      <Text
        style={{
          flex: 1,
          fontFamily: t.fontFamily.montserrat,
          fontSize: t.fontSize.body,
          lineHeight: 18,
          // `blueInk`, not `category.delivery`: this sits on `deliveryTint`,
          // where the brighter blue measures 3.23:1. The 4px rule beside it
          // keeps the category's own colour — a rule is not text.
          color: t.mode === "dark" ? t.brand.blueSoftDark : t.brand.blueInk,
        }}
      >
        {message}
      </Text>
      {onDismiss ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" onPress={onDismiss} hitSlop={10}>
          <MetaLabel color={t.category.delivery}>CLOSE</MetaLabel>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

/**
 * Fades and rises its children on mount.
 *
 * Used for the delivered card's expansion: the working arrives from under the
 * row it belongs to, so it is obvious where it came from. Closing is immediate
 * — an exit is faster than its entrance, and here that is instant.
 */
export function JobReveal({ children }: { children: ReactNode }) {
  const [entrance] = useState(createEntrance);
  useEffect(() => entrance.play(0), [entrance]);

  return (
    <Animated.View
      style={{
        opacity: entrance.progress,
        transform: [
          {
            translateY: entrance.progress.interpolate({
              inputRange: [0, 1],
              outputRange: [-6, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

/**
 * The shape of the card that is coming, breathing while it loads.
 *
 * A spinner on an empty page tells a rider nothing about what is about to
 * appear; this tells them a list of jobs is.
 */
export function JobCardSkeleton({ index = 0 }: { index?: number }) {
  const t = useTheme();
  const [pulse] = useState(createPulse);
  useEffect(() => pulse.run(), [pulse]);

  const block = (width: number | `${number}%`, height: number) => (
    <View
      style={{
        width,
        height,
        borderRadius: t.radius.sm,
        backgroundColor: t.surfaceSunken,
      }}
    />
  );

  return (
    <Animated.View
      style={{
        opacity: pulse.level,
        backgroundColor: t.surface,
        borderRadius: t.radius.cardXl,
        borderWidth: 1,
        borderColor: t.borderSoft,
        overflow: "hidden",
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 4, backgroundColor: t.surfaceSunken }} />
      <View style={{ paddingLeft: 18, paddingRight: 14, paddingVertical: 13, gap: 12 }}>
        <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <View style={{ gap: 7 }}>
            {block(72, 18)}
            {block(index % 2 ? 140 : 112, 11)}
          </View>
          {block(86, 30)}
        </Row>
        <View style={{ gap: 9 }}>
          {block("70%", 13)}
          {block("55%", 13)}
        </View>
      </View>
    </Animated.View>
  );
}
