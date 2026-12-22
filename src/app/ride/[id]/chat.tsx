/**
 * Board 13 · Customer chat.
 *
 * ## There is no chat backend, and this screen now says so
 *
 * The realtime plan is the Firestore rooms the web frontend's consultation
 * chat uses — Django JWT stays the app login and Firebase is only ever a chat
 * custom token. None of it is built: `docs/rider-app-backend-contract.md` has
 * **no chat endpoint at all**, so there is no thread to load and nothing to
 * post a message to.
 *
 * The previous version of this screen had a composer and a **Send button that
 * cleared the draft**. To a rider standing at a gate that is indistinguishable
 * from a message being delivered — the worst failure a screen can have, because
 * it fails silently and the rider waits for a reply that was never asked for.
 *
 * So the quick replies now hand off to the **phone's own SMS composer**, which
 * works today, with the rider's own line. `is_relay_number` is served `false`
 * and is rendered here as the plain fact it is: the customer will see this
 * number. When the Firestore rooms land, the hand-off becomes the fallback.
 */
import { Linking, Pressable, Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  EmptyState,
  Loading,
  MetaLabel,
  PrimaryButton,
  Row,
  Screen,
  ScreenHeader,
  SecondaryButton,
} from "@/components/kit";
import { useTheme } from "@/theme";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchActiveRide } from "@/lib/riderOffersApi";

/** Board 13's own three, which is what a rider sends at a gate. */
const QUICK_REPLIES = [
  "I'm on my way, about 10 minutes.",
  "I'm outside — which gate should I use?",
  "I'm at the door. Please have your handover code ready.",
];

export default function RideChatScreen() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading } = useApiQuery(qk.ride, fetchActiveRide);

  const ride = data?.ride ?? null;
  const customer = ride?.customer ?? null;

  if (loading && !data) return <Screen><Loading label="Loading the delivery" /></Screen>;

  if (!customer) {
    return (
      <Screen>
        <ScreenHeader title="Message the customer" />
        <EmptyState
          title="No delivery in progress"
          note="Open this from a live delivery and the customer's details come with it."
        />
      </Screen>
    );
  }

  const sms = (body: string) =>
    void Linking.openURL(
      `sms:${customer.phone_number}${
        // iOS wants `&body=`, Android wants `?body=`. Getting this wrong opens
        // an empty composer, which is silent and annoying rather than broken.
        process.env.EXPO_OS === "ios" ? "&" : "?"
      }body=${encodeURIComponent(body)}`,
    );

  return (
    <Screen>
      <ScreenHeader title={customer.name} subtitle={ride?.reference} />

      {/*
        Board 13 pins this above the thread, and it is the single most important
        line on the screen: a handover code asked for over a message is a code
        handed to whoever is holding the phone.
      */}
      <Card style={{ backgroundColor: t.warnTint, borderColor: t.warn }}>
        <MetaLabel color={t.warnDeep}>
          {`${customer.name.toUpperCase()} HOLDS THE HANDOVER CODE · DON'T ASK FOR IT IN A MESSAGE`}
        </MetaLabel>
      </Card>

      {customer.note ? <Card><Body>{customer.note}</Body></Card> : null}

      <Card>
        <CardTitle>Send a quick message</CardTitle>
        <Body style={{ fontSize: t.fontSize.small }}>
          {"These open your phone's own messages, already typed. In-app chat is not live yet, so a message sent here goes as an SMS from your own line."}
        </Body>
        {QUICK_REPLIES.map((text) => (
          <Pressable
            key={text}
            onPress={() => sms(text)}
            accessibilityRole="button"
            accessibilityLabel={`Send: ${text}`}
            style={{
              borderRadius: t.radius.card,
              borderWidth: 1.5,
              borderColor: t.border,
              padding: 12,
            }}
          >
            <Row style={{ justifyContent: "space-between" }} gap={9}>
              <Body style={{ color: t.ink, flexShrink: 1 }}>{text}</Body>
              <Text style={{ color: t.brand.blue, fontSize: t.fontSize.body }}>SEND</Text>
            </Row>
          </Pressable>
        ))}
      </Card>

      <Card>
        <CardTitle>Or call</CardTitle>
        {/*
          The served flag, rendered. The backend says plainly that this is the
          customer's own line and that there is no relay behind it, and the app
          must not claim otherwise — a rider who believes their number is hidden
          makes a call they would not otherwise make.
        */}
        <Body style={{ fontSize: t.fontSize.small }}>
          {customer.is_relay_number
            ? "This is a relay number. The customer never sees your line."
            : "This is the customer's own number, and they will see yours. There is no relay yet."}
        </Body>
        <PrimaryButton
          label={`Call ${customer.name}`}
          onPress={() => void Linking.openURL(`tel:${customer.phone_number}`)}
        />
      </Card>

      <SecondaryButton
        label="Back to the delivery"
        onPress={() => router.replace({ pathname: "/ride/[id]", params: { id: id ?? "" } })}
      />
    </Screen>
  );
}
