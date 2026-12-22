/**
 * Board 09 · Home · map + swipe sheet.
 *
 * The rider's working screen: online toggle, the three figures (LIVE · NET GH₵ ·
 * ON TIME), live offers, and the current ride if there is one.
 *
 * The board draws a real map behind a draggable sheet. This is the map-less
 * first pass: the sheet content is complete and wired, the map itself is the
 * next piece (see the build queue in CLAUDE.md) — so nothing here pretends to
 * be finished that is not.
 */
import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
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
  ScreenHeader,
  SecondaryButton,
  StatTile,
} from "@/components/kit";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery, useInvalidate } from "@/lib/useApi";
import { fetchActiveRide, fetchLiveOffers , pingLocation } from "@/lib/riderOffersApi";
import { fetchEarnings , fetchPerformance } from "@/lib/riderEarningsApi";
import { setOnline } from "@/lib/riderProfileApi";
import { DecisionTiles, RouteRail } from "@/components/decision";
import { SwipeAction } from "@/components/SwipeAction";
import { QuickActions } from "@/components/QuickActions";
import { RiderMap } from "@/components/RiderMap";

/** How often the home screen asks for new offers while the rider is online. */
const OFFER_POLL_MS = 10_000;

export default function HomeScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api, profile, reloadProfile, blockedOnDocuments } = useRiderAuth();

  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState("");
  const invalidate = useInvalidate();

  const rideQuery = useApiQuery(qk.ride, fetchActiveRide);
  // `/v1/rider/ride/` answers the question "is there a bag in my hands" and
  // carries the pending offers with it, so `ride` is the nested one.
  const ride = rideQuery.data?.ride ?? null;

  // Poll only while online and idle. A rider who is offline or mid-ride has
  // nothing to poll for, and their data plan is their own money.
  const polling = profile?.is_online === true && !ride;
  const offersQuery = useApiQuery(qk.offers, fetchLiveOffers, {
    refetchIntervalMs: polling ? OFFER_POLL_MS : undefined,
  });
  // The earnings endpoint serves today, this week and the roll-up in one
  // answer — there is no range to ask for.
  const earningsQuery = useApiQuery(qk.earnings("today"), fetchEarnings);

  const offers = offersQuery.data ?? [];
  const summary = earningsQuery.data?.summary ?? null;

  // Board 09's fourth figure. Served with its own denominator by
  // `performance/`; a dash when there is nothing to divide.
  const performanceQuery = useApiQuery(qk.performance, fetchPerformance);
  const onTime =
    performanceQuery.data?.metrics.find((metric) => metric.key === "on_time")?.value ?? "—";

  // Only surface an error when everything failed — one flaky call must not
  // blank a screen that is otherwise working.
  const allFailed = Boolean(offersQuery.error && rideQuery.error && earningsQuery.error);
  const error = toggleError || (allFailed ? offersQuery.error : "");

  const loading = offersQuery.loading && rideQuery.loading && earningsQuery.loading;
  const refreshing = offersQuery.refreshing || rideQuery.refreshing;

  const reloadAll = () => {
    offersQuery.reload();
    rideQuery.reload();
    earningsQuery.reload();
  };

  /**
   * Fire-and-forget: a dropped ping is not worth a message on the rider's
   * screen, and the next fix is ten seconds away. The failure that matters —
   * location switched off entirely — is shown on the map itself.
   */
  const sendPing = (position: { latitude: number; longitude: number; accuracy_m?: number }) => {
    void pingLocation(api, position);
  };

  const toggle = async () => {
    if (!profile) return;
    setToggling(true);
    setToggleError("");
    const result = await setOnline(api, !profile.is_online);
    setToggling(false);
    if (result.ok === false) {
      setToggleError(result.message);
      return;
    }
    await reloadProfile();
    invalidate(qk.profile);
    reloadAll();
  };

  if (loading) return <SafeAreaView style={{ flex: 1, backgroundColor: t.canvas }}><Loading label="Starting up" /></SafeAreaView>;

  const online = profile?.is_online === true;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.canvas }} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 28, gap: 12 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={reloadAll} tintColor={t.brand.blue} />
        }
      >
        <ScreenHeader
          title={profile?.name ? `Hello, ${profile.name.split(" ")[0]}` : "AYP RIDE"}
          subtitle={
            profile
              ? `${profile.reference} · ${profile.city}${profile.shift_label ? ` · ${profile.shift_label}` : ""}`
              : undefined
          }
        />

        {error ? <ErrorCard message={error} onRetry={reloadAll} /> : null}

        {/*
          Board 09 is a map with a sheet over it. This is the map — gated on
          `extra.androidMapsConfigured`, because without a key the Android Maps
          SDK aborts the app rather than failing soft.

          Each fix is pinged to `/v1/rider/ping/` while the rider is online.
          That endpoint has existed since the first commit with **no callers**,
          so the dispatcher has been routing on a last-known position that was
          never sent and the customer's tracking map had nothing to follow.
        */}
        <RiderMap
          pickup={ride?.pickup.coordinates ?? offers[0]?.pickup.coordinates ?? null}
          dropoff={ride?.dropoff.coordinates ?? null}
          onPosition={online ? sendPing : undefined}
        />

        {/* The paperwork gate. A rider blocked here can see exactly why. */}
        {blockedOnDocuments ? (
          <Card style={{ borderColor: t.warn, backgroundColor: t.warnTint }}>
            <Row style={{ justifyContent: "space-between" }}>
              <CardTitle>You cannot take jobs yet</CardTitle>
              <Pill label="BLOCKED" tone="warn" />
            </Row>
            <Body style={{ color: t.ink }}>{profile?.offer_eligibility.reason}</Body>
            <PrimaryButton label="Sort my documents" onPress={() => router.push("/documents")} />
          </Card>
        ) : null}

        {/*
          Expiry warning, 30 days out — before it becomes a block.

          Each row renders the server's own `label`. This used to build the
          sentence here out of `kind`, `expires_on` and `days_left`, which put a
          raw enum and an ISO date in front of the rider and let this app's
          wording drift from the wording the backend acted on. Contract §4.3:
          render the served string. `days_left` is a number, not copy, so it
          stays — as the pill, where it is legible at a glance.
        */}
        {profile?.offer_eligibility.expiring_soon.length ? (
          <Card style={{ borderColor: t.warn }}>
            <Row style={{ justifyContent: "space-between" }}>
              <CardTitle>Something is about to expire</CardTitle>
              <Pill label="ACTION NEEDED" tone="warn" />
            </Row>
            {profile.offer_eligibility.expiring_soon.map((d) => (
              <Row key={d.kind} style={{ justifyContent: "space-between" }}>
                <Body style={{ flex: 1 }}>{d.label || d.kind.replace(/_/g, " ")}</Body>
                {d.days_left === null ? null : (
                  <Pill label={`${d.days_left}D`} tone={d.days_left <= 7 ? "bad" : "warn"} />
                )}
              </Row>
            ))}
            {/*
              The consequence, which the board states and this screen did not.
              It describes this platform's own rule (contract §4.3 — offers stop
              on expiry), so it is app copy rather than a served verdict being
              reinvented.
            */}
            <MetaLabel>OFFERS STOP THE DAY A DOCUMENT EXPIRES</MetaLabel>
            <SecondaryButton label="Upload a new one" onPress={() => router.push("/documents")} />
          </Card>
        ) : null}

        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ gap: 3 }}>
              {/* The board's own two headlines, word for word. */}
              <CardTitle>{online ? "Online · listening" : "You're offline"}</CardTitle>
              <MetaLabel>
                {profile?.shift_label?.toUpperCase() ||
                  profile?.dispatch_scope_label?.toUpperCase() ||
                  profile?.dispatch_scope.toUpperCase()}
              </MetaLabel>
            </View>
            {/*
              Board 09's `statusDot`/`statusChip`: a dot that is grey offline
              and green otherwise, beside the state in words.
            */}
            <Row gap={6}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 8,
                  backgroundColor: online ? t.ok : t.faint,
                }}
              />
              <Pill label={online ? "ONLINE" : "OFFLINE"} tone={online ? "ok" : "idle"} />
            </Row>
          </Row>

          <Divider />

          {/* The board's four figures: LIVE · TRIPS · NET GH₵ · ON TIME. */}
          <Row gap={0}>
            <StatTile value={String(offers.length)} label="LIVE" tone={offers.length ? "ok" : "idle"} />
            <StatTile value={summary ? `${summary.delivery_count}` : "0"} label="TRIPS" />
            <StatTile value={summary?.available_ghs ?? "0.00"} label="NET GH₵" />
            {/*
              On-time is served by `performance/` with its own denominator, so
              it is read, never derived. A dash when the server has nothing to
              say beats a confident 100% on no deliveries.
            */}
            <StatTile value={onTime} label="ON TIME" />
          </Row>

          {/*
            The board draws a swipe here, not a button: "Swipe to go online" /
            "Swipe up here to go offline". Going online is a commitment to pick
            up a bag, and a control a rider can brush with a thumb in a pocket
            is the wrong control for it.
          */}
          <SwipeAction
            label={online ? "Swipe to go offline" : "Swipe to go online"}
            busyLabel="One moment…"
            busy={toggling}
            disabled={blockedOnDocuments}
            tone={online ? "neutral" : "brand"}
            onConfirm={() => void toggle()}
          />
        </Card>

        {/* Board 09's four-item quick-actions grid, with its own tints. */}
        <QuickActions />

        {ride ? (
          <Card>
            <Row style={{ justifyContent: "space-between" }}>
              <CardTitle>Delivery in progress</CardTitle>
              <Pill
                label={ride.source === "platform" ? "PLATFORM POOL" : "YOUR BRANCH"}
                tone={ride.source === "platform" ? "pool" : "info"}
              />
            </Row>
            <Body>{`${ride.stage_label} · ${ride.eta_label}`}</Body>
            {ride.is_late ? <Pill label={ride.delay_label || "RUNNING LATE"} tone="bad" /> : null}
            <PrimaryButton
              label="Open this delivery"
              onPress={() => router.push({ pathname: "/ride/[id]", params: { id: ride.id } })}
            />
          </Card>
        ) : null}

        {!ride && offers.length === 0 ? (
          <EmptyState
            title={online ? "Nothing yet" : "Go online to get offers"}
            note={
              online
                ? "You are first in line when a pharmacy near you dispatches a bag. We will buzz you."
                : "Offers only reach you while you are online. Tap Go online above when you are ready to ride."
            }
          />
        ) : null}

        {!ride &&
          offers.map((offer) => (
            <Card key={offer.id}>
              <Row style={{ justifyContent: "space-between" }}>
                <Pill
                  label={offer.source === "platform" ? "PLATFORM POOL" : "YOUR BRANCH"}
                  tone={offer.source === "platform" ? "pool" : "info"}
                />
                {offer.is_express ? <Pill label="EXPRESS" tone="warn" /> : null}
              </Row>

              <DecisionTiles
                netGhs={offer.fare.net_ghs}
                surgeLabel={offer.includes_surge ? "Surge included" : undefined}
                pickupMinutes={null}
                pickupKm={offer.pickup.distance_km}
                tripLabel={`${offer.dropoff.distance_km} km · due ${offer.dropoff.promised_label}`}
              />

              <Divider />

              <RouteRail
                pickupLabel="Pick up"
                pickupAddress={offer.pickup.pharmacy_name || offer.pickup.address}
                dropoffLabel="Drop off"
                dropoffAddress={offer.dropoff.address}
                footnote={offer.pickup.ready_label}
              />

              <PrimaryButton
                label="See details"
                onPress={() => router.push({ pathname: "/offers/[id]", params: { id: offer.id } })}
              />
            </Card>
          ))}
      </ScrollView>
    </SafeAreaView>
  );
}
