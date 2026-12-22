/**
 * Incentives, the open board, SOS and help — the endpoints the boards drew
 * before the backend had them.
 *
 * Contract: `docs/rider-app-backend-contract.md` §6a and §6b.
 *
 * ## Why these are read, not computed
 *
 * The ladder, the "N more to go", the week's note and the streak label all
 * come back as **strings the server built**. That is not laziness: a bonus the
 * app computes and a bonus the platform pays are two numbers that will
 * disagree the first time an admin edits a rung, and the rider will be the one
 * who thinks they were short-changed. Same rule as `FareBreakdown` — the app
 * renders the working, it never does the working.
 *
 * ## The one thing to check before trusting a figure here
 *
 * `program` is **nullable**, and a null program is the honest answer when no
 * campaign is running. Rendering a zeroed ladder against a campaign that does
 * not exist has a rider chasing a bonus nobody will pay, so every screen must
 * branch on it rather than defaulting the fields.
 */
import {
  asCount,
  asDict,
  asDictOrNull,
  asFlag,
  asObjectList,
  asText,
  type Dict,
} from "@/lib/riderShape";
import { request, type Fetchers, type Result } from "@/lib/request";
import { normalizeActiveRide, type ActiveRide, type FareBreakdown } from "@/lib/riderOffersApi";
import { normalizeFare } from "@/lib/riderOffersApi";

// --- incentives (board 16's streak, the bonus screen) -----------------------

export type LadderRung = {
  label: string;
  bonus_ghs: string;
  min_trips: number;
  /** The rider has cleared this rung's bottom. */
  reached: boolean;
  /** The rung their current count actually sits on. Exactly one, or none. */
  current: boolean;
};

export type BonusAward = {
  id: string;
  kind: string;
  kind_label: string;
  program: string;
  tier_label: string;
  period_start: string;
  period_end: string;
  day_label: string;
  trips_counted: number;
  amount_ghs: string;
  /** accrued · approved · paid · void. Approved is **not** paid. */
  status: string;
  status_label: string;
  detail: string;
};

export type IncentiveBoard = {
  /** Null when no campaign is running — render the empty state, not zeroes. */
  program: {
    id: string;
    name: string;
    headline: string;
    window_label: string;
    note: string;
    express_only: boolean;
  } | null;
  today: {
    counted: number;
    /**
     * Shown beside `counted` on purpose. A rider who delivered eight bags and
     * reads "3 counted" needs to know the other five were outside the peak
     * window, not that the app lost them.
     */
    completed: number;
    tier_label: string;
    earned_ghs: string;
    next_label: string;
    next_bonus_ghs: string;
    to_go: number;
    to_go_label: string;
  };
  ladder: LadderRung[];
  week: {
    label: string;
    counted: number;
    target_trips: number;
    topup_ghs: string;
    awarded_ghs: string;
    to_go: number;
    note: string;
  };
  streak: { current: number; best: number; label: string };
  /** The ledger, so a rider can audit a bonus they think they missed. */
  awards: BonusAward[];
  note: string;
};

function normalizeRung(raw: unknown): LadderRung {
  const o = asDict(raw);
  return {
    label: asText(o.label),
    bonus_ghs: asText(o.bonus_ghs, "0.00"),
    min_trips: asCount(o.min_trips),
    reached: asFlag(o.reached),
    current: asFlag(o.current),
  };
}

function normalizeAward(raw: unknown): BonusAward {
  const o = asDict(raw);
  return {
    id: asText(o.id),
    kind: asText(o.kind),
    kind_label: asText(o.kind_label),
    program: asText(o.program),
    tier_label: asText(o.tier_label),
    period_start: asText(o.period_start),
    period_end: asText(o.period_end),
    day_label: asText(o.day_label),
    trips_counted: asCount(o.trips_counted),
    amount_ghs: asText(o.amount_ghs, "0.00"),
    status: asText(o.status),
    status_label: asText(o.status_label),
    detail: asText(o.detail),
  };
}

export function normalizeIncentiveBoard(raw: unknown): IncentiveBoard {
  const o = asDict(raw);
  const programRaw = asDictOrNull(o.program);
  const today = asDict(o.today);
  const week = asDict(o.week);
  const streak = asDict(o.streak);

  return {
    program: programRaw
      ? {
          id: asText(programRaw.id),
          name: asText(programRaw.name),
          headline: asText(programRaw.headline),
          window_label: asText(programRaw.window_label),
          note: asText(programRaw.note),
          express_only: asFlag(programRaw.express_only),
        }
      : null,
    today: {
      counted: asCount(today.counted),
      completed: asCount(today.completed),
      tier_label: asText(today.tier_label),
      earned_ghs: asText(today.earned_ghs, "0.00"),
      next_label: asText(today.next_label),
      next_bonus_ghs: asText(today.next_bonus_ghs),
      to_go: asCount(today.to_go),
      to_go_label: asText(today.to_go_label),
    },
    ladder: asObjectList(o.ladder, normalizeRung),
    week: {
      label: asText(week.label),
      counted: asCount(week.counted),
      target_trips: asCount(week.target_trips),
      topup_ghs: asText(week.topup_ghs, "0.00"),
      awarded_ghs: asText(week.awarded_ghs, "0.00"),
      to_go: asCount(week.to_go),
      note: asText(week.note),
    },
    streak: {
      current: asCount(streak.current),
      best: asCount(streak.best),
      label: asText(streak.label),
    },
    awards: asObjectList(o.awards, normalizeAward),
    note: asText(o.note),
  };
}

export function fetchIncentives(f: Fetchers): Promise<Result<IncentiveBoard>> {
  return request<IncentiveBoard>(
    () => f.get("/v1/rider/incentives/"),
    "Could not load your bonuses.",
    normalizeIncentiveBoard,
  );
}

// --- the open board (F2) ----------------------------------------------------

export type BoardJob = {
  job_id: string;
  reference: string;
  source_label: string;
  /** Always `open_board` here. Kept so one renderer can take both kinds. */
  claim_mode: string;
  is_express: boolean;
  is_cold_chain: boolean;
  posted_at: string;
  waiting_minutes: number;
  waiting_label: string;
  pickup: {
    pharmacy_name: string;
    branch_name: string;
    address: string;
    distance_km: string;
    eta_minutes: number | null;
    ready_label: string;
  };
  dropoff: { address: string; area: string; distance_km: string; eta_minutes: number | null };
  fare: FareBreakdown;
  surge_ghs: string;
  /** Why the fare is raised, in a sentence. Never "busy area" here. */
  surge_reason: string;
  /** The same fact at chip length, for the badge inside the fare tile. */
  surge_label: string;
};

export type OpenBoard = {
  can_claim: boolean;
  blocked_reason: string;
  count: number;
  jobs: BoardJob[];
  note: string;
};

function normalizeBoardJob(raw: unknown): BoardJob {
  const o = asDict(raw);
  const pickup = asDict(o.pickup);
  const dropoff = asDict(o.dropoff);
  const minutes = (value: unknown): number | null =>
    typeof value === "number" ? value : null;

  return {
    job_id: asText(o.job_id),
    reference: asText(o.reference),
    source_label: asText(o.source_label, "Open board"),
    claim_mode: asText(o.claim_mode, "open_board"),
    is_express: asFlag(o.is_express),
    is_cold_chain: asFlag(o.is_cold_chain),
    posted_at: asText(o.posted_at),
    waiting_minutes: asCount(o.waiting_minutes),
    waiting_label: asText(o.waiting_label),
    pickup: {
      pharmacy_name: asText(pickup.pharmacy_name),
      branch_name: asText(pickup.branch_name),
      address: asText(pickup.address),
      distance_km: asText(pickup.distance_km),
      eta_minutes: minutes(pickup.eta_minutes),
      ready_label: asText(pickup.ready_label),
    },
    dropoff: {
      address: asText(dropoff.address),
      area: asText(dropoff.area),
      distance_km: asText(dropoff.distance_km),
      eta_minutes: minutes(dropoff.eta_minutes),
    },
    fare: normalizeFare(o.fare),
    surge_ghs: asText(o.surge_ghs, "0.00"),
    surge_reason: asText(o.surge_reason),
    surge_label: asText(o.surge_label),
  };
}

export function fetchOpenBoard(f: Fetchers): Promise<Result<OpenBoard>> {
  return request<OpenBoard>(
    () => f.get("/v1/rider/offers/board/"),
    "Could not load the job board.",
    (data) => {
      const o = asDict(data);
      return {
        can_claim: asFlag(o.can_claim),
        blocked_reason: asText(o.blocked_reason),
        count: asCount(o.count),
        jobs: asObjectList(o.jobs, normalizeBoardJob),
        note: asText(o.note),
      };
    },
  );
}

/**
 * Claim a board job.
 *
 * Losing is routine: a **409** means another rider was a second faster, and it
 * is the same answer `acceptOffer` gives for the same situation, deliberately
 * with the same wording, so the app needs one piece of copy for one outcome.
 */
export function claimBoardJob(f: Fetchers, jobId: string): Promise<Result<ActiveRide>> {
  return request<ActiveRide>(
    () =>
      f.post(`/v1/rider/offers/board/${jobId}/claim/`, undefined, {
        // Same reasoning as accepting: a retry on a flaky Accra connection
        // must not take two bags.
        "Idempotency-Key": `rider-claim:${jobId}`,
      }),
    "Could not claim that job.",
    normalizeActiveRide,
  );
}

// --- SOS (F3) ---------------------------------------------------------------

export type SosReceipt = {
  reference: string;
  raised_at: string;
  job_reference: string;
  emergency_number: string;
  ops_number: string;
  note: string;
};

/**
 * Raise an emergency.
 *
 * Everything is optional, including the position, because a rider pressing
 * this is not in a position to fill in a form. The app still **dials 112
 * itself** rather than waiting on this call: a phone call must not depend on a
 * request succeeding, and on the roadside the request is the thing most likely
 * to fail.
 */
export function raiseSos(
  f: Fetchers,
  body: { kind?: string; detail?: string; latitude?: number; longitude?: number } = {},
): Promise<Result<SosReceipt>> {
  return request<SosReceipt>(
    () => f.post("/v1/rider/sos/", body),
    "Could not reach ops. Call 112 and the support number now.",
    (data) => {
      const o = asDict(data);
      return {
        reference: asText(o.reference),
        raised_at: asText(o.raised_at),
        job_reference: asText(o.job_reference),
        emergency_number: asText(o.emergency_number, "112"),
        ops_number: asText(o.ops_number),
        note: asText(o.note),
      };
    },
  );
}

// --- help (board 20) --------------------------------------------------------

export type HelpTopic = { key: string; label: string; answer: string };

export type HelpBoard = {
  topics: HelpTopic[];
  /** `phone`, `email`, `url` — checked against `rider_auth_service.support_contact()`. */
  support: { phone: string; email: string; url: string };
  emergency_number: string;
  rider_reference: string;
  note: string;
};

/**
 * Board 20's answers, **served**.
 *
 * The board shipped with written answers promising policy the platform never
 * agreed to — a 2 PM payout cut-off, a 12-hour code, a ping queue that does not
 * exist. Serving them means the wording a rider reads is the wording the
 * platform stands behind, and it can be corrected without an app release.
 */
export function fetchHelpTopics(f: Fetchers): Promise<Result<HelpBoard>> {
  return request<HelpBoard>(
    () => f.get("/v1/rider/help/topics/"),
    "Could not load help.",
    (data) => {
      const o = asDict(data);
      const support: Dict = asDict(o.support);
      return {
        topics: asObjectList(o.topics, (raw) => {
          const t = asDict(raw);
          return {
            key: asText(t.key),
            label: asText(t.label),
            answer: asText(t.answer),
          };
        }),
        support: {
          phone: asText(support.phone),
          email: asText(support.email),
          url: asText(support.url),
        },
        emergency_number: asText(o.emergency_number, "112"),
        rider_reference: asText(o.rider_reference),
        note: asText(o.note),
      };
    },
  );
}
