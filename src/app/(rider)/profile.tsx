/**
 * Board 19 · Rider profile.
 *
 * Identity, vehicle, documents and — the part that matters most — **where
 * their jobs come from**. A rider can widen their own scope here without
 * asking their pharmacy (contract §6.1); the only thing that stops them is an
 * admin having pinned it, which the server reports as
 * `dispatch_scope_locked`.
 */
import { useState } from "react";

import { useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  Divider,
  ErrorCard,
  Loading,
  MetaLabel,
  Pill,
  PrimaryButton,
  Row,
  Screen,
  ScreenHeader,
  SecondaryButton,
  type Tone,
} from "@/components/kit";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
/**
 * How each pool pays, in the rider's words. Not a setting — the server decides
 * the scope from the rider's pool and serves it read-only, so this is copy
 * beside a fact rather than a choice.
 */
const SCOPE_COPY: Record<string, string> = {
  platform: "Any pharmacy near you. The platform pays you directly, into your payout account.",
  branch: "Your own pharmacy's deliveries. The platform pays the pharmacy, and the pharmacy pays you.",
};

const STATUS_TONE: Record<string, Tone> = {
  approved: "ok",
  pending: "warn",
  rejected: "bad",
  suspended: "bad",
};

export default function ProfileScreen() {
  const t = useTheme();
  const router = useRouter();
  const { profile, signOut } = useRiderAuth();

  const [error] = useState("");

  if (!profile) return <Screen><Loading label="Loading your profile" /></Screen>;

  // A document counts as done when an approver has ticked it, not when a file
  // exists: a photograph nobody has looked at is not a checked document.
  const outstanding = profile.documents.filter((d) => d.required && !d.verified).length;

  return (
    <Screen>
      <ScreenHeader title={profile.name} subtitle={`${profile.reference} · ${profile.city}`} />

      {error ? <ErrorCard message={error} /> : null}

      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <CardTitle>Account</CardTitle>
          <Pill
            label={profile.status_label || profile.status.toUpperCase()}
            tone={STATUS_TONE[profile.status] ?? "idle"}
          />
        </Row>
        <Divider />
        <Row style={{ justifyContent: "space-between" }}>
          <MetaLabel color={t.muted}>PHONE</MetaLabel>
          <Body style={{ color: t.ink }}>{profile.phone_number}</Body>
        </Row>
        {profile.pharmacy ? (
          <Row style={{ justifyContent: "space-between" }}>
            <MetaLabel color={t.muted}>PHARMACY</MetaLabel>
            <Body style={{ color: t.ink, flexShrink: 1, textAlign: "right" }}>
              {`${profile.pharmacy.name} · ${profile.pharmacy.branch_name}`}
            </Body>
          </Row>
        ) : null}
        <Row style={{ justifyContent: "space-between" }}>
          <MetaLabel color={t.muted}>CAN TAKE JOBS</MetaLabel>
          <Pill
            label={profile.offer_eligibility.can_receive_offers ? "YES" : "NOT YET"}
            tone={profile.offer_eligibility.can_receive_offers ? "ok" : "warn"}
          />
        </Row>
        {profile.offer_eligibility.can_receive_offers === false &&
        profile.offer_eligibility.reason ? (
          <Body>{profile.offer_eligibility.reason}</Body>
        ) : null}
      </Card>

      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <CardTitle>Where your jobs come from</CardTitle>
          <Pill label="SET BY ADMIN" tone="idle" />
        </Row>
        <Body style={{ color: t.ink }}>
          {profile.dispatch_scope_label || profile.dispatch_scope}
        </Body>
        <Body style={{ fontSize: t.fontSize.small }}>
          {SCOPE_COPY[profile.dispatch_scope] ?? ""}
        </Body>
        {/* Shown instead of a switch, because there is nothing behind a switch
            here: the backend has no rider-settable scope. */}
        {profile.dispatch_scope_note ? (
          <Body style={{ fontSize: t.fontSize.small }}>{profile.dispatch_scope_note}</Body>
        ) : null}
      </Card>

      <Card>
        <CardTitle>Your vehicle</CardTitle>
        <Row style={{ justifyContent: "space-between" }}>
          <MetaLabel color={t.muted}>TYPE</MetaLabel>
          <Body style={{ color: t.ink }}>
            {profile.vehicle.vehicle_type_label || profile.vehicle.vehicle_type}
          </Body>
        </Row>
        {profile.vehicle.summary_label ? <Body>{profile.vehicle.summary_label}</Body> : null}
        <SecondaryButton
          label="Change my vehicle"
          onPress={() => router.push("/(auth)/apply")}
        />
      </Card>

      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <CardTitle>Documents</CardTitle>
          {outstanding > 0 ? <Pill label={`${outstanding} TO DO`} tone="warn" /> : <Pill label="ALL ON FILE" tone="ok" />}
        </Row>
        <PrimaryButton label="Manage documents" onPress={() => router.push("/documents")} />
      </Card>

      <Card>
        <CardTitle>Getting paid</CardTitle>
        <SecondaryButton label="Payout account" onPress={() => router.push("/payouts/account")} />
      </Card>

      <SecondaryButton label="Sign out" onPress={() => void signOut()} />
    </Screen>
  );
}
