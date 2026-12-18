/**
 * The one AYP RIDE mark, and the lockup built from it.
 *
 * The intro surfaces each used to draw their own trace of the mark and they
 * did not agree. Board 22 (`Brand.dc.html`) centres the tread ring at **72,65**
 * precisely so the three speed streaks have room to the left of it inside a
 * 130×130 box. The splash wheel re-centred the ring at 65,65 and kept the
 * streaks where they were, so the middle streak ran off the left edge and was
 * clipped — the splash mark had two and a half streaks and a translucent hub
 * while the onboarding mark had three and a navy one. Side by side they read
 * as two logos.
 *
 * So there is one geometry here and every surface takes it:
 *
 *   ring centred 72,65 · r52 · tread stroke 13 · dash 10.2 on 8 (18 blocks)
 *   hub disc r40, navy `#0A2E8F` · capsule rotated −34° at 1.3×
 *   three streaks at y 48 / 65 / 82, stroke 7
 *
 * `TreadRing` and `WheelHub` are split out because the splash wheel rotates
 * the tread and **nothing else** — board 01 wraps only the dashed circle in
 * its spin. A rotating capsule reads as a logo glitch, not as a wheel.
 */
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { useTheme } from "@/theme";

/** The mark's own viewBox. Every number below is in its units. */
export const MARK_VIEWBOX = "0 0 130 130";

/**
 * The ring's own square inside the 130 box, centred on (72,65).
 *
 * Anything that spins the tread has to spin it about **its** centre, not the
 * box's: the ring sits 7 units right of centre so the streaks have room, and
 * rotating the box makes the wheel wobble around a point it is not centred on.
 */
export const RING_BOX = { x: 13.5, y: 6.5, size: 117, offsetX: 7 } as const;
export const RING_VIEWBOX = `${RING_BOX.x} ${RING_BOX.y} ${RING_BOX.size} ${RING_BOX.size}`;

/** The 18 tread blocks. 2π·52 ≈ 326.7, so 10.2 on 8 lands exactly 18 times. */
export function TreadRing({ colour = "#FFFFFF" }: { colour?: string }) {
  return (
    <Circle
      cx={72}
      cy={65}
      r={52}
      fill="none"
      stroke={colour}
      strokeWidth={13}
      strokeDasharray="10.2 8"
      strokeLinecap="butt"
    />
  );
}

/** The still middle: the hub, the capsule, and the speed streaks. */
export function WheelHub({
  colour = "#FFFFFF",
  /** Board 22 drops the streaks below 24px — smaller, they read as dirt. */
  streaks = true,
  capsuleScale = 1.3,
  /**
   * The field the capsule sits on. Opaque by default: over a gradient, a map
   * or the radar rings of board 04, a translucent hub lets the background
   * through the magenta and the mark goes muddy.
   */
  disc = "#0A2E8F",
  /** The hairline inside the tread. `null` drops it, as board 04 does. */
  hairline = null,
}: {
  colour?: string;
  streaks?: boolean;
  capsuleScale?: number;
  disc?: string;
  hairline?: string | null;
}) {
  return (
    <>
      {/* Board 22 starts the middle streak at x −4, which the 130 viewBox
          clips: on a device it rendered as a stub. Nudged to 0 so all three
          read as speed lines rather than as two and a half. */}
      {streaks ? (
        <G stroke={colour} strokeWidth={7} strokeLinecap="round" opacity={0.9}>
          <Path d="M4 48 H26" />
          <Path d="M0 65 H18" />
          <Path d="M4 82 H26" />
        </G>
      ) : null}
      {hairline ? (
        <Circle
          cx={72}
          cy={65}
          r={42.5}
          fill="none"
          stroke={hairline}
          strokeWidth={2.5}
          opacity={0.6}
        />
      ) : null}
      <Circle cx={72} cy={65} r={40} fill={disc} />
      <G transform={`translate(72 65) rotate(-34) scale(${capsuleScale})`}>
        <Path
          d="M-13 0 L-13 -17 A 13 13 0 0 1 13 -17 L 13 0 Z"
          fill="#DE55FA"
          stroke={colour}
          strokeWidth={2.4}
        />
        <Path
          d="M-13 0 L-13 17 A 13 13 0 0 0 13 17 L 13 0 Z"
          fill="#00AFF0"
          stroke={colour}
          strokeWidth={2.4}
        />
      </G>
    </>
  );
}

/** The whole mark, still. */
export function AypRideMark({
  size = 44,
  colour = "#FFFFFF",
  streaks,
  disc,
  style,
}: {
  size?: number;
  colour?: string;
  streaks?: boolean;
  disc?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Svg width={size} height={size} viewBox={MARK_VIEWBOX} style={style}>
      <WheelHub colour={colour} streaks={streaks ?? size >= 24} disc={disc} />
      <TreadRing colour={colour} />
    </Svg>
  );
}

/**
 * Mark plus wordmark.
 *
 * `stacked` is the splash arrangement (mark above the wordmark, centred); the
 * default row is what the onboarding header and the sign-in header carry.
 */
export function AypRideLockup({
  size = 38,
  colour = "#FFFFFF",
  tagline = true,
  wordSize = 17,
  taglineColour,
  stacked = false,
}: {
  size?: number;
  colour?: string;
  tagline?: boolean;
  wordSize?: number;
  taglineColour?: string;
  stacked?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: stacked ? "column" : "row",
        alignItems: "center",
        gap: 10,
      }}
    >
      <AypRideMark size={size} colour={colour} />
      <View style={{ alignItems: stacked ? "center" : "flex-start" }}>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: wordSize,
            letterSpacing: -0.4,
            color: colour,
          }}
        >
          AYP RIDE
        </Text>
        {tagline ? (
          <Text
            style={{
              marginTop: 2,
              fontFamily: t.fontFamily.montserratSemiBold,
              fontSize: Math.max(8, Math.round(wordSize * 0.5)),
              letterSpacing: 1.6,
              color: taglineColour ?? t.brand.cyanSoft,
            }}
          >
            MEDICINE, MOVING
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export default AypRideMark;
