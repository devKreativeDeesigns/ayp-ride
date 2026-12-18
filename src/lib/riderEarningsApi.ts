/**
 * Earnings, payment state and payouts — boards 15 · Earnings analytics,
 * 16 · Performance, 17 · Payout request, 18 · Payout account.
 *
 * Contract: `docs/rider-app-and-delivery-management.md` §8.
 *
 * ## The part that is easy to get wrong
 *
 * A rider is paid by one of two routes, decided by who the delivery was for:
 *
 * - **Platform pool job** → the platform pays the rider directly, into their
 *   payout account, on the next batch an admin runs.
 * - **Own-branch job** → the platform pays the *pharmacy*, and the pharmacy
 *   pays the rider. The platform never pays this rider directly for it.
 *
 * The second route is where a rider can be stranded: the platform has paid, the
 * pharmacy holds the money, and without a record the rider has no recourse. So
 * the handoff is a tracked state — `payment_state` below. `paid_to_pharmacy`
 * means "the money exists and it is not yours yet", and the app says exactly
 * that, naming the pharmacy and the date, rather than a bare "Paid" the rider
 * will read as money in hand.
 *
 * `awaiting_from_pharmacy_ghs` is therefore **never** added into
 * `available_ghs`: the platform has already paid that out and cannot pay it
 * twice.
 */
import { asCount, asDict, asFlag, asList, asNullableText, asText, type Dict } from "@/lib/riderShape";
import { normalizeFare, type FareBreakdown, type OfferSource } from "@/lib/riderOffersApi";
import { request, type Fetchers, type Result } from "@/lib/request";

/**
 * Where a delivery's money has got to.
 *
 *   pool path:    accrued → paid_to_rider
 *   branch path:  accrued → paid_to_pharmacy → paid_to_rider
 */
export type PaymentState = "accrued" | "paid_to_pharmacy" | "paid_to_rider";

export type EarningRow = {
  id: string;
  job_reference: string;
  delivered_at: string | null;
  delivered_label: string;
  source: OfferSource;
  source_label: string;
  pickup_label: string;
  dropoff_label: string;
  fare: FareBreakdown;
  tip_ghs: string;
  payment_state: PaymentState;
  payment_state_label: string;
  /**
   * Who the rider must collect from. `null` on the pool path (the platform
   * pays them); set to the pharmacy while the branch path is mid-handoff.
   */
  collect_from: { pharmacy_id: string; pharmacy_name: string; branch_name: string } | null;
  collect_note: string;
  /** When the platform paid the pharmacy — the rider's evidence it is owed. */
  paid_to_pharmacy_on: string | null;
  paid_to_rider_on: string | null;
  /** False while nobody has claimed to have paid: nothing to confirm yet. */
  can_confirm_received: boolean;
};

function normalizeEarningRow(raw: unknown): EarningRow {
  const o = asDict(raw);
  const collect = asDict(o.collect_from);
  return {
    id: asText(o.id),
    job_reference: asText(o.job_reference),
    delivered_at: asNullableText(o.delivered_at),
    delivered_label: asText(o.delivered_label),
    source: (asText(o.source, "platform") as OfferSource),
    source_label: asText(o.source_label),
    pickup_label: asText(o.pickup_label),
    dropoff_label: asText(o.dropoff_label),
    fare: normalizeFare(o.fare),
    tip_ghs: asText(o.tip_ghs, "0.00"),
    payment_state: (asText(o.payment_state, "accrued") as PaymentState),
    payment_state_label: asText(o.payment_state_label),
    collect_from: o.collect_from
      ? {
          pharmacy_id: asText(collect.pharmacy_id),
          pharmacy_name: asText(collect.pharmacy_name),
          branch_name: asText(collect.branch_name),
        }
      : null,
    collect_note: asText(o.collect_note),
    paid_to_pharmacy_on: asNullableText(o.paid_to_pharmacy_on),
    paid_to_rider_on: asNullableText(o.paid_to_rider_on),
    can_confirm_received: asFlag(o.can_confirm_received),
  };
}

export type EarningsPeriod = {
  drops: number;
  gross_ghs: string;
  platform_fee_ghs: string;
  net_ghs: string;
  tips_ghs: string;
};

function normalizePeriod(raw: unknown): EarningsPeriod {
  const o = asDict(raw);
  return {
    drops: asCount(o.drops),
    gross_ghs: asText(o.gross_ghs, "0.00"),
    platform_fee_ghs: asText(o.platform_fee_ghs, "0.00"),
    net_ghs: asText(o.net_ghs, "0.00"),
    tips_ghs: asText(o.tips_ghs, "0.00"),
  };
}

export type EarningsSummary = {
  /** Requestable now: pool-path net the platform owes this rider. */
  available_ghs: string;
  /** Branch-path money a pharmacy holds. Kept out of `available_ghs`. */
  awaiting_from_pharmacy_ghs: string;
  awaiting_from_pharmacy_count: number;
  accrued_ghs: string;
  paid_lifetime_ghs: string;
  tips_ghs: string;
  delivery_count: number;
  note: string;
};

export type EarningsBoard = {
  today: EarningsPeriod;
  this_week: EarningsPeriod;
  awaiting_payout: { drops: number; net_ghs: string; tips_ghs: string };
  payout_account: { is_payable: boolean; blocked_reason: string };
  summary: EarningsSummary;
  /** Seven bars, Monday first, in GH₵ including tips. */
  week_series: { labels: string[]; values: number[]; unit: string };
  rows: EarningRow[];
  note: string;
};

export function fetchEarnings(f: Fetchers): Promise<Result<EarningsBoard>> {
  return request<EarningsBoard>(
    () => f.get("/v1/rider/earnings/"),
    "Could not load your earnings.",
    (data) => {
      const o = asDict(data);
      const s = asDict(o.summary);
      const awaiting = asDict(o.awaiting_payout);
      const account = asDict(o.payout_account);
      const series = asDict(o.week_series);
      return {
        today: normalizePeriod(o.today),
        this_week: normalizePeriod(o.this_week),
        awaiting_payout: {
          drops: asCount(awaiting.drops),
          net_ghs: asText(awaiting.net_ghs, "0.00"),
          tips_ghs: asText(awaiting.tips_ghs, "0.00"),
        },
        payout_account: {
          is_payable: asFlag(account.is_payable),
          blocked_reason: asText(account.blocked_reason),
        },
        summary: {
          available_ghs: asText(s.available_ghs, "0.00"),
          awaiting_from_pharmacy_ghs: asText(s.awaiting_from_pharmacy_ghs, "0.00"),
          awaiting_from_pharmacy_count: asCount(s.awaiting_from_pharmacy_count),
          accrued_ghs: asText(s.accrued_ghs, "0.00"),
          paid_lifetime_ghs: asText(s.paid_lifetime_ghs, "0.00"),
          tips_ghs: asText(s.tips_ghs, "0.00"),
          delivery_count: asCount(s.delivery_count),
          note: asText(s.note),
        },
        week_series: {
          labels: asList<string>(series.labels),
          values: asList<number>(series.values),
          unit: asText(series.unit, "GH₵"),
        },
        rows: asList<unknown>(o.rows).map(normalizeEarningRow),
        note: asText(o.note),
      };
    },
  );
}

// --- performance (board 16) ------------------------------------------------

/**
 * Measured, not graded.
 *
 * Every metric carries its **denominator** in `meta`. A rider arguing with a
 * number has to be able to see what it was divided by, otherwise "92%
 * acceptance" is just the app's opinion. Render `meta` under every value.
 */
export type PerformanceMetric = {
  key: "deliveries" | "acceptance" | "on_time" | "rating";
  label: string;
  /** Already formatted: "12", "86%", "4.8" or "—" when there is nothing to show. */
  value: string;
  meta: string;
  tone: "ok" | "warn" | "bad";
};

export type PerformanceBoard = {
  window_days: number;
  metrics: PerformanceMetric[];
  /** An offer that rang out is counted apart from one the rider turned down. */
  offers: {
    offered: number;
    accepted: number;
    declined: number;
    expired: number;
    note: string;
  };
  note: string;
};

export function fetchPerformance(f: Fetchers): Promise<Result<PerformanceBoard>> {
  return request<PerformanceBoard>(
    () => f.get("/v1/rider/performance/"),
    "Could not load your performance.",
    (data) => {
      const o = asDict(data);
      const offers = asDict(o.offers);
      return {
        window_days: asCount(o.window_days, 30),
        metrics: asList<PerformanceMetric>(o.metrics),
        offers: {
          offered: asCount(offers.offered),
          accepted: asCount(offers.accepted),
          declined: asCount(offers.declined),
          expired: asCount(offers.expired),
          note: asText(offers.note),
        },
        note: asText(o.note),
      };
    },
  );
}

// --- payout account (board 18) ---------------------------------------------

export type PayoutAccountKind = "mobile_money" | "bank";

export type PayoutAccount = {
  id: string;
  account_type: PayoutAccountKind;
  account_name: string;
  mobile_number: string;
  mobile_network: string;
  bank_name: string;
  account_number: string;
  is_primary: boolean;
  /** An admin has checked these numbers. Saving new ones clears it. */
  is_verified: boolean;
  verification_note: string;
};

function normalizePayoutAccount(raw: unknown): PayoutAccount {
  const o = asDict(raw);
  return {
    id: asText(o.id),
    account_type: (asText(o.account_type, "mobile_money") as PayoutAccountKind),
    account_name: asText(o.account_name),
    mobile_number: asText(o.mobile_number),
    mobile_network: asText(o.mobile_network),
    bank_name: asText(o.bank_name),
    account_number: asText(o.account_number),
    is_primary: asFlag(o.is_primary),
    is_verified: asFlag(o.is_verified),
    verification_note: asText(o.verification_note),
  };
}

export type PayoutAccountBoard = {
  accounts: PayoutAccount[];
  /** Whether the next batch can pay this rider at all. */
  is_payable: boolean;
  blocked_reason: string;
  networks: { value: string; label: string }[];
  note: string;
  /**
   * Shown **before** the rider edits anything: saving clears the verification
   * tick, so they should change these well before they expect to be paid.
   */
  change_note: string;
};

function normalizeAccountBoard(raw: unknown): PayoutAccountBoard {
  const o = asDict(raw);
  return {
    accounts: asList<unknown>(o.accounts).map(normalizePayoutAccount),
    is_payable: asFlag(o.is_payable),
    blocked_reason: asText(o.blocked_reason),
    networks: asList<{ value: string; label: string }>(o.networks),
    note: asText(o.note),
    change_note: asText(o.change_note),
  };
}

export function fetchPayoutAccounts(f: Fetchers): Promise<Result<PayoutAccountBoard>> {
  return request<PayoutAccountBoard>(
    () => f.get("/v1/rider/payout-accounts/"),
    "Could not load your payout account.",
    normalizeAccountBoard,
  );
}

/**
 * Mobile money needs a number and a network; a bank needs a name and an
 * account number. The server enforces that pairing, so a half-filled form
 * comes back as a field error rather than a saved half-account.
 */
export type PayoutAccountBody = {
  account_type: PayoutAccountKind;
  account_name: string;
  mobile_number?: string;
  mobile_network?: string;
  bank_name?: string;
  account_number?: string;
};

export function savePayoutAccount(
  f: Fetchers,
  body: PayoutAccountBody,
): Promise<Result<PayoutAccountBoard>> {
  return request<PayoutAccountBoard>(
    () => f.post("/v1/rider/payout-accounts/", body),
    "Could not save your payout account.",
    normalizeAccountBoard,
  );
}

// --- payouts (board 17) ----------------------------------------------------

export type PayoutHistoryRow = {
  id: string;
  batch_reference: string;
  delivery_count: number;
  gross_ghs: string;
  platform_fee_ghs: string;
  tips_ghs: string;
  net_ghs: string;
  status: string;
  failure_reason: string;
  /** Why a batch passed this rider over — usually an unverified account. */
  skip_reason: string;
  paid_at: string | null;
};

function normalizeHistoryRow(raw: unknown): PayoutHistoryRow {
  const o = asDict(raw);
  return {
    id: asText(o.id),
    batch_reference: asText(o.batch_reference),
    delivery_count: asCount(o.delivery_count),
    gross_ghs: asText(o.gross_ghs, "0.00"),
    platform_fee_ghs: asText(o.platform_fee_ghs, "0.00"),
    tips_ghs: asText(o.tips_ghs, "0.00"),
    net_ghs: asText(o.net_ghs, "0.00"),
    status: asText(o.status),
    failure_reason: asText(o.failure_reason),
    skip_reason: asText(o.skip_reason),
    paid_at: asNullableText(o.paid_at),
  };
}

/** One delivery whose money a pharmacy is holding. */
export type HeldByPharmacyRow = {
  id: string;
  reference: string;
  pharmacy_name: string;
  amount_ghs: string;
  paid_to_pharmacy_at: string | null;
  note: string;
};

export type PayoutBoard = {
  /** Pool-path money the platform owes. */
  owed: { deliveries: number; net_ghs: string; tips_ghs: string };
  /** Branch-path money a pharmacy owes. Listed apart, deliberately. */
  with_pharmacy: { deliveries: number; amount_ghs: string; rows: HeldByPharmacyRow[] };
  history: PayoutHistoryRow[];
  is_payable: boolean;
  blocked_reason: string;
  can_request: boolean;
  note: string;
};

export function fetchPayoutBoard(f: Fetchers): Promise<Result<PayoutBoard>> {
  return request<PayoutBoard>(
    () => f.get("/v1/rider/payouts/"),
    "Could not load your payouts.",
    (data) => {
      const o = asDict(data);
      const owed = asDict(o.owed);
      const held = asDict(o.with_pharmacy);
      return {
        owed: {
          deliveries: asCount(owed.deliveries),
          net_ghs: asText(owed.net_ghs, "0.00"),
          tips_ghs: asText(owed.tips_ghs, "0.00"),
        },
        with_pharmacy: {
          deliveries: asCount(held.deliveries),
          amount_ghs: asText(held.amount_ghs, "0.00"),
          rows: asList<Dict>(held.rows).map((r) => ({
            id: asText(r.id),
            reference: asText(r.reference),
            pharmacy_name: asText(r.pharmacy_name),
            amount_ghs: asText(r.amount_ghs, "0.00"),
            paid_to_pharmacy_at: asNullableText(r.paid_to_pharmacy_at),
            note: asText(r.note),
          })),
        },
        history: asList<unknown>(o.history).map(normalizeHistoryRow),
        is_payable: asFlag(o.is_payable),
        blocked_reason: asText(o.blocked_reason),
        can_request: asFlag(o.can_request),
        note: asText(o.note),
      };
    },
  );
}

/**
 * "Please pay me what has accrued."
 *
 * This **does not move money** — it puts the rider on the next batch an admin
 * runs. The amount is the server's, not the rider's: there is no partial
 * withdrawal, so there is nothing to type but a note. Promising payment inside
 * a tap would be a promise the platform cannot keep.
 */
export function requestPayout(f: Fetchers, note?: string): Promise<Result<{
  reference: string;
  requested_ghs: string;
  delivery_count: number;
  note: string;
}>> {
  return request(
    () => f.post("/v1/rider/payouts/request/", note ? { note } : {}),
    "Could not request your payment.",
    (data) => {
      const o = asDict(data);
      return {
        reference: asText(o.reference),
        requested_ghs: asText(o.requested_ghs, "0.00"),
        delivery_count: asCount(o.delivery_count),
        note: asText(o.note),
      };
    },
  );
}

/**
 * The rider answering a pharmacy's claim that it handed over branch-path money.
 *
 * `received: false` is the point of this call. The pharmacy's "Mark rider paid"
 * is otherwise the only record there is, and a rider who was never paid has
 * nowhere to say so. A dispute raises an incident an admin sees; it does **not**
 * reverse the pharmacy's record, because the platform was not in the room —
 * `note` says so, and the screen must not imply a refund.
 */
export function confirmPharmacyPayment(
  f: Fetchers,
  jobId: string,
  body: { received: boolean; note?: string },
): Promise<Result<{ reference: string; disputed: boolean; note: string }>> {
  return request(
    () => f.post(`/v1/rider/payouts/${jobId}/confirm-received/`, body),
    "Could not record that.",
    (data) => {
      const o = asDict(data);
      return {
        reference: asText(o.reference),
        disputed: asFlag(o.disputed),
        note: asText(o.note),
      };
    },
  );
}
