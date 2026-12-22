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
import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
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
  SecondaryButton,
  type Tone,
} from "@/components/kit";
import { StatTile } from "@/components/kit";
import { useAppearance, useTheme, type AppearanceChoice } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchPayoutAccounts, fetchPerformance } from "@/lib/riderEarningsApi";
/**
 * How each pool pays, in the rider's words. Not a setting — the server decides
 * the scope from the rider's pool and serves it read-only, so this is copy
 * beside a fact rather than a choice.
 */
const SCOPE_COPY: Record<string, string> = {
  platform: "Any pharmacy near you. The platform pays you directly, into your payout account.",
  branch: "Your own pharmacy's deliveries. The platform pays the pharmacy, and the pharmacy pays you.",
};

/** Board 19's own three, in the board's order. */
const APPEARANCE_OPTIONS: { value: AppearanceChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "auto", label: "Auto" },
];

/**
 * The appearance control.
 *
 * Board 19 captions it "auto turns it dark at dusk". This app follows the
 * phone rather than the sun, which on every modern phone *is* dusk — so the
 * caption says what actually happens instead of promising an astronomical
 * clock nothing here implements.
 */
function AppearanceSwitch() {
  const t = useTheme();
  const appearance = useAppearance();
  if (!appearance) return null;

  return (
    <Card>
      <CardTitle>Appearance</CardTitle>
      <Body style={{ fontSize: t.fontSize.small }}>
        {appearance.resolved === "dark" ? "Dark now" : "Light now"} · auto follows your phone,
        which turns dark in the evening
      </Body>
      <Row gap={6}>
        {APPEARANCE_OPTIONS.map((option) => {
          const on = option.value === appearance.choice;
          return (
            <Pressable
              key={option.value}
              onPress={() => appearance.setChoice(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={{
                flex: 1,
                paddingVertical: 11,
                borderRadius: 11,
                alignItems: "center",
                backgroundColor: on ? t.brand.blue : t.category.selected,
              }}
            >
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.body,
                  color: on ? t.brand.onBrand : t.muted,
                }}
              >
                {option.label.toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </Row>
    </Card>
  );
}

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

  /*
    Board 19 puts the rating and the delivered count beside the rider's photo.
    Neither is on the profile payload — both come off the performance board, so
    this screen reads it rather than inventing a second source for the same
    number. The board's third tile, BEST STREAK, has nothing serving it and is
    therefore not drawn.
  */
  const { data: performance } = useApiQuery(qk.performance, fetchPerformance);
  const { data: payout } = useApiQuery(qk.payoutAccounts, fetchPayoutAccounts);

  const [error] = useState("");

  if (!profile) return <Screen><Loading label="Loading your profile" /></Screen>;

  // A document counts as done when an approver has ticked it, not when a file
  // exists: a photograph nobody has looked at is not a checked document.
  const outstanding = profile.documents.filter((d) => d.required && !d.verified).length;

  return (
    <Screen>
      {error ? <ErrorCard message={error} /> : null}

      {/*
        Board 19 opens with the rider, not with a page title: photo, name,
        reference, and the two pills that say what they are allowed to do. The
        photo is `photo_url` when there is one and their initials when there is
        not — a grey silhouette says nothing, and `initials` is served for
        exactly this.
      */}
      <Card>
        <Row gap={13}>
          {profile.photo_url ? (
            <Image
              source={{ uri: profile.photo_url }}
              style={{ width: 62, height: 62, borderRadius: 31 }}
              contentFit="cover"
              transition={120}
              accessibilityLabel="Rider photo"
            />
          ) : (
            <View
              style={{
                width: 62,
                height: 62,
                borderRadius: 31,
                backgroundColor: t.category.deliveryTint,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.heading,
                  color: t.brand.blue,
                }}
              >
                {profile.initials}
              </Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.heading,
                color: t.ink,
              }}
            >
              {profile.name}
            </Text>
            <MetaLabel color={t.muted}>{`${profile.reference} · ${profile.city}`}</MetaLabel>
            <Row gap={6}>
              <Pill
                label={profile.status_label || profile.status.toUpperCase()}
                tone={STATUS_TONE[profile.status] ?? "idle"}
              />
              {/* Pool magenta against branch blue — the one place this colour
                  is allowed to mean anything, and it means this. */}
              <Pill
                label={profile.dispatch_scope_label || profile.dispatch_scope.toUpperCase()}
                tone={profile.dispatch_scope === "platform" ? "pool" : "info"}
              />
            </Row>
          </View>
        </Row>

        {performance ? (
          <Row gap={0}>
            <StatTile
              value={performance.metrics.find((m) => m.key === "rating")?.value ?? "—"}
              label="RATING"
            />
            <StatTile
              value={performance.metrics.find((m) => m.key === "deliveries")?.value ?? "—"}
              label="DELIVERED"
            />
          </Row>
        ) : null}
      </Card>

      <Card>
        <CardTitle>Account</CardTitle>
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

      {/*
        Board 19 shows the account itself — network, last digits, whether an
        admin has checked it — rather than only a way to reach the screen. A
        rider whose payout is blocked should find that out here, not after a
        batch has run without them.
      */}
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <CardTitle>Getting paid</CardTitle>
          {payout ? (
            <Pill
              label={payout.is_payable ? "PAYABLE" : "BLOCKED"}
              tone={payout.is_payable ? "ok" : "warn"}
            />
          ) : null}
        </Row>
        {payout?.accounts.length ? (
          payout.accounts.map((account) => (
            <Row key={account.id} style={{ justifyContent: "space-between" }}>
              <Body style={{ color: t.ink, flexShrink: 1 }}>
                {account.account_type === "mobile_money"
                  ? `${account.mobile_network} ${account.mobile_number}`
                  : `${account.bank_name} ${account.account_number}`}
              </Body>
              <Row gap={5}>
                {account.is_primary ? <Pill label="PRIMARY" tone="info" /> : null}
                <Pill
                  label={account.is_verified ? "VERIFIED" : "UNCHECKED"}
                  tone={account.is_verified ? "ok" : "warn"}
                />
              </Row>
            </Row>
          ))
        ) : (
          <Body style={{ fontSize: t.fontSize.small }}>
            No payout account yet. Add one before your first payout request.
          </Body>
        )}
        {payout && !payout.is_payable && payout.blocked_reason ? (
          <Body style={{ fontSize: t.fontSize.small }}>{payout.blocked_reason}</Body>
        ) : null}
        <SecondaryButton label="Payout account" onPress={() => router.push("/payouts/account")} />
      </Card>

      <AppearanceSwitch />

      <SecondaryButton label="Sign out" onPress={() => void signOut()} />
    </Screen>
  );
}
