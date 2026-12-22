/**
 * The platform fee split and the surge, on the app side.
 *
 * Both of these arrive as **new names in an existing payload**, which is the
 * exact shape of the bug this project keeps catching late: a field renamed or
 * guessed comes back `undefined`, falls through to a default, and renders a
 * confident wrong number with nothing flagged. The earnings donut and the help
 * screen's `support.hours` were both caught by reading the serializer rather
 * than by anything breaking.
 *
 * So these assert the names against payloads copied from
 * `delivery/presenters.py`, and they assert the two things the UI actually
 * decides on: that a deduction is known to be a deduction, and that a missing
 * minute count stays missing instead of becoming zero.
 */
import { normalizeFare, normalizeOffer } from "@/lib/riderOffersApi";

/** Shaped as `_offer_fee_breakdown` builds it, board 11's own arithmetic. */
const SERVED_FARE = {
  gross_ghs: "14.50",
  lines: [
    { label: "Base fare", value: "8.00" },
    { label: "Distance · 4.2 km × GH₵ 1.50", value: "6.30" },
    { label: "Express", value: "3.00" },
    { label: "Platform fee · 20.00%", value: "-2.80", negative: true },
  ],
  base_ghs: "8.00",
  per_km_ghs: "1.50",
  distance_ghs: "6.30",
  express_ghs: "3.00",
  minimum_applied: false,
  customer_fee_ghs: "14.00",
  platform_fee_ghs: "2.80",
  platform_fee_percent: "20.00",
  fee_basis: "platform",
  fee_basis_label: "20.00% — the rate for a platform-pool rider.",
  surge_ghs: "0.00",
  tip_ghs: "0.00",
  net_ghs: "14.50",
  pickup_distance_km: "1.10",
  drop_distance_km: "4.20",
  breakdown_note: "GH₵ 14.50 for the drop, less GH₵ 2.80 platform fee.",
};

describe("the platform fee, as a line in the working", () => {
  it("reads the percentage and the basis the serializer sends", () => {
    const fare = normalizeFare(SERVED_FARE);
    expect(fare.platform_fee_percent).toBe("20.00");
    expect(fare.fee_basis).toBe("platform");
    expect(fare.fee_basis_label).toContain("platform-pool rider");
  });

  it("knows the deduction is a deduction", () => {
    // The card colours this row and prints a proper minus. Reading the flag
    // rather than sniffing the string for a hyphen is the whole point: a
    // formatting change in the backend must not silently turn a deduction
    // into an addition on the phone.
    const fare = normalizeFare(SERVED_FARE);
    const fee = fare.lines.find((line) => line.label.startsWith("Platform fee"));
    expect(fee?.negative).toBe(true);
    expect(fare.lines.filter((line) => line.negative)).toHaveLength(1);
  });

  it("treats every other line as an addition", () => {
    const fare = normalizeFare(SERVED_FARE);
    const additions = fare.lines.filter((line) => !line.negative);
    expect(additions).toHaveLength(3);
    additions.forEach((line) => expect(line.value.startsWith("-")).toBe(false));
  });

  it("adds up to the net", () => {
    // Not arithmetic the app performs on money — this is a test asserting that
    // the *served* working reconciles, which is the promise board 11 makes to
    // a rider who checks it on paper.
    const fare = normalizeFare(SERVED_FARE);
    const total = fare.lines.reduce((sum, line) => sum + Number(line.value), 0);
    expect(total.toFixed(2)).toBe(fare.net_ghs);
  });

  it("falls back to no percentage rather than a wrong one", () => {
    // A delivery priced before the split landed has "0.00" stamped on it. The
    // card then prints "Platform fee" with no rate — honest — instead of
    // claiming 0%.
    const fare = normalizeFare({ ...SERVED_FARE, platform_fee_percent: undefined });
    expect(fare.platform_fee_percent).toBe("0.00");
  });

  it("survives a payload with no fare at all", () => {
    const fare = normalizeFare(undefined);
    expect(fare.lines).toEqual([]);
    expect(fare.platform_fee_percent).toBe("0.00");
    expect(fare.fee_basis).toBe("");
    expect(fare.fee_basis_label).toBe("");
    expect(fare.net_ghs).toBe("0.00");
  });

  it("defaults an unflagged line to additive", () => {
    // An older backend sends no `negative` key. Defaulting it to true would
    // paint every line red and make the card read as all deductions.
    const fare = normalizeFare({ lines: [{ label: "Base fare", value: "8.00" }] });
    expect(fare.lines[0].negative).toBe(false);
  });
});

describe("the offer's decision fields", () => {
  const SERVED_OFFER = {
    id: "o1",
    job_id: "j1",
    reference: "DLV-2026-000124",
    source: "platform",
    source_label: "PLATFORM POOL · NEAREST RIDER",
    is_express: true,
    is_cold_chain: false,
    seconds_left: 31,
    expires_at: "2026-12-21T17:00:45Z",
    offered_at: "2026-12-21T17:00:00Z",
    pickup: { pharmacy_name: "Ridge Pharmacy", address: "Osu", distance_km: "1.10" },
    dropoff: { address: "14 Boundary Rd", area: "East Legon", distance_km: "4.20" },
    fare: SERVED_FARE,
    includes_surge: true,
    pickup_eta_minutes: 5,
    trip_duration_minutes: 12,
    surge_ghs: "6.00",
    surge_reason: "Nobody has taken this yet — GH₵ 6.00 was added to your net",
    surge_label: "+GH₵ 6.00 raised",
    posted_at: "2026-12-21T16:56:00Z",
    claim_mode: "offered",
  };

  it("reads the minutes the dispatcher worked out", () => {
    const offer = normalizeOffer(SERVED_OFFER);
    expect(offer.pickup_eta_minutes).toBe(5);
    expect(offer.trip_duration_minutes).toBe(12);
  });

  it("keeps a missing minute count missing", () => {
    // Null and zero are different answers — "we could not work it out" against
    // "it is next door". A rider reading "0 min to pickup" on a job across
    // town has been told something false by a default.
    const offer = normalizeOffer({ ...SERVED_OFFER, pickup_eta_minutes: null });
    expect(offer.pickup_eta_minutes).toBeNull();
    expect(normalizeOffer({}).trip_duration_minutes).toBeNull();
  });

  it("carries the surge at both lengths", () => {
    const offer = normalizeOffer(SERVED_OFFER);
    expect(offer.surge_label).toBe("+GH₵ 6.00 raised");
    expect(offer.surge_reason).toContain("Nobody has taken this yet");
  });

  it("never invents a surge", () => {
    // An empty chip label is what hides the badge. A default of anything
    // non-empty would put a surge badge on every ordinary job.
    const offer = normalizeOffer({});
    expect(offer.surge_label).toBe("");
    expect(offer.surge_reason).toBe("");
    expect(offer.surge_ghs).toBe("0.00");
  });

  it("defaults claim_mode to offered, not to the board", () => {
    // The board's card draws no countdown. Defaulting an offered job to
    // open_board would drop the timer off a job that really is ringing.
    expect(normalizeOffer({}).claim_mode).toBe("offered");
  });
});
