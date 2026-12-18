/**
 * Board 08, waiting state. Where a `pending` or `rejected` rider lands.
 *
 * They can sign in and they can upload — that is the whole point. What they
 * cannot do is take work, and this screen says so without making them feel
 * locked out.
 */
import { useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  Loading,
  MetaLabel,
  Pill,
  PrimaryButton,
  Screen,
  ScreenHeader,
  SecondaryButton,
} from "@/components/kit";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchApplicationStatus } from "@/lib/riderAuthApi";

export default function ApplicationStatusScreen() {
  const router = useRouter();
  const { profile, signOut, reloadProfile } = useRiderAuth();

  const { data: state, reload } = useApiQuery(qk.applicationStatus, fetchApplicationStatus);

  const recheck = () => {
    reload();
    // The profile carries `status` and the document list the rest of the app
    // gates on, so an admin's decision has to land there too.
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

  return (
    <Screen>
      <ScreenHeader
        title={
          rejected
            ? "We could not approve you"
            : suspended
              ? "Your account is suspended"
              : "We are checking your application"
        }
      />

      <Card>
        <Pill
          label={access.label || access.state.toUpperCase()}
          tone={rejected || suspended ? "bad" : "warn"}
        />
        <Body>
          {access.note ||
            "An admin reviews every new rider by hand. This usually takes less than a day, and we will send you a notification the moment it is done."}
        </Body>
        {access.until ? (
          <>
            <MetaLabel>UNTIL</MetaLabel>
            <Body>{access.until}</Body>
          </>
        ) : null}
        {access.can_apply && rejected ? (
          <Body>You can apply again once you have what was missing.</Body>
        ) : null}
      </Card>

      {outstanding > 0 ? (
        <Card>
          <CardTitle>{`${outstanding} document${outstanding === 1 ? "" : "s"} still needed`}</CardTitle>
          <Body>
            We cannot finish checking you until these are on file. You can upload them now.
          </Body>
          <PrimaryButton label="Upload documents" onPress={() => router.push("/documents")} />
        </Card>
      ) : (
        <PrimaryButton label="Check again" onPress={recheck} />
      )}

      <SecondaryButton label="Sign out" onPress={() => void signOut()} />
    </Screen>
  );
}
