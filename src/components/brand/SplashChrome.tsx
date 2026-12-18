/**
 * Shared furniture for boards 01–03 (`Splash`, `Splash2`, `Splash3`).
 *
 * All three carry the same frame: a "01 / 03" counter top-left, a "Skip intro"
 * pill top-right, a three-segment meter above the bottom bar, and a wide
 * action bar with a round arrow on the right. Only the backdrop, the
 * illustration and the wording change between them, so the frame lives here
 * once.
 *
 * Backdrops are drawn in `react-native-svg` rather than with a gradient
 * package: the boards' backgrounds are gradients *plus* decorative geometry
 * (soft discs, a grid, dashed road curves) in one layer, and SVG renders both
 * without adding a dependency.
 */
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { AypRideMark } from "@/components/brand/AypRideMark";
import { SwipePager } from "@/components/SwipePager";
import { useTheme } from "@/theme";

const W = 390;
const H = 844;

/**
 * Board 01 — brand blue falling to indigo, with the board's two soft discs.
 *
 * **No roads here.** The board draws exactly two, and they are the moving ones
 * — `MovingRoad` owns them. This backdrop used to draw a second, static pair
 * underneath, so the screen showed four curves and the travelling pair read as
 * extra paths sliding across the fixed ones. The discs are the board's own two
 * (r104 at 340,120 and r64 at 40,690, both at 10% white); the third disc and
 * its ring were additions and are gone with the roads.
 */
export function BlueBackdrop() {
  return (
    <Svg style={{ position: "absolute", inset: 0 }} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id="b1" x1="0" y1="0" x2="0.55" y2="1">
          <Stop offset="0" stopColor="#0087F8" />
          <Stop offset="0.58" stopColor="#1C3FFD" />
          <Stop offset="1" stopColor="#0A2E8F" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={W} height={H} fill="url(#b1)" />
      <Circle cx="340" cy="120" r="104" fill="#FFFFFF" opacity={0.1} />
      <Circle cx="40" cy="690" r="64" fill="#FFFFFF" opacity={0.1} />
    </Svg>
  );
}

/** Board 02 — blue to orchid, with the faint planning grid. */
export function GridBackdrop() {
  const lines = [];
  for (let x = 65; x < W; x += 65) {
    lines.push(<Path key={`v${x}`} d={`M${x} 0 V${H}`} stroke="#FFFFFF" strokeWidth={1} opacity={0.12} />);
  }
  for (let y = 120; y < H; y += 180) {
    lines.push(<Path key={`h${y}`} d={`M0 ${y} H${W}`} stroke="#FFFFFF" strokeWidth={1} opacity={0.12} />);
  }
  return (
    <Svg style={{ position: "absolute", inset: 0 }} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id="b2" x1="0" y1="0" x2="0.3" y2="1">
          <Stop offset="0" stopColor="#00AFF0" />
          <Stop offset="0.35" stopColor="#1E70EB" />
          <Stop offset="0.75" stopColor="#8A2BBE" />
          <Stop offset="1" stopColor="#DE55FA" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={W} height={H} fill="url(#b2)" />
      {lines}
      <Rect x="102" y="130" width="142" height="190" rx="14" fill="#FFFFFF" opacity={0.1} />
      <Rect x="258" y="312" width="118" height="236" rx="14" fill="#FFFFFF" opacity={0.08} />
      <Rect x="0" y="572" width="80" height="166" rx="14" fill="#FFFFFF" opacity={0.08} />
    </Svg>
  );
}

/** Board 03 — sky to violet, with the earnings curve and bar stubs. */
export function HubBackdrop() {
  return (
    <Svg style={{ position: "absolute", inset: 0 }} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id="b3" x1="0" y1="0" x2="0.2" y2="1">
          <Stop offset="0" stopColor="#6DD3F2" />
          <Stop offset="0.4" stopColor="#7B638B" />
          <Stop offset="0.72" stopColor="#3B3AC8" />
          <Stop offset="1" stopColor="#1C3FFD" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={W} height={H} fill="url(#b3)" />
      <Circle cx="40" cy="110" r="120" fill="#FFFFFF" opacity={0.12} />
      <Circle cx="340" cy="500" r="86" fill="#FFFFFF" opacity={0.08} />
      <Path
        d="M-10 790 C 120 760, 210 640, 400 500"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={2}
        opacity={0.35}
      />
      {[
        [62, 40],
        [104, 18],
        [146, 70],
        [188, 26],
      ].map(([x, h]) => (
        <Rect key={x} x={x} y={792 - h} width="22" height={h} rx="5" fill="#FFFFFF" opacity={0.18} />
      ))}
    </Svg>
  );
}

export function SplashFrame({
  step,
  onSkip,
  children,
  action,
  onAction,
  actionTone = "glass",
  backdrop,
  onNext,
  onPrevious,
  onStep,
}: {
  /** 1-based, for the "01 / 03" counter and the meter. */
  step: number;
  onSkip: () => void;
  children: ReactNode;
  action: string;
  onAction: () => void;
  /** The board uses a glass bar on 01/02 and a solid white one on 03. */
  actionTone?: "glass" | "solid";
  backdrop: ReactNode;
  /** Swipe left / right between the three splash screens. */
  onNext?: () => void;
  onPrevious?: () => void;
  /** Jump straight to a screen from the meter. */
  onStep?: (step: number) => void;
}) {
  const t = useTheme();
  const solid = actionTone === "solid";
  return (
    <View style={{ flex: 1, backgroundColor: t.brand.blueDeep }}>
      {backdrop}
      <SwipePager onNext={onNext} onPrevious={onPrevious}>
      <SafeAreaView style={{ flex: 1 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 24,
            paddingTop: 10,
          }}
        >
          {/* The mark rides along on all three screens: the counter alone left
              screens 02 and 03 with no brand on them at all. */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <AypRideMark size={30} />
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: 12,
                letterSpacing: 2.4,
                color: "rgba(255,255,255,0.75)",
              }}
            >
              {`0${step}`} / 03
            </Text>
          </View>
          <Pressable
            onPress={onSkip}
            accessibilityRole="button"
            style={{
              backgroundColor: "rgba(255,255,255,0.16)",
              borderRadius: 19,
              paddingHorizontal: 15,
              paddingVertical: 9,
            }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: 13,
                color: "#FFFFFF",
              }}
            >
              Skip intro
            </Text>
          </Pressable>
        </View>

        <View style={{ flex: 1 }}>{children}</View>

        <View style={{ paddingHorizontal: 24, paddingBottom: 26, gap: 16 }}>
          {/* The meter is also the control: three taps, three screens. A bar
              that only reports position is the second thing people try after
              the swipe, and it used to do nothing. */}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {[1, 2, 3].map((index) => (
              <Pressable
                key={index}
                onPress={() => onStep?.(index)}
                accessibilityRole="button"
                accessibilityLabel={`Go to screen ${index} of 3`}
                accessibilityState={{ selected: index === step }}
                hitSlop={12}
                style={{ flex: 1, paddingVertical: 6 }}
              >
                <View
                  style={{
                    height: 3,
                    borderRadius: 3,
                    backgroundColor:
                      index === step ? "#FFFFFF" : "rgba(255,255,255,0.3)",
                  }}
                />
              </Pressable>
            ))}
          </View>

          <Pressable
            onPress={onAction}
            accessibilityRole="button"
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: solid ? "#FFFFFF" : "rgba(255,255,255,0.16)",
              borderWidth: solid ? 0 : 1,
              borderColor: "rgba(255,255,255,0.3)",
              borderRadius: 16,
              paddingLeft: 18,
              paddingRight: 8,
              height: 64,
            }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: 15,
                color: solid ? t.brand.blueDeep : "#FFFFFF",
              }}
            >
              {action}
            </Text>
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: solid ? t.brand.blueDeep : "#FFFFFF",
              }}
            >
              <Svg width={22} height={22} viewBox="0 0 24 24">
                <Path
                  d="M5 12h13M12 5l7 7-7 7"
                  fill="none"
                  stroke={solid ? "#FFFFFF" : t.brand.blueDeep}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </View>
          </Pressable>
        </View>
      </SafeAreaView>
      </SwipePager>
    </View>
  );
}
