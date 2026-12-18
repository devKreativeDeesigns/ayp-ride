/**
 * Board 20 · Help & support.
 *
 * Deliberately plain. A rider opening this screen is usually standing in the
 * rain with a problem, so the fastest route to a human comes first and the
 * reading material comes last.
 */
import { Linking } from "react-native";
import { useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  PrimaryButton,
  Screen,
  ScreenHeader,
  SecondaryButton,
} from "@/components/kit";
import { useRiderAuth } from "@/context/RiderAuthContext";

const SUPPORT_PHONE = "+233302000000";
const SUPPORT_EMAIL = "support@askyourpharmgh.com";

export default function HelpScreen() {
  const router = useRouter();
  const { profile } = useRiderAuth();

  return (
    <Screen>
      <ScreenHeader
        title="Help & support"
        subtitle="Something wrong on a delivery? Report it from the ride itself so we can see the job."
      />

      <Card>
        <CardTitle>Talk to someone now</CardTitle>
        <Body>Our team answers between 7am and 10pm, every day.</Body>
        <PrimaryButton
          label="Call support"
          onPress={() => void Linking.openURL(`tel:${SUPPORT_PHONE}`)}
        />
        <SecondaryButton
          label="Email support"
          onPress={() =>
            void Linking.openURL(
              `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                `AYP RIDE — ${profile?.reference ?? "rider"}`,
              )}`,
            )
          }
        />
      </Card>

      <Card>
        <CardTitle>Report a problem</CardTitle>
        <Body>
          Wrong address, nobody at the door, a bag that does not look right, or a safety issue.
        </Body>
        <SecondaryButton label="Report a problem" onPress={() => router.push("/report-problem")} />
      </Card>

      <Card>
        <CardTitle>How you get paid</CardTitle>
        <Body>
          Platform jobs are paid straight to your payout account when you request them. Jobs for
          your own pharmacy are paid to the pharmacy first, and you collect from them — your
          earnings screen shows which is which, and the date we paid them.
        </Body>
      </Card>
    </Screen>
  );
}
