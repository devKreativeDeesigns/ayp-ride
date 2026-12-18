/**
 * Board 15 · Earnings analytics.
 *
 * Shows the three pots separately, because they mean different things to a
 * rider and conflating them is how trust is lost:
 *
 * - **Ready to request** — pool-path money the platform owes them.
 * - **With your pharmacy** — branch-path money the platform has already paid
 *   the pharmacy. It exists, it is theirs, and it is not in their hands yet.
 * - **Still accruing** — delivered but not yet settled either way.
 *
 * A single "balance" number would hide the middle case entirely, which is the
 * one a rider most needs to see. Contract §8.
 */
import { View } from "react-native";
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
  PrimaryButton,
  Row,
  Screen,
  ScreenHeader,
  StatTile,
  type Tone,
} from "@/components/kit";
import { useTheme } from "@/theme";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchEarnings, type PaymentState } from "@/lib/riderEarningsApi";

const STATE_TONE: Record<PaymentState, Tone> = {
  accrued: "idle",
  paid_to_pharmacy: "warn",
  paid_to_rider: "ok",
};

export default function EarningsScreen() {
  const t = useTheme();
  const router = useRouter();
  // One answer covers today, this week, the roll-up, the seven bars and the
  // rows, so there is no range to pick and nothing to refetch when one is
  // tapped. A range selector here would have been a control that did nothing.
  const { data: board, error, reload } = useApiQuery(qk.earnings("all"), fetchEarnings);

  if (error && !board) {
    return (
      <Screen>
        <ScreenHeader title="Earnings" />
        <ErrorCard message={error} onRetry={reload} />
      </Screen>
    );
  }

  if (!board) return <Screen><Loading label="Loading your earnings" /></Screen>;

  const s = board.summary;

  return (
    <Screen>
      <ScreenHeader title="Earnings" subtitle={s.note || undefined} />

      {/* Today and this week side by side, served as two blocks. */}
      <Card>
        <CardTitle>Today</CardTitle>
        <Row gap={0}>
          <StatTile value={String(board.today.drops)} label="DROPS" />
          <StatTile value={`GH₵${board.today.net_ghs}`} label="NET" tone="ok" />
          <StatTile value={`GH₵${board.today.tips_ghs}`} label="TIPS" tone="ok" />
        </Row>
        <Divider />
        <CardTitle>This week</CardTitle>
        <Row gap={0}>
          <StatTile value={String(board.this_week.drops)} label="DROPS" />
          <StatTile value={`GH₵${board.this_week.net_ghs}`} label="NET" tone="ok" />
          <StatTile value={`GH₵${board.this_week.tips_ghs}`} label="TIPS" tone="ok" />
        </Row>
      </Card>

      <Card>
        <Row gap={0}>
          <StatTile value={`GH₵${s.available_ghs}`} label="READY TO REQUEST" tone="ok" />
          <StatTile value={`GH₵${s.accrued_ghs}`} label="STILL ACCRUING" />
        </Row>

        {Number(s.awaiting_from_pharmacy_ghs) > 0 ? (
          <>
            <Divider />
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ gap: 2, flexShrink: 1 }}>
                <CardTitle>{`GH₵${s.awaiting_from_pharmacy_ghs} with your pharmacy`}</CardTitle>
                <Body style={{ fontSize: t.fontSize.small }}>
                  {`${s.awaiting_from_pharmacy_count} ${s.awaiting_from_pharmacy_count === 1 ? "delivery" : "deliveries"}. The platform has paid your pharmacy for these. Ask them for it — the dates are below as your record.`}
                </Body>
              </View>
            </Row>
          </>
        ) : null}

        <Divider />
        <Row gap={0}>
          <StatTile value={String(s.delivery_count)} label="DELIVERIES" />
          <StatTile value={`GH₵${s.tips_ghs}`} label="TIPS" tone="ok" />
          <StatTile value={`GH₵${s.paid_lifetime_ghs}`} label="PAID TO DATE" />
        </Row>
      </Card>

      {Number(s.available_ghs) > 0 ? (
        <PrimaryButton
          label={`Request GH₵${s.available_ghs}`}
          onPress={() => router.push("/payouts/request")}
        />
      ) : null}

      {board.rows.length === 0 ? (
        <EmptyState
          title="No finished deliveries yet"
          note="Go online and take your first job — what you earn shows up here the moment a delivery is handed over."
        />
      ) : null}

      {board.rows.map((row) => (
        <Card key={row.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <MetaLabel>{row.job_reference}</MetaLabel>
            <Pill
              label={row.payment_state_label || row.payment_state.replace(/_/g, " ").toUpperCase()}
              tone={STATE_TONE[row.payment_state]}
            />
          </Row>

          <Row style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
            <View style={{ gap: 2, flexShrink: 1 }}>
              <Body style={{ color: t.ink }}>{row.dropoff_label}</Body>
              <MetaLabel>{row.delivered_label.toUpperCase()}</MetaLabel>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Body style={{ color: t.ink, fontSize: t.fontSize.title }}>
                {`GH₵${row.fare.net_ghs}`}
              </Body>
              {row.tip_ghs !== "0.00" ? (
                <MetaLabel color={t.ok}>{`+ GH₵${row.tip_ghs} TIP`}</MetaLabel>
              ) : null}
            </View>
          </Row>

          {/* The branch path, spelled out. This is the line that stops a rider
              being quietly stranded. */}
          {row.collect_from ? (
            <>
              <Divider />
              <Body style={{ fontSize: t.fontSize.small }}>
                {row.paid_to_rider_on
                  ? `${row.collect_from.pharmacy_name} paid you on ${row.paid_to_rider_on}.`
                  : row.paid_to_pharmacy_on
                    ? `The platform paid ${row.collect_from.pharmacy_name} on ${row.paid_to_pharmacy_on}. Collect this from them.`
                    : `This was for ${row.collect_from.pharmacy_name}. They will pay you once the platform confirms the delivery.`}
              </Body>
            </>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
