/**
 * Board 21 · Report a problem.
 *
 * Presented as a modal from anywhere, including mid-ride. Reasons are a fixed
 * set so support can route them, with free text for the detail — a free-text-only
 * form means nothing is ever triaged.
 */
import { useState } from "react";
import { TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  MetaLabel,
  PrimaryButton,
  Screen,
  ScreenHeader,
  SecondaryButton,
} from "@/components/kit";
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
const REASONS = RIDE_PROBLEM_REASONS;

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
      <Screen>
        <ScreenHeader title="Reported" />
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
            The delivery is still assigned to you. If it needs to move to another rider, an admin
            will do that and you will be told.
          </Body>
          <PrimaryButton label="Done" onPress={() => router.back()} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title="Report a problem" subtitle="Tell us what happened and we will step in." />

      {error ? <ErrorCard message={error} /> : null}

      <Card>
        <CardTitle>What is wrong?</CardTitle>
        {REASONS.map((r) => {
          const active = reason === r.code;
          return (
            <View
              key={r.code}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onTouchEnd={() => setReason(r.code)}
              style={{
                borderRadius: t.radius.card,
                borderWidth: 1.5,
                borderColor: active ? t.brand.blue : t.border,
                backgroundColor: active ? (t.mode === "dark" ? "#10243A" : "#F2F8FF") : t.surface,
                padding: 12,
              }}
            >
              <Body style={{ color: t.ink }}>{r.label}</Body>
            </View>
          );
        })}
      </Card>

      <Card>
        <MetaLabel color={t.muted}>ANYTHING ELSE (OPTIONAL)</MetaLabel>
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
    </Screen>
  );
}
