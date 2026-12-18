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
import { asCount, asDict, asFlag, asList, asNullableText, asText, type Dict } from "@/lib/riderShape";
import { request, type Fetchers, type Result } from "@/lib/request";

/**
 * What the rider is paid, served pre-computed.
 *
 * **Never recompute a fee in this app.** The rider, the counter and the
 * dispatcher all read this block for the same delivery; if any of the three
 * multiplies the rate card itself they drift by a rounding step — and the
 * rider is the one who thinks they were short-paid. Render what is served.
 */
export type FareLine = { label: string; value: string };

export type FareBreakdown = {
  /**
   * The working, line by line, in the order a person adds it up. Frozen at
   * pricing time, so it still reconciles with the total after a branch changes
   * its rates. Render these rows; do not rebuild them from the scalars below.
   */
  lines: FareLine[];
  gross_ghs: string;
  platform_fee_ghs: string;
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
    lines: asList<FareLine>(o.lines),
    gross_ghs: asText(o.gross_ghs, "0.00"),
    platform_fee_ghs: asText(o.platform_fee_ghs, "0.00"),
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
};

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
 */
export function acceptOffer(f: Fetchers, offerId: string): Promise<Result<ActiveRide>> {
  return request<ActiveRide>(
    () => f.post(`/v1/rider/offers/${offerId}/accept/`),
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

export type RideEvent = {
  label: string;
  detail: string;
  state: "done" | "warn" | "todo";
  time_label: string;
};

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
    steps: asList<RideStep>(o.steps),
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
    events: asList<RideEvent>(o.events),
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
 * leave a customer waiting with nobody carrying it. An admin decides whether to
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
 * Position ping. Drives the customer's tracking screen (C1) and the admin's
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
