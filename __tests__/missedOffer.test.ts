/**
 * The missed-request tracker.
 *
 * Every interesting case here is a *race*, and none can be driven from a
 * phone: a live offer lasts `offer_timeout_seconds` (45 by default), so "the
 * rider accepted at second 44 and the list emptied at second 46" is a window
 * a test driver cannot hit on purpose.
 *
 * What is guarded is one rule. The sheet speaks **only** when an offer left
 * the list after its own deadline had passed. Every other way an offer can
 * disappear — going off shift, a withdrawn job, a cancelled order, accepting
 * it — passes in silence, because the app is not told which of those happened
 * and a sheet that guessed would be the confident sentence with nothing
 * behind it that the rest of this codebase exists to prevent.
 */
import {
  dismissMissed,
  forgetOffers,
  markOfferAnswered,
  peekMissed,
  trackOffers,
} from "@/components/MissedOfferNotice";
import type { RiderOffer } from "@/lib/riderOffersApi";

/** Offers are plain data; four fields reach the tracker. */
function offer(id: string, secondsLeft: number, net = "9.72"): RiderOffer {
  return {
    id,
    reference: `DLV-${id}`,
    expires_at: new Date(Date.now() + secondsLeft * 1000).toISOString(),
    pickup: { pharmacy_name: "Ridge Pharmacy, Osu", branch_name: "", address: "" },
    fare: { net_ghs: net },
  } as unknown as RiderOffer;
}

/** Move the phone's clock on, the way waiting does. */
function waitSeconds(seconds: number) {
  jest.setSystemTime(Date.now() + seconds * 1000);
}

describe("the missed-request tracker", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-03-04T09:00:00Z"));
    // The store is module scope: clear what it is watching, then drain
    // anything an earlier case queued.
    forgetOffers();
    while (peekMissed() !== null) dismissMissed();
  });

  afterEach(() => jest.useRealTimers());

  it("says nothing while offers are simply arriving", () => {
    trackOffers([offer("a", 45), offer("b", 30)]);
    expect(peekMissed()).toBeNull();
  });

  it("reports an offer that left the list after its deadline", () => {
    trackOffers([offer("a", 1)]);
    waitSeconds(5);
    trackOffers([]);
    expect(peekMissed()?.id).toBe("a");
  });

  it("carries the fee, so the rider knows what the tone was worth", () => {
    trackOffers([offer("a", 1, "26.40")]);
    waitSeconds(5);
    trackOffers([]);
    expect(peekMissed()?.netGhs).toBe("26.40");
    expect(peekMissed()?.pickup).toBe("Ridge Pharmacy, Osu");
  });

  it("stays silent when an offer vanishes with time still on its clock", () => {
    // Support withdrew it, the order was cancelled, the rider went off shift.
    // The app is not told which, so it says nothing rather than guessing.
    trackOffers([offer("a", 40)]);
    trackOffers([]);
    expect(peekMissed()).toBeNull();
  });

  it("stays silent about an offer the rider answered, even past its deadline", () => {
    // Accept at second 44: the offer both leaves the list and passes its
    // deadline. Announcing it tells a rider they missed the job they are at
    // that moment riding towards.
    trackOffers([offer("a", 1)]);
    markOfferAnswered("a");
    waitSeconds(5);
    trackOffers([]);
    expect(peekMissed()).toBeNull();
  });

  it("stays silent after going off shift, whatever the clocks say", () => {
    // The backend marks every OFFERING row SKIPPED when a rider ends their
    // shift, so the list empties a poll or two before React hears about it.
    // A tracker keyed on "the list shrank" would announce a missed request
    // every time a rider finished for the day.
    trackOffers([offer("a", 1), offer("b", 1)]);
    forgetOffers();
    waitSeconds(5);
    trackOffers([]);
    expect(peekMissed()).toBeNull();
  });

  it("tolerates a phone clock a second or two fast", () => {
    // Erring this way loses the odd genuine miss. Erring the other way
    // accuses a rider of being slow when they were not.
    trackOffers([offer("a", 0)]);
    waitSeconds(1);
    trackOffers([]);
    expect(peekMissed()).toBeNull();
  });

  it("queues two misses and shows them one at a time", () => {
    trackOffers([offer("a", 1), offer("b", 1)]);
    waitSeconds(5);
    trackOffers([]);
    expect(peekMissed()?.id).toBe("a");
    dismissMissed();
    expect(peekMissed()?.id).toBe("b");
    dismissMissed();
    expect(peekMissed()).toBeNull();
  });

  it("does not report the same offer twice", () => {
    trackOffers([offer("a", 1)]);
    waitSeconds(5);
    trackOffers([]);
    trackOffers([]);
    dismissMissed();
    expect(peekMissed()).toBeNull();
  });

  it("never reports an offer the server gave no deadline for", () => {
    const undated = { ...offer("a", 1), expires_at: null } as RiderOffer;
    trackOffers([undated]);
    waitSeconds(60);
    trackOffers([]);
    expect(peekMissed()).toBeNull();
  });

  it("hands useSyncExternalStore the same object until something changes", () => {
    // A fresh object per read makes the store look changed on every render,
    // and React loops. The queue is replaced, never mutated, for this reason.
    trackOffers([offer("a", 1)]);
    waitSeconds(5);
    trackOffers([]);
    expect(peekMissed()).toBe(peekMissed());
  });
});

describe('forgetting, when the watcher stops', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-04T09:00:00Z'));
    forgetOffers();
    while (peekMissed() !== null) dismissMissed();
  });
  afterEach(() => jest.useRealTimers());

  it('drops a notice that has not been read by the time the rider starts a delivery', () => {
    // Held over a 40-minute ride and shown at the doorstep, it is a sentence
    // about a job that was gone before they set off.
    trackOffers([offer('a', 1)]);
    waitSeconds(5);
    trackOffers([]);
    expect(peekMissed()).not.toBeNull();

    forgetOffers();
    expect(peekMissed()).toBeNull();
  });
});
