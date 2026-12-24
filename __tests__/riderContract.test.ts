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
import { hasMoney, isZeroMoney } from "@/lib/money";
import { normalizeOffer, normalizeActiveRide, normalizeFare } from "@/lib/riderOffersApi";
import {
  normalizeDocument,
  normalizeRiderProfile,
  normalizeVehicleDocument,
} from "@/lib/riderProfileApi";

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

  /*
    `rating_label` is the one figure on this payload a screen draws as a
    headline number, so the two ways it can be "nothing" have to stay
    distinguishable. "—" is the server saying nobody has rated this rider; ""
    is the server not having sent the field at all. A default of "—" here
    would turn a missing field into a confident statement about the rider's
    ratings, which is the exact failure CLAUDE.md names.
  */
  it("keeps the served rating label verbatim, including its own dash", () => {
    expect(normalizeRiderProfile({ rating_label: "4.2" }).rating_label).toBe("4.2");
    expect(normalizeRiderProfile({ rating_label: "—" }).rating_label).toBe("—");
  });

  it("does not invent a rating when the field is absent", () => {
    expect(normalizeRiderProfile({}).rating_label).toBe("");
    // Not "5.0", not "New", and not the dash that would claim it was rated.
    expect(normalizeRiderProfile(PROFILE).rating_label).not.toBe("—");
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

// --- documents, both sides -------------------------------------------------
//
// Copied from `delivery/presenters.py::rider_document_rows` and from
// `DeliveryVehicleOptionsView`. A Ghana Card and a licence are **one row with
// two photographs**, and the field that says so is `two_sided`: a client that
// does not read it asks for six pictures when eight are wanted, and the rider
// finds that out one screen later.

const GHANA_CARD_ROW = {
  kind: "ghana_card",
  label: "Ghana Card",
  hint: "Both sides. Number on the front, barcode on the back.",
  required: true,
  two_sided: true,
  front_label: "Front",
  back_label: "Back",
  front_hint: "Photo, name and card number all legible.",
  back_hint: "The barcode and the issue date.",
  has_back: false,
  file_back_url: null,
  complete: false,
  missing_side: "back",
  side_note: "Still wanted: the back.",
  detail: "GHA-728100912-4",
  reference_number: "GHA-728100912-4",
  reference_label: "Card number, as printed",
  wants_reference: true,
  verified: false,
  has_file: true,
  filename: "ghana-card.jpg",
  file_url: "https://private.example/signed/front.jpg",
  uploaded_at: "2026-12-22T09:00:00+00:00",
  expires_at: null,
  expiring_soon: false,
};

const VEHICLE_PHOTO_OPTION = {
  kind: "vehicle_photo",
  label: "Photo with your car",
  hint: "You standing beside the car, number plate readable.",
  two_sided: false,
  front_label: "The photograph",
  back_label: "",
  front_hint: "",
  back_hint: "",
  reference_label: "",
  wants_reference: false,
  required: true,
};

describe("document rows", () => {
  it("reads both sides of a two-sided document", () => {
    const row = normalizeDocument(GHANA_CARD_ROW);
    expect(row.two_sided).toBe(true);
    expect(row.front_label).toBe("Front");
    expect(row.back_label).toBe("Back");
    expect(row.has_file).toBe(true);
    expect(row.has_back).toBe(false);
    // The front alone is half a document. `complete` is the gate, not
    // `has_file` — this is the distinction a rider waits a week on.
    expect(row.complete).toBe(false);
    expect(row.missing_side).toBe("back");
    expect(row.side_note).toBe("Still wanted: the back.");
  });

  it("treats a one-sided payload as complete once its front is in", () => {
    const row = normalizeDocument({ kind: "profile_photo", has_file: true });
    expect(row.two_sided).toBe(false);
    expect(row.complete).toBe(true);
    expect(row.file_back_url).toBeNull();
  });

  it("invents nothing from a thin row", () => {
    const row = normalizeDocument({});
    expect(row.complete).toBe(false);
    expect(row.has_back).toBe(false);
    expect(row.back_label).toBe("");
    expect(row.front_label).toBe("The photograph");
  });

  it("reads the catalogue's document options, sides included", () => {
    const option = normalizeVehicleDocument(VEHICLE_PHOTO_OPTION);
    expect(option.kind).toBe("vehicle_photo");
    // The rider-facing label names the vehicle they picked, not "the bike".
    expect(option.label).toBe("Photo with your car");
    expect(option.two_sided).toBe(false);
    expect(option.required).toBe(true);
    expect(option.wants_reference).toBe(false);
  });

  it("reads a two-sided catalogue option", () => {
    const option = normalizeVehicleDocument({
      kind: "ghana_card",
      label: "Ghana Card",
      two_sided: true,
      front_label: "Front",
      back_label: "Back",
      reference_label: "Card number, as printed",
      wants_reference: true,
      required: true,
    });
    expect(option.two_sided).toBe(true);
    expect(option.back_label).toBe("Back");
    expect(option.wants_reference).toBe(true);
  });
});

/*
  Money predicates. These only decide whether a row is drawn — nothing here
  turns a served string into a displayed figure — but they replaced nine
  `x !== "0.00"` comparisons, each of which was gating a tip chip or a fee line
  on one exact spelling of zero.
*/
describe("money predicates", () => {
  it("treats every spelling of nothing as nothing", () => {
    for (const nil of ["0.00", "0", "0.0", " 0.00 ", "-0.00", "0.000"]) {
      expect(hasMoney(nil)).toBe(false);
      expect(isZeroMoney(nil)).toBe(true);
    }
  });

  it("sees an amount, however it is spelled", () => {
    for (const some of ["0.01", "2.80", " 12.00", "-3.50"]) {
      expect(hasMoney(some)).toBe(true);
      expect(isZeroMoney(some)).toBe(false);
    }
  });

  /*
    A blank is neither. The backend serving no tip at all and the backend
    serving a tip of zero are different statements, and a screen that collapses
    them cannot tell "nobody tipped" from "we were not told".
  */
  it("does not call a blank zero", () => {
    for (const blank of ["", null, undefined]) {
      expect(hasMoney(blank)).toBe(false);
      expect(isZeroMoney(blank)).toBe(false);
    }
  });

  it("does not read a non-number as an amount", () => {
    expect(hasMoney("GH₵ 4.00")).toBe(false);
    expect(isZeroMoney("pending")).toBe(false);
  });
});
