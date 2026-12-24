/**
 * Board 20 · Help & support.
 *
 * A rider opening this screen is usually standing in the rain with a problem,
 * so the board's order is kept exactly: emergency first, then a problem with a
 * delivery, then the channels, then the reading material.
 *
 * ## The answers are served, and that is the whole point
 *
 * Board 20 ships six topics with written answers, and several of them make
 * **policy promises the platform never agreed to** — "requests approved before
 * 2 PM usually land the same day", "the code stays valid 12 hours from pickup",
 * "pings batch while you have no signal and replay when you reconnect". The
 * last is not merely unverified, it is false: there is no ping queue. A rider
 * who plans their day around a cut-off the platform never promised has been
 * misled by the app, and an app carrying the answers in its bundle cannot be
 * corrected without a release.
 *
 * So the answers come from `GET /v1/rider/help/topics/`. The screen keeps the
 * board's layout and its per-topic ink, matched by `key`; the wording is the
 * backend's. A topic the app has no icon for still renders — it gets the
 * default, because a new topic ops adds must not be invisible until the next
 * store build.
 *
 * ## The emergency card
 *
 * Both buttons still **dial**, and the dial happens first. `raiseSos` is fired
 * alongside, not before: a phone call must not wait on a request, and on the
 * roadside the request is the thing most likely to fail. The alarm reaching
 * ops is a bonus on top of the call, never a substitute for it.
 */
import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  Loading,
  MetaLabel,
  PrimaryButton,
  Row,
  SecondaryButton,
} from "@/components/kit";
import { AppBarScreen } from "@/components/AppBar";
import { SectionHeader } from "@/components/decision";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchHelpTopics, raiseSos } from "@/lib/riderIncentivesApi";

/**
 * Fallbacks, used only until the payload lands — and deliberately **not**
 * answers. A rider who opens this on a dead connection gets the channels and
 * the emergency card, which are the two things that work offline anyway.
 */
const FALLBACK_SUPPORT_PHONE = "";
const FALLBACK_SUPPORT_EMAIL = "support@askyourpharmgh.com";
/** Ghana's national emergency number. The one constant worth hardcoding. */
const EMERGENCY_PHONE = "112";

/** Per-topic ink and icon, matched on the served `key`. */
function topicStyle(
  t: ReturnType<typeof useTheme>,
  key: string,
): { icon: keyof typeof Ionicons.glyphMap; ink: string } {
  switch (key) {
    case "payouts":
      return { icon: "card-outline", ink: t.category.payout };
    case "handover":
      return { icon: "keypad-outline", ink: t.category.tip };
    case "gps":
      return { icon: "location-outline", ink: t.brand.blue };
    case "documents":
      return { icon: "document-text-outline", ink: t.category.express };
    case "orders":
      return { icon: "bag-remove-outline", ink: t.warnDeep };
    case "holds":
      return { icon: "pause-circle-outline", ink: t.warnDeep };
    case "safety":
      return { icon: "shield-checkmark-outline", ink: t.bad };
    default:
      // A topic ops added that this build has never heard of. Rendered plainly
      // rather than dropped.
      return { icon: "help-circle-outline", ink: t.brand.blue };
  }
}

export default function HelpScreen() {
  const t = useTheme();
  const router = useRouter();
  const { profile, api } = useRiderAuth();
  const [open, setOpen] = useState<string | null>(null);
  const [sos, setSos] = useState<string>("");

  const help = useApiQuery(qk.helpTopics, fetchHelpTopics);
  const topics = help.data?.topics ?? [];
  const supportPhone = help.data?.support.phone || FALLBACK_SUPPORT_PHONE;
  const supportEmail = help.data?.support.email || FALLBACK_SUPPORT_EMAIL;
  const emergencyPhone = help.data?.emergency_number || EMERGENCY_PHONE;

  const call = (number: string) => void Linking.openURL(`tel:${number}`);

  /**
   * Raise the alarm. Silent on success — the rider is mid-call and a toast is
   * not what they need — but **loud on failure**, because a rider who pressed
   * SOS and reached nobody has to know that ops is not on the way.
   */
  const alert = async () => {
    const result = await raiseSos(api, { kind: "sos" });
    setSos(
      result.ok === false
        ? result.message
        : result.data.note || "Ops has been alerted and can see where you are.",
    );
  };

  return (
    /* No subtitle: `ScreenHeader` carried none, and the one sentence this
       screen is served (`note`) is already rendered at the foot of the list
       where it belongs. The bar is chrome here, not a second place to put
       copy. */
    <AppBarScreen title="Help & support" refreshing={help.refreshing} onRefresh={help.reload}>
      {/*
        Board 20's emergency card. Both buttons dial, and "Call 112" also
        raises an SOS with ops carrying the rider's last position and the bag
        they are on. The dial is not conditional on it: see the header.
      */}
      <Card style={{ borderColor: t.badBorder, backgroundColor: t.badTint }}>
        <Row gap={11}>
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: t.bad,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="alert-outline" size={20} color={t.brand.onBrand} />
          </View>
          <View style={{ flex: 1 }}>
            <CardTitle>Emergency on the road</CardTitle>
            <MetaLabel color={t.muted}>ACCIDENT, THEFT OR THREAT · OPS AND 112</MetaLabel>
          </View>
        </Row>
        <Row gap={9}>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label="Call 112"
              tone="danger"
              onPress={() => {
                call(emergencyPhone);
                void alert();
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <SecondaryButton
              label="Call ops"
              onPress={() => call(supportPhone || emergencyPhone)}
            />
          </View>
        </Row>
      </Card>

      {sos ? <Body style={{ color: t.bad }}>{sos}</Body> : null}

      <Card>
        <CardTitle>Problem with a delivery</CardTitle>
        <Body>
          Unreachable customer, wrong address, a bag that does not look right, or a code that will
          not take.
        </Body>
        {/* Reported from the ride where possible: a report carrying the job is
            one ops can act on, and one from here is a message. */}
        <SecondaryButton label="Report a problem" onPress={() => router.push("/report-problem")} />
      </Card>

      <Card>
        <CardTitle>Talk to someone</CardTitle>
        <Body>Our team answers between 7am and 10pm, every day.</Body>
        <Row gap={9}>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label="Call support"
              onPress={() => call(supportPhone)}
              disabled={!supportPhone}
            />
          </View>
          <View style={{ flex: 1 }}>
            <SecondaryButton
              label="Email"
              onPress={() =>
                void Linking.openURL(
                  `mailto:${supportEmail}?subject=${encodeURIComponent(
                    `AYP RIDE — ${profile?.reference ?? "rider"}`,
                  )}`,
                )
              }
            />
          </View>
        </Row>
      </Card>

      <SectionHeader title="BROWSE TOPICS" />

      {help.error ? <ErrorCard message={help.error} onRetry={help.reload} /> : null}
      {help.loading && !topics.length ? <Loading /> : null}

      {topics.map((topic) => {
        const on = open === topic.key;
        const style = topicStyle(t, topic.key);
        return (
          <Card
            key={topic.key}
            style={{
              borderColor: on ? t.brand.blue : t.borderSoft,
              backgroundColor: on ? t.category.deliveryTint : t.surface,
            }}
          >
            <Pressable
              onPress={() => setOpen(on ? null : topic.key)}
              accessibilityRole="button"
              accessibilityState={{ expanded: on }}
              style={{ flexDirection: "row", alignItems: "center", gap: 11 }}
            >
              <Ionicons name={style.icon} size={19} color={style.ink} />
              <Text
                style={{
                  flex: 1,
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.label,
                  color: on ? t.brand.blueDeeper : t.ink,
                }}
              >
                {topic.label}
              </Text>
              <Ionicons name={on ? "chevron-up" : "chevron-down"} size={16} color={t.faint} />
            </Pressable>
            {on ? <Body>{topic.answer}</Body> : null}
          </Card>
        );
      })}

      {help.data?.note ? (
        <Body style={{ fontSize: t.fontSize.small, color: t.muted }}>{help.data.note}</Body>
      ) : null}
    </AppBarScreen>
  );
}
