/**
 * Board 19 · Me.
 *
 * The rider's own card: who they are, what they ride, what paperwork is in,
 * how they get paid, and — the part that matters most — **where their jobs
 * come from**, which is served read-only and is therefore a sentence here and
 * never a switch.
 *
 * Three things about this screen are deliberate.
 *
 * **The identity block lives inside the blue app bar.** A root tab screen has
 * no back button, so the bar's top is the rider: a 66px rounded square, their
 * name, `reference · city`, and the served rating label, over three glass
 * figures. See `src/components/AppBar.tsx` for why the gradient runs dark end
 * first and why a 9px caps label on a glass tile is white rather than
 * `onBrandMuted`. The bar is composed from `AppBar` here rather than through
 * `AppBarScreen`, because that wrapper spends `children` on the scrolling body
 * and so cannot put anything *inside* the bar.
 *
 * **The rating is the served rating label, never a raw number.** The
 * performance board serves it pre-formatted — "4.8", or its own "—" when
 * nobody has rated this rider yet. Formatting a null here would draw a
 * confident "0.0" on a rider's first day, which is the one number on this
 * screen they would never forget. Where no figure is served at all the tile is
 * dropped rather than drawn with a dash: an empty tile is a question, a
 * missing one is not.
 *
 * **"Change my vehicle" goes to `/vehicle/edit`.** It used to push
 * `/(auth)/apply` — the signed-out application form — which asked an approved
 * rider to apply again and could not save anything, because the PATCH that
 * backs those fields takes six keys and the class is not one of them.
 */
import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { vehicleIcon } from "@/components/vehicleIcon";
import { AppBar, BarTiles, type AppBarTile } from "@/components/AppBar";
import {
  Body,
  Divider,
  ErrorCard,
  Loading,
  MetaLabel,
  Pill,
  Row,
  Screen,
  type Tone,
} from "@/components/kit";
import { useAppearance, useTheme, type AppearanceChoice, type Theme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery } from "@/lib/useApi";
import { fetchPayoutAccounts, fetchPerformance } from "@/lib/riderEarningsApi";
import { fetchUnreadCount } from "@/lib/riderNotificationsApi";
import type { DocumentKind, RiderDocument } from "@/lib/riderProfileApi";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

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
 * The entrance.
 *
 * It runs unconditionally and **snaps to the end** if Reduce Motion is on.
 * That order matters: a body that starts at opacity 0 and waits for a promise
 * before it animates is a blank screen for as long as the promise takes, and a
 * blank screen for ever if it never settles.
 */
function useEnter() {
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!reduced) return;
        anim.stopAnimation();
        anim.setValue(1);
      })
      .catch(() => {});
  }, [anim]);

  return {
    opacity: anim,
    transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
  };
}

/**
 * A body card.
 *
 * Bordered and **not** shadowed: the boards border their list cards and keep
 * the elevation language for things that actually float — a sheet, a primary
 * button, a floating chip. `Card` in the kit carries that shadow, which is
 * right for the map chrome and wrong for a column of eight stacked cards.
 */
function Panel({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: t.surface,
          borderRadius: t.radius.cardXl,
          borderWidth: 1,
          borderColor: t.borderSoft,
          padding: 14,
          gap: 11,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

function PanelTitle({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Text
      style={{
        fontFamily: t.fontFamily.montserratExtraBold,
        fontSize: t.fontSize.title,
        letterSpacing: -0.2,
        color: t.ink,
      }}
    >
      {children}
    </Text>
  );
}

/** A square tinted icon tile — the shape every row on this screen leads with. */
function IconTile({ icon, tint, size = 38 }: { icon: IconName; tint: string; size?: number }) {
  const t = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: t.radius.tile,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: `${tint}1A`,
      }}
    >
      <Ionicons name={icon} size={Math.round(size * 0.47)} color={tint} />
    </View>
  );
}

/** A row that goes somewhere. The press state is a tinted field, up in one frame. */
function NavRow({
  icon,
  tint,
  label,
  note,
  badge,
  onPress,
  first,
}: {
  icon: IconName;
  tint: string;
  label: string;
  note?: string;
  badge?: string;
  onPress: () => void;
  first?: boolean;
}) {
  const t = useTheme();
  return (
    <>
      {first ? null : <Divider />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 48,
          marginHorizontal: -6,
          paddingHorizontal: 6,
          borderRadius: t.radius.card,
          backgroundColor: pressed ? t.surfaceSunken : "transparent",
        })}
      >
        <IconTile icon={icon} tint={tint} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.bodyLg,
              color: t.ink,
            }}
          >
            {label}
          </Text>
          {note ? <Body style={{ fontSize: t.fontSize.small }}>{note}</Body> : null}
        </View>
        {badge ? <Pill label={badge} tone="bad" /> : null}
        <Ionicons name="chevron-forward" size={16} color={t.faint} />
      </Pressable>
    </>
  );
}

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
    <Panel>
      <PanelTitle>Appearance</PanelTitle>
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
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 44,
                borderRadius: t.radius.xl,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: on ? t.brand.blue : t.category.selected,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.body,
                  letterSpacing: 0.3,
                  color: on ? t.brand.onBrand : t.muted,
                }}
              >
                {option.label.toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </Row>
    </Panel>
  );
}

/* --------------------------------------------------------------- paperwork */

const DOCUMENT_ICON: Record<DocumentKind, IconName> = {
  ghana_card: "card",
  licence: "document-text",
  insurance: "shield-checkmark",
  vehicle_photo: "camera",
  roadworthy: "construct",
  profile_photo: "person-circle",
};

/** A kind this app has not heard of is still a document. It gets the default. */
function documentIcon(kind: DocumentKind): IconName {
  return DOCUMENT_ICON[kind] ?? "document";
}

/**
 * The chip on a document row.
 *
 * Gated on **`complete`, not `has_file`**: a Ghana Card with only its front
 * photographed is half a document, and calling that done is how a rider sits
 * at "waiting on approval" believing they sent everything.
 */
function documentChip(doc: RiderDocument): { label: string; tone: Tone } {
  if (!doc.complete) {
    return doc.required ? { label: "TO SEND", tone: "warn" } : { label: "OPTIONAL", tone: "idle" };
  }
  if (doc.expiring_soon) return { label: "EXPIRING", tone: "warn" };
  if (doc.verified) return { label: "VERIFIED", tone: "ok" };
  return { label: "CHECKING", tone: "info" };
}

function documentTint(t: Theme, doc: RiderDocument): string {
  if (!doc.complete) return doc.required ? t.warn : t.faint;
  if (doc.expiring_soon) return t.warn;
  return doc.verified ? t.ok : t.brand.blue;
}

/** The same three icons `/vehicle/class` draws, so a class looks the same twice. */

/* ------------------------------------------------------------------ screen */

export default function ProfileScreen() {
  const t = useTheme();
  const router = useRouter();
  const { profile, signOut, reloadProfile } = useRiderAuth();
  const enter = useEnter();

  /*
    The on-time share and the delivered count are not on the profile payload,
    so they come off the performance board rather than from a second source
    invented for the same number. The streak rides along inside
    `performance.incentives`, which is why the bar needs no third request.

    The **rating** now is on the profile payload, as `rating_label`, so the
    star chip draws from the record the session already holds instead of
    waiting on this request — and it no longer disappears when the performance
    board is the thing that failed.
  */
  const performanceQuery = useApiQuery(qk.performance, fetchPerformance);
  const payoutQuery = useApiQuery(qk.payoutAccounts, fetchPayoutAccounts);
  const unreadQuery = useApiQuery(qk.unreadCount, fetchUnreadCount);

  const performance = performanceQuery.data;
  const payout = payoutQuery.data;
  const unread = unreadQuery.data ?? 0;

  if (!profile) {
    return (
      <Screen>
        <Loading label="Loading your profile" />
      </Screen>
    );
  }

  const metric = (key: string) => performance?.metrics.find((m) => m.key === key) ?? null;
  const rating = metric("rating");
  const onTime = metric("on_time");
  const trips = metric("deliveries");
  const streak = performance?.incentives.streak ?? null;

  /**
   * A figure counts as served when it is something other than the server's own
   * placeholder. "—" is honest in a table and noise in a 3-up tile, so such a
   * tile is dropped rather than drawn empty.
   */
  const figure = (value: string | undefined) => {
    const trimmed = (value ?? "").trim();
    return trimmed && trimmed !== "—" ? trimmed : null;
  };

  /**
   * `profile.rating_label` first, the performance metric second.
   *
   * Not a guard against disagreement — a backend test pins the two to the same
   * string, both being the mean of the same `DeliveryRating.stars` rows with
   * the same `:.1f` formatting. The fallback is for a backend that does not
   * serve the newer field yet, where `rating_label` arrives as `""` and the
   * board's metric is the only copy. Neither path computes or rounds anything
   * here, and neither invents a figure when there are no ratings: the server's
   * own "—" is dropped by `figure()` rather than drawn as an empty star.
   */
  const ratingLabel = figure(profile.rating_label) ?? figure(rating?.value);
  const onTimeFigure = figure(onTime?.value);
  const tripsFigure = figure(trips?.value);

  const tiles: AppBarTile[] = [];
  if (onTimeFigure) tiles.push({ value: onTimeFigure, label: "ON TIME" });
  if (streak && (streak.current > 0 || streak.label)) {
    tiles.push({ value: String(streak.current), label: "DAY STREAK" });
  }
  if (tripsFigure) tiles.push({ value: tripsFigure, label: "TRIPS" });

  const documents = profile.documents;
  const outstanding = documents.filter((d) => d.required && !d.complete).length;
  const unchecked = documents.filter((d) => d.complete && !d.verified).length;
  const blocked = profile.offer_eligibility.can_receive_offers === false;
  const meta = [profile.reference, profile.city].filter(Boolean).join(" · ");

  const refreshing =
    performanceQuery.refreshing || payoutQuery.refreshing || unreadQuery.refreshing;

  const reloadAll = () => {
    // The record itself lives in the session, not in a query, so a pull that
    // refreshed only the three queries would leave the vehicle and the
    // paperwork on this screen exactly as stale as they were.
    void reloadProfile();
    performanceQuery.reload();
    payoutQuery.reload();
    unreadQuery.reload();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.canvas }}>
      {/* --------------------------------------------- the blue bar, and the
          rider inside it. No back chip: this is a root tab. */}
      <AppBar title="Me">
        <Row gap={13} style={{ marginTop: 15, alignItems: "flex-start" }}>
          {profile.photo_url ? (
            <Image
              source={{ uri: profile.photo_url }}
              style={{
                width: 66,
                height: 66,
                borderRadius: 22,
                backgroundColor: t.brand.glass,
              }}
              contentFit="cover"
              transition={140}
              accessibilityLabel="Your photograph"
            />
          ) : (
            <View
              style={{
                width: 66,
                height: 66,
                borderRadius: 22,
                backgroundColor: t.brand.glass,
                borderWidth: 1,
                borderColor: t.brand.glassLine,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {/* Their initials, which are served for exactly this. A grey
                  silhouette says nothing. */}
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.displaySm,
                  letterSpacing: -0.4,
                  color: t.brand.onBrand,
                }}
              >
                {profile.initials}
              </Text>
            </View>
          )}

          <View style={{ flex: 1, gap: 4, paddingTop: 3 }}>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.headingXl,
                letterSpacing: -0.5,
                color: t.brand.onBrand,
              }}
            >
              {profile.name}
            </Text>
            {meta ? (
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: t.fontSize.small,
                  letterSpacing: 0.2,
                  color: t.brand.onBrandMuted,
                }}
              >
                {meta}
              </Text>
            ) : null}

            <Row gap={7} style={{ marginTop: 2, flexWrap: "wrap" }}>
              {/* The served label, pre-formatted. Never a raw rating. */}
              {ratingLabel ? (
                <Row
                  gap={4}
                  style={{
                    paddingVertical: 4,
                    paddingHorizontal: 9,
                    borderRadius: t.radius.chip,
                    backgroundColor: t.brand.glass,
                  }}
                >
                  <Ionicons name="star" size={11} color={t.stage.current} />
                  <Text
                    style={{
                      fontFamily: t.fontFamily.montserratExtraBold,
                      fontSize: t.fontSize.small,
                      color: t.brand.onBrand,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {ratingLabel}
                  </Text>
                </Row>
              ) : null}

              {profile.status_label ? (
                <View
                  style={{
                    paddingVertical: 4,
                    paddingHorizontal: 9,
                    borderRadius: t.radius.chip,
                    backgroundColor: t.brand.glass,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: t.fontFamily.montserratExtraBold,
                      fontSize: t.fontSize.xs,
                      letterSpacing: 0.4,
                      color: t.brand.onBrand,
                    }}
                  >
                    {profile.status_label.toUpperCase()}
                  </Text>
                </View>
              ) : null}
            </Row>
          </View>
        </Row>

        {/* Only the figures the server actually sent. */}
        <BarTiles tiles={tiles} />
      </AppBar>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 36, gap: 12 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={reloadAll} tintColor={t.brand.blue} />
        }
      >
        <Animated.View style={[{ gap: 12 }, enter]}>
          {blocked && profile.offer_eligibility.reason ? (
            <Panel style={{ backgroundColor: t.warnTint, borderColor: t.warn }}>
              <Row gap={11} style={{ alignItems: "flex-start" }}>
                <IconTile icon="alert-circle" tint={t.warn} />
                <View style={{ flex: 1, gap: 3 }}>
                  <PanelTitle>You cannot be offered jobs yet</PanelTitle>
                  {/* The backend's own sentence, not ours. */}
                  <Body style={{ color: t.warnDeep }}>{profile.offer_eligibility.reason}</Body>
                </View>
              </Row>
            </Panel>
          ) : null}

          {performanceQuery.error ? (
            <ErrorCard message={performanceQuery.error} onRetry={performanceQuery.reload} />
          ) : null}

          <Panel>
            <NavRow
              first
              icon="notifications"
              tint={t.brand.blue}
              label="Alerts"
              note={
                unread > 0
                  ? "Offers, payments and notices from the platform"
                  : "Everything the platform has told you"
              }
              badge={unread > 0 ? String(unread) : undefined}
              onPress={() => router.push("/alerts")}
            />
            <NavRow
              icon="speedometer"
              tint={t.category.express}
              label="Your score"
              note={rating?.meta || "Acceptance, on time, and what customers said"}
              onPress={() => router.push("/(rider)/performance")}
            />
            <NavRow
              icon="trophy"
              tint={t.stage.current}
              label="Bonuses"
              note={streak?.label || "The daily ladder and this week's top-up"}
              onPress={() => router.push("/bonuses")}
            />
          </Panel>

          {/* ------------------------------------------------------ vehicle */}
          <Panel>
            <PanelTitle>Your vehicle</PanelTitle>
            <Row gap={12}>
              <IconTile icon={vehicleIcon(profile.vehicle.vehicle_type)} tint={t.brand.blue} size={44} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserratExtraBold,
                    fontSize: t.fontSize.titleLg,
                    letterSpacing: -0.3,
                    color: t.ink,
                  }}
                >
                  {profile.vehicle.vehicle_type_label || profile.vehicle.vehicle_type}
                </Text>
                {profile.vehicle.summary_label ? (
                  <Body style={{ fontSize: t.fontSize.small }}>{profile.vehicle.summary_label}</Body>
                ) : null}
              </View>
            </Row>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/vehicle/edit")}
              style={({ pressed }) => ({
                minHeight: 46,
                borderRadius: t.radius.card,
                borderWidth: 1.5,
                borderColor: pressed ? t.brand.blue : t.border,
                backgroundColor: pressed ? t.category.deliveryTint : t.surface,
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "row",
                gap: 8,
              })}
            >
              <Ionicons name="create-outline" size={16} color={t.brand.blue} />
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.bodyLg,
                  color: t.brand.blue,
                }}
              >
                Change my vehicle
              </Text>
            </Pressable>
          </Panel>

          {/* ---------------------------------------------------- paperwork */}
          <Panel>
            <Row style={{ justifyContent: "space-between" }}>
              <PanelTitle>Paperwork</PanelTitle>
              {outstanding > 0 ? (
                <Pill label={`${outstanding} TO SEND`} tone="warn" />
              ) : unchecked > 0 ? (
                <Pill label={`${unchecked} CHECKING`} tone="info" />
              ) : documents.length ? (
                <Pill label="ALL ON FILE" tone="ok" />
              ) : null}
            </Row>

            {documents.length === 0 ? (
              <Body style={{ fontSize: t.fontSize.small }}>
                Nothing has been asked of you yet. When it is, it appears here.
              </Body>
            ) : (
              documents.map((doc, index) => {
                const chip = documentChip(doc);
                // Served copy, in the order the rider needs it: what is still
                // owed first, then an expiry, then the kind's own line.
                const note =
                  doc.side_note ||
                  (doc.expiring_soon && doc.expires_at ? `Expires ${doc.expires_at}` : "") ||
                  doc.detail ||
                  doc.hint;
                return (
                  <View key={doc.kind} style={{ gap: 11 }}>
                    {index === 0 ? null : <Divider />}
                    <Row gap={12}>
                      <IconTile icon={documentIcon(doc.kind)} tint={documentTint(t, doc)} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{
                            fontFamily: t.fontFamily.montserratExtraBold,
                            fontSize: t.fontSize.bodyLg,
                            color: t.ink,
                          }}
                        >
                          {doc.label}
                        </Text>
                        {note ? <Body style={{ fontSize: t.fontSize.small }}>{note}</Body> : null}
                      </View>
                      <Pill label={chip.label} tone={chip.tone} />
                    </Row>
                  </View>
                );
              })
            )}

            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/documents")}
              style={({ pressed }) => ({
                minHeight: 50,
                borderRadius: t.radius.sheet,
                backgroundColor: pressed ? t.brand.blueMid : t.brand.blue,
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "row",
                gap: 8,
              })}
            >
              <Ionicons name="cloud-upload-outline" size={17} color={t.brand.onBrand} />
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.bodyLg,
                  letterSpacing: 0.2,
                  color: t.brand.onBrand,
                }}
              >
                Manage documents
              </Text>
            </Pressable>
          </Panel>

          {/* -------------------------------------------------------- money */}
          <Panel>
            <Row style={{ justifyContent: "space-between" }}>
              <PanelTitle>Money</PanelTitle>
              {payout ? (
                <Pill
                  label={payout.is_payable ? "PAYABLE" : "BLOCKED"}
                  tone={payout.is_payable ? "ok" : "warn"}
                />
              ) : null}
            </Row>

            {payout?.accounts.length ? (
              payout.accounts.map((account) => (
                <Row key={account.id} gap={12}>
                  <IconTile
                    icon={account.account_type === "mobile_money" ? "phone-portrait" : "business"}
                    tint={t.category.payout}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        fontFamily: t.fontFamily.montserratExtraBold,
                        fontSize: t.fontSize.bodyLg,
                        color: t.ink,
                      }}
                    >
                      {account.account_type === "mobile_money"
                        ? `${account.mobile_network} ${account.mobile_number}`.trim()
                        : `${account.bank_name} ${account.account_number}`.trim()}
                    </Text>
                    {account.account_name ? (
                      <Body style={{ fontSize: t.fontSize.small }}>{account.account_name}</Body>
                    ) : null}
                  </View>
                  <Pill
                    label={account.is_verified ? "VERIFIED" : "UNCHECKED"}
                    tone={account.is_verified ? "ok" : "warn"}
                  />
                </Row>
              ))
            ) : (
              <Body style={{ fontSize: t.fontSize.small }}>
                No payout account yet. Add one before your first payout request.
              </Body>
            )}

            {payout && !payout.is_payable && payout.blocked_reason ? (
              <Body style={{ fontSize: t.fontSize.small, color: t.warnDeep }}>
                {payout.blocked_reason}
              </Body>
            ) : null}

            <NavRow
              first
              icon="card"
              tint={t.category.payout}
              label="Payout account"
              note="Where the platform sends your earnings"
              onPress={() => router.push("/payouts/account")}
            />
            <NavRow
              icon="cash"
              tint={t.category.payout}
              label="Request a payout"
              onPress={() => router.push("/payouts/request")}
            />
          </Panel>

          {/* ----------------------------------------------- dispatch scope */}
          <Panel>
            <Row style={{ justifyContent: "space-between" }}>
              <PanelTitle>Where your jobs come from</PanelTitle>
              <Pill label="SET BY SUPPORT" tone="idle" />
            </Row>
            <Row gap={12}>
              {/* Pool magenta against branch blue — the one place this colour is
                  allowed to mean anything, and here it means exactly that. */}
              <IconTile
                icon={profile.dispatch_scope === "platform" ? "globe" : "storefront"}
                tint={profile.dispatch_scope === "platform" ? t.brand.poolInk : t.brand.blue}
                size={44}
              />
              <View style={{ flex: 1, gap: 3 }}>
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserratExtraBold,
                    fontSize: t.fontSize.titleLg,
                    letterSpacing: -0.3,
                    color: t.ink,
                  }}
                >
                  {profile.dispatch_scope_label || profile.dispatch_scope}
                </Text>
                {/*
                  The **served** note is the description, and it is rendered
                  below. `SCOPE_COPY` is now only a fallback for a payload that
                  carries none: it asserts the three-way payment model in this
                  app's own words, directly above the backend's sentence saying
                  the same thing, and a wording that cannot be corrected
                  without a store release has no business being the primary.
                */}
                {!profile.dispatch_scope_note && SCOPE_COPY[profile.dispatch_scope] ? (
                  <Body style={{ fontSize: t.fontSize.small }}>
                    {SCOPE_COPY[profile.dispatch_scope]}
                  </Body>
                ) : null}
              </View>
            </Row>
            {/*
              Still a note and not a switch, and the chip above still says SET
              BY SUPPORT — but only about the **roster**. `Rider.pool` decides
              which platform percentage this rider's deliveries are charged at,
              so it is not theirs to flip.

              What *is* theirs is which of the two sources they are taking work
              from today, and that is two switches on the home sheet
              (`me/sources/`). The served note says so; it is not restated here,
              because a wording that cannot be corrected without a store release
              has no business being the primary.
            */}
            {profile.dispatch_scope_note ? (
              <Body style={{ fontSize: t.fontSize.small }}>{profile.dispatch_scope_note}</Body>
            ) : null}
          </Panel>

          {/* ------------------------------------------------------ account */}
          <Panel>
            <PanelTitle>Account</PanelTitle>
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
              {/* `status` is about the person; this is about their paperwork.
                  The two are never collapsed into one flag. */}
              <Pill label={blocked ? "NOT YET" : "YES"} tone={blocked ? "warn" : "ok"} />
            </Row>
          </Panel>

          <AppearanceSwitch />

          {/* The board draws Sign out as a danger-tinted row rather than a
              plain button: riders share phones, and this ends the session. */}
          <Pressable
            accessibilityRole="button"
            onPress={() => void signOut()}
            style={({ pressed }) => ({
              minHeight: 52,
              borderRadius: t.radius.cardXl,
              borderWidth: 1,
              borderColor: pressed ? t.bad : t.badBorder,
              backgroundColor: t.badTint,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 9,
            })}
          >
            <Ionicons name="log-out-outline" size={17} color={t.bad} />
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.bodyLg,
                color: t.bad,
              }}
            >
              Sign out
            </Text>
          </Pressable>
        </Animated.View>
      </ScrollView>
    </View>
  );
}
