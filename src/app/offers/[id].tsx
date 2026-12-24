/**
 * Board 11 · Offer detail.
 *
 * The decision screen. Everything a rider needs to judge the job, with the fee
 * broken down in full, and a countdown that is honest about the offer moving on.
 *
 * Accepting is a race: `acceptOffer` resolves 200 won / 409 taken / 410 expired.
 * Losing is routine, so 409 and 410 get their own plain copy rather than an
 * error treatment — a rider who loses three races in a row should not think the
 * app is broken.
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  Loading,
  MetaLabel,
  Pill,
  PrimaryButton,
  Row,
  Screen,
  ScreenHeader,
  SecondaryButton,
} from "@/components/kit";
import { FareBreakdownCard } from "@/components/FareBreakdownCard";
import { Countdown, DecisionTiles, ReasonPicker, RouteRail } from "@/components/decision";
import { SwipeAction } from "@/components/SwipeAction";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery } from "@/lib/useApi";
import { acceptOffer, declineOffer, fetchLiveOffers } from "@/lib/riderOffersApi";
import { useRingtoneSilenced } from "@/components/useOfferRingtone";
import { markOfferAnswered } from "@/components/MissedOfferNotice";

/**
 * Board 10's five decline reasons, with the board's own ink for each.
 *
 * The backend takes `{ reason? }` as free text, so there is no served list to
 * render here and no enum to match — which makes these labels the one place in
 * the app where the wording is ours. They are therefore the board's verbatim,
 * not a rewrite: support reads these strings back when tuning the pool, and a
 * reason the rider did not actually pick is worse than no reason at all.
 */
const DECLINE_REASONS = [
  { value: "too_far", label: "Too far from me", ink: "info" },
  { value: "already_carrying", label: "Already carrying an order", ink: "magenta" },
  { value: "vehicle_problem", label: "Vehicle problem", ink: "danger" },
  { value: "taking_a_break", label: "Taking a break", ink: "amber" },
  { value: "pay_too_low", label: "Pay is too low for the distance", ink: "teal" },
] as const;

type DeclineReason = (typeof DECLINE_REASONS)[number]["value"];

export default function OfferDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useRiderAuth();

  const { data: offers, error, loading, reload } = useApiQuery(qk.offers, fetchLiveOffers);

  const [takenBy, setTakenBy] = useState("");
  const t = useTheme();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState<DeclineReason | null>(null);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);

  const offer = offers?.find((o) => o.id === id) ?? null;

  /**
   * Hold the ring while this screen is open. The rider is looking at the offer
   * and the countdown below is already telling them how long they have; home,
   * still mounted underneath, cannot know that on its own and would otherwise
   * go on ringing at somebody who answered.
   */
  useRingtoneSilenced(true);

  /*
    This screen owns how this offer ends.

    Every way out of here already says what happened in full: `gone` draws a
    whole card when the offer leaves the list, and accepting reports 409 and
    410 in their own words. The tab layout's missed-request sheet must not
    then say it a second time a poll later — two notices for one request is
    how a rider concludes they lost two jobs.

    Claimed on mount and **never released**, which is deliberate. Releasing it
    on unmount would reopen the race it exists to close: accepting navigates
    away, and an offer that leaves the list after its own deadline would be
    announced as missed to a rider already riding towards that pickup. The
    cost of the simpler rule is that a rider who opens an offer, backs out
    without answering and lets it ring out gets no sheet — but they are the
    one rider who has already seen the countdown, in full screen, with the
    seconds on it.
  */
  useEffect(() => {
    if (id) markOfferAnswered(id);
  }, [id]);

  /**
   * The clock, read in the interval rather than during render — `Date.now()` is
   * impure, and calling it while rendering makes the output depend on when
   * React happens to re-render.
   *
   * The remaining time is then *derived* from the offer's own deadline, not
   * held in state: state would have to be seeded from an effect, and a refetch
   * of the same offer would restart the countdown under the rider. Until the
   * first tick lands we show the server's own `seconds_left`.
   */
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  /**
   * The offer's whole window, so the countdown bar is full when it arrives.
   * A hardcoded 30 would show a 45-second offer two-thirds empty on its first
   * frame, and `offer_timeout_seconds` is a support setting that moves.
   */
  const window = (() => {
    if (offer?.expires_at && offer.offered_at) {
      const span = Math.round(
        (Date.parse(offer.expires_at) - Date.parse(offer.offered_at)) / 1000,
      );
      if (Number.isFinite(span) && span > 0) return span;
    }
    return Math.max(1, offer?.seconds_left ?? 1);
  })();

  const seconds = (() => {
    if (!offer) return null;
    if (offer.expires_at && now !== null) {
      return Math.max(0, Math.round((Date.parse(offer.expires_at) - now) / 1000));
    }
    return offer.seconds_left;
  })();

  /**
   * The offer is gone either because the list came back without it, or because
   * accepting lost the race. Both are derived, so there is one source of truth.
   */
  const gone = takenBy || (offers && !offer ? "This offer has already moved on to another rider." : "");

  const accept = async () => {
    if (!offer) return;
    setBusy(true);
    const result = await acceptOffer(api, offer.id);
    setBusy(false);

    if (result.ok === false) {
      if (result.status === 409) {
        setTakenBy("Another rider took this one. There will be more.");
        return;
      }
      if (result.status === 410) {
        setTakenBy("This offer expired before you tapped. There will be more.");
        return;
      }
      setActionError(result.message);
      return;
    }
    router.replace({ pathname: "/ride/[id]", params: { id: result.data.id } });
  };

  const decline = async () => {
    if (!offer) return;
    setBusy(true);
    // The label, not the code: support reads this string, and the backend
    // stores `reason` as free text rather than validating an enum.
    const label = DECLINE_REASONS.find((r) => r.value === reason)?.label;
    const result = await declineOffer(api, offer.id, label);
    setBusy(false);

    /*
      **Read the result.** This used to `await` the call, throw the answer
      away and `router.back()` regardless — so a decline the backend refused
      looked exactly like one it accepted: the sheet closed, the screen left,
      and the offer went on ringing with the rider believing they had passed
      on it. `declineOffer` returns a `Result` and never throws, which is the
      whole reason ignoring it fails silently. `jobs.tsx` already does this
      correctly; the two decline paths now agree.
    */
    if (result.ok === false) {
      setActionError(result.message);
      setDeclining(false);
      return;
    }

    router.back();
  };

  if (gone) {
    return (
      <Screen>
        <ScreenHeader title="Gone" />
        <Card>
          <CardTitle>That offer is no longer yours to take</CardTitle>
          <Body>{gone}</Body>
          <PrimaryButton label="Back to home" onPress={() => router.replace("/(rider)/home")} />
        </Card>
      </Screen>
    );
  }

  if (error && !offer) {
    return (
      <Screen>
        <ScreenHeader title="Offer" />
        <ErrorCard message={error} onRetry={reload} />
      </Screen>
    );
  }

  if (loading || !offer) return <Screen><Loading label="Loading the offer" /></Screen>;

  return (
    <Screen>
      <ScreenHeader title="New offer" subtitle={offer.reference} />

      {actionError ? <ErrorCard message={actionError} /> : null}

      <Card>
        <Row gap={7}>
          <Pill
            label={offer.source_label || (offer.source === "platform" ? "PLATFORM POOL" : "YOUR BRANCH")}
            tone={offer.source === "platform" ? "pool" : "info"}
          />
          {offer.is_express ? <Pill label="EXPRESS" tone="warn" /> : null}
          {offer.is_cold_chain ? <Pill label="COLD CHAIN" tone="info" /> : null}
        </Row>

        {/*
          The decision, in the board's own hierarchy: what it pays beside what
          it costs to reach, equal weight. This screen used to put the fare at
          the bottom inside the breakdown and the pickup distance in a meta
          line, so the two numbers a rider actually trades off were nowhere
          near each other.
        */}
        <DecisionTiles
          netGhs={offer.fare.net_ghs}
          /* The served chip, not a composed one. "Surge included" said that
             there was one and not what it was worth; `surge_label` carries the
             figure, and the sentence under the card says why there is one at
             all — on this platform that reason is never "busy area". */
          surgeLabel={offer.surge_label || undefined}
          /* Minutes, finally. Distance alone is not a decision: 3 km across
             Nsawam Road at 5pm is not 3 km (teardown R3). Null when the
             position needed to work it out is missing, and the tile then shows
             the distance by itself rather than a guessed minute. */
          pickupMinutes={offer.pickup_eta_minutes}
          pickupKm={offer.pickup.distance_km}
          tripLabel={
            offer.trip_duration_minutes !== null
              ? `${offer.dropoff.distance_km} km · ${offer.trip_duration_minutes} min · due ${offer.dropoff.promised_label}`
              : `${offer.dropoff.distance_km} km trip · due ${offer.dropoff.promised_label}`
          }
        />

        {/* Why the fare is raised, in the backend's words. Kept under the
            tiles rather than inside the chip because it is a sentence about
            this job's history — nobody has taken it — and a rider reading it
            is being told the bag has been going round for a while. */}
        {offer.surge_reason ? (
          <Body style={{ fontSize: t.fontSize.small, color: t.warnDeep }}>
            {offer.surge_reason}
          </Body>
        ) : null}

        {seconds !== null ? (
          <Countdown seconds={seconds} total={window} label="Offer moves on in" />
        ) : null}
      </Card>

      <Card>
        <RouteRail
          pickupLabel={`Collect · ${offer.pickup.distance_km} km away`}
          pickupAddress={
            offer.pickup.pharmacy_name
              ? `${offer.pickup.pharmacy_name} — ${offer.pickup.address}`
              : offer.pickup.address
          }
          dropoffLabel="Deliver to"
          dropoffAddress={
            offer.dropoff.area
              ? `${offer.dropoff.address}, ${offer.dropoff.area}`
              : offer.dropoff.address
          }
          footnote={offer.pickup.ready_label}
        />
      </Card>

      <FareBreakdownCard fare={offer.fare} />

      {declining ? (
        /*
          Board 10's declined state. Declining asks why — not to police the
          rider, but because the pool is tuned from these answers, and the
          board says so in the subtitle rather than leaving a rider to guess
          what the question is for.
        */
        <Card>
          <CardTitle>Why are you declining?</CardTitle>
          {/*
            **Not the board's sentence, because the board's sentence is not
            true.** Boards 10 and 11 both print "three in a row only pauses
            offers for 10 minutes". No such rule exists anywhere in the
            backend: `dispatch_service.decline_offer` sets `DECLINED` on that
            one offer, keeps the reason and calls `advance_offer_chain` — its
            own docstring is "Skip this rider for this delivery only". There
            is no streak counter, no cooldown and nothing that reads one.

            An invented penalty is worse than an invented statistic. A rider
            who believes declining costs them ten minutes of silence takes
            jobs they should not, which is the exact behaviour the reason
            picker underneath exists to avoid rewarding. Same rule as board
            07's "1,284 riders": keep the shape, carry a fact the app can
            stand behind.
          */}
          <Body>
            Honest answers tune the pool. Declining never cuts your pay and never pauses your
            offers — it skips you for this delivery only. Your Score counts it among the offers
            you were sent.
          </Body>
          <ReasonPicker
            options={DECLINE_REASONS.map((r) => ({
              value: r.value,
              label: r.label,
              // Resolved against the theme, not baked in: the dark boards
              // re-tint every one of these.
              ink: r.ink === "danger" ? t.bad : t.reasonInk[r.ink],
            }))}
            selected={reason}
            onSelect={setReason}
          />
          <PrimaryButton
            label={busy ? "Sending…" : "Send and keep listening"}
            onPress={() => void decline()}
            disabled={busy || reason === null}
          />
          <SecondaryButton
            label="Take the request after all"
            onPress={() => {
              setDeclining(false);
              setReason(null);
            }}
            disabled={busy}
          />
        </Card>
      ) : (
        <View style={{ gap: 9 }}>
          {/*
            Board 10 draws "Swipe to accept", not a button. Accepting commits a
            rider to crossing Accra for this bag; it is not something a thumb
            should be able to do by brushing the screen in a pocket.
          */}
          <SwipeAction
            label={`Swipe to accept · GH₵${offer.fare.net_ghs}`}
            busy={busy}
            disabled={seconds === 0}
            onConfirm={() => void accept()}
          />
          <SecondaryButton
            label="Decline this request"
            onPress={() => setDeclining(true)}
            disabled={busy}
          />
          {/*
            Board 11's own sentence. A rider who thinks declining costs them
            money takes jobs they should not, so the rule is stated where the
            decision is made rather than buried in Help.
          */}
          <MetaLabel>
            DECLINING COSTS YOU NO PAY. IT SKIPS YOU FOR THIS DELIVERY ONLY.
          </MetaLabel>
        </View>
      )}
    </Screen>
  );
}
