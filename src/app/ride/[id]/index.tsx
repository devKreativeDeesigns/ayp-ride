/**
 * Board 12 · Live delivery.
 *
 * The stage rail, the two addresses, the customer, and one button that advances
 * the ride. `can_advance` and `advance_label` are **served** — the app never
 * infers from `stage` what the rider may do next, because the backend owns the
 * sequence and a client-side guess would let a rider mark a bag collected
 * before the pharmacy released it.
 *
 * The map and turn-by-turn are the next piece; see the build queue in CLAUDE.md.
 */
import { useState } from "react";
import { Linking, View } from "react-native";
import { useRouter } from "expo-router";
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
import { advanceRide, type ActiveRide } from "@/lib/riderOffersApi";
import { fetchActiveRide } from "@/lib/riderOffersApi";

export default function ActiveRideScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api } = useRiderAuth();

  const { data: served, error, loading, reload } = useApiQuery(qk.ride, fetchActiveRide);

  /**
   * `advanceRide` returns the whole updated ride, so the result of the last
   * advance is preferred over the cached read. That moves the stage rail the
   * instant the server confirms, with no refetch round trip.
   */
  const [advanced, setAdvanced] = useState<ActiveRide | null>(null);
  const [advanceError, setAdvanceError] = useState("");
  const [busy, setBusy] = useState(false);

  // `fetchActiveRide` answers "is there a bag in my hands", so the ride is the
  // nested one. The last advance wins over the cached read.
  const ride = advanced ?? served?.ride ?? null;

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
        {ride.steps.length ? (
          <Row gap={6}>
            {ride.steps.map((step) => (
              <View key={step.key} style={{ flex: 1, gap: 4 }}>
                <View
                  style={{
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: step.done || step.current ? t.brand.blue : t.divider,
                  }}
                />
                <MetaLabel color={step.current ? t.brand.blue : t.faint}>
                  {step.label.toUpperCase()}
                </MetaLabel>
              </View>
            ))}
          </Row>
        ) : null}
      </Card>

      <Card>
        <CardTitle>Collect from</CardTitle>
        <Body style={{ color: t.ink }}>{ride.pickup.pharmacy_name}</Body>
        <Body>{ride.pickup.address}</Body>

        <Divider />

        <CardTitle>Deliver to</CardTitle>
        <Body style={{ color: t.ink }}>{ride.dropoff.address}</Body>
        {ride.dropoff.area ? <Body>{ride.dropoff.area}</Body> : null}
      </Card>

      <Card>
        <CardTitle>{ride.customer.name || "The customer"}</CardTitle>
        {ride.customer.note ? <Body>{ride.customer.note}</Body> : null}
        <Row gap={9}>
          <SecondaryButton
            label="Call"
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
        <MetaLabel>
          THIS IS A RELAY NUMBER — THE CUSTOMER NEVER SEES YOUR LINE, AND YOU NEVER SEE THEIRS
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
