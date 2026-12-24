/**
 * Offers and the live ride — boards 10 · Request received, 11 · Offer detail,
 * 12 · Live delivery, 14 · Doorstep handover, 21 · Report a problem.
 *
 * Contract: `docs/rider-app-and-delivery-management.md` §7.1, §10.
 *
 * ## What the server owns here, and the app does not
 *
 * The **ride's state machine**. One endpoint — `POST rides/<id>/advance/` —
 * moves the bag along, and the server decides what "next" is from where the
 * ride actually is. The app renders `advance_label` on the button and trusts
 * `can_advance`. An app holding its own copy of the stage order is an app one
 * release behind every change to it.
 *
 * The **handover is not an advance**: finishing needs the customer's 4-digit
 * code, so it keeps `rides/<id>/delivered/` to itself.
 */
import {
  asCount,
  asDict,
  asFlag,
  asList,
  asNullableText,
  asObjectList,
  asText,
  type Dict,
} from "@/lib/riderShape";
import { request, type Fetchers, type Result } from "@/lib/request";

/**
 * What the rider is paid, served pre-computed.
 *
 * **Never recompute a fee in this app.** The rider, the counter and the
 * dispatcher all read this block for the same delivery; if any of the three
 * multiplies the rate card itself they drift by a rounding step — and the
 * rider is the one who thinks they were short-paid. Render what is served.
 */
export type FareLine = {
  label: string;
  /**
   * A signed decimal string. The platform-fee row arrives **negative**
   * (`"-2.80"`), because the lines are a sum a rider can add up and reach the
   * net at the bottom — see `negative`.
   */
  value: string;
  /**
   * True on a row that is taken off rather than added on.
   *
   * Flagged rather than inferred from a leading "-": the card colours this row
   * and prints a proper minus sign, and sniffing the string for a hyphen is
   * how a formatting change in the backend silently turns a deduction into an
   * addition on the phone.
   */
  negative: boolean;
};

function normalizeFareLine(raw: unknown): FareLine {
  const o = asDict(raw);
  return {
    label: asText(o.label),
    value: asText(o.value),
    negative: asFlag(o.negative),
  };
}

export type FareBreakdown = {
  /**
   * The working, line by line, in the order a person adds it up. Frozen at
   * pricing time, so it still reconciles with the total after a branch changes
   * its rates. Render these rows; do not rebuild them from the scalars below.
   */
  lines: FareLine[];
  gross_ghs: string;
  platform_fee_ghs: string;
  /**
   * The percentage the fee above was taken at, **frozen on the delivery**.
   *
   * Not today's rate card: support moving the pool rate must not change
   * what last week's delivery appears to have been worth. "0.00" on a job
   * priced before the split landed, and the card then prints "Platform fee"
   * with no percentage rather than a wrong one.
   */
  platform_fee_percent: string;
  /**
   * `platform`, `pharmacy`, or empty while nobody has accepted the job.
   *
   * Which of the two rates applied, and therefore the first thing anyone
   * adjudicating a short-pay claim needs. Contract §7.
   */
  fee_basis: string;
  /** Why this rate and not the other one, in the rider's own words. Served. */
  fee_basis_label: string;
  surge_ghs: string;
  /** Tips are the rider's in full — the platform fee never touches one. */
  tip_ghs: string;
  net_ghs: string;
  base_ghs: string;
  per_km_ghs: string;
  distance_ghs: string;
  express_ghs: string;
  /** True when the platform's minimum fare replaced the computed fee. */
  minimum_applied: boolean;
  customer_fee_ghs: string;
  pickup_distance_km: string;
  drop_distance_km: string;
  breakdown_note: string;
};

export function normalizeFare(raw: unknown): FareBreakdown {
  const o = asDict(raw);
  return {
    lines: asObjectList(o.lines, normalizeFareLine),
    gross_ghs: asText(o.gross_ghs, "0.00"),
    platform_fee_ghs: asText(o.platform_fee_ghs, "0.00"),
    platform_fee_percent: asText(o.platform_fee_percent, "0.00"),
    fee_basis: asText(o.fee_basis),
    fee_basis_label: asText(o.fee_basis_label),
    surge_ghs: asText(o.surge_ghs, "0.00"),
    tip_ghs: asText(o.tip_ghs, "0.00"),
    net_ghs: asText(o.net_ghs, "0.00"),
    base_ghs: asText(o.base_ghs, "0.00"),
    per_km_ghs: asText(o.per_km_ghs, "0.00"),
    distance_ghs: asText(o.distance_ghs, "0.00"),
    express_ghs: asText(o.express_ghs, "0.00"),
    minimum_applied: asFlag(o.minimum_applied),
    customer_fee_ghs: asText(o.customer_fee_ghs, "0.00"),
    pickup_distance_km: asText(o.pickup_distance_km, "0.00"),
    drop_distance_km: asText(o.drop_distance_km, "0.00"),
    breakdown_note: asText(o.breakdown_note),
  };
}

export type Coordinates = { latitude: number; longitude: number };

function normalizeCoords(raw: unknown): Coordinates | null {
  const o = asDict(raw);
  const lat = o.latitude;
  const lng = o.longitude;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  return { latitude: lat, longitude: lng };
}

/**
 * `platform` is a pool job routed by the dispatcher; `branch` is the rider's
 * own pharmacy. The distinction is not cosmetic — it decides how the rider gets
 * paid (§8), so the UI must always show it.
 */
export type OfferSource = "platform" | "branch";

export type OfferPickup = {
  pharmacy_name: string;
  branch_name: string;
  address: string;
  distance_km: string;
  ready_label: string;
  coordinates: Coordinates | null;
};

export type OfferDropoff = {
  address: string;
  area: string;
  distance_km: string;
  promised_label: string;
  coordinates: Coordinates | null;
};

export type RiderOffer = {
  id: string;
  job_id: string;
  reference: string;
  source: OfferSource;
  source_label: string;
  is_express: boolean;
  is_cold_chain: boolean;
  /** Seconds left before this offer cascades to the next rider. */
  seconds_left: number;
  expires_at: string | null;
  offered_at: string | null;
  pickup: OfferPickup;
  dropoff: OfferDropoff;
  fare: FareBreakdown;
  includes_surge: boolean;

  /**
   * Minutes to the pickup, and minutes for the trip itself.
   *
   * Teardown R3: **distance alone is not a decision.** Three kilometres across
   * Nsawam Road at 5 p.m. is not three kilometres, and until these were served
   * the card could only show a number that did not answer the question the
   * rider was actually asking. Both come from the dispatcher's own speed model
   * — the same one that ranks the chain — so the app never estimates a time.
   *
   * Null when the position needed to work it out is missing. The tile then
   * shows the distance alone rather than a guessed minute.
   */
  pickup_eta_minutes: number | null;
  trip_duration_minutes: number | null;

  /** What was added to the rider's net, over the normal fee. "0.00" if none. */
  surge_ghs: string;
  /**
   * Why there is a surge, in a sentence.
   *
   * On this platform it is never "busy area" and never a time of day: somebody
   * in support pressed "add a surge and offer it again" because nobody had
   * taken the bag.
   * The served wording says exactly that, which is also the honest signal that
   * this job has been going round for a while.
   */
  surge_reason: string;
  /** The same fact at chip length, for the badge inside the fare tile. */
  surge_label: string;

  /** When the job was posted — the board's "4 mins ago". */
  posted_at: string;
  /** `offered` here; `open_board` on a board job. One renderer takes both. */
  claim_mode: string;
};

/**
 * A served minute count, or null.
 *
 * Null and zero are different answers — "we could not work it out" against
 * "it is next door" — so a missing value must not collapse to 0 the way
 * `asCount` would. A rider reading "0 min to pickup" on a job across town has
 * been told something false by a default.
 */
function asMinutes(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizePickup(raw: unknown): OfferPickup {
  const o = asDict(raw);
  return {
    pharmacy_name: asText(o.pharmacy_name),
    branch_name: asText(o.branch_name),
    address: asText(o.address),
    distance_km: asText(o.distance_km, "0.00"),
    ready_label: asText(o.ready_label),
    coordinates: normalizeCoords(o.coordinates),
  };
}

function normalizeDropoff(raw: unknown): OfferDropoff {
  const o = asDict(raw);
  return {
    address: asText(o.address),
    area: asText(o.area),
    distance_km: asText(o.distance_km, "0.00"),
    promised_label: asText(o.promised_label),
    coordinates: normalizeCoords(o.coordinates),
  };
}

export function normalizeOffer(raw: unknown): RiderOffer {
  const o = asDict(raw);
  return {
    id: asText(o.id),
    job_id: asText(o.job_id),
    reference: asText(o.reference),
    source: (asText(o.source, "platform") as OfferSource),
    source_label: asText(o.source_label),
    is_express: asFlag(o.is_express),
    is_cold_chain: asFlag(o.is_cold_chain),
    seconds_left: asCount(o.seconds_left),
    expires_at: asNullableText(o.expires_at),
    offered_at: asNullableText(o.offered_at),
    pickup: normalizePickup(o.pickup),
    dropoff: normalizeDropoff(o.dropoff),
    fare: normalizeFare(o.fare),
    includes_surge: asFlag(o.includes_surge),
    pickup_eta_minutes: asMinutes(o.pickup_eta_minutes),
    trip_duration_minutes: asMinutes(o.trip_duration_minutes),
    surge_ghs: asText(o.surge_ghs, "0.00"),
    surge_reason: asText(o.surge_reason),
    surge_label: asText(o.surge_label),
    posted_at: asText(o.posted_at),
    claim_mode: asText(o.claim_mode, "offered"),
  };
}

export function fetchLiveOffers(f: Fetchers): Promise<Result<RiderOffer[]>> {
  return request<RiderOffer[]>(
    () => f.get("/v1/rider/offers/"),
    "Could not check for new offers.",
    (data) => asList<unknown>(asDict(data).offers).map(normalizeOffer),
  );
}

/**
 * Accepting is a race. Two riders can tap at once, so this resolves to exactly
 * one winner:
 *
 *   200 → won it, `data` is the ride
 *   409 → another rider got there first
 *
 * Treat 409 as a normal outcome with its own copy, never as an error to
 * apologise for — losing a race is routine, and the rider should just see the
 * next offer.
 *
 * ## Why the idempotency key
 *
 * A rider accepts on a phone, on Accra 4G, often while moving. The accept can
 * leave and its response never come back. Without a key the retry is a second,
 * indistinguishable accept, and the app cannot tell "my first one never
 * arrived" from "another rider won" — both look like 409. The rider is then
 * told they lost a race they actually won, and the bag sits assigned to them
 * on a screen that says it is gone.
 *
 * The key is `(rider, offer)` — one rider accepting one offer is the same
 * intent however many times it is sent, so a double tap and a network retry
 * collapse to the same key. It carries **no clock and no random part**, which
 * is what makes it stable across retries. The server may ignore the header
 * today; sending it is what makes the retry safe to add later, and it costs
 * nothing now.
 */
export function acceptOffer(f: Fetchers, offerId: string): Promise<Result<ActiveRide>> {
  return request<ActiveRide>(
    () => f.post(`/v1/rider/offers/${offerId}/accept/`, undefined, {
      "Idempotency-Key": `rider-accept:${offerId}`,
    }),
    "Could not accept that offer.",
    normalizeActiveRide,
  );
}

export function declineOffer(
  f: Fetchers,
  offerId: string,
  reason?: string,
): Promise<Result<Dict>> {
  return request<Dict>(
    () => f.post(`/v1/rider/offers/${offerId}/decline/`, reason ? { reason: reason } : {}),
    "Could not decline that offer.",
    (data) => asDict(data),
  );
}

// --- the live ride ---------------------------------------------------------

/** The server's own job statuses — the rail is drawn from these, in order. */
export type RideStage =
  | "assigned"
  | "at_pickup"
  | "on_the_road"
  | "at_the_door"
  | "delivered";

export type RideStep = { key: RideStage; label: string; done: boolean; current: boolean };

function normalizeRideStep(raw: unknown): RideStep {
  const o = asDict(raw);
  return {
    key: asText(o.key, "assigned") as RideStage,
    label: asText(o.label),
    done: asFlag(o.done),
    current: asFlag(o.current),
  };
}

export type RideEvent = {
  label: string;
  detail: string;
  state: "done" | "warn" | "todo";
  time_label: string;
};

function normalizeRideEvent(raw: unknown): RideEvent {
  const o = asDict(raw);
  return {
    label: asText(o.label),
    detail: asText(o.detail),
    state: asText(o.state, "todo") as RideEvent["state"],
    time_label: asText(o.time_label),
  };
}

export type ActiveRide = {
  id: string;
  job_id: string;
  reference: string;
  status: string;
  source: OfferSource;
  source_label: string;
  stage: RideStage;
  stage_label: string;
  /** The 5-dot progress rail. */
  steps: RideStep[];
  /** Server decides whether the rider may advance — never infer it from stage. */
  can_advance: boolean;
  /** What the one button says right now, e.g. "I have the bag". */
  advance_label: string;
  /** At the door the button becomes the code screen, not another advance. */
  needs_handover_code: boolean;
  handover_required: boolean;
  is_express: boolean;
  is_cold_chain: boolean;
  promised_at: string | null;
  promised_label: string;
  eta_at: string | null;
  eta_label: string;
  is_late: boolean;
  delay_label: string;
  pickup: OfferPickup & { phone_number: string };
  dropoff: OfferDropoff;
  customer: {
    /** First name and an initial — enough to ask for at a gate. */
    name: string;
    initials: string;
    /** The customer's own line. There is no relay service behind this yet. */
    phone_number: string;
    is_relay_number: boolean;
    note: string;
  };
  fare: FareBreakdown;
  events: RideEvent[];
};

export function normalizeActiveRide(raw: unknown): ActiveRide {
  const o = asDict(raw);
  const pickup = asDict(o.pickup);
  const customer = asDict(o.customer);
  return {
    id: asText(o.id),
    job_id: asText(o.job_id),
    reference: asText(o.reference),
    status: asText(o.status),
    source: (asText(o.source, "platform") as OfferSource),
    source_label: asText(o.source_label),
    stage: (asText(o.stage, "assigned") as RideStage),
    stage_label: asText(o.stage_label),
    steps: asObjectList(o.steps, normalizeRideStep),
    can_advance: asFlag(o.can_advance),
    advance_label: asText(o.advance_label),
    needs_handover_code: asFlag(o.needs_handover_code),
    handover_required: asFlag(o.handover_required, true),
    is_express: asFlag(o.is_express),
    is_cold_chain: asFlag(o.is_cold_chain),
    promised_at: asNullableText(o.promised_at),
    promised_label: asText(o.promised_label),
    eta_at: asNullableText(o.eta_at),
    eta_label: asText(o.eta_label),
    is_late: asFlag(o.is_late),
    delay_label: asText(o.delay_label),
    pickup: { ...normalizePickup(pickup), phone_number: asText(pickup.phone_number) },
    dropoff: normalizeDropoff(o.dropoff),
    customer: {
      name: asText(customer.name),
      initials: asText(customer.initials),
      phone_number: asText(customer.phone_number),
      is_relay_number: asFlag(customer.is_relay_number),
      note: asText(customer.note),
    },
    fare: normalizeFare(o.fare),
    events: asObjectList(o.events, normalizeRideEvent),
  };
}

export type CurrentRide = {
  has_ride: boolean;
  ride: ActiveRide | null;
  pending_offers: RiderOffer[];
};

/**
 * The home screen's one question, answered cheaply and polled: is there a bag
 * in this rider's hands, and is anything ringing.
 */
export function fetchActiveRide(f: Fetchers): Promise<Result<CurrentRide>> {
  return request<CurrentRide>(
    () => f.get("/v1/rider/ride/"),
    "Could not load your current delivery.",
    (data) => {
      const o = asDict(data);
      return {
        has_ride: asFlag(o.has_ride),
        // No ride in progress is a normal state, not an error.
        ride: o.ride ? normalizeActiveRide(o.ride) : null,
        pending_offers: asList<unknown>(o.pending_offers).map(normalizeOffer),
      };
    },
  );
}

/**
 * One ride, **by its id**.
 *
 * Not the same question as `fetchActiveRide`. That one asks "is there a bag in
 * my hands right now" and answers from `GET ride/`, so it returns whatever the
 * rider is carrying regardless of which ride was asked for. Pointing a screen
 * that has an id at it means a delivered ride from last Tuesday renders as the
 * live one — or as "no ride" — which is how `ride/[id]` came to ignore its own
 * route parameter.
 *
 * `GET rides/{id}/` serves `rider_ride_card` directly in `data`, with no
 * `has_ride` wrapper around it (contract §4).
 */
export function fetchRideById(f: Fetchers, rideId: string): Promise<Result<ActiveRide>> {
  return request<ActiveRide>(
    () => f.get(`/v1/rider/rides/${encodeURIComponent(rideId)}/`),
    "Could not load that delivery.",
    normalizeActiveRide,
  );
}

/** Moves the ride to its next stage. The server decides what "next" is. */
export function advanceRide(f: Fetchers, rideId: string): Promise<Result<ActiveRide>> {
  return request<ActiveRide>(
    () => f.post(`/v1/rider/rides/${rideId}/advance/`),
    "Could not update the delivery.",
    normalizeActiveRide,
  );
}

/**
 * The handover. The code comes from the customer (board C2), so a wrong code is
 * an expected outcome: surface `message` and let them try again rather than
 * treating it as a failure of the app.
 */
export function submitHandoverCode(
  f: Fetchers,
  rideId: string,
  code: string,
): Promise<Result<ActiveRide>> {
  return request<ActiveRide>(
    () => f.post(`/v1/rider/rides/${rideId}/delivered/`, { handover_code: code }),
    "Could not confirm the handover code.",
    normalizeActiveRide,
  );
}

/** Board 21's reasons. The server validates against exactly these. */
export const RIDE_PROBLEM_REASONS = [
  { code: "customer_unreachable", label: "Customer is not answering" },
  { code: "wrong_address", label: "The address is wrong" },
  { code: "bag_not_ready", label: "The bag was not ready at the counter" },
  { code: "vehicle_trouble", label: "Something is wrong with my vehicle" },
  { code: "accident", label: "I have had an accident" },
  { code: "unsafe", label: "It is not safe to go there" },
  { code: "other", label: "Something else" },
] as const;

export type RideProblemReason = (typeof RIDE_PROBLEM_REASONS)[number]["code"];

/**
 * Reporting a problem **does not** hand the delivery back.
 *
 * `ride_still_yours` is true and must be shown: a rider who reports a problem
 * is asking for help, and silently dropping the bag from their hands would
 * leave a customer waiting with nobody carrying it. Support decides whether to
 * reassign, and the rider is told.
 */
export function reportRideProblem(
  f: Fetchers,
  rideId: string,
  body: { reason_code: RideProblemReason; detail?: string },
): Promise<Result<{ reference: string; severity: string; ride_still_yours: boolean; note: string }>> {
  return request(
    () => f.post(`/v1/rider/rides/${rideId}/problem/`, body),
    "Could not send that report.",
    (data) => {
      const o = asDict(data);
      return {
        reference: asText(o.reference),
        severity: asText(o.severity),
        ride_still_yours: asFlag(o.ride_still_yours, true),
        note: asText(o.note),
      };
    },
  );
}

/**
 * Position ping. Drives the customer's tracking screen (C1) and support's
 * "GPS lost" watch — nine quiet minutes on a live bag raises that flag, so this
 * is the heartbeat. Fire-and-forget: a dropped ping must never interrupt the
 * rider, so callers ignore the result.
 *
 * It is the **rider's** position, not a ride's, so there is no ride id.
 */
export function pingLocation(
  f: Fetchers,
  position: Coordinates & { accuracy_m?: number },
): Promise<Result<Dict>> {
  return request<Dict>(
    () => f.post("/v1/rider/ping/", position),
    "Could not send your position.",
    (data) => asDict(data),
  );
}
