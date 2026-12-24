/**
 * Board 12 · Live delivery.
 *
 * The stage rail, the two addresses, the customer, and one button that advances
 * the ride. `can_advance` and `advance_label` are **served** — the app never
 * infers from `stage` what the rider may do next, because the backend owns the
 * sequence and a client-side guess would let a rider mark a bag collected
 * before the pharmacy released it.
 *
 * The map and in-app turn-by-turn are the next piece; see the build queue in
 * CLAUDE.md. Until then each leg hands off to the rider's own maps app rather
 * than leaving them to copy an address out of the screen.
 */
import { useState } from "react";
import { Linking } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  Divider,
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
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery } from "@/lib/useApi";
import { advanceRide, fetchRideById, pingLocation, type ActiveRide } from "@/lib/riderOffersApi";
import { RiderMap } from "@/components/RiderMap";
import { StageRail } from "@/components/decision";
import { fetchActiveRide } from "@/lib/riderOffersApi";

/**
 * Hands the leg off to whatever maps app the rider actually trusts.
 *
 * Board 12 draws turn-by-turn inside the app and that is still the plan, but a
 * ride screen with no way to navigate is a dead end on the one screen where a
 * rider cannot afford one. `react-native-maps` is installed and unimported, so
 * in-app navigation is a real piece of work; this is the honest interim and it
 * stays afterwards — Bolt ships its own navigation and still keeps this button.
 *
 * The universal Google Maps URL opens the Maps app when it is installed and the
 * browser when it is not, on both platforms, with no new dependency. Coordinates
 * win over the address string: an Accra address is frequently not geocodable,
 * and the server already sends a point when it has one.
 */
function openDirections(
  coordinates: { latitude: number; longitude: number } | null,
  address: string,
) {
  const destination = coordinates
    ? `${coordinates.latitude},${coordinates.longitude}`
    : address.trim();
  if (!destination) return;
  void Linking.openURL(
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`,
  );
}

export default function ActiveRideScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api } = useRiderAuth();

  /**
   * **This screen reads the ride it was asked for.**
   *
   * It used to call `fetchActiveRide()` and ignore its own `id` entirely —
   * `GET ride/` answers "is there a bag in my hands right now", so any link
   * carrying an id showed whatever the rider happened to be carrying instead,
   * or "no ride" when they were carrying nothing. A delivered job could not be
   * opened at all, which is why the Jobs tab's Done lane expands in place
   * rather than linking here.
   *
   * The id is still allowed to be absent — `/ride/` with nothing after it means
   * "whatever I am carrying" — so both queries exist and exactly one of them
   * is enabled.
   */
  const params = useLocalSearchParams<{ id?: string }>();
  const rideId =
    typeof params.id === "string" && params.id && params.id !== "undefined" ? params.id : "";

  const byId = useApiQuery(
    qk.rideById(rideId),
    (f) => fetchRideById(f, rideId),
    { enabled: rideId !== "" },
  );
  const current = useApiQuery(qk.ride, fetchActiveRide, { enabled: rideId === "" });

  const error = rideId ? byId.error : current.error;
  const loading = rideId ? byId.loading : current.loading;
  const reload = rideId ? byId.reload : current.reload;

  /**
   * `advanceRide` returns the whole updated ride, so the result of the last
   * advance is preferred over the cached read. That moves the stage rail the
   * instant the server confirms, with no refetch round trip.
   */
  const [advanced, setAdvanced] = useState<ActiveRide | null>(null);
  const [advanceError, setAdvanceError] = useState("");
  const [busy, setBusy] = useState(false);

  // `rides/{id}/` serves the ride card directly; `ride/` nests it under a
  // `has_ride` wrapper. The last advance wins over either cached read.
  const ride = advanced ?? (rideId ? byId.data ?? null : current.data?.ride ?? null);

  const advance = async () => {
    if (!ride) return;
    setBusy(true);
    const result = await advanceRide(api, ride.id);
    setBusy(false);

    if (result.ok === false) {
      setAdvanceError(result.message);
      return;
    }

    if (result.data.needs_handover_code) {
      router.push({ pathname: "/ride/[id]/handover", params: { id: result.data.id } });
      return;
    }
    if (result.data.stage === "delivered") {
      router.replace("/(rider)/earnings");
      return;
    }
    setAdvanced(result.data);
  };

  if (error && !ride) {
    return (
      <Screen>
        <ScreenHeader title="Delivery" />
        <ErrorCard message={error} onRetry={reload} />
      </Screen>
    );
  }

  // No ride in progress is a normal state, not an error — go home.
  if (!loading && !error && !ride) {
    router.replace("/(rider)/home");
    return <Screen><Loading label="Nothing in progress" /></Screen>;
  }

  if (!ride) return <Screen><Loading label="Loading your delivery" /></Screen>;

  return (
    <Screen>
      <ScreenHeader title={ride.stage_label || "On a delivery"} subtitle={ride.reference} />

      {advanceError ? <ErrorCard message={advanceError} /> : null}

      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <Pill
            label={ride.source_label || (ride.source === "platform" ? "PLATFORM POOL" : "YOUR BRANCH")}
            tone={ride.source === "platform" ? "pool" : "info"}
          />
          {ride.is_late ? <Pill label={ride.delay_label || "LATE"} tone="bad" /> : null}
        </Row>

        <Row style={{ justifyContent: "space-between" }}>
          <MetaLabel color={t.muted}>ARRIVING</MetaLabel>
          <Body style={{ color: t.ink, fontSize: t.fontSize.title }}>{ride.eta_label}</Body>
        </Row>

        {/* The 4-dot progress rail from the board's `steps` loop. */}
        {/*
          The stage rail, now the shared one. It used to paint a done step and
          the step in progress the same blue, so "where am I" needed the label
          underneath to answer it. Board 09's `steps` loop gives the step in
          progress its own amber — `theme.stage.current` — which is deliberately
          not `signal.warn`: nothing is wrong with a step in progress, and
          borrowing the warning amber would teach a rider to read amber as a
          problem on every other screen.
        */}
        <StageRail steps={ride.steps} />
      </Card>

      {/*
        Board 12's map. On a live ride the position matters most — this is the
        bag the customer is tracking — so the ping runs here regardless of the
        online flag.
      */}
      <RiderMap
        pickup={ride.pickup.coordinates}
        dropoff={ride.dropoff.coordinates}
        height={240}
        onPosition={(position) => void pingLocation(api, position)}
      />

      <Card>
        <CardTitle>Collect from</CardTitle>
        <Body style={{ color: t.ink }}>{ride.pickup.pharmacy_name}</Body>
        <Body>{ride.pickup.address}</Body>
        <SecondaryButton
          label="Navigate to pickup"
          onPress={() => openDirections(ride.pickup.coordinates, ride.pickup.address)}
          disabled={!ride.pickup.coordinates && !ride.pickup.address}
        />

        <Divider />

        <CardTitle>Deliver to</CardTitle>
        <Body style={{ color: t.ink }}>{ride.dropoff.address}</Body>
        {ride.dropoff.area ? <Body>{ride.dropoff.area}</Body> : null}
        <SecondaryButton
          label="Navigate to drop-off"
          onPress={() => openDirections(ride.dropoff.coordinates, ride.dropoff.address)}
          disabled={!ride.dropoff.coordinates && !ride.dropoff.address}
        />
      </Card>

      <Card>
        <CardTitle>{ride.customer.name || "The customer"}</CardTitle>
        {ride.customer.note ? <Body>{ride.customer.note}</Body> : null}
        <Row gap={9}>
          <SecondaryButton
            label="Call"
            disabled={!ride.customer.phone_number}
            onPress={() =>
              ride.customer.phone_number &&
              void Linking.openURL(`tel:${ride.customer.phone_number}`)
            }
          />
          <SecondaryButton
            label="Message"
            onPress={() => router.push({ pathname: "/ride/[id]/chat", params: { id: ride.id } })}
          />
        </Row>
        {/*
          This caption used to be hardcoded: "THIS IS A RELAY NUMBER — THE
          CUSTOMER NEVER SEES YOUR LINE, AND YOU NEVER SEE THEIRS." The server
          sends `is_relay_number: false`, because **there is no relay service**
          (contract §14.1, backend contract §7). So the app was asserting the
          opposite of what it had been told, at the one moment a rider checks
          whether the platform can be trusted with their number.

          Render the flag. When a relay exists the payload will say so and this
          same line will become true without a release.
        */}
        <MetaLabel color={ride.customer.is_relay_number ? undefined : t.warn}>
          {ride.customer.is_relay_number
            ? "RELAYED — THE CUSTOMER NEVER SEES YOUR LINE, AND YOU NEVER SEE THEIRS"
            : "THIS IS THE CUSTOMER'S OWN NUMBER, AND THEY SEE YOURS. THERE IS NO RELAY YET."}
        </MetaLabel>
      </Card>

      <FareBreakdownCard fare={ride.fare} title="What this delivery pays" />

      <PrimaryButton
        label={busy ? "One moment…" : ride.advance_label || "Next step"}
        onPress={() => void advance()}
        loading={busy}
        disabled={!ride.can_advance}
      />

      <SecondaryButton label="Report a problem" onPress={() => router.push("/report-problem")} />
    </Screen>
  );
}
