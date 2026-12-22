/**
 * Regressions for the gaps closed in the teardown pass
 * (`docs/competitive-teardown-and-feature-brief.md`).
 *
 * Two of these guard the shape layer, which CLAUDE.md names as the one thing
 * here that must not regress. The third guards a promise made to a rider about
 * their own phone number.
 */
import { asObjectList } from "@/lib/riderShape";
import { normalizeActiveRide, normalizeFare, acceptOffer } from "@/lib/riderOffersApi";
import { normalizeRiderProfile } from "@/lib/riderProfileApi";

describe("asObjectList", () => {
  it("returns an empty array for every non-array, like asList", () => {
    expect(asObjectList(undefined, (x) => x)).toEqual([]);
    expect(asObjectList(null, (x) => x)).toEqual([]);
    expect(asObjectList({ results: [] }, (x) => x)).toEqual([]);
  });

  it("normalizes each element, so a junk element cannot reach a render", () => {
    const rows = asObjectList<{ label: string }>([null, "nope", 7, { label: "real" }], (raw) => ({
      label: raw !== null && typeof raw === "object" && "label" in raw ? String(raw.label) : "",
    }));
    expect(rows).toHaveLength(4);
    // The point: every element is dereferenceable. `rows[0].label` does not throw.
    rows.forEach((row) => expect(typeof row.label).toBe("string"));
  });
});

describe("a payload whose lists hold junk", () => {
  /**
   * The failure this prevents: `asList<FareLine>` was a cast, so a `null` in
   * `lines` reached `FareBreakdownCard`, which reads `line.label` — and a read
   * off `null` throws during render and unmounts the screen. On a phone that is
   * a rider who cannot work and cannot see why.
   */
  it("keeps every fare line dereferenceable", () => {
    const fare = normalizeFare({ lines: [null, "Base fare", { label: "Distance", value: "5.16" }] });
    expect(fare.lines).toHaveLength(3);
    expect(fare.lines[0]).toEqual({ label: "", value: "", negative: false });
    expect(fare.lines[2]).toEqual({ label: "Distance", value: "5.16", negative: false });
    fare.lines.forEach((line) => {
      expect(typeof line.label).toBe("string");
      expect(typeof line.value).toBe("string");
      // Junk must not read as a deduction: an unflagged line is additive, or
      // a thin payload paints the whole card red.
      expect(line.negative).toBe(false);
    });
  });

  it("keeps every stage step and ride event dereferenceable", () => {
    const ride = normalizeActiveRide({ steps: [null, 3], events: ["", null] });
    expect(ride.steps).toHaveLength(2);
    expect(ride.events).toHaveLength(2);
    ride.steps.forEach((step) => {
      expect(typeof step.label).toBe("string");
      expect(typeof step.done).toBe("boolean");
    });
    ride.events.forEach((event) => expect(typeof event.label).toBe("string"));
  });

  it("keeps every expiring document dereferenceable, and its served label", () => {
    const profile = normalizeRiderProfile({
      offer_eligibility: {
        expiring_soon: [
          null,
          { kind: "insurance", label: "Insurance expires in 6 days", expires_on: "2026-12-24", days_left: 6 },
        ],
      },
    });
    expect(profile.offer_eligibility.expiring_soon).toHaveLength(2);
    expect(profile.offer_eligibility.expiring_soon[0].label).toBe("");
    expect(profile.offer_eligibility.expiring_soon[0].days_left).toBeNull();
    // The served sentence survives intact — home.tsx renders it rather than
    // rebuilding one from `kind` and an ISO date. Contract §4.3.
    expect(profile.offer_eligibility.expiring_soon[1].label).toBe("Insurance expires in 6 days");
  });
});

describe("the relay flag", () => {
  /**
   * There is no relay service (contract §14.1), so the server sends the
   * customer's real line flagged `is_relay_number: false`. The ride screen used
   * to print "THIS IS A RELAY NUMBER" regardless. An absent flag must therefore
   * normalize to **false** — the claim has to be earned, never assumed.
   */
  it("defaults to false when the server does not say", () => {
    expect(normalizeActiveRide({ customer: {} }).customer.is_relay_number).toBe(false);
    expect(normalizeActiveRide({}).customer.is_relay_number).toBe(false);
  });

  it("is true only when the server says so", () => {
    const ride = normalizeActiveRide({ customer: { is_relay_number: true } });
    expect(ride.customer.is_relay_number).toBe(true);
  });
});

describe("accepting an offer", () => {
  /**
   * Accept is a race, and on a dropped connection a retry is indistinguishable
   * from a second accept. The key is `(rider, offer)` and carries no clock and
   * no random part, so a double tap and a network retry collapse to one intent.
   */
  it("sends a stable Idempotency-Key, identical across attempts", async () => {
    const seen: (Record<string, string> | undefined)[] = [];
    const api = {
      post: (_path: string, _body?: unknown, extra?: Record<string, string>) => {
        seen.push(extra);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ status: "success", message: "ok", data: {} }),
        } as unknown as Response);
      },
    } as never;

    await acceptOffer(api, "offer-7");
    await acceptOffer(api, "offer-7");

    expect(seen[0]?.["Idempotency-Key"]).toBe("rider-accept:offer-7");
    expect(seen[1]).toEqual(seen[0]);
  });

  it("keys on the offer, so two different offers never collide", async () => {
    const seen: string[] = [];
    const api = {
      post: (_p: string, _b?: unknown, extra?: Record<string, string>) => {
        seen.push(extra?.["Idempotency-Key"] ?? "");
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ status: "success", message: "ok", data: {} }),
        } as unknown as Response);
      },
    } as never;

    await acceptOffer(api, "offer-a");
    await acceptOffer(api, "offer-b");
    expect(seen).toEqual(["rider-accept:offer-a", "rider-accept:offer-b"]);
  });
});
