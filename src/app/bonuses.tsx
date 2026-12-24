/**
 * The bonus ladder — teardown §1.8, contract §6a.
 *
 * There is **no board for this screen**. The teardown decoded it off VaMijo's
 * Daily Trip Bonus, and the feature brief (F4) specified it; the layout here is
 * built from this app's own primitives so it reads as part of the same product
 * rather than as a port of somebody else's.
 *
 * ## The four things it must get right
 *
 * 1. **Counted is not completed.** A rider who delivered eight bags and reads
 *    "3 counted" will assume the app lost five. Both numbers appear, together,
 *    with the window that explains the difference. This is the single easiest
 *    way to lose a rider's trust in a bonus scheme and the easiest to avoid.
 * 2. **Nothing is computed here.** Every rung label, every "N more to go",
 *    the week's note and the streak sentence are served strings. Support
 *    editing a rung changes what the rider is told it is worth, immediately,
 *    without an app release — and the figure the rider reads is the figure the
 *    accrual job will use.
 * 3. **No campaign means no ladder.** `program` is null when nothing is
 *    running, and the screen says so. A zeroed ladder has a rider working peak
 *    hours for money nobody is paying.
 * 4. **The ledger is the point.** `awards` exists so a rider who believes they
 *    missed a bonus can check the count it was decided on. `trips_counted`
 *    travels with every row for exactly that argument.
 */
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  Divider,
  EmptyState,
  ErrorCard,
  Loading,
  MetaLabel,
  Pill,
  Row,
  StatTile,
} from "@/components/kit";
import { AppBarScreen, type AppBarTile } from "@/components/AppBar";
import { SectionHeader } from "@/components/decision";
import { useTheme } from "@/theme";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchIncentives, type BonusAward, type LadderRung } from "@/lib/riderIncentivesApi";

/** accrued · approved · paid · void → a pill tone. */
function awardTone(status: string): "ok" | "warn" | "bad" | "idle" {
  if (status === "paid") return "ok";
  if (status === "void") return "bad";
  if (status === "approved") return "warn";
  return "idle";
}

export default function BonusesScreen() {
  const t = useTheme();
  const router = useRouter();
  const { data, error, refreshing, reload } = useApiQuery(qk.incentives, fetchIncentives);

  if (error) {
    return (
      <AppBarScreen title="Bonuses" onBack={() => router.back()}>
        <ErrorCard message={error} onRetry={reload} />
      </AppBarScreen>
    );
  }

  if (!data) {
    return (
      <AppBarScreen title="Bonuses" onBack={() => router.back()}>
        <Loading label="Loading your bonuses" />
      </AppBarScreen>
    );
  }

  const { program, today, ladder, week, streak, awards } = data;

  /*
   * Only while a campaign is running. With `program` null there is no ladder
   * and no rung, and three tiles reading 0 · 0 · GH₵0.00 would be the screen's
   * own rule ("no campaign means no ladder") broken in its chrome.
   *
   * All three are served as they stand: counted trips, what today has earned,
   * and what the next rung pays — the same strings the TODAY card draws
   * further down. `next_bonus_ghs` is empty at the top of the ladder, and an
   * em dash is the honest tile for that rather than GH₵0.00.
   */
  const tiles: AppBarTile[] = program
    ? [
        { value: String(today.counted), label: "COUNTED TODAY" },
        { value: `GH₵${today.earned_ghs}`, label: "EARNED" },
        {
          value: today.next_bonus_ghs ? `GH₵${today.next_bonus_ghs}` : "—",
          label: "NEXT RUNG",
        },
      ]
    : [];

  return (
    <AppBarScreen
      title="Bonuses"
      subtitle={program ? program.headline || program.name : undefined}
      onBack={() => router.back()}
      tiles={tiles}
      refreshing={refreshing}
      onRefresh={reload}
    >
      {program ? (
        <>
          <Card>
            <Row style={{ justifyContent: "space-between" }}>
              <CardTitle>{program.name}</CardTitle>
              {program.express_only ? <Pill label="EXPRESS ONLY" tone="warn" /> : null}
            </Row>
            {program.window_label ? (
              <MetaLabel color={t.muted}>{program.window_label.toUpperCase()}</MetaLabel>
            ) : null}
            {program.note ? (
              <Body style={{ fontSize: t.fontSize.small }}>{program.note}</Body>
            ) : null}
          </Card>

          {/*
            Counted beside completed, always. The gap between them is the peak
            window, and a rider who cannot see the gap thinks the app is wrong.
          */}
          <Card>
            <MetaLabel>TODAY</MetaLabel>
            <Row gap={0}>
              <StatTile value={String(today.counted)} label="COUNTED" tone="ok" />
              <StatTile value={String(today.completed)} label="DELIVERED" />
            </Row>
            <Row gap={0}>
              <StatTile value={`GH₵ ${today.earned_ghs}`} label="EARNED TODAY" tone="ok" />
              <StatTile
                value={today.next_bonus_ghs ? `GH₵ ${today.next_bonus_ghs}` : "—"}
                label="NEXT RUNG"
                tone="warn"
              />
            </Row>
            {today.to_go_label ? <Body>{today.to_go_label}</Body> : null}
          </Card>

          <SectionHeader title="THE LADDER" />
          {ladder.map((rung, index) => (
            <RungRow key={`${rung.min_trips}-${index}`} rung={rung} index={index} />
          ))}

          <Card>
            <CardTitle>{week.label || "This week"}</CardTitle>
            <Row gap={0}>
              <StatTile
                value={`${week.counted} of ${week.target_trips}`}
                label="PEAK TRIPS"
                tone="ok"
              />
              <StatTile value={`GH₵ ${week.topup_ghs}`} label="TOPS UP TO" tone="warn" />
            </Row>
            <View
              style={{
                height: 10,
                borderRadius: 10,
                backgroundColor: t.surfaceSunken,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${
                    week.target_trips
                      ? Math.min(100, Math.round((week.counted / week.target_trips) * 100))
                      : 0
                  }%`,
                  height: 10,
                  borderRadius: 10,
                  // Brand blue. `brand.pool` marks a pool job against a branch
                  // job and nothing else — a weekly top-up is neither.
                  backgroundColor: t.brand.blue,
                }}
              />
            </View>
            {/*
              "Tops up to", never "plus". The weekly figure is a floor the
              platform guarantees, not a payment on top of the daily rungs —
              and a rider who reads it as additive has been promised money
              twice. The served note says which it is; this renders it.
            */}
            {week.note ? <Body style={{ fontSize: t.fontSize.small }}>{week.note}</Body> : null}
            <Divider />
            <Row style={{ justifyContent: "space-between" }}>
              <MetaLabel color={t.muted}>AWARDED THIS WEEK</MetaLabel>
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.label,
                  color: t.ink,
                }}
              >
                GH₵ {week.awarded_ghs}
              </Text>
            </Row>
          </Card>
        </>
      ) : (
        <EmptyState
          title="No bonus is running"
          note={
            data.note ||
            "When a bonus campaign starts, the ladder and what each rung pays will show here."
          }
        />
      )}

      {streak.current || streak.best ? (
        <Card>
          <CardTitle>Delivery streak</CardTitle>
          <Row gap={0}>
            <StatTile value={String(streak.current)} label="IN A ROW" tone="ok" />
            <StatTile value={String(streak.best)} label="YOUR BEST" />
          </Row>
          {streak.label ? (
            <Body style={{ fontSize: t.fontSize.small }}>{streak.label}</Body>
          ) : null}
        </Card>
      ) : null}

      <SectionHeader title="RECENT DAYS" />
      {awards.length ? (
        awards.map((award) => <AwardRow key={award.id} award={award} />)
      ) : (
        <EmptyState
          title="No bonus days yet"
          note="Days that earned a bonus show here with the trips they were counted on."
        />
      )}
    </AppBarScreen>
  );
}

/**
 * One rung.
 *
 * The rung the rider is standing on is **ringed and tinted**; rungs already
 * cleared are ticked; rungs ahead are plain. Three states, because "reached"
 * and "current" are different facts and a rider needs to see both — which ones
 * they have banked, and which one the next trip moves.
 */
function RungRow({ rung, index }: { rung: LadderRung; index: number }) {
  const t = useTheme();
  return (
    <Card
      style={{
        borderColor: rung.current ? t.warnDeep : t.borderSoft,
        backgroundColor: rung.current ? t.warnTint : t.surface,
      }}
    >
      <Row style={{ justifyContent: "space-between" }}>
        <Row gap={11}>
          <View
            style={{
              width: 30,
              height: 30,
              borderRadius: 15,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: rung.reached ? t.ok : t.surfaceSunken,
            }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.small,
                color: rung.reached ? t.brand.onBrand : t.faint,
              }}
            >
              {index + 1}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            {/* Served: "5–10 peak trips". The app never builds this range. */}
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.label,
                color: rung.current ? t.warnDeep : t.ink,
              }}
            >
              {rung.label}
            </Text>
          </View>
        </Row>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: t.fontSize.label,
            color: rung.current ? t.warnDeep : t.ink,
          }}
        >
          GH₵ {rung.bonus_ghs}
        </Text>
      </Row>
    </Card>
  );
}

/**
 * A ledger row.
 *
 * `trips_counted` is on the card, not hidden behind a tap. It is the number
 * the award was decided on, and the whole reason the ledger exists is so a
 * rider can argue with it.
 */
function AwardRow({ award }: { award: BonusAward }) {
  const t = useTheme();
  return (
    <Card>
      <Row style={{ justifyContent: "space-between" }}>
        <View style={{ flex: 1 }}>
          <CardTitle>{award.day_label || award.period_start}</CardTitle>
          <MetaLabel color={t.muted}>
            {award.kind_label} · {award.trips_counted} COUNTED
          </MetaLabel>
        </View>
        <View style={{ alignItems: "flex-end", gap: 5 }}>
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.label,
              color: t.ink,
            }}
          >
            GH₵ {award.amount_ghs}
          </Text>
          {/* "Approved" is not "paid", and the pill must not let a rider read
              one as the other: approved money is still in a batch. */}
          <Pill label={award.status_label.toUpperCase()} tone={awardTone(award.status)} />
        </View>
      </Row>
      {award.detail ? (
        <Body style={{ fontSize: t.fontSize.small }}>{award.detail}</Body>
      ) : null}
    </Card>
  );
}
