/**
 * Boards 04–06 · Onboarding 1–3.
 *
 * This screen previously carried invented copy ("Deliver medicine that people
 * need", "You choose where your work comes from", "Every cedi, shown in full")
 * on three plain blue pages with no illustration and no badge. None of that is
 * on the boards. The real set is:
 *
 *   04 — "Requests come to you", an orbit with two pickup nodes and a live
 *        GH₵ 14.50 offer card landing beside it.
 *   05 — "One code, then it's done", a phone with the dark handover-code card
 *        over it, five digits typed and the sixth lit, a verified shield and
 *        the medicine bag.
 *   06 — "Paid per drop, not per promise", the week's earnings card with its
 *        bars and trend line, the payout-account card and the cedi coin.
 *
 * Each board carries the badge top-left, a "Skip" pill top-right, a
 * "STEP n OF 3" chip above the headline, and dots with a round arrow — the
 * last of which becomes a wide "Get started" button.
 */
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { AypRideLockup, AypRideMark } from "@/components/brand/AypRideMark";
import { SwipePager } from "@/components/SwipePager";
import { useTheme } from "@/theme";

type Theme = ReturnType<typeof useTheme>;

const W = 390;
const H = 844;

/* ------------------------------------------------------------ backdrops */

function Backdrop({ step }: { step: number }) {
  const stops =
    step === 1
      ? [
          ["0", "#0087F8"],
          ["0.6", "#1C3FFD"],
          ["1", "#0A2E8F"],
        ]
      : step === 2
        ? [
            ["0", "#6DD3F2"],
            ["0.35", "#7B638B"],
            ["0.7", "#5B4BD8"],
            ["1", "#1C3FFD"],
          ]
        : [
            ["0", "#0A2E8F"],
            ["0.45", "#1273E8"],
            ["1", "#00AFF0"],
          ];
  return (
    <Svg
      style={{ position: "absolute", inset: 0 }}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
    >
      <Defs>
        <LinearGradient id={`g${step}`} x1="0" y1="0" x2="0.25" y2="1">
          {stops.map(([offset, colour]) => (
            <Stop key={offset} offset={offset} stopColor={colour} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={W} height={H} fill={`url(#g${step})`} />
      <Circle cx="330" cy="60" r="130" fill="#FFFFFF" opacity={0.08} />
      <Circle cx="195" cy="300" r="140" fill="#FFFFFF" opacity={0.06} />
      <Circle cx="60" cy="700" r="110" fill="#FFFFFF" opacity={0.06} />
    </Svg>
  );
}

/* --------------------------------------------------------- illustrations */

/** 04 — the orbit, two pickup nodes and the offer card. */
function RequestsArt({ t }: { t: Theme }) {
  return (
    <View style={{ height: 320, justifyContent: "center" }}>
      <Svg width={W} height={320} viewBox="0 0 390 320">
        <Circle cx="195" cy="140" r="140" fill="none" stroke="#FFFFFF" strokeWidth={1} opacity={0.22} />
        <Circle cx="195" cy="140" r="96" fill="#FFFFFF" opacity={0.08} />
        <Circle cx="195" cy="140" r="96" fill="none" stroke="#FFFFFF" strokeWidth={1} opacity={0.25} />
        <Path d="M120 92 L180 128" stroke="#FFFFFF" strokeWidth={2} strokeDasharray="6 6" opacity={0.6} />
        <Path d="M212 150 L292 186" stroke="#FFFFFF" strokeWidth={2} strokeDasharray="6 6" opacity={0.6} />
        <Circle cx="97" cy="78" r="26" fill="#FFFFFF" />
        <Path d="M97 68 V88 M87 78 H107" stroke={t.brand.cyan} strokeWidth={4} strokeLinecap="round" />
        <Circle cx="303" cy="196" r="26" fill="#FFFFFF" />
        <Path d="M303 186 V206 M293 196 H313" stroke={t.brand.cyan} strokeWidth={4} strokeLinecap="round" />
      </Svg>

      {/* Board 04 puts the mark itself at the centre of the radar, on its
          solid navy hub — same mark as the header, same mark as the splash. */}
      <View style={{ position: "absolute", alignSelf: "center", top: 68 }}>
        <AypRideMark size={150} />
      </View>

      <View
        style={{
          position: "absolute",
          right: 20,
          bottom: 26,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          backgroundColor: "#FFFFFF",
          borderRadius: 22,
          paddingHorizontal: 18,
          paddingVertical: 13,
        }}
      >
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 17,
            backgroundColor: "#E6F7EE",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Svg width={18} height={18} viewBox="0 0 24 24">
            <Path
              d="M20 6 9 17l-5-5"
              fill="none"
              stroke="#0E8A47"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
        <View>
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: 18,
              color: t.ink,
            }}
          >
            GH₵ 14.50
          </Text>
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: 12,
              color: t.muted,
            }}
          >
            4.2 km · 12 min
          </Text>
        </View>
      </View>
    </View>
  );
}

/** 05 — the phone, the handover-code card, the shield and the bag. */
function HandoverArt({ t }: { t: Theme }) {
  const digits = ["4", "1", "7", "2", "9"];
  return (
    <View style={{ height: 320, justifyContent: "center" }}>
      <View
        style={{
          position: "absolute",
          left: 48,
          top: 10,
          width: 150,
          height: 220,
          borderRadius: 18,
          backgroundColor: "#F4F6FA",
          opacity: 0.95,
        }}
      />
      <View
        style={{
          position: "absolute",
          left: 60,
          top: 24,
          width: 126,
          height: 130,
          borderRadius: 12,
          backgroundColor: "#D9E8FF",
        }}
      />

      <View
        style={{
          position: "absolute",
          right: 34,
          top: 10,
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: "#FFFFFF",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Svg width={34} height={34} viewBox="0 0 24 24">
          <Path
            d="M12 3l7 3v5c0 4.2-2.9 7.9-7 9-4.1-1.1-7-4.8-7-9V6z"
            fill="none"
            stroke="#0E8A47"
            strokeWidth={1.9}
            strokeLinejoin="round"
          />
          <Path
            d="M9 12l2 2 4-4"
            fill="none"
            stroke="#0E8A47"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>

      <View
        style={{
          position: "absolute",
          left: 96,
          top: 96,
          right: 14,
          backgroundColor: "#0A1222",
          borderRadius: 20,
          paddingHorizontal: 18,
          paddingVertical: 16,
          gap: 10,
        }}
      >
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: 11,
            letterSpacing: 1.6,
            color: t.brand.cyanSoft,
          }}
        >
          HANDOVER CODE
        </Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {digits.map((digit, index) => (
            <View
              key={index}
              style={{
                width: 34,
                height: 40,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: index === digits.length - 1 ? t.brand.blue : "#1E2A3E",
              }}
            >
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: 19,
                  color: "#FFFFFF",
                }}
              >
                {digit}
              </Text>
            </View>
          ))}
        </View>
        <View
          style={{
            height: 3,
            width: 120,
            borderRadius: 3,
            backgroundColor: "rgba(255,255,255,0.22)",
          }}
        />
      </View>

      <View
        style={{
          position: "absolute",
          left: 60,
          bottom: 12,
          width: 110,
          height: 76,
          borderRadius: 14,
          backgroundColor: "#FFFFFF",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Svg width={46} height={46} viewBox="0 0 24 24">
          <Path
            d="M6 8h12l-1.2 11H7.2z M9 8V6a3 3 0 0 1 6 0v2"
            fill="none"
            stroke={t.brand.pool}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
        </Svg>
      </View>
    </View>
  );
}

/** 06 — the week's earnings card, the payout account and the coin. */
function EarningsArt({ t }: { t: Theme }) {
  const bars = [
    [0, 44, false],
    [1, 56, false],
    [2, 38, false],
    [3, 70, true],
    [4, 86, true],
    [5, 50, false],
  ] as const;
  return (
    <View style={{ height: 320, justifyContent: "center" }}>
      <View
        style={{
          position: "absolute",
          left: 28,
          top: 6,
          right: 72,
          backgroundColor: "#FFFFFF",
          borderRadius: 20,
          padding: 18,
          gap: 8,
        }}
      >
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: 12,
            letterSpacing: 1.4,
            color: t.muted,
          }}
        >
          THIS WEEK · NET
        </Text>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: 30,
            letterSpacing: -1,
            color: t.ink,
          }}
        >
          GH₵ 412.00
        </Text>
        <Svg width={200} height={70} viewBox="0 0 200 70">
          {bars.map(([index, height, live]) => (
            <Rect
              key={index}
              x={8 + index * 32}
              y={66 - height * 0.62}
              width={20}
              height={height * 0.62}
              rx={5}
              fill={live ? t.brand.blue : "#DDE4EE"}
            />
          ))}
          <Path
            d="M18 44 L50 32 L82 44 L114 22 L146 10"
            fill="none"
            stroke={t.brand.pool}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Circle cx="146" cy="10" r="5" fill="#FFFFFF" stroke={t.brand.pool} strokeWidth={2.6} />
        </Svg>
      </View>

      <View
        style={{
          position: "absolute",
          right: 10,
          bottom: 44,
          width: 212,
          backgroundColor: "#0A1222",
          borderRadius: 18,
          padding: 16,
          gap: 10,
        }}
      >
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: 11,
            letterSpacing: 1.5,
            color: t.brand.cyanSoft,
          }}
        >
          PAYOUT ACCOUNT
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ width: 32, height: 22, borderRadius: 5, backgroundColor: "#FFB020" }} />
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: 15,
              color: "#FFFFFF",
            }}
          >
            MoMo ···4402
          </Text>
        </View>
        <View style={{ height: 1, backgroundColor: "rgba(255,255,255,0.18)" }} />
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: 11.5,
            color: "rgba(255,255,255,0.75)",
          }}
        >
          Verified · same-day batch
        </Text>
      </View>

      <View
        style={{
          position: "absolute",
          left: 26,
          bottom: 54,
          width: 70,
          height: 70,
          borderRadius: 35,
          backgroundColor: "#FFFFFF",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: 30,
            color: "#0E8A47",
          }}
        >
          ¢
        </Text>
      </View>
    </View>
  );
}

/* --------------------------------------------------------------- pages */

const PAGES = [
  {
    title: "Requests come\nto you",
    body: "Go online and the pool routes the nearest pharmacy order to your phone. You see the pay, the distance and the drop before you say yes.",
    art: RequestsArt,
  },
  {
    title: "One code,\nthen it's done",
    body: "Medicine only changes hands on a six-digit code the customer already has. Type it at the door and the delivery closes itself — no paperwork, no disputes.",
    art: HandoverArt,
  },
  {
    title: "Paid per drop,\nnot per promise",
    body: "Base fee plus real road distance, tips kept whole, every cedi shown as gross, fee and net. Cash out to MoMo when you want it.",
    art: EarningsArt,
  },
];

export default function WelcomeScreen() {
  const t = useTheme();
  const router = useRouter();
  const [page, setPage] = useState(0);
  const last = page === PAGES.length - 1;
  const Art = PAGES[page].art;

  const leave = () => router.replace("/(auth)/sign-in");
  const next = () => (last ? leave() : setPage(page + 1));
  // Swiping back off page 1 returns to the splash deck rather than doing
  // nothing: that is where the rider came from, and the gesture should be
  // reversible all the way out.
  const previous = () =>
    page > 0 ? setPage(page - 1) : router.replace("/(onboarding)/splash");

  return (
    <View style={{ flex: 1, backgroundColor: t.brand.blueDeep }}>
      <Backdrop step={page + 1} />
      <SwipePager onNext={next} onPrevious={previous}>
      <SafeAreaView style={{ flex: 1 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 24,
            paddingTop: 6,
          }}
        >
          {/* The lockup, not a bare badge, and on all three pages: the brand
              is what a rider is being asked to join, so it stays on screen. */}
          <AypRideLockup size={40} wordSize={16} />
          <Pressable
            onPress={leave}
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
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: 13,
                color: "#FFFFFF",
              }}
            >
              Skip
            </Text>
          </Pressable>
        </View>

        <View style={{ flex: 1, justifyContent: "center" }}>
          <Art t={t} />
        </View>

        <View style={{ paddingHorizontal: 24, gap: 14 }}>
          <View
            style={{
              alignSelf: "flex-start",
              backgroundColor: "rgba(255,255,255,0.16)",
              borderRadius: 11,
              paddingHorizontal: 12,
              paddingVertical: 7,
            }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: 11,
                letterSpacing: 0.8,
                color: "#FFFFFF",
              }}
            >
              STEP {page + 1} OF 3
            </Text>
          </View>

          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: 32,
              lineHeight: 38,
              letterSpacing: -1,
              color: "#FFFFFF",
            }}
          >
            {PAGES[page].title}
          </Text>
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: 14,
              lineHeight: 22,
              color: "#D9E8FF",
            }}
          >
            {PAGES[page].body}
          </Text>
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 24,
            paddingTop: 22,
            paddingBottom: 26,
          }}
        >
          <View style={{ flexDirection: "row", gap: 7, alignItems: "center" }}>
            {PAGES.map((item, index) => (
              <Pressable
                key={item.title}
                onPress={() => setPage(index)}
                accessibilityRole="button"
                accessibilityLabel={`Step ${index + 1} of 3`}
                style={{
                  width: index === page ? 28 : 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor:
                    index === page ? "#FFFFFF" : "rgba(255,255,255,0.45)",
                }}
              />
            ))}
          </View>

          <Pressable
            onPress={next}
            accessibilityRole="button"
            accessibilityLabel={last ? "Get started" : "Next step"}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              backgroundColor: "#FFFFFF",
              borderRadius: 22,
              height: 64,
              paddingHorizontal: last ? 24 : 0,
              width: last ? undefined : 64,
              justifyContent: "center",
            }}
          >
            {last ? (
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: 16,
                  color: t.brand.blueDeeper,
                }}
              >
                Get started
              </Text>
            ) : null}
            <Svg width={24} height={24} viewBox="0 0 24 24">
              <Path
                d="M5 12h13M12 5l7 7-7 7"
                fill="none"
                stroke={t.brand.blueDeep}
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Pressable>
        </View>
      </SafeAreaView>
      </SwipePager>
    </View>
  );
}
