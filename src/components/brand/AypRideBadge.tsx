/**
 * Board 22's four **named** marks (`Brand.dc.html`): app bar, map pin,
 * one-colour stamp, knockout on photos.
 *
 * The geometry is no longer repeated here. It lives once in `AypRideMark`,
 * because two traces of the same mark is exactly what made the splash wheel
 * and the onboarding badge look like different logos. This file is now only
 * the board's palette presets and the recolouring props that go with them.
 *
 * The capsule never changes colour. Everything else recolours per surface,
 * which is why `ring` / `disc` / `streak` are props at all.
 *
 *   clear space = one tread block · smallest use 24px
 *
 * Below 24px the streaks are dropped — the board's own rule: at that size they
 * read as dirt on the mark rather than as speed.
 */
import Svg from "react-native-svg";
import { MARK_VIEWBOX, TreadRing, WheelHub } from "@/components/brand/AypRideMark";

export type BadgeProps = {
  size?: number;
  /** Tread ring and, unless overridden, the speed streaks. */
  ring?: string;
  /** The disc the capsule sits on. */
  disc?: string;
  /** Hairline inside the tread. Pass `"none"` to drop it. */
  hairline?: string;
  streak?: string;
  /** The capsule outline, which separates it from the disc. */
  capsuleStroke?: string;
  /** Force the streaks on or off; defaults to the board's 24px rule. */
  streaks?: boolean;
};

/** Board 22's four official marks, by name. */
export const BADGE_MARKS = {
  appBar: { ring: "#0087F8", disc: "#0A1222" },
  mapPin: { ring: "#1C3FFD", disc: "#FFFFFF" },
  stamp: { ring: "#0A1222", disc: "#0A1222" },
  knockout: { ring: "#FFFFFF", disc: "#0A1222" },
} as const;

export function AypRideBadge({
  size = 130,
  ring = "#FFFFFF",
  disc = "#0A2E8F",
  hairline,
  streaks,
}: BadgeProps) {
  return (
    <Svg width={size} height={size} viewBox={MARK_VIEWBOX}>
      <WheelHub
        colour={ring}
        disc={disc}
        streaks={streaks ?? size >= 24}
        hairline={hairline && hairline !== "none" ? hairline : null}
      />
      <TreadRing colour={ring} />
    </Svg>
  );
}

export default AypRideBadge;
