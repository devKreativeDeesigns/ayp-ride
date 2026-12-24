/**
 * The fee arithmetic, shown in full.
 *
 * This exists because a rider who cannot check the sum does not trust the
 * payout. Every line the backend used is listed, in order, ending in the net —
 * so a rider, a pharmacy and support looking at the same delivery all see the
 * same working.
 *
 * Nothing here is computed. Every figure is a served string. See
 * `docs/rider-app-and-delivery-management.md` §7.1.
 *
 * ## The platform fee is a line, not a footnote
 *
 * Board 11 draws it **inside** the working — "Platform fee · 20%" with a minus
 * in front — and then Net under the rule. This card used to print the fee as a
 * row of its own below a separate "Total", which meant the lines a rider added
 * up did not reach the number beneath them, and the percentage appeared
 * nowhere at all. Both are now served: the deduction arrives as a negative
 * line flagged `negative`, and `platform_fee_percent` is the rate **frozen on
 * that delivery**, not today's.
 *
 * ## Why the rate is worth showing
 *
 * There are two (contract §7): a pool rider and a pharmacy's own rider are
 * charged differently, because the platform does different amounts of work for
 * the same bag. `fee_basis_label` says which applied and why. Without it, two
 * riders comparing nets on the same job conclude one of them is being cheated.
 */
import { Text, View } from "react-native";
import { hasMoney } from "@/lib/money";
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
  /*
    Board 11 puts `#B01226` on **both halves** of the platform-fee row — the
    label as well as the figure — so the deduction reads as one thing rather
    than a red number beside a grey word. Every other row keeps the board's
    `#40464F` label against an ink value.
  */
  const labelColour = tone === "bad" ? t.bad : t.muted;
  return (
    <Row style={{ justifyContent: "space-between" }}>
      <Body style={{ color: labelColour, flexShrink: 1 }}>{label}</Body>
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
            <Line
              key={line.label}
              label={line.label}
              /* A negative line arrives as "-2.80". The minus is reprinted as a
                 proper one and put outside the currency, which is where a
                 person writes it; `negative` is the flag, never a hyphen
                 sniffed out of the string. */
              value={
                line.negative
                  ? `\u2212 GH\u20b5${line.value.replace(/^-/, "")}`
                  : `GH\u20b5${line.value}`
              }
              tone={line.negative ? "bad" : undefined}
            />
          ))
        ) : (
          <Line label="Delivery fee" value={`GH\u20b5${fare.gross_ghs}`} tone="muted" />
        )}
        {hasMoney(tipGhs) && !fare.lines.some((l) => l.label === "Customer tip") ? (
          <Line label="Customer tip" value={`GH\u20b5${tipGhs}`} tone="ok" />
        ) : null}
        {/* Only drawn when the served lines did not already carry the fee —
            a thin payload must still account for the gap between gross and
            net rather than printing two numbers that do not reconcile. */}
        {!fare.lines.some((l) => l.negative) && hasMoney(fare.platform_fee_ghs) ? (
          <Line
            label={
              hasMoney(fare.platform_fee_percent)
                ? `Platform fee \u00b7 ${fare.platform_fee_percent}%`
                : "Platform fee"
            }
            value={`\u2212 GH\u20b5${fare.platform_fee_ghs}`}
            tone="bad"
          />
        ) : null}
      </View>

      <Divider />

      <Line label="Your net" value={`GH\u20b5${fare.net_ghs}`} strong />

      {/* Which of the two rates applied, and why. Served copy. */}
      {fare.fee_basis_label ? (
        <Body style={{ fontSize: t.fontSize.small, color: t.muted }}>
          {fare.fee_basis_label}
        </Body>
      ) : null}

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
