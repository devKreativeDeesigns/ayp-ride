/**
 * The rider's alerts, and the push token that makes them arrive.
 *
 * These endpoints are **not new**. `/v1/notifications/` has existed on the
 * platform throughout, it is scoped to `request.user` with no role check, and
 * `ensure_rider_user()` gives every rider a real user — so rider rows have
 * been written into it all along: every offer the dispatcher rang, every
 * payment released, every conduct report. Nothing in this app has ever read
 * them. That is the gap this module closes.
 *
 * Two things to know before changing it.
 *
 * **Do not filter on a known set of `notification_type` values.** Several
 * rider kinds are not in the model's own choices list, and more will be added
 * by whoever next writes a notification on the backend. A row whose kind this
 * app has not heard of is rendered with a default icon, never dropped — the
 * same rule board 20's help topics follow, and for the same reason: the app
 * must not be the thing that decides a rider does not get told.
 *
 * **`unread-count/` over-counts, and the badge must be able to reach zero.**
 * That endpoint does not exclude archived rows; the list does. An
 * archived-but-unread row therefore adds to the badge while appearing in no
 * list this app can draw, so the rider sees a number they cannot clear by
 * reading anything — and `{pk}/read/`'s own `unread_count` *does* exclude
 * archived rows, so the two disagree within one session.
 *
 * Two consequences, both load-bearing:
 * - **Prefer any count that came back beside a row.** `markNotificationRead`
 *   and `markAllNotificationsRead` both answer with the corrected figure.
 * - **When the list is in hand, count it.** `unreadFromPage()` below is the
 *   figure the rider can actually act on, and the alerts screen writes it over
 *   the endpoint's. It can undercount a rider with more unarchived alerts than
 *   one page holds; that is the better error of the two, because a badge that
 *   reads low still clears, and one that reads high never does.
 */
import { asCount, asDict, asFlag, asNullableText, asObjectList, asText } from "@/lib/riderShape";
import { request, query, type Fetchers, type Result } from "@/lib/request";

export type RiderNotification = {
  /** An integer primary key on this model, not a UUID. Kept as a string. */
  id: string;
  title: string;
  body: string;
  /** Free-form. Render an unknown one; never drop it. */
  notification_type: string;
  /** The payload the sender attached — an offer id, a job reference. */
  data: Record<string, unknown>;
  is_read: boolean;
  is_archived: boolean;
  sent_at: string | null;
  updated_at: string | null;
};

export type NotificationPage = {
  count: number;
  next: string | null;
  previous: string | null;
  results: RiderNotification[];
};

export function normalizeNotification(raw: unknown): RiderNotification {
  const o = asDict(raw);
  return {
    id: asText(o.id),
    title: asText(o.title),
    body: asText(o.body),
    notification_type: asText(o.notification_type),
    data: asDict(o.data),
    is_read: asFlag(o.is_read),
    is_archived: asFlag(o.is_archived),
    sent_at: asNullableText(o.sent_at),
    updated_at: asNullableText(o.updated_at),
  };
}

function normalizePage(raw: unknown): NotificationPage {
  const o = asDict(raw);
  return {
    count: asCount(o.count),
    next: asNullableText(o.next),
    previous: asNullableText(o.previous),
    results: asObjectList<RiderNotification>(o.results, normalizeNotification),
  };
}

export function fetchNotifications(
  f: Fetchers,
  options: { page?: number; pageSize?: number } = {},
): Promise<Result<NotificationPage>> {
  const path = `/v1/notifications/${query({
    page: options.page,
    // The endpoint caps this at 100.
    page_size: options.pageSize ?? 30,
  })}`;
  return request<NotificationPage>(
    () => f.get(path),
    "Could not load your alerts.",
    normalizePage,
  );
}

/**
 * Unread rows on a page of the list — the badge the rider can actually clear.
 *
 * Counted from `results`, not from `count`: `count` is every unarchived row,
 * read or not. See the note at the top of this file for why this exists at
 * all rather than the server's own count being trusted.
 */
export function unreadFromPage(page: NotificationPage): number {
  return page.results.reduce((n, row) => (row.is_read ? n : n + 1), 0);
}

/**
 * The bell's badge, for a screen that has no list to count.
 *
 * Over-counts by any archived-and-unread row — see the file header. A screen
 * holding the list should use `unreadFromPage()` instead.
 */
export function fetchUnreadCount(f: Fetchers): Promise<Result<number>> {
  return request<number>(
    () => f.get("/v1/notifications/unread-count/"),
    "Could not count your alerts.",
    (data) => asCount(asDict(data).count),
  );
}

/**
 * Mark one read.
 *
 * The response carries the new unread count beside the row, so the badge is
 * corrected without a second request — and without the app doing arithmetic on
 * a number the server owns.
 */
export function markNotificationRead(
  f: Fetchers,
  id: string,
): Promise<Result<{ notification: RiderNotification; unread_count: number }>> {
  return request(
    () => f.patch(`/v1/notifications/${encodeURIComponent(id)}/read/`, {}),
    "Could not mark that alert as read.",
    (data) => {
      const o = asDict(data);
      return {
        notification: normalizeNotification(o),
        unread_count: asCount(o.unread_count),
      };
    },
  );
}

export function markAllNotificationsRead(f: Fetchers): Promise<Result<number>> {
  return request<number>(
    () => f.post("/v1/notifications/read-all/", {}),
    "Could not mark your alerts as read.",
    (data) => asCount(asDict(data).updated),
  );
}

export function archiveNotification(f: Fetchers, id: string): Promise<Result<RiderNotification>> {
  return request<RiderNotification>(
    () => f.post(`/v1/notifications/${encodeURIComponent(id)}/archive/`, {}),
    "Could not dismiss that alert.",
    normalizeNotification,
  );
}

/**
 * Register the device for push.
 *
 * Note for whoever wires `expo-notifications` to this: the backend's push
 * policy decides who gets a push by **role**, and the rider role has to be in
 * that policy or a registered token is still never sent to. Registering here
 * is necessary and not sufficient.
 */
export function registerPushToken(
  f: Fetchers,
  token: string,
  platform: "ios" | "android" | "web",
): Promise<Result<{ id: string; token: string; platform: string; is_active: boolean }>> {
  return request(
    () => f.post("/v1/notifications/devices/register/", { token, platform }),
    "Could not register this phone for alerts.",
    (data) => {
      const o = asDict(data);
      return {
        id: asText(o.id),
        token: asText(o.token),
        platform: asText(o.platform),
        is_active: asFlag(o.is_active, true),
      };
    },
  );
}

export function unregisterPushToken(f: Fetchers, token: string): Promise<Result<null>> {
  return request<null>(
    () => f.post("/v1/notifications/devices/unregister/", { token }),
    "Could not unregister this phone.",
    () => null,
  );
}
