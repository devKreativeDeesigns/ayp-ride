/**
 * Board 16 · Performance.
 *
 * A new rider has **no** rating, not a zero — `rating` is nullable for exactly
 * that reason. Showing "0.0" to someone on their first day is both wrong and
 * demoralising.
 */
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  Loading,
  Row,
  Screen,
  ScreenHeader,
  StatTile,
} from "@/components/kit";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchPerformance } from "@/lib/riderEarningsApi";

export default function PerformanceScreen() {
  const { data: board, error, reload } = useApiQuery(qk.performance, fetchPerformance);

  if (error && !board) {
    return (
      <Screen>
        <ScreenHeader title="Performance" />
        <ErrorCard message={error} onRetry={reload} />
      </Screen>
    );
  }

  if (!board) return <Screen><Loading label="Loading your score" /></Screen>;

  return (
    <Screen>
      <ScreenHeader title="Performance" subtitle={board.note || undefined} />

      {/* Every metric with its denominator beside it, as served. Nothing here
          is a score: a rider arguing with a number has to be able to see what
          it was divided by, which is what `meta` is. */}
      <Card>
        <Row gap={0}>
          {board.metrics.slice(0, 2).map((metric) => (
            <StatTile
              key={metric.key}
              value={metric.value}
              label={metric.label.toUpperCase()}
              tone={metric.tone === "ok" ? "ok" : metric.tone === "warn" ? "warn" : "idle"}
            />
          ))}
        </Row>
        <Row gap={0}>
          {board.metrics.slice(2).map((metric) => (
            <StatTile
              key={metric.key}
              value={metric.value}
              label={metric.label.toUpperCase()}
              tone={metric.tone === "ok" ? "ok" : metric.tone === "warn" ? "warn" : "idle"}
            />
          ))}
        </Row>
      </Card>

      {board.metrics.map((metric) => (
        <Card key={metric.key}>
          <Row style={{ justifyContent: "space-between" }}>
            <CardTitle>{metric.label}</CardTitle>
            <CardTitle>{metric.value}</CardTitle>
          </Row>
          {metric.meta ? <Body style={{ fontSize: 11 }}>{metric.meta}</Body> : null}
        </Card>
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
        {board.offers.note ? <Body style={{ fontSize: 11 }}>{board.offers.note}</Body> : null}
      </Card>

    </Screen>
  );
}
