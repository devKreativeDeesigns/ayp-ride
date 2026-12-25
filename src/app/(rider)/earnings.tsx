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
import { hasMoney, isZeroMoney } from "@/lib/money";
import { View , Text, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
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
  SecondaryButton,
  type Tone,
} from "@/components/kit";
import { AppBarScreen, type AppBarTile } from "@/components/AppBar";
import {
  SheetBadge,
  SheetDismiss,
  SheetOption,
  SheetShell,
  SheetTitle,
} from "@/components/ActionSheet";
import { SectionHeader, StatusHero } from "@/components/decision";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery, useInvalidate } from "@/lib/useApi";
import {
  confirmPharmacyPayment,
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

/**
 * The board's own promise about where the numbers come from, and the one
 * sentence worth keeping in the bar on every state of this screen — including
 * the two that have no figures yet.
 */
const SUBTITLE = "Ledger · every row is server-computed";

/**
 * What the server said when the rider answered the "were you paid?" question
 * on one row. Kept per row id, because the answer is about that delivery.
 */
type Answered = { disputed: boolean; note: string; reference: string };

export default function EarningsScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api } = useRiderAuth();
  const invalidate = useInvalidate();
  const [period, setPeriod] = useState<Period>("Week");

  const { data, error, loading, refreshing, reload } = useApiQuery(
    qk.earnings("all"),
    fetchEarnings,
  );

  /*
   * Contract §8.3 — the rider's half of the branch payment path.
   *
   * On that path the platform pays the **pharmacy** and the pharmacy pays the
   * rider in cash. The pharmacy's own "Mark rider paid" is therefore the only
   * record that exists, and until now a rider who was never actually handed
   * the money had nowhere in this app to say so. `can_confirm_received` is the
   * server's own flag for "somebody has claimed to have paid you"; it is false
   * until then, so most rows carry no control at all — which is correct, and
   * why there is no greyed-out version of it.
   *
   * Three pieces of state, keyed by delivery, because the question is about one
   * delivery and a rider may answer several in a sitting:
   */
  /** The row whose "No" is waiting on the confirmation sheet. */
  const [asking, setAsking] = useState<EarningRow | null>(null);
  /** The delivery a POST is in flight for. */
  const [busyId, setBusyId] = useState("");
  /** The served outcome per delivery. */
  const [answers, setAnswers] = useState<Record<string, Answered>>({});
  /** The served failure per delivery. */
  const [failures, setFailures] = useState<Record<string, string>>({});

  /**
   * Post the answer.
   *
   * `row.id` is the right id and this was checked rather than assumed: the
   * route is `payouts/<uuid:pk>/confirm-received/`, the view looks the `pk` up
   * as `DeliveryJob.objects.get(pk=pk, rider=rider)`, and
   * `presenters.rider_earning_row` sets `"id": str(job.id)` — the same
   * `DeliveryJob` primary key. `job_reference` is the human reference and is
   * **not** what the URL matches.
   *
   * The `Result` is read. `confirmPharmacyPayment` never throws, so ignoring
   * its return would be a silent failure by construction — the exact mistake
   * `apply.tsx` shipped once with `uploadRiderDocument`.
   */
  const answer = async (row: EarningRow, received: boolean) => {
    setBusyId(row.id);
    setFailures((prev) => ({ ...prev, [row.id]: "" }));
    const result = await confirmPharmacyPayment(api, row.id, { received });
    setBusyId("");

    if (result.ok === false) {
      // The backend's own wording, never a paraphrase of it.
      setFailures((prev) => ({ ...prev, [row.id]: result.message }));
      return;
    }

    setAnswers((prev) => ({
      ...prev,
      [row.id]: {
        disputed: result.data.disputed,
        /*
         * Served, verbatim, and nothing of this screen's own. The dispute
         * branch sends the sentence that matters — that the pharmacy's record
         * still says paid and support now has both accounts. The confirmation
         * branch sends no `note` at all, only the envelope's own message, so
         * that is what is rendered there. Either way the rider reads the
         * server's words, and this screen never writes a sentence suggesting
         * the money is coming back.
         */
        note: result.data.note || result.message,
        reference: result.data.reference,
      },
    }));

    // The row's payment state can move under this answer, and the balance
    // card above reads the same payload.
    invalidate(qk.earnings("all"));
  };

  /** "Yes" posts straight away; "No" raises an incident, so it asks first. */
  const onAnswer = (row: EarningRow, received: boolean) => {
    if (received) {
      void answer(row, true);
      return;
    }
    setAsking(row);
  };

  if (loading && !data) {
    return (
      <AppBarScreen title="Earnings" subtitle={SUBTITLE}>
        <Loading label="Adding it up" />
      </AppBarScreen>
    );
  }

  if (error && !data) {
    return (
      <AppBarScreen title="Earnings" subtitle={SUBTITLE}>
        <ErrorCard message={error} onRetry={reload} />
      </AppBarScreen>
    );
  }

  /*
    **No payload, no figures.**

    This used to carry on with `data` optional and paper over the gap at each
    use site — `summary?.available_ghs ?? "0.00"`, and the same for the
    lifetime total. Those arms were unreachable in practice, because the
    normalizer already defaults every one of those fields, but an unreachable
    `"0.00"` is still a literal balance written by the app in the one file that
    handles money, sitting there to be copied. CLAUDE.md names that exact
    output — "renders a confident GH₵ 0.00 with nothing flagged".

    Returning here instead makes `data` non-optional for the whole render, so
    there is nothing left to default and no invented figure can reach the
    screen. A settled query with no payload is the empty state, which is the
    honest answer.
  */
  if (!data) {
    return (
      <AppBarScreen title="Earnings" subtitle={SUBTITLE} refreshing={refreshing} onRefresh={reload}>
        <EmptyState
          title="Nothing to add up yet"
          note="Your earnings appear here once you have finished a delivery."
        />
      </AppBarScreen>
    );
  }

  const summary = data.summary;
  const account = data.payout_account;
  const rows = data.rows;
  // The board shows the current period's figures; ours are served for today and
  // this week only, so Month and All read from the lifetime roll-up rather than
  // being computed here out of rows.
  const stats =
    period === "Today" ? data.today : period === "Week" ? data.this_week : undefined;

  /*
   * The three figures a rider glances at mid-shift, lifted into the bar.
   *
   * Every one of them is already fetched and already drawn further down this
   * screen — today's period block and the balance card. Nothing here is
   * computed: `net_ghs`, `drops` and `available_ghs` are served as they stand.
   * The balance repeats the hero card below deliberately, because the bar is
   * pinned and the card is the first thing to scroll away.
   */
  const tiles: AppBarTile[] = [
    { value: `GH₵${data.today.net_ghs}`, label: "TODAY" },
    { value: String(data.today.drops), label: "DROPS" },
    { value: `GH₵${data.summary.available_ghs}`, label: "BALANCE" },
  ];

  return (
    <>
      <AppBarScreen
        title="Earnings"
        subtitle={SUBTITLE}
        tiles={tiles}
        refreshing={refreshing}
        onRefresh={reload}
      >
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
              {summary.available_ghs}
            </Text>
          </Row>
          <MetaLabel>
            {`${summary.delivery_count} EARNINGS`}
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
          {/* Red: why the Cash out button above it is dead. Amber read as a
              footnote to a disabled button — the one line that explains it. */}
          {account?.is_payable === false && account.blocked_reason ? (
            <Body style={{ color: t.bad }}>{account.blocked_reason}</Body>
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
            {data.week_series.values.length ? <WeekBars series={data.week_series} /> : null}
          </Card>
        ) : (
          <Card>
            <CardTitle>Lifetime</CardTitle>
            <Row style={{ justifyContent: "space-between" }}>
              <MetaLabel>PAID OUT</MetaLabel>
              <Body style={{ color: t.ink }}>GH₵ {summary.paid_lifetime_ghs}</Body>
            </Row>
            <Row style={{ justifyContent: "space-between" }}>
              <MetaLabel>DELIVERIES</MetaLabel>
              <Body style={{ color: t.ink }}>{summary.delivery_count}</Body>
            </Row>
            {/*
              The board charts Month and All. Our payload carries seven days, so
              saying so is better than drawing a month-shaped chart out of a
              week's numbers.
            */}
            <MetaLabel>PICK TODAY OR WEEK TO SEE THE CHART</MetaLabel>
          </Card>
        )}

        {summary ? <Sources sources={summary.sources} /> : null}

        <SectionHeader
          title="Latest rows"
          action={rows.length ? `See all ${rows.length}` : undefined}
          onAction={() => router.push("/(rider)/jobs")}
        />

        {rows.length ? (
          rows
            .slice(0, 8)
            .map((row) => (
              <LedgerRow
                key={row.id}
                row={row}
                busy={busyId === row.id}
                answered={answers[row.id] ?? null}
                failure={failures[row.id] ?? ""}
                onAnswer={onAnswer}
              />
            ))
        ) : (
          <EmptyState
            title="No earnings yet"
            note="Every delivery you finish lands here with its own working."
          />
        )}

        <SecondaryButton label="Payout account" onPress={() => router.push("/payouts/account")} />
        <View style={{ height: 6 }} />
      </AppBarScreen>

      {/*
        The confirmation for "No, I was not paid", owned by this screen rather
        than by the row — one sheet, keyed on the row waiting for it, so a
        dialogue cannot outlive the card that raised it.

        It says what the dispute does **and what it does not do**. A rider who
        taps this expecting the platform to take the money back off the pharmacy
        and hand it over has been misled by the app: the platform was not in the
        room, and the backend says exactly that in the sentence it returns.
      */}
      <SheetShell visible={asking !== null} onClose={() => setAsking(null)}>
        {(close) => {
          const row = asking;
          if (!row) return null;
          const who = row.collect_from?.pharmacy_name || "";
          return (
            <>
              <SheetBadge label="Read this first" tone="warn" />
              <SheetTitle
                title={who ? `Tell us ${who} has not paid you?` : "Tell us you were not paid?"}
                note={
                  "This raises a dispute support will look at, with your name and this delivery on it. " +
                  "It does not change the record that says you were paid, and it is not a refund — " +
                  "the platform was not there and cannot know which account is right."
                }
              />
              <SheetOption
                icon={<Ionicons name="flag-outline" size={22} color={t.warn} />}
                label="Yes, raise it with support"
                note="Someone will look at this delivery and come back to you."
                tint={t.warn}
                onPress={() => close(() => void answer(row, false))}
              />
              <SheetDismiss label="Never mind" onPress={() => close()} />
            </>
          );
        }}
      </SheetShell>
    </>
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
      {hasMoney(sources.bonus_ghs) ? (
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

function LedgerRow({
  row,
  busy,
  answered,
  failure,
  onAnswer,
}: {
  row: EarningRow;
  busy: boolean;
  /** The served outcome, once this rider has answered. */
  answered: Answered | null;
  /** The served failure, if the answer did not land. */
  failure: string;
  onAnswer: (row: EarningRow, received: boolean) => void;
}) {
  const t = useTheme();
  const isTip = hasMoney(row.tip_ghs) && isZeroMoney(row.fare.net_ghs);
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
            {hasMoney(row.fare.platform_fee_percent)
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

      {/*
        The question comes **after** `collect_note` and the state pill, because
        those two served sentences are what explain why it is being asked at
        all — "The pharmacy has it. Collect from them." followed by "Did this
        money reach you?" reads as one thought.
      */}
      {row.can_confirm_received ? (
        <>
          {row.collect_note ? null : <Divider />}
          {answered ? (
            <>
              <Row gap={8} style={{ alignItems: "center" }}>
                <Pill
                  label={answered.disputed ? "DISPUTED" : "CONFIRMED"}
                  tone={answered.disputed ? "warn" : "ok"}
                />
                {answered.reference ? <MetaLabel>{answered.reference}</MetaLabel> : null}
              </Row>
              {/* Served, verbatim. */}
              <Body style={{ color: t.ink }}>{answered.note}</Body>
            </>
          ) : (
            <>
              {/*
                Neutral on purpose. The server sets `can_confirm_received` on
                any delivery that is no longer merely accrued, so this appears
                on a platform-pool row too, where the counterparty is the
                platform and not a pharmacy — "did your pharmacy pay you" would
                be the wrong question there. The pharmacy is named only where
                `collect_from` actually names one, which is the sheet.
              */}
              <MetaLabel color={t.muted}>DID THIS MONEY REACH YOU?</MetaLabel>
              {busy ? (
                /* One spinner for both answers. Showing it on the Yes button
                   while a dispute is in flight would name the wrong answer
                   back at a rider who had just chosen the other one. */
                <PrimaryButton label="Sending…" onPress={() => {}} loading />
              ) : (
                <Row gap={9}>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton label="Yes, I was paid" onPress={() => onAnswer(row, true)} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <SecondaryButton
                      label="No, I was not paid"
                      onPress={() => onAnswer(row, false)}
                    />
                  </View>
                </Row>
              )}
            </>
          )}
          {/* The served failure. A tap that reached nobody must not look like
              an answer that landed. */}
          {failure ? <Body style={{ color: t.bad }}>{failure}</Body> : null}
        </>
      ) : null}
    </Card>
  );
}
