/**
 * The tappable wheel on boards 01–03.
 *
 * Three things the first attempt got wrong, all visible on a device:
 *
 *  1. **The whole badge was rotated.** On the boards only the tread ring turns
 *     (`<g style="animation: {{spin}}">` wraps the dashed circle and nothing
 *     else). The capsule and the speed streaks stay upright — a rotating
 *     capsule reads as a logo glitch, not as a wheel.
 *  2. **It was not a button.** Each board wraps the wheel in
 *     `<button onClick="{{rev}}">`: tapping it is the whole interaction. The
 *     spin speeds up, a ring bursts outward, and the screen's own state moves
 *     on. Without that the screens are posters.
 *  3. **The halos were missing.** Two 118px rings pulse out of the wheel on a
 *     3.1s cycle, the second offset by 1.05s, which is what gives the mark its
 *     idle "running" feel before anybody touches it.
 *
 * The mark itself comes from `AypRideMark`, which is the **one** AYP RIDE
 * geometry — ring centred 72,65, navy hub, three full streaks. Board 01 draws
 * its own slightly different trace (ring at 65,65, a translucent hub, the
 * middle streak running off the left edge and clipped), and on a device that
 * made the splash wheel look like a different logo from the one on the
 * onboarding header and the sign-in screen. One mark wins; the splash keeps
 * the board's soft disc behind it and its rotation, which are the splash's
 * own, not the mark's.
 */
import { useEffect } from "react";
import { Pressable } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, G, Path } from "react-native-svg";
import {
  MARK_VIEWBOX,
  RING_BOX,
  RING_VIEWBOX,
  TreadRing,
  WheelHub,
} from "@/components/brand/AypRideMark";

const AnimatedPath = Animated.createAnimatedComponent(Path);

export function SplashWheel({
  /** Seconds for one full turn — the board speeds this up on every tap. */
  spinSeconds,
  onPress,
  /** Changes on every tap; a new value fires the burst ring once. */
  burstKey = 0,
  label,
  reduced = false,
  size = 236,
}: {
  spinSeconds: number;
  onPress: () => void;
  burstKey?: number;
  label: string;
  reduced?: boolean;
  size?: number;
}) {
  // Declared before the animated style that reads them: a worklet closing
  // over a `const` declared further down is a use-before-declare the compiler
  // rejects, because the earlier read could not see a later change.
  const wheel = Math.round(size * 0.83);
  const ringBox = wheel * (RING_BOX.size / 130);
  const ringOffset = RING_BOX.offsetX * (wheel / 130);

  const turn = useSharedValue(0);
  const halo1 = useSharedValue(0);
  const halo2 = useSharedValue(0);
  const burst = useSharedValue(0);

  // Restarted whenever the tempo changes, which is what a tap does.
  useEffect(() => {
    cancelAnimation(turn);
    if (reduced) {
      turn.value = 0;
      return;
    }
    turn.value = 0;
    turn.value = withRepeat(
      withTiming(1, { duration: spinSeconds * 1000, easing: Easing.linear }),
      -1,
      false,
    );
  }, [spinSeconds, reduced, turn]);

  useEffect(() => {
    if (reduced) {
      halo1.value = 0;
      halo2.value = 0;
      return;
    }
    halo1.value = withRepeat(withTiming(1, { duration: 3100, easing: Easing.out(Easing.ease) }), -1, false);
    halo2.value = withDelay(
      1050,
      withRepeat(withTiming(1, { duration: 3100, easing: Easing.out(Easing.ease) }), -1, false),
    );
    return () => {
      cancelAnimation(halo1);
      cancelAnimation(halo2);
    };
  }, [reduced, halo1, halo2]);

  // `burstKey` starts at 0 and only a tap raises it, so the ring never fires
  // on first paint.
  useEffect(() => {
    if (!burstKey || reduced) return;
    burst.value = 0;
    burst.value = withSequence(
      withTiming(1, { duration: 850, easing: Easing.out(Easing.ease) }),
      withTiming(0, { duration: 1 }),
    );
  }, [burstKey, reduced, burst]);

  // The tread spins in its own square (`RING_VIEWBOX`), which is centred on
  // the ring rather than on the 130 box: the ring sits 7 units right of centre
  // so the streaks have room, and rotating the whole box would swing the tread
  // around a point it is not centred on — a visible wobble. The square is then
  // nudged back into place with a translate.
  const ring = useAnimatedStyle(() => ({
    transform: [
      { translateX: ringOffset },
      { rotate: `${turn.value * 360}deg` },
    ],
  }));
  // Written out rather than built by a helper: a hook must not be called
  // from inside another function, even one called a fixed number of times.
  const halo1Style = useAnimatedStyle(() => ({
    opacity: (1 - halo1.value) * 0.5,
    transform: [{ scale: 0.68 + halo1.value * 0.87 }],
  }));
  const halo2Style = useAnimatedStyle(() => ({
    opacity: (1 - halo2.value) * 0.5,
    transform: [{ scale: 0.68 + halo2.value * 0.87 }],
  }));
  const burstStyle = useAnimatedStyle(() => ({
    opacity: burst.value === 0 ? 0 : (1 - burst.value) * 0.85,
    transform: [{ scale: 0.8 + burst.value * 1.1 }],
  }));

  const halo = size / 2;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: size,
            height: size,
            borderRadius: halo,
            borderWidth: 2,
            borderColor: "rgba(255,255,255,0.5)",
          },
          halo1Style,
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: size,
            height: size,
            borderRadius: halo,
            borderWidth: 2,
            borderColor: "rgba(255,255,255,0.4)",
          },
          halo2Style,
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: size,
            height: size,
            borderRadius: halo,
            borderWidth: 2.5,
            borderColor: "#FFFFFF",
          },
          burstStyle,
        ]}
      />

      {/* The soft disc behind the mark. */}
      <Svg width={wheel} height={wheel} viewBox={MARK_VIEWBOX} style={{ position: "absolute" }}>
        <Circle cx={72} cy={65} r={58} fill="rgba(255,255,255,0.1)" />
      </Svg>

      {/* The still middle, and over it the only rotating part — exactly as the
          board wraps it. Both come from `AypRideMark`, so the splash wheel,
          the onboarding header badge and the sign-in mark are one shape. */}
      <Svg width={wheel} height={wheel} viewBox={MARK_VIEWBOX} style={{ position: "absolute" }}>
        <WheelHub />
      </Svg>
      <Animated.View
        pointerEvents="none"
        style={[{ position: "absolute", width: ringBox, height: ringBox }, ring]}
      >
        <Svg width={ringBox} height={ringBox} viewBox={RING_VIEWBOX}>
          <TreadRing />
        </Svg>
      </Animated.View>
    </Pressable>
  );
}

/**
 * The two dashed roads on board 01, travelling on the board's own 9s cycle.
 *
 * The board draws **two** paths and animates their dash offset:
 *
 *   `@keyframes ayp-dash { to { stroke-dashoffset: -240 } }`, 9s linear,
 *   on `stroke-dasharray: 26 22`.
 *
 * The first implementation drew its own pair of roads here *and* left a second
 * static pair in `BlueBackdrop`, then slid this group sideways with a
 * `translateX`. On a phone that reads as a third and fourth road appearing and
 * sliding across the other two — not as movement **along** the road. The dash
 * offset is what makes the dashes walk the curve like a treadmill, so that is
 * what is animated, and `BlueBackdrop` no longer draws roads of its own.
 *
 * 240 is five whole 26+22 periods, so the loop restarts on an identical frame.
 */
export function MovingRoad({ reduced }: { reduced: boolean }) {
  const travel = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      travel.value = 0;
      return;
    }
    travel.value = 0;
    travel.value = withRepeat(
      withTiming(1, { duration: 9000, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(travel);
  }, [reduced, travel]);

  // Negative offset walks the dashes forward along the curve — towards the
  // top-right, the way the roads run.
  const dash = useAnimatedProps(() => ({
    strokeDashoffset: -240 * travel.value,
  }));

  return (
    <Svg
      pointerEvents="none"
      style={{ position: "absolute", inset: 0 }}
      width="100%"
      height="100%"
      viewBox="0 0 390 844"
      preserveAspectRatio="xMidYMid slice"
    >
      <G
        stroke="#FFFFFF"
        strokeWidth={2.4}
        fill="none"
        opacity={0.22}
        strokeLinecap="round"
        strokeDasharray="26 22"
      >
        <AnimatedPath
          d="M-40 742 C 80 742 110 606 220 606 S 340 476 440 476"
          animatedProps={dash}
        />
        <AnimatedPath
          d="M-40 812 C 110 812 150 676 270 676 S 380 556 440 556"
          animatedProps={dash}
        />
      </G>
    </Svg>
  );
}
