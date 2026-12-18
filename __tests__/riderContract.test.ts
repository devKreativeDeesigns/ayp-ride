/**
 * The normalizers against **real server payloads**.
 *
 * This is the one test that catches the bug class that blanked every delivery
 * screen in the web frontend: a normalizer plucking a field by a name the API
 * never sends. That failure is silent — `undefined` falls through to a `??`
 * default, nothing throws, nothing type-errors, and the screen renders a
 * confident GH₵ 0.00. So the fixtures below are copied from the Django
 * presenters (`delivery/presenters.py`) and views (`delivery/rider_views.py`),
 * not from these types. If the backend renames a field, this test fails here
 * rather than a rider seeing a blank card in Accra.
 */
import { normalizeAccess, normalizeStart } from "@/lib/riderAuthApi";
import { normalizeOffer, normalizeActiveRide, normalizeFare } from "@/lib/riderOffersApi";
import { normalizeRiderProfile } from "@/lib/riderProfileApi";

// --- fixtures, as the server sends them -----------------------------------

const FARE = {
  lines: [
    { label: "Base fare", value: "8.00" },
    { label: "Distance · 4.30 km × GH₵ 1.20", value: "5.16" },
  ],
  gross_ghs: "13.16",
  platform_fee_ghs: "1.97",
  surge_ghs: "0.00",
  tip_ghs: "2.00",
  net_ghs: "13.19",
  base_ghs: "8.00",
  per_km_ghs: "1.20",
  distance_ghs: "5.16",
  express_ghs: "0.00",
  minimum_applied: false,
  customer_fee_ghs: "13.16",
  pickup_distance_km: "0.80",
  drop_distance_km: "4.30",
  breakdown_note: "GH₵ 13.16 for the drop, less GH₵ 1.97 platform fee. Tips are yours whole.",
};

const OFFER = {
  id: "11111111-1111-1111-1111-111111111111",
  job_id: "22222222-2222-2222-2222-222222222222",
  reference: "DLV-000123",
  source: "platform",
  source_label: "Platform pool",
  is_express: false,
  is_cold_chain: false,
  seconds_left: 42,
  expires_at: "2026-12-14T11:30:00+00:00",
  offered_at: "2026-12-14T11:29:18+00:00",
  pickup: {
    pharmacy_name: "Osu Pharmacy",
    branch_name: "Oxford Street",
    address: "18 Oxford Street, Osu",
    distance_km: "0.80",
    ready_label: "Bag ready 11:28",
    coordinates: { latitude: 5.556, longitude: -0.182 },
  },
  dropoff: {
    address: "Flat 4, Ring Road East",
    area: "Labone",
    distance_km: "4.30",
    promised_label: "12:05",
    coordinates: { latitude: 5.57, longitude: -0.17 },
  },
  fare: FARE,
  includes_surge: false,
};

const RIDE = {
  id: "22222222-2222-2222-2222-222222222222",
  job_id: "22222222-2222-2222-2222-222222222222",
  reference: "DLV-000123",
  status: "at_pickup",
  source: "platform",
  source_label: "Platform pool",
  stage: "at_pickup",
  stage_label: "At the counter",
  steps: [
    { key: "assigned", label: "Go to the pharmacy", done: true, current: false },
    { key: "at_pickup", label: "At the counter", done: false, current: true },
  ],
  can_advance: true,
  advance_label: "I have the bag",
  needs_handover_code: false,
  handover_required: true,
  is_express: false,
  is_cold_chain: false,
  promised_at: "2026-12-14T12:05:00+00:00",
  promised_label: "12:05",
  eta_at: null,
  eta_label: "—",
  is_late: false,
  delay_label: "on time",
  pickup: { ...OFFER.pickup, phone_number: "0302123456" },
  dropoff: OFFER.dropoff,
  customer: {
    name: "Ama B.",
    initials: "AB",
    phone_number: "0244000111",
    is_relay_number: false,
    note: "Flat 4, Ring Road East",
  },
  fare: FARE,
  events: [{ label: "Rider assigned", detail: "", state: "done", time_label: "11:29" }],
};

const PROFILE = {
  id: "33333333-3333-3333-3333-333333333333",
  reference: "RDR-0007",
  name: "Kofi Asare",
  initials: "KA",
  phone_number: "+233244000222",
  photo_url: null,
  city: "Accra",
  status: "approved",
  status_label: "Approved",
  access: {
    state: "approved",
    label: "Approved",
    can_ride: true,
    can_apply: false,
    note: "You can go on shift and take offers.",
  },
  offer_eligibility: {
    can_receive_offers: false,
    reason_code: "offline",
    reason: "You are offline. Go on shift to start getting offers.",
    blocking_documents: [],
    expiring_soon: [
      { kind: "insurance", label: "Motor insurance", expires_on: "2026-12-20", days_left: 6 },
    ],
  },
  documents: [
    {
      kind: "ghana_card",
      label: "Ghana Card",
      hint: "Both sides, in one photo if you can",
      required: true,
      detail: "GHA-000111222-3",
      reference_number: "GHA-000111222-3",
      reference_label: "Card number",
      wants_reference: true,
      verified: true,
      has_file: true,
      filename: "card.jpg",
      file_url: "https://example.test/signed",
      uploaded_at: "2026-11-02T09:00:00+00:00",
      expires_at: null,
      expiring_soon: false,
    },
  ],
  pharmacy: null,
  dispatch_scope: "platform",
  dispatch_scope_label: "Platform pool",
  dispatch_scope_locked: true,
  dispatch_scope_note: "An admin sets where your work comes from. Ask the office to change it.",
  vehicle: {
    vehicle_type: "motorcycle",
    vehicle_type_label: "Motorcycle",
    vehicle_colour: "Blue",
    bike_name: "",
    vehicle_brand: "Honda",
    vehicle_model: "CG 125",
    year_of_make: "2021",
    vehicle_plate: "GR 4821-24",
    summary_label: "Honda · CG 125 · 2021 · Blue · GR 4821-24",
  },
  is_online: false,
  on_shift: false,
  shift_started_at: null,
  shift_label: "Off shift",
};

// --- the tests -------------------------------------------------------------

describe("the fare, as the server sends it", () => {
  it("keeps the served working rather than rebuilding the sum", () => {
    const fare = normalizeFare(FARE);
    expect(fare.lines).toHaveLength(2);
    expect(fare.lines[1].label).toContain("4.30 km");
    expect(fare.net_ghs).toBe("13.19");
    expect(fare.minimum_applied).toBe(false);
  });

  it("falls back to zeroes rather than NaN when a payload is thin", () => {
    const fare = normalizeFare({});
    expect(fare.net_ghs).toBe("0.00");
    expect(fare.lines).toEqual([]);
  });
});

describe("an offer card", () => {
  it("reads every field the board renders", () => {
    const offer = normalizeOffer(OFFER);
    expect(offer.pickup.pharmacy_name).toBe("Osu Pharmacy");
    expect(offer.dropoff.promised_label).toBe("12:05");
    expect(offer.seconds_left).toBe(42);
    expect(offer.fare.net_ghs).toBe("13.19");
    expect(offer.pickup.coordinates).toEqual({ latitude: 5.556, longitude: -0.182 });
  });

  it("renders an empty card rather than throwing on a missing payload", () => {
    const offer = normalizeOffer(undefined);
    expect(offer.pickup.pharmacy_name).toBe("");
    expect(offer.fare.net_ghs).toBe("0.00");
    expect(offer.dropoff.coordinates).toBeNull();
  });
});

describe("the live ride", () => {
  it("takes the next button from the server, not from the stage", () => {
    const ride = normalizeActiveRide(RIDE);
    expect(ride.advance_label).toBe("I have the bag");
    expect(ride.can_advance).toBe(true);
    expect(ride.needs_handover_code).toBe(false);
    expect(ride.steps.filter((s) => s.current)).toHaveLength(1);
  });

  it("defaults the handover to required, never to off", () => {
    // A branch cannot switch the code off, so a payload that somehow omits the
    // flag must not be read as "no code needed".
    expect(normalizeActiveRide({}).handover_required).toBe(true);
  });

  it("says the customer's number is not a relay line", () => {
    const ride = normalizeActiveRide(RIDE);
    expect(ride.customer.is_relay_number).toBe(false);
    expect(ride.customer.phone_number).toBe("0244000111");
  });
});

describe("the rider's own record", () => {
  it("reads the nested blocks the app branches on", () => {
    const profile = normalizeRiderProfile(PROFILE);
    expect(profile.vehicle.summary_label).toContain("GR 4821-24");
    expect(profile.documents[0].verified).toBe(true);
    expect(profile.documents[0].wants_reference).toBe(true);
    expect(profile.offer_eligibility.can_receive_offers).toBe(false);
    expect(profile.offer_eligibility.reason_code).toBe("offline");
    expect(profile.offer_eligibility.expiring_soon[0].days_left).toBe(6);
  });

  it("treats the dispatch scope as locked when nothing says otherwise", () => {
    // There is no rider-settable scope behind this. Defaulting to unlocked
    // would draw a switch that changes nothing.
    expect(normalizeRiderProfile({}).dispatch_scope_locked).toBe(true);
  });

  it("does not invent a pharmacy for a pool rider", () => {
    expect(normalizeRiderProfile(PROFILE).pharmacy).toBeNull();
  });
});

describe("what a rider is allowed to do", () => {
  it("carries the reason, not just the state", () => {
    const access = normalizeAccess({
      state: "waiting",
      label: "Waiting on approval",
      can_ride: false,
      can_apply: false,
      note: "An admin still has to check 2 of your documents.",
      missing_documents: ["insurance", "roadworthy"],
    });
    expect(access.can_ride).toBe(false);
    expect(access.note).toContain("2 of your documents");
    expect(access.missing_documents).toHaveLength(2);
  });

  it("assumes nothing is allowed when the payload is empty", () => {
    const access = normalizeAccess(undefined);
    expect(access.state).toBe("unknown");
    expect(access.can_ride).toBe(false);
  });

  it("lets a rejected rider apply again", () => {
    const access = normalizeAccess({
      state: "rejected",
      label: "Not accepted",
      can_ride: false,
      can_apply: true,
      note: "Your roadworthy had expired.",
    });
    expect(access.can_apply).toBe(true);
  });
});

describe("the sign-in code request", () => {
  /**
   * Straight out of `_start_payload` in `delivery/rider_auth_service.py`. The
   * masked address is the only thing the screen can show a rider to let them
   * check they typed what they meant, so reading it off the wrong key is a
   * screen that says "we texted" and names nothing.
   */
  const SMS_START = {
    request_id: "33333333-3333-3333-3333-333333333333",
    phone_number: "+23324••••02",
    email: "",
    channel: "sms",
    destination: "+23324••••02",
    code_length: 6,
    expires_in_seconds: 600,
    resend_in_seconds: 45,
    sms_sent: true,
    resent: false,
    note: "If this number rides for AskyourpharmGH, a code is on its way.",
  };

  const EMAIL_START = {
    ...SMS_START,
    phone_number: "",
    email: "kw••••ah@gmail.com",
    channel: "email",
    destination: "kw••••ah@gmail.com",
  };

  it("reads the masked number and keeps the channel", () => {
    const start = normalizeStart(SMS_START);
    expect(start.channel).toBe("sms");
    expect(start.destination).toBe("+23324••••02");
    expect(start.code_length).toBe(6);
    expect(start.resend_in_seconds).toBe(45);
  });

  it("reads the masked address on the email channel", () => {
    const start = normalizeStart(EMAIL_START);
    expect(start.channel).toBe("email");
    expect(start.destination).toBe("kw••••ah@gmail.com");
    expect(start.phone_number).toBe("");
  });

  it("falls back to the masked address when an older server omits destination", () => {
    const start = normalizeStart({ ...EMAIL_START, destination: "" });
    expect(start.destination).toBe("kw••••ah@gmail.com");
  });

  it("assumes the SMS channel rather than inventing one", () => {
    const start = normalizeStart({ request_id: "x" });
    expect(start.channel).toBe("sms");
    expect(start.code_length).toBe(6);
    // `sms_sent` defaults true: an absent flag is not evidence of a failure,
    // and claiming one would send a rider hunting a text that did arrive.
    expect(start.sms_sent).toBe(true);
  });
});
