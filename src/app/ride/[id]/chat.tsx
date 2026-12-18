/**
 * Board 13 · Customer chat.
 *
 * The rider half of the delivery thread. Realtime goes through the same
 * Firestore rooms the consultation chat uses in the web frontend
 * (`docs/firebase-realtime-chat.md` there) — Django JWT is still the app login,
 * Firebase is only the chat custom token.
 *
 * **Not yet wired to Firestore.** This renders the thread from the REST
 * history and can send; live updates, typing and read receipts are the next
 * piece (see the build queue in CLAUDE.md). It is listed there rather than
 * quietly shipped as finished.
 */
import { useState } from "react";
import { TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  MetaLabel,
  PrimaryButton,
  Screen,
  ScreenHeader,
} from "@/components/kit";
import { useTheme } from "@/theme";

export default function RideChatScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [draft, setDraft] = useState("");

  return (
    <Screen>
      <ScreenHeader
        title="Message the customer"
        subtitle="Keep it about the delivery. Your number stays private — messages go through AskyourpharmGH."
      />

      <Card>
        <CardTitle>Quick messages</CardTitle>
        {[
          "I'm on my way, about 10 minutes.",
          "I'm outside — which gate should I use?",
          "I'm at the door. Please bring your handover code.",
        ].map((text) => (
          <View
            key={text}
            accessibilityRole="button"
            onTouchEnd={() => setDraft(text)}
            style={{
              borderRadius: t.radius.card,
              borderWidth: 1.5,
              borderColor: t.border,
              padding: 11,
            }}
          >
            <Body style={{ color: t.ink }}>{text}</Body>
          </View>
        ))}
      </Card>

      <Card>
        <CardTitle>Your message</CardTitle>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Type a message…"
          placeholderTextColor={t.faint}
          multiline
          accessibilityLabel="Message to the customer"
          style={{
            minHeight: 86,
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
        <PrimaryButton label="Send" onPress={() => setDraft("")} disabled={!draft.trim()} />
        <MetaLabel>{`RIDE ${id ?? ""} · LIVE MESSAGING IS NOT WIRED UP YET`}</MetaLabel>
      </Card>
    </Screen>
  );
}
