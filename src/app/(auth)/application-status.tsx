/**
 * Board 08, waiting state. Where a `pending` or `rejected` rider lands.
 *
 * They can sign in and they can upload — that is the whole point. What they
 * cannot do is take work, and this screen says so without making them feel
 * locked out.
 *
 * It wears the same plate, chips and sheet as sign-in, verify and apply. It is
 * the fourth screen of one flow and the only one that used to arrive as bare
 * grey cards, which read like the app had given up on the rider at exactly the
 * moment they were waiting to hear from a person.
 *
 * Every sentence a rider reads here is **served**: `access.label`, `access.note`
 * and `access.until` come back from `/v1/rider/auth/status/`. The screen's own
 * copy only frames them, so support's wording and the rider's wording cannot
 * drift apart.
 */
import { useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  AuthCta,
  AuthHeader,
  AuthNote,
  AuthProofRow,
  AuthSheet,
  SectionHeading,
} from "@/components/auth/AuthChrome";
import { Loading, Pill, Screen } from "@/components/kit";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { useTheme } from "@/theme/useTheme";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchApplicationStatus } from "@/lib/riderAuthApi";

export default function ApplicationStatusScreen() {
  const router = useRouter();
  const t = useTheme();
  const { profile, signOut, reloadProfile } = useRiderAuth();

  const { data: state, reload } = useApiQuery(qk.applicationStatus, fetchApplicationStatus);

  const recheck = () => {
    reload();
    // The profile carries `status` and the document list the rest of the app
    // gates on, so support's decision has to land there too.
    void reloadProfile();
  };

  if (!state) return <Screen><Loading label="Checking your application" /></Screen>;

  // `access` is the server's own answer to what this rider may do, and why.
  // Nothing on this screen second-guesses it.
  const access = state.access;
  const rejected = access.state === "rejected";
  const suspended = access.state === "suspended";
  const outstanding = (state.documents.length ? state.documents : profile?.documents ?? []).filter(
    (d) => (d as { required?: boolean; verified?: boolean }).required
      && !(d as { verified?: boolean }).verified,
  ).length;

  const title = rejected
    ? "We could not approve you"
    : suspended
      ? "Your account is suspended"
      : "We are checking your application";

  const subtitle = rejected
    ? "Here is what was missing, in support's own words."
    : suspended
      ? "You can still see your account and your earnings."
      : "AYP support checks every application by hand.";

  const reference = profile?.reference || state.rider?.reference || "—";

  return (
    <View style={{ flex: 1, backgroundColor: t.canvas }}>
      <AuthHeader height={250} title={title} subtitle={subtitle}>
        <AuthProofRow
          items={[
            // Served label first: this is the backend's own name for the state,
            // not a word this screen chose for it.
            { value: access.label || access.state.toUpperCase(), label: "YOUR STATUS" },
            {
              value: outstanding > 0 ? String(outstanding) : "None",
              label: outstanding === 1 ? "DOCUMENT LEFT" : "DOCUMENTS LEFT",
            },
            { value: reference, label: "YOUR RIDER ID" },
          ]}
        />
      </AuthHeader>

      <AuthSheet>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 12, gap: 12 }}
        >
          <View style={{ flexDirection: "row" }}>
            <Pill
              label={access.label || access.state.toUpperCase()}
              tone={rejected || suspended ? "bad" : "warn"}
            />
          </View>

          <SectionHeading title={rejected ? "What was missing" : "What happens now"} />
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: 13,
              lineHeight: 20,
              color: t.ink,
            }}
          >
            {access.note ||
              "Support reviews every new rider by hand. We will send you a notification the moment it is done."}
          </Text>

          {access.until ? (
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: 12,
                lineHeight: 18,
                color: t.muted,
              }}
            >
              {`Until ${access.until}`}
            </Text>
          ) : null}

          {access.can_apply && rejected ? (
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: 12,
                lineHeight: 18,
                color: t.muted,
              }}
            >
              You can apply again once you have what was missing.
            </Text>
          ) : null}

          {outstanding > 0 ? (
            <>
              <SectionHeading
                title={`${outstanding} document${outstanding === 1 ? "" : "s"} still needed`}
                note="We cannot finish checking you until these are on file. You can upload them now — you do not have to wait for the decision."
              />
              <AuthCta
                label="Upload documents"
                onPress={() => router.push("/documents")}
              />
            </>
          ) : (
            <AuthCta label="Check again" onPress={recheck} icon="check" tone="done" />
          )}

          <AuthNote>
            Signed in as {reference}. Checking again does not move you up the queue — it only asks
            whether a decision has landed.
          </AuthNote>

          {/* A `Pressable`, not a `Text` with `onPress`: inside a ScrollView a
              text link's hit area is the glyphs themselves, which at 12px is
              a target a thumb misses. */}
          <Pressable
            onPress={() => void signOut()}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            hitSlop={12}
            style={{ paddingVertical: 14, alignItems: "center" }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontWeight: "600",
                fontSize: 12,
                color: t.muted,
              }}
            >
              Sign out
            </Text>
          </Pressable>
        </ScrollView>
      </AuthSheet>
      <SafeAreaView edges={["bottom"]} style={{ backgroundColor: t.surface }} />
    </View>
  );
}
