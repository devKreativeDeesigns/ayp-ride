/**
 * Board 21 · Report a problem.
 *
 * Presented as a modal from anywhere, including mid-ride. Reasons are a fixed
 * set so support can route them, with free text for the detail — a free-text-only
 * form means nothing is ever triaged.
 */
import { useState } from "react";
import { Linking, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  MetaLabel,
  PrimaryButton,
  Row,
  SecondaryButton,
} from "@/components/kit";
import { AppBarScreen } from "@/components/AppBar";
import { ReasonPicker } from "@/components/decision";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import {
  fetchActiveRide,
  reportRideProblem,
  RIDE_PROBLEM_REASONS,
  type RideProblemReason,
} from "@/lib/riderOffersApi";

/**
 * The server's own reason codes, imported rather than retyped. A code this
 * screen invents comes back as a 400 the rider cannot act on, which is the
 * worst possible answer to "I do not feel safe".
 */
/**
 * The served enum, with board 21's ink for each.
 *
 * The codes are the backend's and are not negotiable — it validates against
 * exactly these (`RIDE_PROBLEM_REASONS`). The colours are the board's, matched
 * by meaning rather than by position, so an accident is the board's red
 * wherever it appears and a code problem is the pool magenta it uses on the
 * handover screen.
 */
type ReasonInkKey = "info" | "teal" | "amber" | "magenta" | "slate" | "danger";

const REASON_INK: Record<string, ReasonInkKey> = {
  customer_unreachable: "info",
  wrong_address: "teal",
  bag_not_ready: "amber",
  vehicle_trouble: "slate",
  accident: "danger",
  unsafe: "danger",
  other: "magenta",
};

/**
 * The two that mean a rider may be hurt or in danger. Picking one puts the
 * phone numbers above the form: a report is read by an agent in minutes, and
 * minutes is the wrong unit for an accident.
 */
const URGENT: string[] = ["accident", "unsafe"];

/** Ghana's national emergency number. */
const EMERGENCY_PHONE = "112";
const OPS_PHONE = "+233302000000";



export default function ReportProblemScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api } = useRiderAuth();

  const [reason, setReason] = useState<RideProblemReason | "">("");
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError("");

    // The report is about a ride, so find the live one rather than making the
    // rider identify it while they are standing at a door.
    const ride = await fetchActiveRide(api);
    if (ride.ok === false || !ride.data.ride) {
      setBusy(false);
      setError(
        "We could not find a delivery in progress to attach this to. Call support and we will sort it.",
      );
      return;
    }

    const result = await reportRideProblem(api, ride.data.ride.id, {
      reason_code: reason as RideProblemReason,
      detail: detail.trim() || undefined,
    });
    setBusy(false);

    if (result.ok === false) {
      setError(result.message);
      return;
    }
    setSent(true);
  };

  if (sent) {
    return (
      <AppBarScreen title="Reported" onBack={() => router.back()}>
        <Card>
          <CardTitle>Support has it</CardTitle>
          <Body>
            Someone will contact you shortly. If this is urgent or you feel unsafe, call support
            now rather than waiting.
          </Body>
          {/* Said because it is true, and because a rider who assumes the bag
              has been taken off them will walk away from a customer who is
              still waiting. */}
          <Body>
            The delivery is still assigned to you. If it needs to move to another rider, support
            will do that and you will be told.
          </Body>
          <PrimaryButton label="Done" onPress={() => router.back()} />
        </Card>
      </AppBarScreen>
    );
  }

  const reasons = RIDE_PROBLEM_REASONS.map((r) => {
    const key = REASON_INK[r.code] ?? "slate";
    return {
      value: r.code,
      label: r.label,
      ink: key === "danger" ? t.bad : t.reasonInk[key],
    };
  });

  return (
    <AppBarScreen
      title="Report a problem"
      subtitle="Tell us what happened and we will step in."
      onBack={() => router.back()}
    >
      {error ? <ErrorCard message={error} /> : null}

      {/*
        Board 21's urgent state. It appears the moment the rider says they have
        had an accident or that it is not safe, and it appears *above* the form
        because a form is the wrong thing to be filling in at that point.
      */}
      {reason && URGENT.includes(reason) ? (
        <Card style={{ backgroundColor: t.badTint, borderColor: t.badBorder }}>
          <CardTitle>Anyone hurt? Call first.</CardTitle>
          <MetaLabel color={t.muted}>AMBULANCE 112 · AYP OPS ANSWERS 24/7</MetaLabel>
          <Row gap={9}>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label="Call 112"
                tone="danger"
                onPress={() => void Linking.openURL(`tel:${EMERGENCY_PHONE}`)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <SecondaryButton
                label="Call ops"
                onPress={() => void Linking.openURL(`tel:${OPS_PHONE}`)}
              />
            </View>
          </Row>
        </Card>
      ) : null}

      <Card>
        <MetaLabel color={t.muted}>WHAT WENT WRONG?</MetaLabel>
        {/* The shared picker, so this list and the offer decline list behave
            identically — both are "pick one, then send". */}
        <ReasonPicker options={reasons} selected={reason} onSelect={setReason} />
      </Card>

      <Card>
        <MetaLabel color={t.muted}>TELL OPS WHAT HAPPENED</MetaLabel>
        <TextInput
          value={detail}
          onChangeText={setDetail}
          placeholder="A sentence is plenty."
          placeholderTextColor={t.faint}
          multiline
          accessibilityLabel="More detail"
          style={{
            minHeight: 90,
            borderRadius: t.radius.card,
            borderWidth: 1.5,
            borderColor: t.border,
            padding: 12,
            fontFamily: t.fontFamily.montserrat,
            fontSize: t.fontSize.bodyLg,
            color: t.ink,
            backgroundColor: t.surface,
            textAlignVertical: "top",
          }}
        />
      </Card>

      <PrimaryButton
        label={busy ? "Sending…" : "Send this report"}
        onPress={() => void submit()}
        disabled={!reason}
        loading={busy}
      />
      <SecondaryButton label="Cancel" onPress={() => router.back()} />
    </AppBarScreen>
  );
}
