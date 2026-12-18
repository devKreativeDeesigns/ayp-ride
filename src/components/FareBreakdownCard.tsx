/**
 * The fee arithmetic, shown in full.
 *
 * This exists because a rider who cannot check the sum does not trust the
 * payout. Every line the backend used is listed, in order, ending in the net —
 * so a rider, a pharmacy and an admin looking at the same delivery all see the
 * same working.
 *
 * Nothing here is computed. Every figure is a served string. See
 * `docs/rider-app-and-delivery-management.md` §7.1.
 */
import { Text, View } from "react-native";
import { Body, Card, CardTitle, Divider, MetaLabel, Row } from "@/components/kit";
import { useTheme } from "@/theme";
import type { FareBreakdown } from "@/lib/riderOffersApi";

function Line({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: "ink" | "muted" | "bad" | "ok";
}) {
  const t = useTheme();
  const colour = tone === "bad" ? t.bad : tone === "ok" ? t.ok : tone === "muted" ? t.muted : t.ink;
  return (
    <Row style={{ justifyContent: "space-between" }}>
      <Body style={{ color: t.muted, flexShrink: 1 }}>{label}</Body>
      <Text
        style={{
          fontFamily: strong ? t.fontFamily.montserratExtraBold : t.fontFamily.montserrat,
          fontSize: strong ? t.fontSize.title : t.fontSize.body,
          color: colour,
        }}
      >
        {value}
      </Text>
    </Row>
  );
}

export function FareBreakdownCard({
  fare,
  tipGhs,
  title = "What you earn",
}: {
  fare: FareBreakdown;
  tipGhs?: string;
  title?: string;
}) {
  const t = useTheme();

  return (
    <Card>
      <CardTitle>{title}</CardTitle>

      {/* Served rows, rendered as sent. The server froze this working at
          pricing time; rebuilding it here from the rate card would show a
          rider lines that no longer add up to their own total. */}
      <View style={{ gap: 6 }}>
        {fare.lines.length ? (
          fare.lines.map((line) => (
            <Line key={line.label} label={line.label} value={`GH\u20b5${line.value}`} />
          ))
        ) : (
          <Line label="Delivery fee" value={`GH\u20b5${fare.gross_ghs}`} tone="muted" />
        )}
        {tipGhs && tipGhs !== "0.00" && !fare.lines.some((l) => l.label === "Customer tip") ? (
          <Line label="Customer tip" value={`GH\u20b5${tipGhs}`} tone="ok" />
        ) : null}
      </View>

      <Divider />

      <Line label="Total for this delivery" value={`GH\u20b5${fare.gross_ghs}`} />
      <Line
        label="Platform fee"
        value={`\u2212 GH\u20b5${fare.platform_fee_ghs}`}
        tone="bad"
      />

      <Divider />

      <Line label="Your net" value={`GH\u20b5${fare.net_ghs}`} strong />

      {fare.breakdown_note ? (
        <View
          style={{
            backgroundColor: t.surfaceSunken,
            borderRadius: t.radius.pill,
            paddingVertical: 8,
            paddingHorizontal: 11,
          }}
        >
          <MetaLabel>{fare.breakdown_note}</MetaLabel>
        </View>
      ) : null}
    </Card>
  );
}
