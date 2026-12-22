/**
 * Jobs — board 09's second tab, and until now a screen that did not exist.
 *
 * The tab bar had the right number of tabs and the wrong set: Score sat where
 * the board puts Jobs. A rider therefore had nowhere to answer the two
 * questions they ask most — *what is going out right now*, and *what did I
 * actually do today*.
 *
 * Two lists, from two endpoints that already exist:
 *
 * - **Live** is `GET /v1/rider/offers/` — this rider's own offers, ringing on
 *   this phone and nobody else's, each with a countdown.
 * - **Board** is `GET /v1/rider/offers/board/` — the open board of contract
 *   §6b. Every bag the cascade ran out of riders for, claimable by anyone
 *   eligible. Kept as its own lane rather than folded into Live, because the
 *   two are different promises: a board job is **not ringing**, has no
 *   countdown, and may be gone when the rider taps. Drawing a timer on it
 *   would be the clearest possible lie about how long they have.
 * - **Done** is the delivered rows of `GET /v1/rider/earnings/`. There is no
 *   separate history endpoint and inventing one would mean inventing its
 *   payload; the earnings ledger already carries the reference, the route, the
 *   fare and where the money got to, which is what a history is.
 */
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  Divider,
  EmptyState,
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
import { Countdown, DecisionTiles, RouteRail, SectionHeader } from "@/components/decision";
import { useTheme } from "@/theme";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchLiveOffers, type RiderOffer } from "@/lib/riderOffersApi";
import { fetchEarnings, type EarningRow } from "@/lib/riderEarningsApi";
import { claimBoardJob, fetchOpenBoard, type BoardJob } from "@/lib/riderIncentivesApi";
import { useRiderAuth } from "@/context/RiderAuthContext";

type Lane = "live" | "board" | "done";

/** The offer window, so the countdown bar starts full whatever the window is. */
function windowFor(offer: RiderOffer): number {
  if (offer.expires_at && offer.offered_at) {
    const span = Math.round((Date.parse(offer.expires_at) - Date.parse(offer.offered_at)) / 1000);
    if (Number.isFinite(span) && span > 0) return span;
  }
  // No window served: treat what is left as the whole of it, so the bar reads
  // full rather than pretending to a total nobody sent.
  return Math.max(1, offer.seconds_left);
}

export default function JobsScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api } = useRiderAuth();
  const [lane, setLane] = useState<Lane>("live");
  const [claiming, setClaiming] = useState("");
  const [claimError, setClaimError] = useState("");

  const offersQuery = useApiQuery(qk.offers, fetchLiveOffers);
  const boardQuery = useApiQuery(qk.openBoard, fetchOpenBoard);
  const earningsQuery = useApiQuery(qk.earnings("all"), fetchEarnings);

  const offers = offersQuery.data ?? [];
  const board = boardQuery.data ?? null;
  const rows = earningsQuery.data?.rows ?? [];
  const active =
    lane === "live" ? offersQuery : lane === "board" ? boardQuery : earningsQuery;
  const loading = active.loading;
  const error = active.error;
  const reload = active.reload;

  const claim = async (job: BoardJob) => {
    setClaiming(job.job_id);
    setClaimError("");
    const result = await claimBoardJob(api, job.job_id);
    setClaiming("");

    if (result.ok === false) {
      // 409 is routine, not a fault: somebody was a second faster. Same
      // sentence as losing an offer, because it is the same situation.
      setClaimError(
        result.status === 409
          ? "Another rider took that one. There will be more."
          : result.message,
      );
      boardQuery.reload();
      return;
    }
    router.replace({ pathname: "/ride/[id]", params: { id: result.data.id } });
  };

  return (
    <Screen>
      <ScreenHeader
        title="Jobs"
        subtitle={
          lane === "live"
            ? "What is being offered to you now"
            : lane === "board"
              ? "Nobody answered these. Any of them is yours to take."
              : "Every delivery you have finished"
        }
      />

      <Row gap={7}>
        <LaneTab label="Live" count={offers.length} on={lane === "live"} onPress={() => setLane("live")} />
        <LaneTab
          label="Board"
          count={board?.count ?? 0}
          on={lane === "board"}
          onPress={() => setLane("board")}
        />
        <LaneTab label="Done" count={rows.length} on={lane === "done"} onPress={() => setLane("done")} />
      </Row>

      {error ? <ErrorCard message={error} onRetry={reload} /> : null}
      {claimError ? <ErrorCard message={claimError} /> : null}
      {loading && !offers.length && !rows.length && !board ? <Loading /> : null}

      {lane === "live" ? (
        offers.length ? (
          offers.map((offer) => (
            <Card key={offer.id}>
              <Row style={{ justifyContent: "space-between" }}>
                <CardTitle>{offer.source_label || offer.reference}</CardTitle>
                <Pill
                  label={offer.source === "platform" ? "POOL" : "BRANCH"}
                  tone={offer.source === "platform" ? "info" : "ok"}
                />
              </Row>

              <DecisionTiles
                netGhs={offer.fare.net_ghs}
                surgeLabel={offer.surge_label || undefined}
                pickupMinutes={offer.pickup_eta_minutes}
                pickupKm={offer.pickup.distance_km}
                tripLabel={
                  offer.trip_duration_minutes !== null
                    ? `${offer.dropoff.distance_km} km · ${offer.trip_duration_minutes} min trip`
                    : `${offer.dropoff.distance_km} km trip`
                }
              />

              <Divider />

              <RouteRail
                pickupLabel="Pick up"
                pickupAddress={offer.pickup.pharmacy_name || offer.pickup.address}
                dropoffLabel="Drop off"
                dropoffAddress={offer.dropoff.address}
                footnote={offer.dropoff.promised_label}
              />

              <Countdown seconds={offer.seconds_left} total={windowFor(offer)} />

              <PrimaryButton
                label="See the job"
                onPress={() => router.push({ pathname: "/offers/[id]", params: { id: offer.id } })}
              />
            </Card>
          ))
        ) : (
          <EmptyState
            title="Nothing is ringing"
            note="Go online from Home and offers near you land here."
          />
        )
      ) : lane === "board" ? (
        board && !board.can_claim ? (
          /* The served reason, rendered. "No jobs" when the real answer is
             "you are offline" sends a rider looking for a bug. */
          <EmptyState title="The board is closed to you right now" note={board.blocked_reason} />
        ) : board?.jobs.length ? (
          <>
            <SectionHeader title={`${board.count} WAITING`} />
            {board.jobs.map((job) => (
              <BoardCard
                key={job.job_id}
                job={job}
                busy={claiming === job.job_id}
                onClaim={() => void claim(job)}
              />
            ))}
            <Body style={{ fontSize: t.fontSize.small }}>{board.note}</Body>
          </>
        ) : (
          <EmptyState
            title="Nothing on the board"
            note="Jobs land here when the riders asked first did not answer."
          />
        )
      ) : rows.length ? (
        <>
          <SectionHeader title={`${rows.length} deliveries`} />
          {rows.map((row) => (
            <DoneRow key={row.id} row={row} />
          ))}
        </>
      ) : (
        <EmptyState
          title="No deliveries yet"
          note="Finished deliveries show here with what each one paid."
        />
      )}

      {lane === "done" ? (
        <SecondaryButton label="Open earnings" onPress={() => router.push("/(rider)/earnings")} />
      ) : null}

      <View style={{ height: 6, backgroundColor: t.canvas }} />
    </Screen>
  );
}

/**
 * The lane switcher, in board 15's own idiom: the selected pill carries
 * `category.selected` behind ink, the rest are plain. Same control as the
 * earnings period switcher, so a rider learns it once.
 */
function LaneTab({
  label,
  count,
  on,
  onPress,
}: {
  label: string;
  count: number;
  on: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        flex: 1,
        paddingVertical: 10,
        alignItems: "center",
        borderRadius: t.radius.pill,
        backgroundColor: on ? t.category.selected : "transparent",
      }}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: t.fontSize.bodyLg,
          color: on ? t.ink : t.muted,
        }}
      >
        {count ? `${label} · ${count}` : label}
      </Text>
    </Pressable>
  );
}

function DoneRow({ row }: { row: EarningRow }) {
  const t = useTheme();
  const tone =
    row.payment_state === "paid_to_rider"
      ? "ok"
      : row.payment_state === "paid_to_pharmacy"
        ? "warn"
        : "idle";
  return (
    <Card>
      <Row style={{ justifyContent: "space-between" }}>
        <CardTitle>{row.job_reference}</CardTitle>
        <Pill label={row.payment_state_label || row.payment_state.toUpperCase()} tone={tone} />
      </Row>
      <RouteRail
        pickupLabel="From"
        pickupAddress={row.pickup_label}
        dropoffLabel="To"
        dropoffAddress={row.dropoff_label}
        footnote={row.delivered_label}
      />
      <Divider />
      <Row style={{ justifyContent: "space-between" }}>
        <MetaLabel>NET</MetaLabel>
        <Body style={{ color: t.ink }}>GH₵ {row.fare.net_ghs}</Body>
      </Row>
      {/*
        The branch path's second hop, named. "Paid" alone is the trap: on that
        path the money is at the pharmacy, and a rider reading "Paid" believes
        it is in their hand.
      */}
      {row.collect_note ? <Body>{row.collect_note}</Body> : null}
    </Card>
  );
}

/**
 * A board job.
 *
 * Deliberately **not** the offer card. The differences are the point:
 *
 * - no countdown, because nothing is counting down — the job is waiting, and
 *   `waiting_label` says how long it has been;
 * - a plain button rather than a swipe, because the rider is not committing
 *   under a timer and because losing the race is routine;
 * - the pool/branch pill still carries `brand.pool`, which earns its keep here
 *   more than anywhere else: the board is the one list that mixes both.
 */
function BoardCard({
  job,
  busy,
  onClaim,
}: {
  job: BoardJob;
  busy: boolean;
  onClaim: () => void;
}) {
  const t = useTheme();
  return (
    <Card>
      <Row style={{ justifyContent: "space-between" }}>
        <CardTitle>{job.pickup.pharmacy_name || job.reference}</CardTitle>
        <Row gap={5}>
          {job.is_express ? <Pill label="EXPRESS" tone="warn" /> : null}
          {job.is_cold_chain ? <Pill label="COLD" tone="info" /> : null}
          <Pill label="OPEN" tone="pool" />
        </Row>
      </Row>

      <Body style={{ fontSize: t.fontSize.small, color: t.muted }}>
        {job.waiting_label}
      </Body>

      <DecisionTiles
        netGhs={job.fare.net_ghs}
        surgeLabel={job.surge_label || undefined}
        pickupMinutes={job.pickup.eta_minutes}
        pickupKm={job.pickup.distance_km}
        tripLabel={
          job.dropoff.eta_minutes !== null
            ? `${job.dropoff.distance_km} km · ${job.dropoff.eta_minutes} min trip`
            : `${job.dropoff.distance_km} km trip`
        }
      />

      <Divider />

      <RouteRail
        pickupLabel="Pick up"
        pickupAddress={job.pickup.branch_name || job.pickup.address}
        dropoffLabel="Drop off"
        dropoffAddress={job.dropoff.address || job.dropoff.area}
        footnote={job.pickup.ready_label}
      />

      <PrimaryButton
        label={busy ? "Claiming…" : "Claim this job"}
        onPress={onClaim}
        disabled={busy}
      />
    </Card>
  );
}
