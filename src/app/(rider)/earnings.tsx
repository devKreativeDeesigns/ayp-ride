/**
 * Board 15 · Earnings.
 *
 * Rebuilt to the board after `npm run design:extract -- Earnings.dc.html`
 * showed how far this screen had drifted from it. The board leads with an
 * **UNSETTLED BALANCE** card and a **Cash out** button, then the period
 * switcher, then **WHERE IT CAME FROM**, then **LATEST ROWS**. This screen led
 * with range tabs and stat tiles, and used none of the board's words.
 *
 * The board's wording wins, and it is better wording: "Ledger · every row is
 * server-computed" is a promise about where the numbers come from, which is
 * exactly what a rider staring at a balance wants to know.
 *
 * What the board could not express, and the contract does (§8): there are
 * **three** pots, not one, and the middle one is the one that matters.
 *
 * - **Unsettled** — pool-path money the platform owes them. Cash out acts here.
 * - **With your pharmacy** — branch-path money the platform has *already* paid
 *   the pharmacy. It exists, it is theirs, it is not in their hands, and the
 *   platform cannot pay it twice.
 * - **Still accruing** — delivered, not settled either way.
 *
 * So the board's single balance card is kept, and the pharmacy pot is given
 * its own hero rather than being folded in. A rider reading one number that
 * silently included money a pharmacy is holding would go to the wrong person
 * to ask for it.
 */
import { useState } from "react";
import { View , Text, Pressable } from "react-native";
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
  SecondaryButton,
  type Tone,
} from "@/components/kit";
import { SectionHeader, StatusHero } from "@/components/decision";
import { useTheme } from "@/theme";
import { qk, useApiQuery } from "@/lib/useApi";
import {
  fetchEarnings,
  type EarningRow,
  type EarningsSources,
  type PaymentState,
} from "@/lib/riderEarningsApi";

const STATE_TONE: Record<PaymentState, Tone> = {
  accrued: "idle",
  paid_to_pharmacy: "warn",
  paid_to_rider: "ok",
};

/** The board's four periods, in its own order and its own labels. */
const PERIODS = ["Today", "Week", "Month", "All"] as const;
type Period = (typeof PERIODS)[number];

export default function EarningsScreen() {
  const t = useTheme();
  const router = useRouter();
  const [period, setPeriod] = useState<Period>("Week");

  const { data, error, loading, reload } = useApiQuery(qk.earnings("all"), fetchEarnings);

  if (loading && !data) {
    return (
      <Screen>
        <ScreenHeader title="Earnings" subtitle="Ledger · every row is server-computed" />
        <Loading label="Adding it up" />
      </Screen>
    );
  }

  if (error && !data) {
    return (
      <Screen>
        <ScreenHeader title="Earnings" subtitle="Ledger · every row is server-computed" />
        <ErrorCard message={error} onRetry={reload} />
      </Screen>
    );
  }

  const summary = data?.summary;
  const account = data?.payout_account;
  const rows = data?.rows ?? [];
  // The board shows the current period's figures; ours are served for today and
  // this week only, so Month and All read from the lifetime roll-up rather than
  // being computed here out of rows.
  const stats =
    period === "Today"
      ? data?.today
      : period === "Week"
        ? data?.this_week
        : undefined;

  return (
    <Screen>
      <ScreenHeader title="Earnings" subtitle="Ledger · every row is server-computed" />

      {/* UNSETTLED BALANCE — the board's lead card, and its words. */}
      <Card>
        <MetaLabel>UNSETTLED BALANCE</MetaLabel>
        <Row gap={5} style={{ alignItems: "baseline" }}>
          <Text
            style={{
              fontFamily: t.fontFamily.montserratSemiBold,
              fontSize: t.fontSize.title,
              color: t.ink,
            }}
          >
            GH₵
          </Text>
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.displayLg,
              color: t.ink,
            }}
          >
            {summary?.available_ghs ?? "0.00"}
          </Text>
        </Row>
        <MetaLabel>
          {`${summary?.delivery_count ?? 0} EARNINGS${
            account?.is_payable === false && account.blocked_reason ? "" : ""
          }`}
        </MetaLabel>

        {/*
          `is_payable` and `blocked_reason` are served. The button is disabled
          on the server's answer, and the server's sentence is what explains it
          — an app-written reason could name a problem the backend did not.
        */}
        <PrimaryButton
          label="Cash out"
          onPress={() => router.push("/payouts/request")}
          disabled={account?.is_payable === false}
        />
        {account?.is_payable === false && account.blocked_reason ? (
          <Body style={{ color: t.warn }}>{account.blocked_reason}</Body>
        ) : null}
      </Card>

      {/*
        The pot the board has no card for. Contract §8.3: on the branch path the
        platform has paid the pharmacy and cannot pay again, so this money is
        never inside the balance above — and a rider needs to be told who is
        holding it and since when, or they will ask the wrong party.
      */}
      {summary && summary.awaiting_from_pharmacy_count > 0 ? (
        <StatusHero
          tone="warn"
          badge="₵"
          title="With your pharmacy"
          counterparty={`${summary.awaiting_from_pharmacy_count} ${
            summary.awaiting_from_pharmacy_count === 1 ? "delivery" : "deliveries"
          }`}
          amountLabel="To collect"
          amountGhs={summary.awaiting_from_pharmacy_ghs}
          note={
            summary.note ||
            "The platform has paid your pharmacy for these. Ask them, not us — each row below says when they were paid."
          }
        />
      ) : null}

      <Row gap={4}>
        {PERIODS.map((p) => (
          <PeriodTab key={p} label={p} on={period === p} onPress={() => setPeriod(p)} />
        ))}
      </Row>

      {stats ? (
        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <CardTitle>{`GH₵ ${stats.net_ghs}`}</CardTitle>
            <Pill label={`${stats.drops} DROPS`} tone="info" />
          </Row>
          <Row style={{ justifyContent: "space-between" }}>
            <MetaLabel>GROSS GH₵ {stats.gross_ghs}</MetaLabel>
            <MetaLabel>FEE GH₵ {stats.platform_fee_ghs}</MetaLabel>
            <MetaLabel>TIPS GH₵ {stats.tips_ghs}</MetaLabel>
          </Row>
          {data?.week_series.values.length ? <WeekBars series={data.week_series} /> : null}
        </Card>
      ) : (
        <Card>
          <CardTitle>Lifetime</CardTitle>
          <Row style={{ justifyContent: "space-between" }}>
            <MetaLabel>PAID OUT</MetaLabel>
            <Body style={{ color: t.ink }}>GH₵ {summary?.paid_lifetime_ghs ?? "0.00"}</Body>
          </Row>
          <Row style={{ justifyContent: "space-between" }}>
            <MetaLabel>DELIVERIES</MetaLabel>
            <Body style={{ color: t.ink }}>{summary?.delivery_count ?? 0}</Body>
          </Row>
          {/*
            The board charts Month and All. Our payload carries seven days, so
            saying so is better than drawing a month-shaped chart out of a
            week's numbers.
          */}
          <MetaLabel>THE SERVER SENDS SEVEN DAYS — PICK TODAY OR WEEK FOR THE CHART</MetaLabel>
        </Card>
      )}

      {summary ? <Sources sources={summary.sources} /> : null}

      <SectionHeader
        title="Latest rows"
        action={rows.length ? `See all ${rows.length}` : undefined}
        onAction={() => router.push("/(rider)/jobs")}
      />

      {rows.length ? (
        rows.slice(0, 8).map((row) => <LedgerRow key={row.id} row={row} />)
      ) : (
        <EmptyState
          title="No earnings yet"
          note="Every delivery you finish lands here with its own working."
        />
      )}

      <SecondaryButton label="Payout account" onPress={() => router.push("/payouts/account")} />
      <View style={{ height: 6 }} />
    </Screen>
  );
}

/** Board 15's period switcher: the selected pill carries `category.selected`. */
function PeriodTab({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        flex: 1,
        paddingVertical: 8,
        alignItems: "center",
        borderRadius: t.radius.lg,
        backgroundColor: on ? t.category.selected : "transparent",
      }}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: t.fontSize.body,
          color: on ? t.ink : t.muted,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * WHERE IT CAME FROM — the board's three categories.
 *
 * Rendered only when the server actually breaks it out. Summing the rows here
 * to fill the gap would put this app in the business of adding up money, and
 * the whole point of "every row is server-computed" is that it is not.
 */
function Sources({ sources }: { sources: EarningsSources }) {
  const t = useTheme();
  const router = useRouter();
  if (!sources.has_breakdown) return null;
  const lines = [
    { label: "Delivery fees", value: sources.delivery_ghs, colour: t.category.delivery },
    { label: "Tips · no fee", value: sources.tips_ghs, colour: t.category.tip },
    // The design calls this row "Express bonuses". The engine that pays it
    // (contract §6a) pays a daily ladder and a weekly top-up, neither tied to
    // express, so the row is named for what actually lands in it.
    { label: "Bonuses", value: sources.bonus_ghs, colour: t.category.express },
  ];
  return (
    <Card>
      <MetaLabel>WHERE IT CAME FROM</MetaLabel>
      {lines.map((line) => (
        <Row key={line.label} style={{ justifyContent: "space-between" }}>
          <Row gap={7}>
            <View
              style={{ width: 9, height: 9, borderRadius: 9, backgroundColor: line.colour }}
            />
            <Body style={{ color: t.ink }}>{line.label}</Body>
          </Row>
          <Body style={{ color: t.ink }}>{line.value}</Body>
        </Row>
      ))}
      {sources.note ? (
        <Body style={{ fontSize: t.fontSize.small, color: t.muted }}>{sources.note}</Body>
      ) : null}
      {/* A bonus figure with no way to see what earned it is a number a rider
          cannot check. The ladder and the ledger are one tap away. */}
      {sources.bonus_ghs !== "0.00" ? (
        <SecondaryButton label="Where the bonus came from" onPress={() => router.push("/bonuses")} />
      ) : null}
    </Card>
  );
}

/** Seven bars, Monday first, in GH₵ including tips — the served `week_series`. */
function WeekBars({ series }: { series: { labels: string[]; values: number[]; unit: string } }) {
  const t = useTheme();
  const max = Math.max(1, ...series.values);
  return (
    <Row gap={5} style={{ alignItems: "flex-end", height: 72 }}>
      {series.values.map((value, index) => (
        <View key={series.labels[index] ?? index} style={{ flex: 1, gap: 4, alignItems: "center" }}>
          <View
            style={{
              width: "100%",
              height: Math.max(3, (value / max) * 56),
              borderRadius: t.radius.xs,
              backgroundColor: t.brand.blue,
            }}
          />
          <MetaLabel>{(series.labels[index] ?? "").toUpperCase()}</MetaLabel>
        </View>
      ))}
    </Row>
  );
}

function LedgerRow({ row }: { row: EarningRow }) {
  const t = useTheme();
  const isTip = row.tip_ghs !== "0.00" && row.fare.net_ghs === "0.00";
  return (
    <Card>
      <Row gap={10}>
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 30,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: isTip ? t.category.tipTint : t.category.deliveryTint,
          }}
        >
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.body,
              color: isTip ? t.category.tip : t.category.delivery,
            }}
          >
            {isTip ? "T" : "D"}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Body style={{ color: t.ink }}>{row.dropoff_label || row.job_reference}</Body>
          <MetaLabel>
            {[row.job_reference, row.delivered_label, row.payment_state_label]
              .filter(Boolean)
              .join(" · ")
              .toUpperCase()}
          </MetaLabel>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.title,
              color: t.ink,
            }}
          >
            {row.fare.net_ghs}
          </Text>
          {/* The rate beside the fee, because the ledger is the screen a
              rider opens to argue with a payout — and two rows paying
              different fees on the same distance is the first thing they will
              notice. There are two rates (contract §7.0a) and this says which
              one this row was charged at. */}
          <MetaLabel>
            {row.fare.platform_fee_percent !== "0.00"
              ? `GROSS ${row.fare.gross_ghs} · FEE ${row.fare.platform_fee_ghs} (${row.fare.platform_fee_percent}%)`
              : `GROSS ${row.fare.gross_ghs} · FEE ${row.fare.platform_fee_ghs}`}
          </MetaLabel>
        </View>
      </Row>
      {row.collect_note ? (
        <>
          <Divider />
          <Row style={{ justifyContent: "space-between" }}>
            <Body>{row.collect_note}</Body>
            <Pill label={row.payment_state_label || ""} tone={STATE_TONE[row.payment_state]} />
          </Row>
        </>
      ) : null}
    </Card>
  );
}
