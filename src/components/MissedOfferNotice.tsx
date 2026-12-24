/**
 * "That request moved on" — what a rider is told when an offer rings out.
 *
 * ## The problem this closes
 *
 * A request arrives, the phone sounds, the card appears on the home sheet. The
 * rider is carrying a helmet, or paying for fuel, or already reading the card
 * when the window closes. The tone stops, the card disappears, and **nothing
 * is said.** From the saddle that is indistinguishable from the app dropping
 * the job, and a rider who thinks the app loses work stops trusting the next
 * card they see.
 *
 * Worse, it is indistinguishable from the one thing that *does* count against
 * them. Board 10 says the quiet part out loud — "No answer in {countdown}s and
 * the request moves to the next rider — that does not count as a decline" —
 * and `docs/rider-app-backend-contract.md` §performance backs it: an offer
 * that rang out is counted apart from one the rider turned down
 * (`offers.expired` vs `offers.declined`), because averaging the two "would
 * punish a rider for being mid-delivery when the phone rang". That sentence
 * was drawn on a board and served by a backend and shown to nobody. It is
 * this sheet.
 *
 * ## What counts as missed, and what deliberately does not
 *
 * An offer is reported **only** when it leaves the list *after its own
 * `expires_at` has passed*. That is the single case the app can state as a
 * fact rather than a guess.
 *
 * Offers vanish for several other reasons — the rider went off shift (the
 * backend marks every `OFFERING` row `SKIPPED`), support withdrew the job, the
 * order was cancelled, the session ended. The app is not told which, and a
 * sheet that guessed would be the exact failure the rest of this codebase
 * exists to prevent: a confident sentence with nothing behind it. So those
 * pass in silence.
 *
 * That rule is also what makes the notice safe against the go-off-shift race.
 * Going offline empties the list a poll or two before React hears about it, so
 * a tracker keyed on "the list shrank" would announce a missed request every
 * time a rider finished for the day — on a clock that had not run out.
 *
 * ## Why module scope, like the ring
 *
 * Home, the Jobs tab and the offer detail can all be mounted at once. The
 * tracker is therefore one store, not one per screen, and the sheet is
 * rendered once from `(rider)/_layout.tsx` so it floats over whichever tab is
 * open rather than appearing on a screen the rider is not looking at.
 *
 * `markOfferAnswered` is the other half: a rider who accepts at second 44 has
 * an offer that both leaves the list *and* passes its deadline, and without a
 * record of the answer they would be told they missed the job they are at
 * that moment riding towards.
 */
import { useEffect, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import {
  SheetBadge,
  SheetPrimary,
  SheetShell,
  SheetTitle,
} from "@/components/ActionSheet";
import { useTheme } from "@/theme";
import type { RiderOffer } from "@/lib/riderOffersApi";

/** One request the rider was shown and did not answer in time. */
export type MissedOffer = {
  id: string;
  reference: string;
  /** Where it was to be collected, for "which one was that?". */
  pickup: string;
  /** What it would have paid. The rider is owed the figure they lost. */
  netGhs: string;
};

type Watched = {
  reference: string;
  pickup: string;
  netGhs: string;
  /** Epoch ms, or null when the server did not say — then it is never reported. */
  expiresAt: number | null;
};

/* --------------------------------------------------------------- the store */

let watched = new Map<string, Watched>();
/** Offers this rider accepted or declined: gone on purpose, never a miss. */
const answered = new Set<string>();
let queue: MissedOffer[] = [];
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * The head of the queue, or null.
 *
 * Exported because it is the store's reader, and a test that has to reach
 * around a module to observe it is testing the reaching, not the store. It
 * returns the *same object* between emits — `useSyncExternalStore` compares
 * snapshots by identity and would loop for ever on a fresh one each call,
 * which is why `queue` is replaced rather than mutated.
 */
export function peekMissed(): MissedOffer | null {
  return queue.length > 0 ? queue[0] : null;
}

/**
 * Two seconds of slack on the deadline.
 *
 * `expires_at` is the server's clock and `Date.now()` is the phone's, and a
 * handset that is two seconds fast would otherwise turn a withdrawn job into
 * "you missed it". Erring this way loses the odd genuine miss; erring the
 * other way tells a rider they were too slow when they were not, which is the
 * accusation this sheet exists to avoid making.
 */
const CLOCK_SLACK_MS = 2000;

/**
 * Compare the live list against what was there last time.
 *
 * Call only while the rider is actually listening — see `forgetOffers`.
 */
export function trackOffers(offers: RiderOffer[]) {
  const next = new Map<string, Watched>();
  for (const offer of offers) {
    const expires = offer.expires_at ? Date.parse(offer.expires_at) : NaN;
    next.set(offer.id, {
      reference: offer.reference,
      pickup: offer.pickup.pharmacy_name || offer.pickup.branch_name || offer.pickup.address,
      netGhs: offer.fare.net_ghs,
      expiresAt: Number.isFinite(expires) ? expires : null,
    });
  }

  const now = Date.now();
  let added = false;
  for (const [id, was] of watched) {
    if (next.has(id)) continue;
    if (answered.has(id)) {
      answered.delete(id);
      continue;
    }
    /*
      The one case the app can name. Everything else is left unsaid.

      `+ SLACK`, not `-`. Subtracting would make the notice fire two seconds
      *before* the deadline — the opposite of the caution it is there for, and
      enough to announce an offer that was still live and still winnable.
    */
    if (was.expiresAt === null || now < was.expiresAt + CLOCK_SLACK_MS) continue;
    queue = [...queue, { id, reference: was.reference, pickup: was.pickup, netGhs: was.netGhs }];
    added = true;
  }

  watched = next;
  if (added) emit();
}

/**
 * Stop watching, report nothing, and drop anything already waiting.
 *
 * For every moment the list is expected to empty for reasons that are not the
 * rider being slow: going off shift, starting a delivery, signing out.
 *
 * The queue is dropped too, and that is the point rather than an oversight.
 * This notice is worth reading in the seconds after the tone stops — "that
 * request you just heard, here is what it was". Held over a 40-minute
 * delivery and shown at the doorstep it is a sentence about a job that was
 * gone before the rider set off, which is noise with no decision attached.
 */
export function forgetOffers() {
  watched = new Map();
  answered.clear();
  if (queue.length > 0) {
    queue = [];
    emit();
  }
}

/** This rider accepted or declined it. It will leave the list; say nothing. */
export function markOfferAnswered(id: string) {
  if (id) answered.add(id);
}

/** Drop the notice on screen and show the next, if a second one rang out. */
export function dismissMissed() {
  if (queue.length === 0) return;
  queue = queue.slice(1);
  emit();
}

/* ---------------------------------------------------------------- the hook */

/**
 * Feed the tracker, and read what it has to say.
 *
 * `offers` is the shared `qk.offers` cache — this adds an observer, not a
 * second poll, so the tab layout can watch what home already fetches.
 */
export function useMissedOffer(offers: RiderOffer[] | null, watching: boolean) {
  const missed = useSyncExternalStore(subscribe, peekMissed, peekMissed);

  /*
    An effect, not a render-time call: `trackOffers` mutates a module store and
    notifies, which during render would be a side effect in a render body. It
    sets no React state of its own — the re-render comes through
    `useSyncExternalStore` — so the compiler's `set-state-in-effect` rule is
    not in play.
  */
  useEffect(() => {
    if (!watching || offers === null) {
      forgetOffers();
      return;
    }
    trackOffers(offers);
  }, [offers, watching]);

  // `dismissMissed` is module scope and already stable — wrapping it in
  // `useCallback` would only add a hook that memoises a constant.
  return { missed, dismiss: dismissMissed };
}

/* --------------------------------------------------------------- the sheet */

/**
 * The notice itself.
 *
 * Three facts in the order a rider wants them: that it is not their record
 * taking the hit, which job it was, and what it would have paid. The last one
 * is deliberate — a rider who is told only "you missed one" cannot tell a
 * GH₵ 6 drop from a GH₵ 26 one, and the figure is the whole reason the next
 * tone is worth reaching for.
 */
export function MissedOfferSheet({
  missed,
  onDismiss,
}: {
  missed: MissedOffer | null;
  onDismiss: () => void;
}) {
  const t = useTheme();
  return (
    <SheetShell visible={missed !== null} onClose={onDismiss}>
      {(close) => (
        <View style={{ gap: 13 }}>
          {/*
            `warn`, not `bad`. Nothing has gone wrong — a request rang out,
            which is an ordinary part of a shift. The red treatment would tell
            a rider they had made a mistake, and the sentence underneath
            exists to say precisely the opposite.
          */}
          <SheetBadge label="Not picked up" tone="warn" />
          <SheetTitle
            title="That request has gone to another rider"
            /*
              Checked against the backend, not against the board.

              Board 10 says a timed-out request "does not count as a decline",
              which is true — `performance/` reports `offers.expired` apart
              from `offers.declined` and serves its own sentence saying so.
              The tempting next clause, "so it does not count against you", is
              **false**: `acceptance` is `accepted / offered`, and `offered`
              is every offer sent in 30 days, timed-out ones included. A
              request that rang out therefore does move the headline figure.

              A rider who is told it is free, and then watches their Score
              fall, has been lied to by the one screen that was supposed to be
              levelling with them.
            */
            note="The countdown ran out before you answered, so it moved on. Your Score records this apart from a decline — but it still counts among the offers you were sent."
          />

          {missed ? (
            <View
              style={{
                gap: 3,
                padding: 12,
                borderRadius: t.radius.card,
                backgroundColor: t.surfaceSunken,
              }}
            >
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: 10,
                  letterSpacing: 0.4,
                  color: t.muted,
                }}
              >
                {missed.reference.toUpperCase()}
              </Text>
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: 14,
                  color: t.ink,
                }}
              >
                {missed.pickup}
              </Text>
              {/*
                The figure, not a verdict about it. A rider told only "you
                missed one" cannot tell a GH₵ 6 drop from a GH₵ 26 one, and
                that is the whole reason the next tone is worth reaching for.
                Served money, rendered — never recomputed.
              */}
              <Text
                style={{
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: 12,
                  color: t.muted,
                }}
              >
                {`Would have paid GH₵ ${missed.netGhs}`}
              </Text>
            </View>
          ) : null}

          <SheetPrimary label="Keep listening" onPress={() => close()} />
        </View>
      )}
    </SheetShell>
  );
}
