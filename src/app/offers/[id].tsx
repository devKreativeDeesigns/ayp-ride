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
import { acceptOffer, declineOffer, fetchLiveOffers } from "@/lib/riderOffersApi";

export default function OfferDetailScreen() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useRiderAuth();

  const { data: offers, error, loading, reload } = useApiQuery(qk.offers, fetchLiveOffers);

  const [takenBy, setTakenBy] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);

  const offer = offers?.find((o) => o.id === id) ?? null;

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
    await declineOffer(api, offer.id);
    setBusy(false);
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

        {seconds !== null ? (
          <Row style={{ justifyContent: "space-between" }}>
            <MetaLabel color={t.muted}>OFFER MOVES ON IN</MetaLabel>
            <Body style={{ color: seconds <= 10 ? t.bad : t.ink, fontSize: t.fontSize.title }}>
              {`${seconds}s`}
            </Body>
          </Row>
        ) : null}
      </Card>

      <Card>
        <CardTitle>Collect from</CardTitle>
        <Body style={{ color: t.ink }}>{offer.pickup.pharmacy_name}</Body>
        <Body>{offer.pickup.address}</Body>
        <MetaLabel>
          {`${offer.pickup.distance_km} KM AWAY · ${offer.pickup.ready_label.toUpperCase()}`}
        </MetaLabel>

        <Divider />

        <CardTitle>Deliver to</CardTitle>
        <Body style={{ color: t.ink }}>{offer.dropoff.address}</Body>
        {offer.dropoff.area ? <Body>{offer.dropoff.area}</Body> : null}
        <MetaLabel>
          {`${offer.dropoff.distance_km} KM · DUE ${offer.dropoff.promised_label}`}
        </MetaLabel>
      </Card>

      <FareBreakdownCard fare={offer.fare} />

      <View style={{ gap: 9 }}>
        <PrimaryButton
          label={busy ? "One moment…" : `Accept · GH₵${offer.fare.net_ghs}`}
          onPress={() => void accept()}
          loading={busy}
          disabled={seconds === 0}
        />
        <Row gap={9}>
          <SecondaryButton label="Decline" onPress={() => void decline()} disabled={busy} />
        </Row>
      </View>
    </Screen>
  );
}
