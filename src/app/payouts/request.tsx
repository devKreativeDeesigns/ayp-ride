/**
 * Board 17 · Payout request.
 *
 * Only **pool-path** money is requestable here. Branch-path money is paid to
 * the pharmacy and collected from them, so it deliberately does not appear as
 * a requestable balance — offering it here would promise the rider something
 * this screen cannot deliver. Contract §8.
 *
 * ## The amount field
 *
 * Board 17 drew one, and for a long time it was not shipped: the endpoint paid
 * everything owed and nothing else, so a field would have been a control that
 * did nothing. `payouts/request/` now takes an optional `amount_ghs`, so the
 * field is real — and it is **optional in the same way the endpoint is**:
 * empty asks for the whole balance, which is what most riders want and what
 * the big button still does.
 *
 * Two rules it keeps:
 *
 * - **The app does no arithmetic on money.** It does not halve the balance for
 *   a preset, and it does not subtract the ask from the balance to show what
 *   is left — `remaining_ghs` comes back from the server. GH₵ is decimal, and
 *   the one place a float's lost cent becomes a rider's lost cent is here.
 * - **The server refuses an over-ask, not the app.** A balance this screen
 *   loaded a minute ago is already stale; the refusal carries the real payable
 *   figure in its served message, and the screen renders that.
 */
import { useState } from "react";
import { hasMoney } from "@/lib/money";
import { useRouter } from "expo-router";
import { TextInput, View } from "react-native";
import {
  Body,
  Card,
  CardTitle,
  Divider,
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
import { StatusHero } from "@/components/decision";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchPayoutBoard, requestPayout } from "@/lib/riderEarningsApi";

/** The batch item's own statuses, from the server. */
const STATUS_TONE: Record<string, Tone> = {
  pending: "warn",
  processing: "info",
  paid: "ok",
  failed: "bad",
  skipped: "warn",
};

export default function PayoutRequestScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api } = useRiderAuth();

  const { data: board, error, refreshing, reload } = useApiQuery(qk.payouts, fetchPayoutBoard);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  /**
   * Board 17's "Request submitted" state. Held here rather than inferred from
   * a refetch: the request's own reference is the only thing a rider can quote
   * to ops, and a reloaded board does not carry it.
   */
  const [sent, setSent] = useState<{
    reference: string;
    requested_ghs: string;
    remaining_ghs: string;
    note: string;
  } | null>(null);
  /**
   * Empty means "everything owed". Held as the typed string, never parsed to a
   * number: it is sent as a string and the server does the decimal.
   */
  const [amount, setAmount] = useState("");

  const submit = async () => {
    setBusy(true);
    setSubmitError("");
    const result = await requestPayout(api, { amountGhs: amount.trim() || undefined });
    setBusy(false);
    if (result.ok === false) {
      setSubmitError(result.message);
      return;
    }
    setSent({
      reference: result.data.reference,
      requested_ghs: result.data.requested_ghs,
      remaining_ghs: result.data.remaining_ghs,
      note: result.data.note,
    });
    setAmount("");
    reload();
  };

  if (error && !board) {
    return (
      <AppBarScreen title="Request payment" onBack={() => router.back()}>
        <ErrorCard message={error} onRetry={reload} />
      </AppBarScreen>
    );
  }

  if (!board) {
    return (
      <AppBarScreen title="Request payment" onBack={() => router.back()}>
        <Loading label="Loading your payouts" />
      </AppBarScreen>
    );
  }

  /*
   * Two served figures, both already on the card below: what is requestable
   * and how many deliveries it came from. The branch-path pot is deliberately
   * **not** a tile — it is not requestable here (contract §8), and a figure in
   * the bar beside "ready to request" reads as though it were.
   */
  const tiles: AppBarTile[] = [
    { value: `GH₵${board.owed.net_ghs}`, label: "READY" },
    {
      value: String(board.owed.deliveries),
      label: board.owed.deliveries === 1 ? "DELIVERY" : "DELIVERIES",
    },
  ];

  return (
    <AppBarScreen
      title="Request payment"
      subtitle={board.note || undefined}
      onBack={() => router.back()}
      tiles={tiles}
      refreshing={refreshing}
      onRefresh={reload}
    >
      {submitError ? <ErrorCard message={submitError} /> : null}

      {sent ? (
        /*
          Asking is not being paid, and the confirmation has to say so in the
          same breath as it confirms. The reference is what ops asks for.
        */
        <StatusHero
          tone="ok"
          badge="✓"
          title="Request submitted"
          amountLabel="REQUESTED"
          amountGhs={sent.requested_ghs}
          counterparty={sent.reference}
          note={
            /* The remainder, from the server, appended rather than computed —
               a rider who asked for part of it needs to see what stayed
               behind, and the app must not do that subtraction. */
            `${
              sent.note ||
              "Support approves the request, then it joins the next payout batch. You will see it under past batches once it runs."
            }${
              hasMoney(sent.remaining_ghs)
                ? ` GH₵${sent.remaining_ghs} stays waiting.`
                : ""
            }`
          }
        />
      ) : null}

      <Card>
        <MetaLabel>READY TO REQUEST</MetaLabel>
        <CardTitle>{`GH₵${board.owed.net_ghs}`}</CardTitle>
        <Body style={{ fontSize: t.fontSize.small }}>
          {`${board.owed.deliveries} ${board.owed.deliveries === 1 ? "delivery" : "deliveries"}, tips included. This is platform-pool work only.`}
        </Body>

        {board.can_request ? (
          <>
            {/*
              Board 17's amount field. Numeric keypad, and the GH₵ outside the
              input so the rider never types a currency symbol the server then
              has to strip.
            */}
            <Row gap={9}>
              <MetaLabel color={t.muted}>GH₵</MetaLabel>
              <TextInput
                value={amount}
                onChangeText={setAmount}
                placeholder={`${board.owed.net_ghs} — all of it`}
                placeholderTextColor={t.faint}
                keyboardType="decimal-pad"
                inputMode="decimal"
                accessibilityLabel="Amount to request, or leave empty for all of it"
                style={{
                  flex: 1,
                  borderRadius: t.radius.card,
                  borderWidth: 1.5,
                  borderColor: t.border,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.bodyLg,
                  color: t.ink,
                  backgroundColor: t.surface,
                }}
              />
            </Row>
            <PrimaryButton
              label={
                busy
                  ? "Sending…"
                  : amount.trim()
                    ? `Ask to be paid GH₵${amount.trim()}`
                    : `Ask to be paid GH₵${board.owed.net_ghs}`
              }
              onPress={() => void submit()}
              loading={busy}
            />
          </>
        ) : (
          <>
            <Body style={{ color: t.warn }}>
              {board.blocked_reason || "There is nothing waiting to be paid."}
            </Body>
            <SecondaryButton
              label="Payout account"
              onPress={() => router.push("/payouts/account")}
            />
          </>
        )}

        {/* Said plainly: asking is not being paid. Support runs the batch, and
            the app must not imply a tap moves money. */}
        <Body style={{ fontSize: t.fontSize.small }}>
          Asking puts you on the next payout batch. It does not send money by itself — support
          runs the batch.
        </Body>
      </Card>

      {/* The branch path, kept as its own block. This money is not the
          platform's to pay twice, and a rider chasing it needs the date. */}
      {board.with_pharmacy.deliveries > 0 ? (
        <Card style={{ borderColor: t.warn, backgroundColor: t.warnTint }}>
          <CardTitle>{`GH₵${board.with_pharmacy.amount_ghs} is with your pharmacy`}</CardTitle>
          <Body style={{ color: t.ink, fontSize: t.fontSize.small }}>
            The platform has already paid for these deliveries. Your pharmacy holds the money and
            hands it to you — the dates below are your record.
          </Body>
          <Divider />
          {board.with_pharmacy.rows.map((row) => (
            <Row key={row.id} style={{ justifyContent: "space-between" }}>
              <View style={{ flexShrink: 1 }}>
                <Body style={{ color: t.ink }}>{row.pharmacy_name}</Body>
                <MetaLabel>
                  {row.paid_to_pharmacy_at
                    ? `PAID TO THEM ${row.paid_to_pharmacy_at.slice(0, 10)}`
                    : row.reference}
                </MetaLabel>
              </View>
              <Body style={{ color: t.ink }}>{`GH₵${row.amount_ghs}`}</Body>
            </Row>
          ))}
        </Card>
      ) : null}

      {board.history.length ? <CardTitle>Past batches</CardTitle> : null}

      {board.history.map((row) => (
        <Card key={row.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <MetaLabel>{row.batch_reference}</MetaLabel>
            <Pill label={row.status.toUpperCase()} tone={STATUS_TONE[row.status] ?? "idle"} />
          </Row>
          <Row style={{ justifyContent: "space-between" }}>
            <Body>{`${row.delivery_count} ${row.delivery_count === 1 ? "delivery" : "deliveries"}`}</Body>
            <Body style={{ color: t.ink, fontSize: t.fontSize.title }}>{`GH₵${row.net_ghs}`}</Body>
          </Row>
          {hasMoney(row.tips_ghs) ? (
            <MetaLabel color={t.ok}>{`INCLUDES GH₵${row.tips_ghs} IN TIPS`}</MetaLabel>
          ) : null}
          {row.paid_at ? <MetaLabel>{`PAID ${row.paid_at.slice(0, 10)}`}</MetaLabel> : null}
          {row.failure_reason ? <Body style={{ color: t.bad }}>{row.failure_reason}</Body> : null}
          {/* Why a batch passed this rider over — usually an unverified
              account. A silent skip is how a rider waits for nothing. */}
          {row.skip_reason ? <Body style={{ color: t.warn }}>{row.skip_reason}</Body> : null}
        </Card>
      ))}
    </AppBarScreen>
  );
}
