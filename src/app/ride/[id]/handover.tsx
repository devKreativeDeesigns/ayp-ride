/**
 * Board 14 · Doorstep handover.
 *
 * The customer reads a 6-digit code off their own screen (board C2) and the
 * rider types it. A wrong code is an **expected** outcome, not a fault: show
 * the server's message and let them try again. Codes are mandatory
 * platform-wide — a branch cannot switch them off.
 */
import { useState } from "react";
import { TextInput } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  PrimaryButton,
  Screen,
  ScreenHeader,
  SecondaryButton,
} from "@/components/kit";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { submitHandoverCode } from "@/lib/riderOffersApi";

export default function HandoverScreen() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useRiderAuth();

  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!id) return;
    setBusy(true);
    setError("");
    const result = await submitHandoverCode(api, id, code);
    setBusy(false);

    if (result.ok === false) {
      setError(result.message);
      setCode("");
      return;
    }
    router.replace("/(rider)/earnings");
  };

  return (
    <Screen>
      <ScreenHeader
        title="Handover code"
        subtitle="Ask the customer to read you the 6-digit code on their phone. This is what completes the delivery and starts your payment."
      />

      {error ? <ErrorCard message={error} /> : null}

      <Card>
        <CardTitle>Code from the customer</CardTitle>
        <TextInput
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
          placeholder="000000"
          placeholderTextColor={t.faint}
          keyboardType="number-pad"
          accessibilityLabel="Handover code"
          style={{
            minHeight: 54,
            borderRadius: t.radius.card,
            borderWidth: 1.5,
            borderColor: error ? t.bad : t.border,
            paddingHorizontal: 14,
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: t.fontSize.displayLg,
            letterSpacing: 10,
            textAlign: "center",
            color: t.ink,
            backgroundColor: t.surface,
          }}
        />
        <PrimaryButton
          label={busy ? "Checking…" : "Complete the delivery"}
          onPress={() => void submit()}
          disabled={code.length < 6}
          loading={busy}
        />
      </Card>

      <Card>
        <CardTitle>No code?</CardTitle>
        <Body>
          If the customer cannot find it, ask them to reopen their order. If they still cannot,
          report a problem and support will release the delivery.
        </Body>
        <SecondaryButton label="Report a problem" onPress={() => router.push("/report-problem")} />
      </Card>
    </Screen>
  );
}
