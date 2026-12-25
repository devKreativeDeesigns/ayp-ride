/**
 * Board 09 · Home — the map, and the sheet over it.
 *
 * The rider's working screen. The map **fills it**: every other thing on this
 * screen floats, because the one question the screen answers is "where am I and
 * how far will I go for a bag", and a map in a 220pt letterbox cannot answer it.
 *
 * ## What the chrome is, and why it changes
 *
 * **Offline**, the top of the screen is a floating bar — the mark, a status
 * pill, the alerts bell and help. **Online**, that bar is replaced by a
 * full-width hero in the brand gradient: the state the rider most needs to be
 * sure of is the one piece of chrome they cannot miss. The gradient's stops are
 * `brand.appBar`, dark end first, and they are not reversed here — see the note
 * on that token, which is a contrast decision and not a preference.
 *
 * ## What came off this screen
 *
 * The four quick-action buttons (Jobs · Earnings · Help · Payout) are gone.
 * They duplicated four of the five tabs sitting two centimetres below them, and
 * the space they took is the space the radius control now uses.
 *
 * ## What it must not get wrong
 *
 * - **`is_online` and `on_shift` are different things.** One is "ring me", the
 *   other is "I am working today". The status row says both.
 * - **Going offline mid-bag is refused by the backend**, with its own sentence.
 *   The swipe stays live and the served refusal is shown; pre-empting it with
 *   our own wording would be this app inventing a rule.
 * - **`offer_eligibility.reason` is served copy** and is rendered verbatim when
 *   the rider cannot be offered work.
 * - Offers are polled **only while online and idle**. A rider who is offline or
 *   mid-ride has nothing to poll for, and their data plan is their own money.
 */
import { useEffect, useState } from "react";
import { Animated, Pressable, Switch, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  InlineAlert,
  MetaLabel,
  Pill,
  PrimaryButton,
  Row,
  SecondaryButton,
} from "@/components/kit";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery, useInvalidate } from "@/lib/useApi";
import { fetchActiveRide, fetchLiveOffers, pingLocation } from "@/lib/riderOffersApi";
import { fetchEarnings, fetchPerformance } from "@/lib/riderEarningsApi";
import { setOnline } from "@/lib/riderProfileApi";
import {
  fetchRadius,
  setOfferSources,
  setRadius,
  type RadiusSource,
  type RiderRadius,
} from "@/lib/riderRadiusApi";
import { fetchUnreadCount } from "@/lib/riderNotificationsApi";
import { SwipeAction } from "@/components/SwipeAction";
import { RiderMap } from "@/components/RiderMap";
import { useReduceMotion } from "@/components/useReduceMotion";
import { useOfferRingtone } from "@/components/useOfferRingtone";
import { RiderSheet } from "@/components/RiderSheet";
import { RadiusControl } from "@/components/RadiusControl";
import { AypRideMark } from "@/components/brand/AypRideMark";

/** How often the home screen asks for new offers while the rider is online. */
const OFFER_POLL_MS = 10_000;
/** The bell badge stops counting here; past it the number is not the point. */
const BADGE_CAP = 99;

/**
 * The alerts screen is its own route. expo-router's typed routes are generated
 * into `.expo/types` only when Metro runs, so a route added in the same change
 * is not yet in the generated union — one widened href here beats a typecheck
 * that fails on a screen that exists on disk.
 */
const ALERTS = "/alerts" as Href;

export default function HomeScreen() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { api, profile, reloadProfile, blockedOnDocuments } = useRiderAuth();
  const invalidate = useInvalidate();

  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState("");
  const [toggleNote, setToggleNote] = useState("");

  const rideQuery = useApiQuery(qk.ride, fetchActiveRide);
  // `/v1/rider/ride/` answers the question "is there a bag in my hands" and
  // carries the pending offers with it, so `ride` is the nested one.
  const ride = rideQuery.data?.ride ?? null;

  const online = profile?.is_online === true;
  const polling = online && !ride;
  const offersQuery = useApiQuery(qk.offers, fetchLiveOffers, {
    refetchIntervalMs: polling ? OFFER_POLL_MS : undefined,
  });
  // The earnings endpoint serves today, this week and the roll-up in one
  // answer — there is no range to ask for.
  const earningsQuery = useApiQuery(qk.earnings("today"), fetchEarnings);
  const performanceQuery = useApiQuery(qk.performance, fetchPerformance);
  const radiusQuery = useApiQuery(qk.radius, fetchRadius);
  const unreadQuery = useApiQuery(qk.unreadCount, fetchUnreadCount);

  const offers = offersQuery.data ?? [];
  /**
   * The tone. Gated on `polling`, not on `offers.length` alone: an offer list
   * cached from the last shift must not ring at a rider who is offline or who
   * already has a bag in their hands.
   */
  useOfferRingtone(polling && offers.length > 0);
  const today = earningsQuery.data?.today ?? null;
  const radius = radiusQuery.data;
  const unread = unreadQuery.data ?? 0;

  /**
   * Board 09's third figure, and a **30-day** one: `performance/` serves it with
   * its own denominator over its own window. Found by key, never by index — a
   * reordered metrics list would otherwise put the acceptance rate under an
   * "on time" label and nothing would flag it.
   */
  const onTime =
    performanceQuery.data?.metrics.find((metric) => metric.key === "on_time")?.value ?? "—";
  const windowDays = performanceQuery.data?.window_days ?? 30;

  // --- the radius, and the ring it draws ------------------------------------
  //
  // The slider previews here rather than inside the control, because the ring
  // on the map is drawn from the same number and the two must never disagree.
  const [preview, setPreview] = useState<number | null>(null);
  const [savingRadius, setSavingRadius] = useState(false);
  const [radiusNote, setRadiusNote] = useState("");
  const [radiusError, setRadiusError] = useState("");
  const km = preview ?? radius?.km ?? 0;

  /**
   * Save the rider's own radius.
   *
   * `setRadius` still takes `number | null` because the endpoint does, but this
   * screen never sends `null`: the "follow the platform instead" link is gone
   * (see the note in `RadiusControl.tsx`). The number on this sheet is the
   * rider's own answer, always.
   */
  const commitRadius = async (next: number) => {
    setSavingRadius(true);
    setRadiusError("");
    setRadiusNote("");
    const result = await setRadius(api, next);
    setSavingRadius(false);
    if (result.ok === false) {
      // Back to the served value: the ring must not keep showing a radius the
      // dispatcher never accepted.
      setPreview(null);
      setRadiusError(result.message);
      return;
    }
    setPreview(result.data.km);
    setRadiusNote(result.data.saved_note);
    invalidate(qk.radius);
    // The radius is part of what decides whether work reaches this rider, and
    // the profile carries the eligibility this screen reads.
    invalidate(qk.profile);
  };

  // --- the two source switches --------------------------------------------
  //
  // The platform pool and the rider's own counter.
  //
  // The PATCH answer is held locally so the switch moves under the thumb that
  // pressed it rather than a round trip later — but **tagged with the payload
  // it was an override of**, and dropped the moment a newer one arrives. A
  // plain `saved ?? served` would have pinned this sheet to the first save for
  // the life of the mount: support moving a rider onto a roster would never
  // show up, and the rider would be looking at their own stale answer with no
  // way to tell. Comparing identities is a derivation, not an effect, which is
  // what `set-state-in-effect` leaves available here.
  const [savedSources, setSavedSources] =
    useState<{ from: RiderRadius | null | undefined; sources: RadiusSource[] } | null>(null);
  const [savingSource, setSavingSource] = useState("");
  const [sourceSaved, setSourceSaved] = useState("");
  const [sourceError, setSourceError] = useState("");
  const sources =
    savedSources && savedSources.from === radius
      ? savedSources.sources
      : radius?.sources ?? [];
  const sourcesNote = radius?.locked_note ?? "";

  /**
   * Nothing can reach this rider.
   *
   * Read off the **served** verdict, not derived from the two switches: the
   * dispatcher decides what counts as a source (a pharmacy rider's own counter
   * only counts while they are on a roster), and a second copy of that rule
   * here would drift the first time it changed. `no_sources` arrives the moment
   * the profile is re-read after a save, which `commitSource` asks for.
   */
  const noSources = profile?.offer_eligibility.reason_code === "no_sources";
  const noSourcesReason = profile?.offer_eligibility.reason ?? "";
  /** Online **and** reachable. The two are not the same fact. */
  const listening = online && !noSources;

  const commitSource = async (code: string, next: boolean) => {
    setSavingSource(code);
    setSourceError("");
    setSourceSaved("");
    const result = await setOfferSources(
      api,
      code === "platform" ? { accepts_pool_offers: next } : { accepts_branch_offers: next },
    );
    setSavingSource("");
    if (result.ok === false) {
      // Served, verbatim. "Keep at least one source on, or no delivery can
      // reach you" is the backend's rule and the backend's sentence; the app
      // does not pre-empt it by disabling the last switch, because then the
      // rider would be left pressing something dead with no explanation.
      setSourceError(result.message);
      return;
    }
    setSavedSources({ from: radius, sources: result.data.sources });
    setSourceSaved(result.data.saved_note);
    invalidate(qk.radius);
    // The sources decide whether work reaches this rider at all, and
    // `offer_eligibility.reason_code` is what the hero, the status row and the
    // floating note all read to decide whether to say "listening". It lives on
    // the **session** profile, not in the query cache, so an invalidate alone
    // would leave the chrome claiming to listen after the last switch went
    // off. Awaited for the same reason `toggle` awaits it.
    await reloadProfile();
    invalidate(qk.profile);
  };

  // Only surface an error when everything failed — one flaky call must not
  // blank a screen that is otherwise working.
  const allFailed = Boolean(offersQuery.error && rideQuery.error && earningsQuery.error);
  const error = toggleError || (allFailed ? offersQuery.error : "");

  const reloadAll = () => {
    offersQuery.reload();
    rideQuery.reload();
    earningsQuery.reload();
    performanceQuery.reload();
    radiusQuery.reload();
    unreadQuery.reload();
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
    setToggleNote("");
    const result = await setOnline(api, !profile.is_online);
    setToggling(false);
    if (result.ok === false) {
      // Served, verbatim. The backend refuses to take a rider offline while a
      // bag is in their hands and says why; that sentence is the answer.
      setToggleError(result.message);
      return;
    }
    setToggleNote(result.data.note);
    await reloadProfile();
    invalidate(qk.profile);
    reloadAll();
  };

  const city = profile?.city ?? "";
  const scopeLine =
    profile?.shift_label ||
    profile?.dispatch_scope_label ||
    (profile?.on_shift ? "On shift" : "Not on a shift");

  return (
    <View style={{ flex: 1, backgroundColor: t.canvas }}>
      {/* The map is the screen. Everything else is over it. */}
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
        <RiderMap
          fill
          pickup={ride?.pickup.coordinates ?? offers[0]?.pickup.coordinates ?? null}
          dropoff={ride?.dropoff.coordinates ?? null}
          onPosition={online ? sendPing : undefined}
          radiusKm={km}
          platformKm={radius?.platform_km ?? 0}
          platformLabel={radius?.platform_label ?? ""}
          online={online}
        />
      </View>

      {/* `box-none` so the gaps between the floating cards are still map. */}
      <View
        pointerEvents="box-none"
        style={{ flex: 1, paddingTop: insets.top + 10, paddingHorizontal: 14, gap: 10 }}
      >
        {online ? (
          <OnlineHero
            scopeLine={scopeLine}
            city={city}
            unread={unread}
            listening={listening}
            onAlerts={() => router.push(ALERTS)}
          />
        ) : (
          <OfflineBar
            city={city}
            unread={unread}
            onAlerts={() => router.push(ALERTS)}
            onHelp={() => router.push("/help")}
          />
        )}

        {error ? <ErrorCard message={error} onRetry={reloadAll} /> : null}

        {toggleNote ? (
          // Served: "you are off offers, the bag in your hands is unaffected".
          <FloatingNote tone="info" text={toggleNote} />
        ) : null}

        {/*
          Online with every source switched off. This floats over the map
          rather than living only in the sheet, because the sheet is collapsed
          by default: without it a rider sees "Online" and silence, which is
          the state this whole screen exists to never show. The sentence is the
          backend's own `offer_eligibility.reason`.
        */}
        {online && noSources ? <FloatingNote tone="warn" text={noSourcesReason} /> : null}

        {ride ? (
          <Card style={{ gap: 8 }}>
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

        {/* A ringing offer is the loudest thing that can happen on this screen,
            so it sits over the map rather than inside a sheet that may be
            collapsed. The list itself lives on the Jobs tab. */}
        {!ride && offers.length > 0 ? (
          <Card style={{ gap: 8 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Row gap={7}>
                <Pill
                  label={offers[0].source === "platform" ? "PLATFORM POOL" : "YOUR BRANCH"}
                  tone={offers[0].source === "platform" ? "pool" : "info"}
                />
                {offers[0].is_express ? <Pill label="EXPRESS" tone="warn" /> : null}
              </Row>
              {offers.length > 1 ? <Pill label={`+${offers.length - 1} MORE`} tone="ok" /> : null}
            </Row>
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ gap: 1 }}>
                <MetaLabel>YOU TAKE HOME</MetaLabel>
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserratExtraBold,
                    fontSize: t.fontSize.displayLg,
                    letterSpacing: -1,
                    color: t.ink,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {`GH₵ ${offers[0].fare.net_ghs}`}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 2 }}>
                <MetaLabel>PICK-UP</MetaLabel>
                <Body style={{ color: t.ink, textAlign: "right" }}>
                  {`${offers[0].pickup.distance_km} km away`}
                </Body>
              </View>
            </Row>
            <Body>{offers[0].pickup.pharmacy_name || offers[0].pickup.address}</Body>
            <PrimaryButton
              label="See details"
              onPress={() =>
                router.push({ pathname: "/offers/[id]", params: { id: offers[0].id } })
              }
            />
          </Card>
        ) : null}

        {/* The paperwork gate. A rider blocked here can see exactly why, in the
            backend's own words. */}
        {blockedOnDocuments ? (
          // Red: the account is blocked — nothing on this screen matters until
          // it is sorted, so the card is not dressed as a notice.
          <Card style={{ borderColor: t.bad, backgroundColor: t.badTint, gap: 8 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <CardTitle>You cannot take jobs yet</CardTitle>
              <Pill label="BLOCKED" tone="bad" />
            </Row>
            <Body style={{ color: t.ink }}>{profile?.offer_eligibility.reason}</Body>
            <PrimaryButton label="Sort my documents" onPress={() => router.push("/documents")} />
          </Card>
        ) : null}

        {/* Expiry warning, 30 days out — before it becomes a block. Each row
            renders the server's own `label`; `days_left` is a number, not copy,
            so it stays as the pill where it is legible at a glance. */}
        {profile?.offer_eligibility.expiring_soon.length ? (
          // Red: a document about to lapse becomes a block, and the rider only
          // has until then to act. The `days_left` pills below keep the amber
          // scale — they grade how urgent each row is, they are not the alert.
          <Card style={{ borderColor: t.bad, gap: 8 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <CardTitle>Something is about to expire</CardTitle>
              <Pill label="ACTION NEEDED" tone="bad" />
            </Row>
            {profile.offer_eligibility.expiring_soon.map((d) => (
              <Row key={d.kind} style={{ justifyContent: "space-between" }}>
                <Body style={{ flex: 1 }}>{d.label || d.kind.replace(/_/g, " ")}</Body>
                {d.days_left === null ? null : (
                  <Pill label={`${d.days_left}D`} tone={d.days_left <= 7 ? "bad" : "warn"} />
                )}
              </Row>
            ))}
            <MetaLabel>OFFERS STOP THE DAY A DOCUMENT EXPIRES</MetaLabel>
            <SecondaryButton label="Upload a new one" onPress={() => router.push("/documents")} />
          </Card>
        ) : null}
      </View>

      <RiderSheet>
        <View style={{ paddingHorizontal: 16, gap: 13 }}>
          <Row gap={11}>
            <View
              style={{
                width: 42,
                height: 42,
                borderRadius: t.radius.tile,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: listening ? t.okTint : online ? t.warnTint : t.surfaceSunken,
              }}
            >
              <Ionicons
                name={listening ? "radio" : online ? "alert-circle" : "moon"}
                size={20}
                color={listening ? t.ok : online ? t.warn : t.faint}
              />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              {/*
                The board's own two headlines, word for word — plus a third it
                never drew. A rider who is online with every source off is not
                listening, and "Online · listening" over silence is the single
                most damaging sentence this screen could show. The app owns
                this wording because the board has no state for it and the
                backend labels the *reason*, not the status.
              */}
              <CardTitle>
                {listening
                  ? "Online · listening"
                  : online
                    ? "Online · nothing can reach you"
                    : "You're offline"}
              </CardTitle>
              <MetaLabel>
                {listening
                  ? scopeLine.toUpperCase()
                  : online
                    ? "EVERY SOURCE OF WORK IS SWITCHED OFF"
                    : "OFFERS ONLY REACH YOU WHILE YOU ARE ONLINE"}
              </MetaLabel>
            </View>
            {/* `is_online` and `on_shift` are different facts, so both are on
                the row rather than folded into one chip. */}
            <Pill
              label={profile?.on_shift ? "ON SHIFT" : "OFF SHIFT"}
              tone={profile?.on_shift ? "ok" : "idle"}
            />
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
            disabled={blockedOnDocuments || !profile}
            tone={online ? "neutral" : "brand"}
            onConfirm={() => void toggle()}
          />

          <Row gap={9}>
            {/*
              The served figure, whatever it is. This used to swap in "—"
              whenever `drops === 0`, which hid one served field on the
              strength of a different one: a rider paid a tip or a bonus with
              no drop against it saw a dash over their own money. A served
              "0.00" on a morning nobody has ridden is the honest answer.
            */}
            <SheetStat
              value={today ? today.net_ghs : "—"}
              label="RECEIVED GH₵ · TODAY"
              ink={t.category.payout}
              tint={t.category.payoutTint}
            />
            <SheetStat
              value={today ? String(today.drops) : "—"}
              label="TRIPS · TODAY"
              ink={t.category.delivery}
              tint={t.category.deliveryTint}
            />
            {/* 30 days, said so: on a sheet of today's figures an unlabelled
                percentage reads as today's and it is not. */}
            <SheetStat value={onTime} label={`ON TIME · ${windowDays}D`} ink={t.ok} tint={t.okTint} />
          </Row>

          <View style={{ height: 1, backgroundColor: t.divider }} />

          {radius ? (
            <RadiusControl
              value={radius}
              km={km}
              saving={savingRadius}
              savedNote={radiusNote}
              onPreview={setPreview}
              onCommit={(next) => void commitRadius(next)}
            />
          ) : (
            <View style={{ gap: 4 }}>
              <MetaLabel>HOW FAR YOU RIDE FOR A PICK-UP</MetaLabel>
              <Body>
                {radiusQuery.error ||
                  "Reading how far you ride. The ring on the map appears with it."}
              </Body>
            </View>
          )}
          {radiusError ? <InlineAlert message={radiusError} /> : null}

          {/*
            Below the fold until the sheet is dragged up. Mounted all the same —
            rendering it on expand would change the content height, which is
            what the expanded snap point is measured from.

            This is **not** a list of pharmacies in range: no endpoint serves one
            (see the note in the hand-off). These are the two sources — the
            platform pool and the rider's own counter — and they are **switches**
            now, not lamps. See `RadiusSource` for why that distinction is worth
            the endpoint: `Rider.pool` is whose roster you are on and support
            owns it; what you take work from today is yours.
          */}
          {sources.length > 0 ? (
            <View style={{ gap: 9, paddingTop: 2 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <MetaLabel>WHERE YOUR WORK COMES FROM</MetaLabel>
                {savingSource ? <MetaLabel color={t.brand.blue}>SAVING…</MetaLabel> : null}
              </Row>
              {sources.map((source) => (
                <SourceSwitch
                  key={source.code}
                  source={source}
                  busy={savingSource === source.code}
                  disabled={Boolean(savingSource)}
                  onToggle={(next) => void commitSource(source.code, next)}
                />
              ))}
              {/*
                A rider who has switched everything off is **told on the sheet
                that did it**, not only on the eligibility card further up.
                `reason_code: "no_sources"` is the backend's own verdict and
                the sentence is served; deriving it here from the two switches
                would be this app inventing a dispatch rule.
              */}
              {noSources ? (
                <InlineAlert tone="warn" message={noSourcesReason} />
              ) : null}
              {/* Served: what is still not the rider's to set — the roster. */}
              {sourcesNote ? <Body style={{ color: t.faint }}>{sourcesNote}</Body> : null}
              {sourceSaved && !noSources ? (
                <Body style={{ color: t.ok }}>{sourceSaved}</Body>
              ) : null}
              {/* Served, verbatim. A container, not a red caption under the
                  switch — see `InlineAlert`. */}
              {sourceError ? <InlineAlert message={sourceError} /> : null}
            </View>
          ) : null}
        </View>
      </RiderSheet>
    </View>
  );
}

// --- the chrome over the map -------------------------------------------------

/** Offline: the mark, where the rider is, and the two chrome buttons. */
function OfflineBar({
  city,
  unread,
  onAlerts,
  onHelp,
}: {
  city: string;
  unread: number;
  onAlerts: () => void;
  onHelp: () => void;
}) {
  const t = useTheme();
  return (
    <Row gap={9}>
      <View
        style={{
          width: 42,
          height: 42,
          borderRadius: t.radius.tile,
          backgroundColor: t.surface,
          alignItems: "center",
          justifyContent: "center",
          ...t.shadow.card,
        }}
      >
        <AypRideMark size={32} colour={t.brand.blue} />
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          height: 42,
          paddingHorizontal: 13,
          borderRadius: t.radius.card,
          backgroundColor: t.surface,
          ...t.shadow.card,
        }}
      >
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.faint }} />
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: t.fontSize.body,
            color: t.ink,
          }}
          numberOfLines={1}
        >
          {city ? `Offline · ${city}` : "Offline"}
        </Text>
      </View>

      <View style={{ flex: 1 }} />
      <ChromeButton icon="notifications" label="Alerts" badge={unread} onPress={onAlerts} />
      <ChromeButton icon="help-buoy" label="Help and support" onPress={onHelp} />
    </Row>
  );
}

/**
 * Online: the state the rider cannot be allowed to be unsure about.
 *
 * The same three stops as the app bar, dark end first, drawn the same way —
 * `react-native-svg`, because this app has no gradient library and one
 * rectangle is not worth a native rebuild.
 */
function OnlineHero({
  scopeLine,
  city,
  unread,
  listening,
  onAlerts,
}: {
  scopeLine: string;
  city: string;
  unread: number;
  /**
   * Online **and** reachable. False when every source is switched off — the
   * hero is the one piece of chrome a rider cannot miss, so it is the last
   * place that may say "listening" when nothing can reach them.
   */
  listening: boolean;
  onAlerts: () => void;
}) {
  const t = useTheme();
  const [from, mid, to] = t.brand.appBar;
  return (
    <View
      style={{
        borderRadius: t.radius.hero,
        overflow: "hidden",
        paddingVertical: 15,
        paddingHorizontal: 16,
        ...t.shadow.card,
      }}
    >
      <View
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        pointerEvents="none"
      >
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="homeHero" x1="0" y1="0" x2="0.4" y2="1">
              <Stop offset="0" stopColor={from} />
              <Stop offset={String(t.brand.appBarMidStop)} stopColor={mid} />
              <Stop offset="1" stopColor={to} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#homeHero)" />
        </Svg>
      </View>

      <Row gap={11}>
        <PulseDot />
        <View style={{ flex: 1, gap: 3 }}>
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.heading,
              letterSpacing: -0.4,
              color: t.brand.onBrand,
            }}
          >
            {listening ? "Online · listening" : "Online · nothing can reach you"}
          </Text>
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: t.fontSize.small,
              color: t.brand.onBrandMuted,
            }}
            numberOfLines={1}
          >
            {[scopeLine, city].filter(Boolean).join(" · ")}
          </Text>
        </View>

        <View
          style={{
            paddingVertical: 5,
            paddingHorizontal: 10,
            borderRadius: t.radius.chip,
            backgroundColor: t.brand.glass,
            borderWidth: 1,
            borderColor: t.brand.glassLine,
          }}
        >
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.xs,
              letterSpacing: 0.6,
              color: t.brand.onBrand,
            }}
          >
            LIVE
          </Text>
        </View>

        <ChromeButton icon="notifications" label="Alerts" badge={unread} onPress={onAlerts} glass />
      </Row>
    </View>
  );
}

/**
 * The green dot that says the radio is on.
 *
 * Held still, at the end of its own animation, when the rider has asked the
 * system to reduce motion.
 */
function PulseDot() {
  const t = useTheme();
  const reduced = useReduceMotion();
  const [wave] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduced) {
      wave.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(wave, { toValue: 1, duration: 1100, useNativeDriver: true }),
        Animated.timing(wave, { toValue: 0, duration: 1100, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, wave]);

  return (
    <View style={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}>
      <Animated.View
        style={{
          position: "absolute",
          width: 26,
          height: 26,
          borderRadius: 13,
          backgroundColor: t.ok,
          opacity: wave.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.05] }),
          transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }],
        }}
      />
      <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: t.ok }} />
    </View>
  );
}

/** A 42×42 floating chrome button, with the bell's badge. */
function ChromeButton({
  icon,
  label,
  onPress,
  badge = 0,
  glass = false,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  /** Hidden at 0: a badge reading zero is a notification about nothing. */
  badge?: number;
  /** On the gradient hero rather than on the map. */
  glass?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge > 0 ? `${label}, ${badge} unread` : label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 42,
        height: 42,
        borderRadius: t.radius.tile,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: glass ? t.brand.glass : t.surface,
        opacity: pressed ? 0.8 : 1,
        ...(glass ? null : t.shadow.card),
      })}
    >
      <Ionicons name={icon} size={19} color={glass ? t.brand.onBrand : t.ink} />
      {badge > 0 ? (
        <View
          style={{
            position: "absolute",
            top: 4,
            right: 4,
            minWidth: 17,
            height: 17,
            paddingHorizontal: 4,
            borderRadius: 9,
            backgroundColor: t.bad,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1.5,
            borderColor: glass ? t.brand.blueDeeper : t.surface,
          }}
        >
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.xs,
              color: t.brand.onBrand,
              fontVariant: ["tabular-nums"],
            }}
          >
            {badge > BADGE_CAP ? `${BADGE_CAP}+` : String(badge)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * One of the two source switches: the platform pool, or the rider's counter.
 *
 * A real `Switch`, not the ON/OFF pill this row used to carry. The pill was
 * honest while nothing could move it — `Rider.pool` was support's — but it is
 * the wrong control now that `me/sources/` exists, because a lamp beside a
 * tappable row is the one thing a rider will try to tap anyway.
 *
 * **`can_toggle` is served and is obeyed.** A rider on the platform pool has no
 * counter, so the pharmacy row's switch has nothing behind it: the row still
 * draws, dimmed, with the served sentence saying why. A row removed for want of
 * a roster is a feature the rider cannot see to ask about.
 *
 * The magenta is `brand.pool`, the platform-pool marker used everywhere a pool
 * job stands against a branch job. Semantic, as the token's note says — it is
 * carrying the same meaning here.
 */
function SourceSwitch({
  source,
  busy,
  disabled,
  onToggle,
}: {
  source: RadiusSource;
  busy: boolean;
  /** Another row is mid-save. One write at a time, or the two race. */
  disabled: boolean;
  onToggle: (next: boolean) => void;
}) {
  const t = useTheme();
  const pool = source.code === "platform";
  const locked = !source.can_toggle;
  const ink = pool ? t.brand.poolInk : t.brand.blue;

  return (
    <Row gap={10} style={{ opacity: locked ? 0.55 : 1 }}>
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: t.radius.tile,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: source.on ? t.category.selected : t.surfaceSunken,
        }}
      >
        <Ionicons
          name={pool ? "globe" : "storefront"}
          size={17}
          color={source.on ? ink : t.faint}
        />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: t.fontSize.body,
            color: t.ink,
          }}
        >
          {source.label}
        </Text>
        {/* Served. On a locked row this is the sentence that says why. */}
        {source.note ? <Body style={{ color: t.faint }}>{source.note}</Body> : null}
      </View>
      {locked ? (
        <Pill label="NO ROSTER" tone="idle" />
      ) : (
        <Switch
          value={source.on}
          onValueChange={onToggle}
          disabled={disabled || busy}
          accessibilityLabel={`Take work from ${source.label}`}
          trackColor={{ false: t.surfaceSunken, true: ink }}
          thumbColor={t.surface}
          ios_backgroundColor={t.surfaceSunken}
        />
      )}
    </Row>
  );
}

/** One of the sheet's three figures. */
function SheetStat({
  value,
  label,
  ink,
  tint,
}: {
  value: string;
  label: string;
  ink: string;
  tint: string;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flex: 1,
        paddingVertical: 11,
        paddingHorizontal: 9,
        borderRadius: t.radius.card,
        backgroundColor: tint,
        gap: 3,
      }}
    >
      <Text
        style={{
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: t.fontSize.heading,
          letterSpacing: -0.5,
          color: ink,
          fontVariant: ["tabular-nums"],
        }}
        numberOfLines={1}
      >
        {value}
      </Text>
      <Text
        style={{
          fontFamily: t.fontFamily.montserrat,
          fontSize: t.fontSize.xs,
          letterSpacing: 0.3,
          color: t.muted,
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

/** A served sentence, floating over the map. */
function FloatingNote({ text, tone }: { text: string; tone: "info" | "warn" }) {
  const t = useTheme();
  // Red for a warning, like every other alert in the app: this note floats over
  // the map to say the rider is online but nothing can reach them. Amber was the
  // badge colour and it read as one.
  const ink = tone === "warn" ? t.bad : t.brand.blue;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        paddingVertical: 11,
        paddingHorizontal: 13,
        borderRadius: t.radius.card,
        backgroundColor: t.surface,
        ...t.shadow.card,
      }}
    >
      <Ionicons name="information-circle" size={18} color={ink} />
      <Body style={{ flex: 1, color: t.ink }}>{text}</Body>
    </View>
  );
}
