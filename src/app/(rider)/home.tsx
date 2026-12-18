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
import { fetchActiveRide, fetchLiveOffers } from "@/lib/riderOffersApi";
import { fetchEarnings } from "@/lib/riderEarningsApi";
import { setOnline } from "@/lib/riderProfileApi";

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

        {/* Expiry warning, 30 days out — before it becomes a block. */}
        {profile?.offer_eligibility.expiring_soon.length ? (
          <Card>
            <CardTitle>Something is about to expire</CardTitle>
            {profile.offer_eligibility.expiring_soon.map((d) => (
              <Body key={d.kind}>
                {`${d.kind.replace(/_/g, " ")} expires ${d.expires_on} — ${d.days_left} days left.`}
              </Body>
            ))}
            <SecondaryButton label="Upload a new one" onPress={() => router.push("/documents")} />
          </Card>
        ) : null}

        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ gap: 3 }}>
              <CardTitle>{online ? "Online · listening" : "You're offline"}</CardTitle>
              <MetaLabel>
                {profile?.dispatch_scope_label?.toUpperCase() ||
                  profile?.dispatch_scope.toUpperCase()}
              </MetaLabel>
            </View>
            <Pill label={online ? "ONLINE" : "OFFLINE"} tone={online ? "ok" : "idle"} />
          </Row>

          <Divider />

          <Row gap={0}>
            <StatTile value={String(offers.length)} label="LIVE" tone={offers.length ? "ok" : "idle"} />
            <StatTile value={summary?.available_ghs ?? "0.00"} label="NET GH₵" />
            <StatTile
              value={summary ? `${summary.delivery_count}` : "0"}
              label="TRIPS TODAY"
            />
          </Row>

          <PrimaryButton
            label={toggling ? "One moment…" : online ? "Go offline" : "Go online"}
            onPress={() => void toggle()}
            loading={toggling}
            disabled={blockedOnDocuments}
            tone={online ? "neutral" : "brand"}
          />
        </Card>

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

              <Row style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
                <View style={{ gap: 2, flexShrink: 1 }}>
                  <CardTitle>{offer.pickup.pharmacy_name}</CardTitle>
                  <MetaLabel>{`${offer.pickup.distance_km} KM AWAY · ${offer.pickup.ready_label.toUpperCase()}`}</MetaLabel>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Body style={{ color: t.ink, fontSize: t.fontSize.heading }}>
                    {`GH₵${offer.fare.net_ghs}`}
                  </Body>
                  <MetaLabel>NET</MetaLabel>
                </View>
              </Row>

              <Divider />
              <Body>{offer.dropoff.address}</Body>
              <MetaLabel>
                {`${offer.dropoff.distance_km} KM · DUE ${offer.dropoff.promised_label}`}
              </MetaLabel>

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
