/**
 * Jobs — board 09's second tab, under the blue app bar.
 *
 * A rider asks three questions here and the lanes answer one each:
 *
 * - **Live** is `GET /v1/rider/offers/` — this rider's own offers, ringing on
 *   this phone and nobody else's, each with a countdown derived from the
 *   offer's own `expires_at`.
 * - **Board** is `GET /v1/rider/offers/board/` — the open board of contract
 *   §6b. Every bag the cascade ran out of riders for, claimable by anyone
 *   eligible. Its own lane rather than folded into Live, because the two are
 *   different promises: a board job is **not ringing**, has no countdown, and
 *   may be gone when the rider taps. Drawing a timer on it would be the
 *   clearest possible lie about how long they have, so it draws
 *   `waiting_label` instead.
 * - **Done** is the delivered rows of `GET /v1/rider/earnings/`, and
 *   deliberately **not** `GET rides/`. The rides payload is the dispatcher's
 *   row: it carries the customer's full name, which no other rider-facing
 *   payload in this app exposes, and it carries neither a fare breakdown nor a
 *   payment state. The earnings ledger carries the reference, the route, the
 *   working and — the part that matters — where the money actually got to.
 *
 * ## Two things on this screen are easy to get wrong
 *
 * **The countdown is derived, never read.** `seconds_left` is frozen at
 * serialize time, so rendering it directly means a refetch restarts the timer
 * under the rider. The clock is read inside an interval and the remaining time
 * is computed from `expires_at`, exactly as `offers/[id].tsx` does.
 *
 * **"Paid" on its own is a lie on the branch path.** The money is sitting at
 * the pharmacy until the counter hands it over, and `payment_state_label` plus
 * `collect_note` are the served words that say so. Both are rendered verbatim.
 */
import { useEffect, useState } from "react";
import { hasMoney } from "@/lib/money";
import { AccessibilityInfo, Animated, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { AppBarScreen, type AppBarTile } from "@/components/AppBar";
import {
  Body,
  EmptyState,
  ErrorCard,
  MetaLabel,
  Pill,
  Row,
  type Tone,
} from "@/components/kit";
import { Countdown } from "@/components/decision";
import {
  JobActions,
  JobCardHead,
  JobCardShell,
  JobCardSkeleton,
  JobFilledButton,
  JobGhostButton,
  JobNotice,
  JobReveal,
  JobRoute,
} from "@/components/JobCard";
import { useTheme } from "@/theme";
import { qk, useApiQuery, useInvalidate } from "@/lib/useApi";
import { useOfferRingtone } from "@/components/useOfferRingtone";
import {
  acceptOffer,
  declineOffer,
  fetchLiveOffers,
  type RiderOffer,
} from "@/lib/riderOffersApi";
import { fetchEarnings, type EarningRow } from "@/lib/riderEarningsApi";
import { claimBoardJob, fetchOpenBoard, type BoardJob } from "@/lib/riderIncentivesApi";
import { markOfferAnswered } from "@/components/MissedOfferNotice";
import { useRiderAuth } from "@/context/RiderAuthContext";

type Lane = "live" | "board" | "done";

const LANES: { key: Lane; label: string }[] = [
  { key: "live", label: "Live" },
  { key: "board", label: "Board" },
  { key: "done", label: "Done" },
];

const SUBTITLES: Record<Lane, string> = {
  live: "Ringing on your phone right now",
  board: "Nobody answered these. Any of them is yours to take.",
  done: "Every delivery you have finished, and where its money got to",
};

/** The offer's whole window, so the countdown bar starts full whatever it is. */
function windowFor(offer: RiderOffer): number {
  if (offer.expires_at && offer.offered_at) {
    const span = Math.round((Date.parse(offer.expires_at) - Date.parse(offer.offered_at)) / 1000);
    if (Number.isFinite(span) && span > 0) return span;
  }
  // No window served: treat what is left as the whole of it, so the bar reads
  // full rather than pretending to a total nobody sent.
  return Math.max(1, offer.seconds_left);
}

function joined(parts: (string | null | undefined)[]): string {
  return parts.filter((part) => Boolean(part)).join(" · ");
}

export default function JobsScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api, profile } = useRiderAuth();
  const invalidate = useInvalidate();

  const [lane, setLane] = useState<Lane>("live");
  const [busyId, setBusyId] = useState("");
  /** A routine outcome — a race lost. Not an error, and not drawn as one. */
  const [notice, setNotice] = useState("");
  /** A real failure, carrying the backend's own wording. */
  const [failure, setFailure] = useState("");
  const [openRow, setOpenRow] = useState("");

  const offersQuery = useApiQuery(qk.offers, fetchLiveOffers, { refetchIntervalMs: 20000 });
  const boardQuery = useApiQuery(qk.openBoard, fetchOpenBoard, {
    refetchIntervalMs: lane === "board" ? 30000 : undefined,
  });
  const earningsQuery = useApiQuery(qk.earnings("all"), fetchEarnings);

  const offers = offersQuery.data ?? [];
  const board = boardQuery.data;
  const earnings = earningsQuery.data;
  const rows = earnings?.rows ?? [];

  /**
   * The tone, whichever lane is showing. A request arriving while the rider is
   * reading last week's history is still a request — but only while they are
   * online, which is the same gate home applies, so the two mounted screens
   * cannot disagree about whether the phone should be ringing.
   */
  useOfferRingtone(profile?.is_online === true && offers.length > 0);

  const active = lane === "live" ? offersQuery : lane === "board" ? boardQuery : earningsQuery;

  /**
   * The clock, read inside the interval rather than during render — `Date.now()`
   * in a render body makes the output depend on when React happens to
   * re-render, which the React Compiler rejects and is right to.
   *
   * It only ticks on the Live lane: nothing else on this screen counts down,
   * and a 1Hz re-render of a history list is battery a rider pays for.
   */
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (lane !== "live") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [lane]);

  const reloadAll = () => {
    offersQuery.reload();
    boardQuery.reload();
    earningsQuery.reload();
  };

  const accept = async (offer: RiderOffer) => {
    setBusyId(offer.id);
    setNotice("");
    setFailure("");
    /*
      Answered, so the missed-request sheet stays quiet about it. A rider who
      accepts at second 44 has an offer that both leaves the list *and* passes
      its deadline — without this they are told they missed the job they are
      at that moment riding towards. Marked before the call, not after: a
      request that wins the race but loses the response is still answered.
    */
    markOfferAnswered(offer.id);
    const result = await acceptOffer(api, offer.id);
    setBusyId("");

    if (result.ok === false) {
      // 409 and 410 are the system working: somebody was faster, or the offer
      // rang out. The app owns this wording because it owns the status — the
      // same two sentences as the offer detail screen, so a rider who loses
      // three races in a row does not conclude the app is broken.
      if (result.status === 409) setNotice("Another rider took that one. There will be more.");
      else if (result.status === 410) setNotice("That offer expired before you tapped. There will be more.");
      else setFailure(result.message);
      offersQuery.reload();
      return;
    }

    // Haptics on commitment, never on navigation.
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    invalidate(qk.ride);
    invalidate(qk.offers);
    invalidate(qk.openBoard);
    router.replace({ pathname: "/ride/[id]", params: { id: result.data.id } });
  };

  const decline = async (offer: RiderOffer) => {
    setBusyId(offer.id);
    setNotice("");
    setFailure("");
    // No reason is sent from the list: the five reasons live on the offer
    // detail screen, where there is room to pick one, and `reason` is optional
    // on the endpoint. Guessing one here would file a reason the rider never
    // gave against the pool's own tuning data.
    markOfferAnswered(offer.id);
    const result = await declineOffer(api, offer.id);
    setBusyId("");
    if (result.ok === false) {
      setFailure(result.message);
      return;
    }
    invalidate(qk.offers);
  };

  const claim = async (job: BoardJob) => {
    setBusyId(job.job_id);
    setNotice("");
    setFailure("");
    const result = await claimBoardJob(api, job.job_id);
    setBusyId("");

    if (result.ok === false) {
      if (result.status === 409) setNotice("Another rider took that one. There will be more.");
      else setFailure(result.message);
      boardQuery.reload();
      return;
    }

    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    invalidate(qk.ride);
    invalidate(qk.openBoard);
    router.replace({ pathname: "/ride/[id]", params: { id: result.data.id } });
  };

  /**
   * The bar's three figures, every one of them served.
   *
   * A tile is **dropped** rather than zeroed while its payload has not
   * arrived: "0 done today" on a rider who has done four is the app inventing
   * a fact, and this bar is read at a glance mid-shift.
   */
  const tiles: AppBarTile[] = [];
  if (offersQuery.data) {
    tiles.push({ value: String(offers.length), label: "RINGING NOW" });
  }
  if (earnings) {
    tiles.push({ value: String(earnings.today.drops), label: "DONE TODAY" });
    tiles.push({ value: earnings.today.net_ghs, label: "NET GH₵ TODAY" });
  }

  const waiting = board?.count ?? 0;
  const skeletons = active.loading && !active.data;

  return (
    <AppBarScreen
      title="Jobs"
      subtitle={SUBTITLES[lane]}
      tiles={tiles}
      refreshing={active.refreshing}
      onRefresh={reloadAll}
      // The lane rail belongs **in** the bar, on the gradient it was drawn
      // for. Passed as `children` it rendered in the scroller on `canvas`,
      // where the two unselected lanes — white and `onBrandMuted` on glass —
      // measured 1.06:1 and 1.16:1 and could not be seen at all. The selected
      // lane was ink on a white pill and looked fine, so the screen read as
      // having one lane.
      barContent={
        <AppBarLaneSwitch
          lane={lane}
          onSelect={(next) => {
            setLane(next);
            setNotice("");
            setFailure("");
          }}
          counts={{ live: offers.length, board: waiting, done: rows.length }}
        />
      }
    >
      {notice ? <JobNotice message={notice} onDismiss={() => setNotice("")} /> : null}
      {failure ? <ErrorCard message={failure} /> : null}
      {active.error ? <ErrorCard message={active.error} onRetry={active.reload} /> : null}

      {skeletons ? (
        <>
          <JobCardSkeleton index={0} />
          <JobCardSkeleton index={1} />
          <JobCardSkeleton index={2} />
        </>
      ) : null}

      {!skeletons && lane === "live" ? (
        offers.length ? (
          offers.map((offer, index) => (
            <LiveOfferCard
              key={offer.id}
              offer={offer}
              index={index}
              now={now}
              busy={busyId === offer.id}
              onOpen={() =>
                router.push({ pathname: "/offers/[id]", params: { id: offer.id } })
              }
              onAccept={() => void accept(offer)}
              onDecline={() => void decline(offer)}
            />
          ))
        ) : (
          <EmptyState
            title="Nothing is ringing"
            note="Go online from Home and the offers that reach you land here, with a countdown on each."
          />
        )
      ) : null}

      {!skeletons && lane === "board" ? (
        board && !board.can_claim ? (
          /* The served reason, verbatim. "Nothing on the board" when the real
             answer is "you are offline" sends a rider looking for a bug. */
          <EmptyState title="The board is closed to you right now" note={board.blocked_reason} />
        ) : board?.jobs.length ? (
          <>
            {board.jobs.map((job, index) => (
              <BoardJobCard
                key={job.job_id}
                job={job}
                index={index}
                busy={busyId === job.job_id}
                onClaim={() => void claim(job)}
              />
            ))}
            {board.note ? <Body style={{ fontSize: t.fontSize.small }}>{board.note}</Body> : null}
          </>
        ) : (
          <EmptyState
            title="Nothing on the board"
            note="Jobs land here when the riders asked first did not answer. Any of them is yours to take."
          />
        )
      ) : null}

      {!skeletons && lane === "done" ? (
        rows.length ? (
          rows.map((row, index) => (
            <DoneCard
              key={row.id}
              row={row}
              index={index}
              open={openRow === row.id}
              onToggle={() => setOpenRow(openRow === row.id ? "" : row.id)}
            />
          ))
        ) : (
          <EmptyState
            title="No deliveries yet"
            note="Finished deliveries show here with what each one paid and where that money is."
          />
        )
      ) : null}
    </AppBarScreen>
  );
}

// --- the lane switcher ------------------------------------------------------

/** The selected pill, moved by a method so the compiler allows it. */
function createSlider() {
  const position = new Animated.Value(0);
  return {
    position,
    to: (index: number) => {
      const animation = Animated.spring(position, {
        toValue: index,
        useNativeDriver: true,
        bounciness: 2,
        speed: 16,
      });
      animation.start();
      void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
        if (!reduced) return;
        animation.stop();
        position.setValue(index);
      });
      return () => animation.stop();
    },
  };
}

/**
 * Three lanes, inside the app bar.
 *
 * A glass track over the gradient with one white pill that **slides** to the
 * lane the rider picked — the movement is what says the content was replaced
 * rather than reloaded, and it is the whole reason this is not three buttons.
 *
 * The count chip on the selected lane fills with the app bar's own deep navy,
 * or with pool magenta's ink on the Board lane. Neither is decoration: white on
 * `brand.blue` measures 3.6:1 and white on `brand.pool` 3.1:1, both under the
 * 4.5:1 floor at this size, while the deeper pair measure 11.7:1 and 6.4:1 —
 * the same reasoning that runs the app bar's gradient dark end first.
 */
function AppBarLaneSwitch({
  lane,
  onSelect,
  counts,
}: {
  lane: Lane;
  onSelect: (lane: Lane) => void;
  counts: Record<Lane, number>;
}) {
  const t = useTheme();
  const [slider] = useState(createSlider);
  const [width, setWidth] = useState(0);
  const index = LANES.findIndex((entry) => entry.key === lane);

  useEffect(() => slider.to(index), [slider, index]);

  const pad = 4;
  const cell = width > 0 ? (width - pad * 2) / LANES.length : 0;

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{
        flexDirection: "row",
        padding: pad,
        borderRadius: t.radius.sheetLg,
        backgroundColor: t.brand.glass,
      }}
    >
      {cell > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: pad,
            left: pad,
            width: cell,
            height: 38,
            borderRadius: t.radius.pill,
            backgroundColor: t.surface,
            transform: [
              {
                translateX: slider.position.interpolate({
                  inputRange: [0, LANES.length - 1],
                  outputRange: [0, cell * (LANES.length - 1)],
                }),
              },
            ],
          }}
        />
      ) : null}

      {LANES.map((entry) => {
        const on = entry.key === lane;
        const chipBg = on
          ? entry.key === "board"
            ? t.brand.poolInk
            : t.brand.blueDeeper
          : t.brand.glassRaised;
        return (
          <Pressable
            key={entry.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${entry.label}, ${counts[entry.key]}`}
            onPress={() => onSelect(entry.key)}
            // The rail is 38 tall because the board draws it that way; the
            // touchable is padded out to 44 so a lane can be hit with a thumb
            // on a moving bike, which is where this screen is actually used.
            hitSlop={{ top: 3, bottom: 3, left: 0, right: 0 }}
            style={{
              flex: 1,
              height: 38,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.bodyLg,
                color: on ? t.ink : t.brand.onBrandMuted,
              }}
            >
              {entry.label}
            </Text>
            <View
              style={{
                minWidth: 20,
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: t.radius.chip,
                backgroundColor: chipBg,
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.caption,
                  color: t.brand.onBrand,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {counts[entry.key]}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// --- the three cards --------------------------------------------------------

/** The express / cold-chain pair, in the kit's own chip. */
function KindBadges({ express, coldChain }: { express: boolean; coldChain: boolean }) {
  return (
    <>
      {express ? <Pill label="EXPRESS" tone="warn" /> : null}
      {coldChain ? <Pill label="COLD CHAIN" tone="info" /> : null}
    </>
  );
}

/**
 * Why the fare is raised, in the platform's own words.
 *
 * On this platform a surge is never "busy area" and never a time of day: an
 * support added one because nobody had taken the bag. `surge_reason` says exactly
 * that, which is also the honest signal that this job has been going round for
 * a while — so it is rendered rather than reduced to a badge.
 */
function SurgeNote({ label, reason }: { label: string; reason: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        gap: 3,
        paddingVertical: 9,
        paddingHorizontal: 11,
        borderRadius: t.radius.card,
        backgroundColor: t.warnTint,
      }}
    >
      <MetaLabel color={t.warnDeep}>{label.toUpperCase()}</MetaLabel>
      {reason ? (
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: t.fontSize.small,
            lineHeight: 16,
            // On `warnTint`, where the primary amber is 3.76:1.
            color: t.warnDeep,
          }}
        >
          {reason}
        </Text>
      ) : null}
    </View>
  );
}

function LiveOfferCard({
  offer,
  index,
  now,
  busy,
  onOpen,
  onAccept,
  onDecline,
}: {
  offer: RiderOffer;
  index: number;
  /** The ticking clock, or null until the first tick lands. */
  now: number | null;
  busy: boolean;
  onOpen: () => void;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const t = useTheme();
  const pool = offer.source === "platform";

  /*
    Derived from the offer's own deadline, not from `seconds_left`, which is
    frozen at serialize time — rendering that directly restarts the countdown
    on every refetch. The server's figure is shown only until the first tick.
  */
  const seconds =
    offer.expires_at && now !== null
      ? Math.max(0, Math.round((Date.parse(offer.expires_at) - now) / 1000))
      : offer.seconds_left;

  const trip =
    offer.trip_duration_minutes !== null
      ? `${offer.dropoff.distance_km} km · ${offer.trip_duration_minutes} min`
      : `${offer.dropoff.distance_km} km`;

  return (
    <JobCardShell
      accent={pool ? t.brand.pool : t.brand.blue}
      index={index}
      live
      onPress={onOpen}
      accessibilityLabel={`${offer.source_label || offer.reference}, net GH₵ ${offer.fare.net_ghs}. Opens the full job.`}
    >
      <JobCardHead
        /*
          The chip carries the *kind* in one word, because it has to fit beside
          two more chips and `source_label` is a sentence of the backend's
          choosing. The served wording is not dropped — it opens the meta line
          under it, verbatim.
        */
        chipLabel={pool ? "POOL" : "BRANCH"}
        tone={pool ? "pool" : "info"}
        badges={<KindBadges express={offer.is_express} coldChain={offer.is_cold_chain} />}
        meta={joined([
          offer.source_label || offer.reference,
          // Minutes only when the server sent them. An ETA this app invented
          // from a distance is a promise about Accra traffic that nothing
          // behind it can keep.
          offer.pickup_eta_minutes === null
            ? `${offer.pickup.distance_km} km to pickup`
            : `${offer.pickup_eta_minutes} min to pickup`,
        ])}
        netGhs={offer.fare.net_ghs}
      />

      <JobRoute
        pickupName={offer.pickup.pharmacy_name || offer.pickup.address}
        pickupMeta={joined([offer.pickup.branch_name, offer.pickup.ready_label])}
        dropName={offer.dropoff.address || offer.dropoff.area}
        dropMeta={joined([offer.dropoff.promised_label, trip])}
      />

      {offer.surge_label ? (
        <SurgeNote label={offer.surge_label} reason={offer.surge_reason} />
      ) : null}

      <Countdown seconds={seconds} total={windowFor(offer)} />

      <JobActions>
        <JobGhostButton label="Decline" onPress={onDecline} disabled={busy} />
        <JobFilledButton
          label="Accept"
          tone={pool ? "pool" : "brand"}
          grow={1.4}
          busy={busy}
          onPress={onAccept}
        />
      </JobActions>
    </JobCardShell>
  );
}

/**
 * A board job. Deliberately **not** the offer card, and the differences are
 * the point:
 *
 * - **No countdown**, because nothing is counting down. The job is waiting, and
 *   `waiting_label` says how long it has been.
 * - **No pool / branch chip.** `BoardJob` carries no `source` — the board is
 *   the one list that mixes both and the payload does not say which is which,
 *   so inventing a magenta chip here would be a guess drawn in a semantic
 *   colour. The lane itself is the distinction.
 * - **A plain button**, not a swipe: the rider is not committing under a timer,
 *   and losing the race is routine.
 */
function BoardJobCard({
  job,
  index,
  busy,
  onClaim,
}: {
  job: BoardJob;
  index: number;
  busy: boolean;
  onClaim: () => void;
}) {
  const t = useTheme();
  const trip =
    job.dropoff.eta_minutes !== null
      ? `${job.dropoff.distance_km} km · ${job.dropoff.eta_minutes} min`
      : `${job.dropoff.distance_km} km`;

  return (
    <JobCardShell accent={t.brand.blue} index={index}>
      <JobCardHead
        chipLabel="OPEN BOARD"
        tone="info"
        badges={<KindBadges express={job.is_express} coldChain={job.is_cold_chain} />}
        meta={joined([
          job.source_label || job.reference,
          job.pickup.eta_minutes === null
            ? `${job.pickup.distance_km} km to pickup`
            : `${job.pickup.eta_minutes} min to pickup`,
        ])}
        netGhs={job.fare.net_ghs}
      />

      <JobRoute
        pickupName={job.pickup.pharmacy_name || job.pickup.address}
        pickupMeta={joined([job.pickup.branch_name, job.pickup.ready_label])}
        dropName={job.dropoff.address || job.dropoff.area}
        dropMeta={trip}
      />

      {job.surge_label ? <SurgeNote label={job.surge_label} reason={job.surge_reason} /> : null}

      {/* Where the Live card draws its countdown. A waiting time, not a
          deadline — the rider has as long as the next rider takes. */}
      {job.waiting_label ? (
        <Row
          style={{
            justifyContent: "space-between",
            paddingVertical: 8,
            paddingHorizontal: 11,
            borderRadius: t.radius.card,
            backgroundColor: t.surfaceSunken,
          }}
        >
          <MetaLabel>ON THE BOARD</MetaLabel>
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.body,
              color: t.muted,
            }}
          >
            {job.waiting_label}
          </Text>
        </Row>
      ) : null}

      <JobActions>
        <JobFilledButton label="Take this job" busy={busy} onPress={onClaim} />
      </JobActions>
    </JobCardShell>
  );
}

/** Where a delivery's money has got to, in the backend's own words. */
function paymentTone(state: EarningRow["payment_state"]): Tone {
  if (state === "paid_to_rider") return "ok";
  if (state === "paid_to_pharmacy") return "warn";
  return "idle";
}

function DoneCard({
  row,
  index,
  open,
  onToggle,
}: {
  row: EarningRow;
  index: number;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTheme();
  const tone = paymentTone(row.payment_state);
  // The deep ink of each pair, because every one of these sits on that
  // colour's own tint: the primaries measure 3.98:1 and 3.76:1 there, and
  // `faint` 2.77:1 on a sunken row. See `toneColours` in the kit.
  const toneInk = tone === "ok" ? t.okDeep : tone === "warn" ? t.warnDeep : t.muted;

  return (
    <JobCardShell
      accent={t.ok}
      index={index}
      onPress={onToggle}
      accessibilityLabel={`${row.job_reference}, net GH₵ ${row.fare.net_ghs}. ${
        open ? "Hides" : "Shows"
      } the working.`}
    >
      <JobCardHead
        chipLabel="DELIVERED"
        tone="ok"
        badges={
          <Pill
            label={row.source === "platform" ? "POOL" : "BRANCH"}
            tone={row.source === "platform" ? "pool" : "info"}
          />
        }
        meta={joined([row.job_reference, row.source_label, row.delivered_label])}
        netGhs={row.fare.net_ghs}
      />

      <JobRoute
        pickupName={row.pickup_label}
        pickupMeta=""
        dropName={row.dropoff_label}
        dropMeta=""
      />

      {/*
        Never a bare "Paid". On the branch path the platform has paid the
        *pharmacy*, the money is sitting at a counter, and a rider who reads
        "Paid" believes it is in their hand. `payment_state_label` and
        `collect_note` are the served sentences that say where it actually is.
      */}
      <View
        style={{
          gap: 5,
          paddingVertical: 10,
          paddingHorizontal: 11,
          borderRadius: t.radius.card,
          backgroundColor:
            tone === "ok" ? t.okTint : tone === "warn" ? t.warnTint : t.surfaceSunken,
        }}
      >
        <Row style={{ justifyContent: "space-between" }} gap={8}>
          <MetaLabel color={toneInk}>
            {(row.payment_state_label || row.payment_state).toUpperCase()}
          </MetaLabel>
          {hasMoney(row.tip_ghs) ? (
            <MetaLabel color={t.category.tip}>TIP GH₵ {row.tip_ghs}</MetaLabel>
          ) : null}
        </Row>
        {row.collect_note ? (
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: t.fontSize.small,
              lineHeight: 16,
              color: toneInk,
            }}
          >
            {row.collect_note}
          </Text>
        ) : null}
        {row.collect_from ? (
          <MetaLabel color={toneInk}>
            {joined([row.collect_from.pharmacy_name, row.collect_from.branch_name]).toUpperCase()}
          </MetaLabel>
        ) : null}
      </View>

      {open ? (
        <JobReveal>
          <View style={{ gap: 7 }}>
            <View style={{ height: 1, backgroundColor: t.divider }} />
            {/*
              The working, as served. Frozen at pricing time, so it still
              reconciles with the total after a branch changes its rates —
              rebuilding it here from the rate card would show a rider lines
              that no longer add up to their own net. `negative` is the flag;
              the string is never sniffed for a hyphen.
            */}
            {row.fare.lines.map((line) => (
              <Row key={line.label} style={{ justifyContent: "space-between" }} gap={10}>
                <Body style={{ flexShrink: 1, color: line.negative ? t.bad : t.muted }}>
                  {line.label}
                </Body>
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserrat,
                    fontSize: t.fontSize.body,
                    color: line.negative ? t.bad : t.ink,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {line.negative
                    ? `\u2212 GH\u20b5${line.value.replace(/^-/, "")}`
                    : `GH\u20b5${line.value}`}
                </Text>
              </Row>
            ))}
            {row.fare.fee_basis_label ? (
              <Body style={{ fontSize: t.fontSize.small }}>{row.fare.fee_basis_label}</Body>
            ) : null}
          </View>
        </JobReveal>
      ) : (
        <MetaLabel>TAP FOR THE WORKING</MetaLabel>
      )}
    </JobCardShell>
  );
}
