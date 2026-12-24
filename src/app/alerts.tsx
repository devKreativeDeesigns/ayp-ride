/**
 * Alerts.
 *
 * The AYP RIDE app has never had a notifications screen, and `/v1/notifications/`
 * has been collecting rider rows the whole time — every offer the dispatcher
 * rang, every payment released, every conduct report. This is the screen that
 * finally reads them.
 *
 * ### The rule this screen exists to keep
 *
 * **Never filter the list to the kinds the app knows.** Several rider kinds are
 * missing from the backend's own choices list and more will be added by
 * whoever next writes a notification. A row whose `notification_type` this app
 * has not heard of is drawn with the default icon and the default tone — it is
 * never dropped. The app must not be the thing that decides a rider does not
 * get told. Board 20's help topics follow the same rule for the same reason.
 *
 * ### Two more
 *
 * - **The unread count comes back with the row.** `markNotificationRead`
 *   answers `{ notification, unread_count }`, so the badge is corrected from
 *   the server's own number — the app never decrements a count it does not
 *   own. The served notification replaces the row in the cache, so there is no
 *   second request and no local copy of a read flag to drift.
 * - **The clock is read in an interval, never during render.** `Date.now()` in
 *   a render body makes the output depend on when React happens to re-render,
 *   which the React Compiler rejects. Until the first tick lands, a row shows
 *   the time it was sent rather than a relative age — an honest absolute
 *   instead of a guessed "just now".
 */
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useReduceMotion } from "@/components/useReduceMotion";
import { AppBarScreen, type AppBarTile } from "@/components/AppBar";
import { Body, EmptyState, ErrorCard, Loading, Row } from "@/components/kit";
import { SectionHeader } from "@/components/decision";
import { useTheme, type Theme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery, useInvalidate } from "@/lib/useApi";
import {
  archiveNotification,
  fetchNotifications,
  unreadFromPage,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationPage,
  type RiderNotification,
} from "@/lib/riderNotificationsApi";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/* ------------------------------------------------------------------- kind */

/**
 * Icon and tint per kind, **with a default branch**. The kinds known today are
 * `delivery_offer`, `delivery_payment`, `delivery_update`,
 * `delivery_conduct_report` and `rider_ops`; anything else is still an alert.
 *
 * **`fill` is a theme pair, not the ink with an alpha stapled on.** The icon
 * tile used to be `` `${face.tint}1A` `` — string concatenation that produces
 * a nonsense colour the moment a token is an `rgba()` value rather than a six
 * digit hex, and that lands wherever 10% of the ink happens to land rather
 * than on the tint the design actually drew beside it. Every one of these
 * already has its partner in the theme.
 */
function kindFace(t: Theme, kind: string): { icon: IconName; tint: string; fill: string } {
  switch (kind) {
    case "delivery_offer":
      return { icon: "bicycle", tint: t.brand.blue, fill: t.category.deliveryTint };
    case "delivery_payment":
      return { icon: "cash", tint: t.category.payout, fill: t.category.payoutTint };
    case "delivery_update":
      return { icon: "navigate", tint: t.category.express, fill: t.category.expressTint };
    case "delivery_conduct_report":
      return { icon: "alert-circle", tint: t.bad, fill: t.badTint };
    case "rider_ops":
      return { icon: "megaphone", tint: t.reasonInk.slate, fill: t.surfaceSunken };
    default:
      return { icon: "notifications", tint: t.brand.blue, fill: t.category.deliveryTint };
  }
}

/* ------------------------------------------------------------------- time */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `Intl` is not relied on here: a fixed month list formats the same everywhere. */
function dayLabel(at: number): string {
  const d = new Date(at);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function clockLabel(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** How long ago, from a clock the caller read outside of render. */
function ageLabel(at: number, now: number | null): string {
  if (now === null) return clockLabel(at);
  const seconds = Math.round((now - at) / 1000);
  if (seconds < 45) return "just now";
  if (seconds < 90) return "1 min ago";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return dayLabel(at);
}

/* ---------------------------------------------------------------- routing */

function textValue(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

type Target =
  | { kind: "offer"; id: string }
  | { kind: "ride"; id: string }
  | null;

/**
 * Where a row goes, **from its own `data`** — never guessed from the kind. A
 * payment notice carries no id and therefore goes nowhere, which is the honest
 * outcome: a row that navigated to an empty screen would be worse than a row
 * that only tells you something.
 */
function targetOf(note: RiderNotification): Target {
  const data = note.data;
  const offerId = textValue(data.offer_id) || textValue(data.offerId);
  if (offerId) return { kind: "offer", id: offerId };
  const jobId =
    textValue(data.job_id) || textValue(data.jobId) || textValue(data.delivery_job_id);
  if (jobId) return { kind: "ride", id: jobId };
  return null;
}

/* ------------------------------------------------------------------- rows */

/** See the note on the same hook in `(rider)/profile.tsx`. */
function useEnter() {
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 220,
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

function AlertRow({
  note,
  now,
  busy,
  onOpen,
  onDismiss,
}: {
  note: RiderNotification;
  now: number | null;
  busy: boolean;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const t = useTheme();
  const face = kindFace(t, note.notification_type);
  const unread = !note.is_read;
  const at = note.sent_at ? Date.parse(note.sent_at) : NaN;
  const hasTime = Number.isFinite(at);
  const target = targetOf(note);

  /*
    The unread treatment fades out when the row is actually marked read — one
    state change, one animation, and the only thing on this screen that moves
    without the rider scrolling. Colour cannot be driven natively.

    It honours Reduce Motion like everything else that moves in this app —
    `useReduceMotion()` is the one listener for the setting, shared with the
    map and the sheet. Note that it **snaps to the finished value** rather than
    skipping the update: a row whose animation does not run must still end up
    read, or the treatment stays on a row the rider has already opened.
  */
  const reduceMotion = useReduceMotion();
  const [tint] = useState(() => new Animated.Value(unread ? 1 : 0));
  useEffect(() => {
    const to = unread ? 1 : 0;
    if (reduceMotion) {
      tint.setValue(to);
      return;
    }
    Animated.timing(tint, {
      toValue: to,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [unread, tint, reduceMotion]);

  return (
    <Animated.View
      style={{
        borderRadius: t.radius.cardXl,
        borderWidth: 1,
        borderColor: t.borderSoft,
        // The 3px brand edge is always there and only its colour changes, so a
        // row does not jump sideways the moment it is read.
        borderLeftWidth: 3,
        borderLeftColor: tint.interpolate({
          inputRange: [0, 1],
          outputRange: [t.borderSoft, t.brand.blue],
        }),
        backgroundColor: tint.interpolate({
          inputRange: [0, 1],
          outputRange: [t.surface, t.category.deliveryTint],
        }),
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={note.title || "Alert"}
        accessibilityState={{ busy }}
        onPress={onOpen}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 12,
          padding: 13,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: t.radius.tile,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: face.fill,
          }}
        >
          <Ionicons name={face.icon} size={18} color={face.tint} />
        </View>

        <View style={{ flex: 1, gap: 3 }}>
          <Row gap={8} style={{ alignItems: "flex-start" }}>
            <Text
              style={{
                flex: 1,
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.bodyLg,
                lineHeight: 18,
                color: t.ink,
              }}
            >
              {note.title || "Alert"}
            </Text>
            {hasTime ? (
              <Text
                style={{
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: t.fontSize.caption,
                  color: t.faint,
                  paddingTop: 2,
                }}
              >
                {ageLabel(at, now)}
              </Text>
            ) : null}
          </Row>

          {note.body ? (
            <Body style={{ fontSize: t.fontSize.small, lineHeight: 17 }}>{note.body}</Body>
          ) : null}

          {target ? (
            <Row gap={5} style={{ marginTop: 2 }}>
              <Ionicons name="arrow-forward-circle" size={13} color={t.brand.blue} />
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratSemiBold,
                  fontSize: t.fontSize.small,
                  color: t.brand.blue,
                }}
              >
                {target.kind === "offer" ? "Open the offer" : "Open the delivery"}
              </Text>
            </Row>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${note.title || "this alert"}`}
          onPress={onDismiss}
          disabled={busy}
          hitSlop={10}
          style={({ pressed }) => ({
            width: 30,
            height: 30,
            borderRadius: 15,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed ? t.surfaceSunken : "transparent",
            opacity: busy ? 0.4 : 1,
          })}
        >
          <Ionicons name="close" size={15} color={t.faint} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

/* ----------------------------------------------------------------- screen */

export default function AlertsScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api } = useRiderAuth();
  const client = useQueryClient();
  const invalidate = useInvalidate();
  const enter = useEnter();

  const listQuery = useApiQuery(qk.notifications, (f) => fetchNotifications(f));
  const unreadQuery = useApiQuery(qk.unreadCount, fetchUnreadCount);

  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState("");

  /*
    The clock, on a timer. The first tick is scheduled rather than called in
    the effect body: setting state synchronously in an effect is what the
    compiler's `set-state-in-effect` rule rejects, and a callback is not that.
  */
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  const page = listQuery.data;
  const rows = page?.results ?? [];
  /*
    The list wins over `unread-count/`.

    That endpoint does not exclude archived rows while the list does, so an
    archived-but-unread alert inflates the bell by one for ever: it is in no
    list this screen can draw, so there is nothing the rider can read to clear
    it. Counting the page gives the figure they can actually act on, and this
    screen is the one place that holds the page — which is why it also writes
    the corrected number back over the cached count, healing the bell on every
    other screen the moment the rider opens this one.
  */
  const counted = listQuery.data ? unreadFromPage(listQuery.data) : null;
  const unread = counted ?? unreadQuery.data ?? 0;

  const open = async (note: RiderNotification) => {
    const target = targetOf(note);
    setActionError("");

    if (!note.is_read) {
      setBusyId(note.id);
      const result = await markNotificationRead(api, note.id);
      setBusyId("");
      if (result.ok === false) {
        setActionError(result.message);
      } else {
        // The server's own count and the server's own row. No arithmetic here.
        client.setQueryData<number>(qk.unreadCount, result.data.unread_count);
        client.setQueryData<NotificationPage>(qk.notifications, (previous) =>
          previous
            ? {
                ...previous,
                results: previous.results.map((row) =>
                  row.id === note.id ? result.data.notification : row,
                ),
              }
            : previous,
        );
      }
    }

    if (target?.kind === "offer") router.push({ pathname: "/offers/[id]", params: { id: target.id } });
    if (target?.kind === "ride") router.push({ pathname: "/ride/[id]", params: { id: target.id } });
  };

  const dismiss = async (note: RiderNotification) => {
    setActionError("");
    setBusyId(note.id);
    const result = await archiveNotification(api, note.id);
    setBusyId("");
    if (result.ok === false) {
      setActionError(result.message);
      return;
    }
    // Archiving marks the row read as well, so both counts move: the list is
    // re-read rather than edited, and the badge with it.
    invalidate(qk.notifications);
    invalidate(qk.unreadCount);
  };

  const markAll = async () => {
    setActionError("");
    const result = await markAllNotificationsRead(api);
    if (result.ok === false) {
      setActionError(result.message);
      return;
    }
    invalidate(qk.notifications);
    invalidate(qk.unreadCount);
  };

  /** Only the figures the server actually sent. */
  const tiles: AppBarTile[] = [];
  if (unreadQuery.data !== null) tiles.push({ value: String(unread), label: "UNREAD" });
  if (page) tiles.push({ value: String(page.count), label: "ALL" });

  /*
    Grouped by the day they were sent, in the order the server sent them. The
    heading needs to know what today is, so until the first tick it is the
    date itself rather than a wrong "TODAY".
  */
  const groups: { key: string; at: number; rows: RiderNotification[] }[] = [];
  rows.forEach((note) => {
    const at = note.sent_at ? Date.parse(note.sent_at) : NaN;
    const key = Number.isFinite(at) ? dayKey(at) : "undated";
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.rows.push(note);
    else groups.push({ key, at, rows: [note] });
  });

  const headingFor = (group: { key: string; at: number }) => {
    if (group.key === "undated") return "Earlier";
    if (now === null) return dayLabel(group.at);
    if (dayKey(now) === group.key) return "Today";
    if (dayKey(now - 86_400_000) === group.key) return "Yesterday";
    return dayLabel(group.at);
  };

  return (
    <AppBarScreen
      title="Alerts"
      subtitle="Offers, payments and notices the platform has sent you. Tap one to mark it read."
      onBack={() => router.back()}
      action={unread > 0 ? { label: "Mark all read", onPress: () => void markAll() } : undefined}
      tiles={tiles}
      refreshing={listQuery.refreshing || unreadQuery.refreshing}
      onRefresh={() => {
        listQuery.reload();
        unreadQuery.reload();
      }}
    >
      {actionError ? <ErrorCard message={actionError} /> : null}
      {listQuery.error ? <ErrorCard message={listQuery.error} onRetry={listQuery.reload} /> : null}

      {listQuery.loading ? (
        <Loading label="Loading your alerts" />
      ) : rows.length === 0 ? (
        <EmptyState
          title="Nothing to read"
          note="Offers, payments and notices from the platform land here. When one arrives, it will be at the top of this list."
        />
      ) : (
        <Animated.View style={[{ gap: 12 }, enter]}>
          {groups.map((group) => (
            <View key={group.key} style={{ gap: 9 }}>
              <SectionHeader title={headingFor(group)} />
              {group.rows.map((note) => (
                <AlertRow
                  key={note.id}
                  note={note}
                  now={now}
                  busy={busyId === note.id}
                  onOpen={() => void open(note)}
                  onDismiss={() => void dismiss(note)}
                />
              ))}
            </View>
          ))}

          {/* The list is one page deep. Saying so beats a rider scrolling to
              the bottom and wondering where last month went. */}
          {page?.next ? (
            <Body style={{ fontSize: t.fontSize.small, textAlign: "center" }}>
              Showing your most recent alerts.
            </Body>
          ) : null}
        </Animated.View>
      )}
    </AppBarScreen>
  );
}
