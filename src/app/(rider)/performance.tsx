/**
 * Board 16 · Performance.
 *
 * A new rider has **no** rating, not a zero — `rating` comes back as `"—"` for
 * exactly that reason (backend contract §performance). Showing "0.0" to someone
 * on their first day is both wrong and demoralising.
 *
 * ## Everything on this board is now served
 *
 * It was not. The **star distribution**, the **"what customers tap most"**
 * chips, the **written review** and the **delivery streak** were all board
 * mock data with nothing behind them, and the screen said so rather than
 * inventing a streak a rider would then chase. All four are now real:
 * `rating_breakdown`, `tags`, `latest_review` and `incentives` come back from
 * `GET /v1/rider/performance/` (contract §6a).
 *
 * Two of them are still **conditionally absent**, and that is correct rather
 * than a gap:
 *
 * - `latest_review` is **null** until a customer writes words. An empty quote
 *   card is a review that never was.
 * - `incentives.program` is **null** when no campaign is running. A zeroed
 *   ladder under a campaign that does not exist is worse than no ladder: it
 *   has a rider working peak hours for a bonus nobody will pay.
 *
 * The bars **are** honest: `pct` is read back out of the served value string
 * ("96%" → 96), so the bar and the number are the same fact drawn twice. Where
 * the value is not a percentage — a count, a duration, a rating — there is no
 * bar rather than a guessed one.
 */
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  Loading,
  MetaLabel,
  Pill,
  Row,
  SecondaryButton,
  StatTile,
} from "@/components/kit";
import { AppBarScreen, type AppBarTile } from "@/components/AppBar";
import { useTheme } from "@/theme";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchPerformance, type PerformanceMetric } from "@/lib/riderEarningsApi";
import { type IncentiveBoard } from "@/lib/riderIncentivesApi";

/** "96%" → 96. Anything that is not a plain percentage gets no bar. */
function percentOf(value: string): number | null {
  const match = /^(\d{1,3}(?:\.\d+)?)%$/.exec(value.trim());
  if (!match) return null;
  return Math.max(0, Math.min(100, Number(match[1])));
}

/** "4.86" → 4.86, and `"—"` → null, which is the new rider's honest answer. */
function ratingOf(value: string): number | null {
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function Stars({ score }: { score: number }) {
  const t = useTheme();
  return (
    <Row gap={3}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Text
          key={i}
          style={{
            fontSize: 15,
            // The board's own pair: filled stars in the deep amber, the rest
            // in the resting border grey.
            color: i < Math.round(score) ? t.warnDeep : t.border,
          }}
        >
          ★
        </Text>
      ))}
    </Row>
  );
}

function MetricRow({ metric, ink }: { metric: PerformanceMetric; ink: string }) {
  const t = useTheme();
  const pct = percentOf(metric.value);
  return (
    <Card>
      <Row style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <MetaLabel color={t.muted}>{metric.label.toUpperCase()}</MetaLabel>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: t.fontSize.titleLg,
            color: ink,
          }}
        >
          {metric.value}
        </Text>
      </Row>
      {pct === null ? null : (
        <View
          style={{
            height: 8,
            borderRadius: 4,
            backgroundColor: t.surfaceSunken,
            overflow: "hidden",
          }}
        >
          <View style={{ width: `${pct}%`, height: 8, borderRadius: 4, backgroundColor: ink }} />
        </View>
      )}
      {/* The denominator, served. Without it "91% acceptance" is the app's
          opinion rather than something a rider can check. */}
      {metric.meta ? <Body style={{ fontSize: t.fontSize.small }}>{metric.meta}</Body> : null}
    </Card>
  );
}

export default function PerformanceScreen() {
  const t = useTheme();
  const router = useRouter();
  const { data: board, error, refreshing, reload } = useApiQuery(qk.performance, fetchPerformance);

  if (error && !board) {
    return (
      <AppBarScreen title="Performance" onBack={() => router.back()}>
        <ErrorCard message={error} onRetry={reload} />
      </AppBarScreen>
    );
  }

  if (!board) {
    return (
      <AppBarScreen title="Performance" onBack={() => router.back()}>
        <Loading label="Loading your score" />
      </AppBarScreen>
    );
  }

  const rating = board.metrics.find((m) => m.key === "rating") ?? null;
  const score = rating ? ratingOf(rating.value) : null;
  /* The board tints each metric row differently so the list is scannable
     before it is read. The order is the served order, so a metric the backend
     adds keeps a colour rather than falling off the end. */
  const inks = [t.brand.blue, t.category.express, t.category.tip, t.warnDeep];

  /*
   * The bar's figures are the served metrics themselves — same strings, same
   * labels, picked by `key` rather than by position. A metric the backend
   * stops sending simply drops out of the bar instead of showing a zero, and
   * a new rider's `"—"` rating travels up here unchanged rather than being
   * rounded into a 0.0.
   */
  const tiles: AppBarTile[] = (["rating", "on_time", "deliveries"] as const)
    .map((key) => board.metrics.find((m) => m.key === key))
    .filter((m): m is PerformanceMetric => Boolean(m))
    .map((m) => ({ value: m.value, label: m.label.toUpperCase() }));

  return (
    <AppBarScreen
      title="Performance"
      subtitle={board.note || undefined}
      onBack={() => router.back()}
      tiles={tiles}
      refreshing={refreshing}
      onRefresh={reload}
    >

      {/* Board 16 leads with the rating, at display size, with what it was
          counted from directly beneath it. */}
      <Card>
        <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <View style={{ gap: 4 }}>
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: 42,
                lineHeight: 46,
                color: t.ink,
              }}
            >
              {rating?.value ?? "—"}
            </Text>
            {score === null ? (
              <Body style={{ fontSize: t.fontSize.small }}>
                No ratings yet. Your first delivery starts the count.
              </Body>
            ) : (
              <>
                <Stars score={score} />
                {rating?.meta ? (
                  <Body style={{ fontSize: t.fontSize.small }}>{rating.meta}</Body>
                ) : null}
              </>
            )}
          </View>
        </Row>
      </Card>

      {/* The distribution, under the hero it explains. Drawn only once there
          is something to divide by: five empty bars say "nobody rates you"
          less clearly than one sentence does. */}
      {board.rating_breakdown.total > 0 ? (
        <Card>
          <MetaLabel>HOW CUSTOMERS RATED YOU</MetaLabel>
          {board.rating_breakdown.rows.map((row) => (
            <Row key={row.stars} gap={9}>
              <Text
                style={{
                  width: 26,
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: t.fontSize.small,
                  color: t.muted,
                }}
              >
                {row.stars}★
              </Text>
              <View
                style={{
                  flex: 1,
                  height: 8,
                  borderRadius: 8,
                  backgroundColor: t.surfaceSunken,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: `${row.percent}%`,
                    height: 8,
                    borderRadius: 8,
                    backgroundColor: row.stars >= 4 ? t.ok : row.stars === 3 ? t.warnDeep : t.bad,
                  }}
                />
              </View>
              {/* The count, not only the share: "1%" could be one rating or
                  fifteen, and the rider is arguing with the count. */}
              <Text
                style={{
                  width: 34,
                  textAlign: "right",
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: t.fontSize.small,
                  color: t.faint,
                }}
              >
                {row.count}
              </Text>
            </Row>
          ))}
        </Card>
      ) : null}

      {board.latest_review ? (
        <Card>
          <MetaLabel>WHAT ONE CUSTOMER SAID</MetaLabel>
          <Body style={{ fontSize: t.fontSize.body }}>“{board.latest_review.note}”</Body>
          <Body style={{ fontSize: t.fontSize.small, color: t.faint }}>
            {board.latest_review.stars}★ · {board.latest_review.when_label}
          </Body>
        </Card>
      ) : null}

      {board.tags.rows.length ? (
        <Card>
          <MetaLabel>WHAT CUSTOMERS TAP MOST</MetaLabel>
          <Row gap={7} style={{ flexWrap: "wrap" }}>
            {board.tags.rows.map((tag) => (
              <Pill key={tag.label} label={`${tag.label} · ${tag.count}`} tone="ok" />
            ))}
          </Row>
        </Card>
      ) : board.tags.note ? (
        <Body style={{ fontSize: t.fontSize.small, color: t.muted }}>{board.tags.note}</Body>
      ) : null}

      <StreakCard board={board.incentives} />

      {board.metrics
        .filter((metric) => metric.key !== "rating")
        .map((metric, index) => (
          <MetricRow key={metric.key} metric={metric} ink={inks[index % inks.length]} />
        ))}

      <Card>
        <CardTitle>Offers over the last {board.window_days} days</CardTitle>
        <Row gap={0}>
          <StatTile value={String(board.offers.offered)} label="OFFERED" />
          <StatTile value={String(board.offers.accepted)} label="ACCEPTED" tone="ok" />
        </Row>
        <Row gap={0}>
          <StatTile value={String(board.offers.declined)} label="TURNED DOWN" />
          {/* Counted apart from a decline on purpose — an offer that rang out
              while the rider was riding is not a refusal. */}
          <StatTile value={String(board.offers.expired)} label="RANG OUT" tone="warn" />
        </Row>
        {board.offers.note ? (
          <Body style={{ fontSize: t.fontSize.small }}>{board.offers.note}</Body>
        ) : null}
      </Card>
    </AppBarScreen>
  );
}

/**
 * Board 16's streak and the rung the rider is on.
 *
 * `label`, `tier_label` and `to_go_label` are **served strings**, rendered
 * verbatim. The app does not compose "4 more for the GH₵ 20 bonus" — support
 * who moves a rung must not have to ship an app to change what the rider is
 * told it is worth.
 *
 * With no campaign running this renders the streak alone, which is a fact
 * about the rider regardless of whether anybody is paying for it.
 */
function StreakCard({ board }: { board: IncentiveBoard }) {
  const t = useTheme();
  const router = useRouter();
  if (!board.streak.current && !board.streak.best && !board.program) return null;

  return (
    <Card>
      <Row style={{ justifyContent: "space-between" }}>
        <CardTitle>Delivery streak</CardTitle>
        {board.program ? <Pill label="BONUS ON" tone="pool" /> : null}
      </Row>

      <Row gap={0}>
        <StatTile value={String(board.streak.current)} label="IN A ROW" tone="ok" />
        <StatTile value={String(board.streak.best)} label="YOUR BEST" />
      </Row>

      {board.streak.label ? (
        <Body style={{ fontSize: t.fontSize.small }}>{board.streak.label}</Body>
      ) : null}

      {board.program ? (
        <>
          <Body style={{ fontSize: t.fontSize.small, color: t.muted }}>
            {board.today.tier_label}
            {board.today.to_go_label ? ` · ${board.today.to_go_label}` : ""}
          </Body>
          <SecondaryButton label="See the bonus ladder" onPress={() => router.push("/bonuses")} />
        </>
      ) : null}
    </Card>
  );
}
