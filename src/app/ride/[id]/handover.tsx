/**
 * Board 14 · Doorstep handover.
 *
 * The customer reads a 6-digit code off their own screen (board C2) and the
 * rider types it. A wrong code is an **expected** outcome, not a fault: show
 * the server's message and let them try again. Codes are mandatory
 * platform-wide — a branch cannot switch them off.
 *
 * The pad is the shared one from board 08, not the system keyboard: at a
 * doorstep the keyboard covers the slots it is filling, and the rider is
 * reading digits off someone else's phone with one hand.
 *
 * ## What the board draws and this screen does not
 *
 * Board 14 also draws a **proof-of-delivery photo** and, after success, a
 * **"6-delivery streak · next bonus at 10"** line. `POST rides/{id}/delivered/`
 * takes `{ handover_code }` and nothing else — there is no photo field and no
 * streak anywhere in the backend (P3 and F4 in the teardown). A camera button
 * that discards the photo is worse than no camera button, so neither is drawn.
 */
import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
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
import { CODE_SLOTS, CodeSlots, Keypad, applyKey } from "@/components/CodePad";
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
      <ScreenHeader title="Doorstep handover" />

      {error ? <ErrorCard message={error} /> : null}

      <Card>
        <CardTitle>Ask the customer for their 6-digit code</CardTitle>
        {/* Board 14's own sentence. It answers the question a rider is about to
            be asked at the door — "which code?" — and says plainly why the bag
            stays in their hands until it is verified. */}
        <Body>
          It is the same code the pharmacy sent when the order was dispensed. Items only leave your
          hands once it is verified.
        </Body>
        <CodeSlots code={code} bad={!!error} />
        <PrimaryButton
          label={busy ? "Checking…" : "Verify & complete delivery"}
          onPress={() => void submit()}
          disabled={code.length < CODE_SLOTS}
          loading={busy}
        />
      </Card>

      <View style={{ paddingHorizontal: 2 }}>
        <Keypad onKey={(key) => setCode((current) => applyKey(current, key))} disabled={busy} />
      </View>

      <Card>
        <MetaLabel color={t.muted}>CODE NOT WORKING?</MetaLabel>
        <Body>
          If the customer cannot find it, ask them to reopen their order. If they still cannot,
          report a failed attempt and support will release the delivery.
        </Body>
        <SecondaryButton
          label="Report a failed attempt"
          onPress={() => router.push("/report-problem")}
        />
      </Card>
    </Screen>
  );
}
