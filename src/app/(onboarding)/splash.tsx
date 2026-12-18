/**
 * Boards 01–03 · Splash 1 (blue) · Splash 2 (capsule) · Splash 3 (hub tile).
 *
 * These are **interactive demos**, not posters with motion on top. Each board
 * wires its wheel to a handler and keeps a counter, and everything else on the
 * screen is derived from it — the first pass animated things on a timer and
 * dropped the interaction entirely, which is why the hint pill was empty and
 * tapping the wheel did nothing.
 *
 * The three state machines, straight from the boards' logic blocks:
 *
 *  01 `revs`  — spin 6.5s → 2.8s → 1.4s → 0.7s; hint "Tap the wheel" →
 *               "Rolling" → "Picking up speed" → "Full throttle"; four meter
 *               bars at 10/14/18/22px fill up to the current step, and only
 *               once the rider has actually tapped.
 *  02 `leg`   — spin 7s until the first tap, 2.2s after; the delivery walks
 *               "At the counter" → "Order picked up" → "On the way" →
 *               "Handed over", cycling, each with its own dot colour and hint.
 *  03 `drops` — spin 7.5s until the first tap, 1.9s after; each tap adds the
 *               next fare from 14.50 / 11.20 / 17.80 / 9.60 / 21.40 and drops
 *               a coin. The tally starts at **GH₵ 0.00 and 0 drops**, which is
 *               the point: the rider builds the number themselves.
 *
 * Reduced motion stops the spin, the halos and the road, and leaves the taps
 * working — the demo is the content, so it is never taken away.
 */
import { useEffect, useState } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Text as SvgText } from "react-native-svg";
import { MovingRoad, SplashWheel } from "@/components/brand/SplashWheel";
import {
  BlueBackdrop,
  GridBackdrop,
  HubBackdrop,
  SplashFrame,
} from "@/components/brand/SplashChrome";
import { useTheme } from "@/theme";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (live) setReduced(value);
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

/** The glass pill under the wordmark: a line of text, then the meter. */
function HintPill({ text, bars }: { text: string; bars: { height: number; on: boolean }[] }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 16,
        backgroundColor: "rgba(255,255,255,0.16)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.3)",
      }}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserrat,
          fontSize: 12,
          letterSpacing: 0.4,
          color: "#FFFFFF",
        }}
      >
        {text}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 3 }}>
        {bars.map((bar, index) => (
          <View
            key={index}
            style={{
              width: 5,
              height: bar.height,
              borderRadius: 3,
              backgroundColor: bar.on ? "#FFFFFF" : "rgba(255,255,255,0.35)",
            }}
          />
        ))}
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- 01 */

const REV_SECONDS = [6.5, 2.8, 1.4, 0.7];
const REV_LABELS = ["Tap the wheel", "Rolling", "Picking up speed", "Full throttle"];
const REV_BAR_HEIGHTS = [10, 14, 18, 22];

function SplashOne({ reduced }: { reduced: boolean }) {
  const t = useTheme();
  const [revs, setRevs] = useState(0);
  const step = Math.min(revs, 3);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 26 }}>
      <SplashWheel
        spinSeconds={REV_SECONDS[step]}
        onPress={() => setRevs(revs + 1)}
        burstKey={revs}
        label="Spin the wheel"
        reduced={reduced}
      />

      <View style={{ alignItems: "center" }}>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: 46,
            letterSpacing: -1.6,
            lineHeight: 50,
            color: "#FFFFFF",
          }}
        >
          AYP RIDE
        </Text>
        <Text
          style={{
            marginTop: 10,
            fontFamily: t.fontFamily.montserratSemiBold,
            fontSize: 14,
            letterSpacing: 3.4,
            color: "#BFE0FF",
          }}
        >
          MEDICINE, MOVING
        </Text>
      </View>

      <HintPill
        text={REV_LABELS[step]}
        bars={REV_BAR_HEIGHTS.map((height, index) => ({
          height,
          on: index <= step && revs > 0,
        }))}
      />
    </View>
  );
}

/* ---------------------------------------------------------------- 02 */

const LEGS = [
  { label: "At the counter", hint: "tap the wheel", dot: "#FFE08A" },
  { label: "Order picked up", hint: "RID-2026-00042", dot: "#8FE0FF" },
  { label: "On the way", hint: "4.2 km · 12 min", dot: "#FFFFFF" },
  { label: "Handed over", hint: "code confirmed", dot: "#B8FFD9" },
];

const ARC_R = 118;
const ARC_LEN = 2 * Math.PI * ARC_R;

function SplashTwo({ reduced }: { reduced: boolean }) {
  const t = useTheme();
  const [leg, setLeg] = useState(0);
  const step = LEGS[leg % LEGS.length];
  const draw = useSharedValue(reduced ? 1 : 0);

  // The arc redraws on each leg: `ayp-draw` runs once, `both`, per tap.
  useEffect(() => {
    if (reduced) {
      draw.value = 1;
      return;
    }
    draw.value = 0;
    draw.value = withTiming(1, {
      duration: 1600 + leg * 10,
      easing: Easing.inOut(Easing.ease),
    });
    return () => cancelAnimation(draw);
  }, [leg, reduced, draw]);

  const arc = useAnimatedProps(() => ({
    strokeDashoffset: ARC_LEN - ARC_LEN * 0.75 * draw.value,
  }));
  const dot = useAnimatedStyle(() => {
    const angle = Math.PI * (0.75 + draw.value * 1.5);
    return {
      opacity: draw.value === 0 ? 0 : 1,
      transform: [
        { translateX: Math.cos(angle) * ARC_R },
        { translateY: Math.sin(angle) * ARC_R },
      ],
    };
  });

  return (
    <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 24, gap: 22 }}>
      <View style={{ height: 300, alignItems: "center", justifyContent: "center" }}>
        <Svg width={300} height={300} style={{ position: "absolute" }} pointerEvents="none">
          <AnimatedCircle
            cx={150}
            cy={150}
            r={ARC_R}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeDasharray={ARC_LEN}
            transform="rotate(135 150 150)"
            animatedProps={arc}
          />
          <Circle
            cx={150}
            cy={150}
            r={ARC_R - 16}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={1.5}
            strokeDasharray="4 7"
            opacity={0.45}
          />
        </Svg>
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              width: 14,
              height: 14,
              borderRadius: 7,
              backgroundColor: "#FFFFFF",
            },
            dot,
          ]}
        />
        <SplashWheel
          size={212}
          spinSeconds={leg === 0 ? 7 : 2.2}
          onPress={() => setLeg(leg + 1)}
          burstKey={leg}
          label={`Advance the delivery: ${step.label}`}
          reduced={reduced}
        />
      </View>

      <View style={{ gap: 12, alignItems: "center" }}>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: 36,
            lineHeight: 42,
            letterSpacing: -1,
            textAlign: "center",
            color: "#FFFFFF",
          }}
        >
          Every order{"\n"}gets a rider
        </Text>
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: 13.5,
            lineHeight: 21,
            textAlign: "center",
            color: "rgba(255,255,255,0.8)",
          }}
        >
          Pharmacies hand the bag over, you carry it the last mile, the customer watches you
          move.
        </Text>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 9,
            paddingHorizontal: 15,
            paddingVertical: 11,
            borderRadius: 17,
            backgroundColor: "rgba(255,255,255,0.2)",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.28)",
          }}
        >
          <View
            style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: step.dot }}
          />
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: 13,
              color: "#FFFFFF",
            }}
          >
            {step.label}
          </Text>
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: 12,
              color: "rgba(255,255,255,0.8)",
            }}
          >
            {step.hint}
          </Text>
        </View>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- 03 */

const FARES = [14.5, 11.2, 17.8, 9.6, 21.4];

function SplashThree({ reduced }: { reduced: boolean }) {
  const t = useTheme();
  const [drops, setDrops] = useState(0);
  const coin = useSharedValue(0);
  const count = useSharedValue(1);

  let total = 0;
  for (let index = 0; index < drops; index += 1) total += FARES[index % FARES.length];

  useEffect(() => {
    if (!drops || reduced) return;
    coin.value = 0;
    coin.value = withSequence(
      withTiming(1, { duration: 700 + (drops % 4) * 20, easing: Easing.out(Easing.ease) }),
      withTiming(0, { duration: 420 }),
    );
    count.value = 0;
    count.value = withTiming(1, { duration: 450 + (drops % 4) * 20 });
  }, [drops, reduced, coin, count]);

  const coinStyle = useAnimatedStyle(() => ({
    opacity: coin.value === 0 ? 0 : Math.min(1, coin.value / 0.7),
    transform: [{ translateY: -26 + coin.value * 26 }, { scale: 0.7 + coin.value * 0.3 }],
  }));
  const countStyle = useAnimatedStyle(() => ({
    opacity: count.value,
    transform: [{ translateY: 14 * (1 - count.value) }, { scale: 0.9 + count.value * 0.1 }],
  }));

  return (
    <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 24, gap: 20 }}>
      <View style={{ height: 250, alignItems: "center", justifyContent: "center" }}>
        <SplashWheel
          size={212}
          spinSeconds={drops === 0 ? 7.5 : 1.9}
          onPress={() => setDrops(drops + 1)}
          burstKey={drops}
          label="Add a delivery"
          reduced={reduced}
        />
        <Animated.View
          pointerEvents="none"
          style={[{ position: "absolute", top: 6, right: 42 }, coinStyle]}
        >
          <Svg width={72} height={72} viewBox="0 0 72 72">
            <Circle cx="36" cy="36" r="29" fill="#FFD166" />
            <SvgText
              x="36"
              y="48"
              textAnchor="middle"
              fontSize="29"
              fontWeight="800"
              fill="#4A2E00"
            >
              ¢
            </SvgText>
          </Svg>
        </Animated.View>
      </View>

      <View style={{ gap: 12, alignItems: "center" }}>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: 36,
            lineHeight: 42,
            letterSpacing: -1,
            textAlign: "center",
            color: "#FFFFFF",
          }}
        >
          Paid for{"\n"}every drop
        </Text>
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: 13.5,
            lineHeight: 21,
            textAlign: "center",
            color: "rgba(255,255,255,0.8)",
          }}
        >
          Fee and tip shown before you accept. Cash out to mobile money or your bank whenever
          you like.
        </Text>

        <Animated.View
          style={[
            {
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "rgba(255,255,255,0.18)",
              borderRadius: 20,
              paddingHorizontal: 17,
              paddingVertical: 13,
              gap: 14,
              marginTop: 2,
            },
            countStyle,
          ]}
        >
          <View>
            <Text style={tileLabel(t)}>TODAY&apos;S NET</Text>
            <Text style={tileValue(t)}>GH₵ {total.toFixed(2)}</Text>
          </View>
          <View style={{ width: 1, height: 34, backgroundColor: "rgba(255,255,255,0.35)" }} />
          <View>
            <Text style={tileLabel(t)}>DROPS</Text>
            <Text style={tileValue(t)}>{drops}</Text>
          </View>
        </Animated.View>

        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: 12,
            color: "rgba(255,255,255,0.8)",
          }}
        >
          {drops === 0
            ? "Tap the wheel to add a delivery"
            : drops >= 5
              ? "That is a decent shift"
              : "Keep tapping"}
        </Text>
      </View>
    </View>
  );
}

const tileLabel = (t: ReturnType<typeof useTheme>) => ({
  fontFamily: t.fontFamily.montserrat,
  fontSize: 10,
  letterSpacing: 1.2,
  color: "#E9F4FF",
});
const tileValue = (t: ReturnType<typeof useTheme>) => ({
  fontFamily: t.fontFamily.montserratExtraBold,
  fontSize: 25,
  letterSpacing: -0.6,
  color: "#FFFFFF",
});

/* ---------------------------------------------------------------- route */

export default function SplashIntro() {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [step, setStep] = useState(1);

  const skip = () => router.replace("/(onboarding)/welcome");
  const next = () => (step === 3 ? skip() : setStep(step + 1));
  // Swiping back from 01 does nothing rather than popping the stack: there is
  // nothing behind the splash, and a rider who overshoots should not be
  // thrown out of the app.
  const previous = () => (step > 1 ? setStep(step - 1) : undefined);
  const goTo = (target: number) => setStep(target);

  const nav = { onNext: next, onPrevious: previous, onStep: goTo };

  if (step === 2) {
    return (
      <SplashFrame
        step={2}
        onSkip={skip}
        onAction={next}
        action="Next"
        backdrop={<GridBackdrop />}
        {...nav}
      >
        <SplashTwo reduced={reduced} />
      </SplashFrame>
    );
  }
  if (step === 3) {
    return (
      <SplashFrame
        step={3}
        onSkip={skip}
        onAction={next}
        action="Show me how it works"
        actionTone="solid"
        backdrop={<HubBackdrop />}
        {...nav}
      >
        <SplashThree reduced={reduced} />
      </SplashFrame>
    );
  }
  return (
    <SplashFrame
      step={1}
      onSkip={skip}
      onAction={next}
      action="Tap to keep moving"
      backdrop={
        <>
          <BlueBackdrop />
          <MovingRoad reduced={reduced} />
        </>
      }
      {...nav}
    >
      <SplashOne reduced={reduced} />
    </SplashFrame>
  );
}
