/**
 * How far the rider will ride for a bag.
 *
 * This is **not** a preference the app invents a meaning for. `max_pickup_km`
 * on the rider is a hard filter in two places on the backend — `rank_candidates`
 * skips a rider whose own limit is shorter than the pickup distance, and
 * `claimable_for` applies the same filter to the open board and re-applies it
 * on the claim. A job further out than this setting is never offered and never
 * appears. That is why the map draws the ring: it is the edge of the rider's
 * own work, not decoration.
 *
 * The contract document listed this as "not built" for months. It is built,
 * and the document has been corrected.
 *
 * **Nothing here sends `null` any more.** `null` meant "follow the platform's
 * radius", and the link that sent it is gone: it made the most consequential
 * number on the home sheet ambiguous — a rider reading "6.0 km" could not tell
 * whose answer it was, and it moved under them whenever dispatch was retuned.
 * The signature still takes `number | null` because the endpoint still accepts
 * it.
 *
 * **Every bound here is served.** `min_km`, `max_km` and `step_km` come back
 * with the value, so the slider is not hardcoded to a range the backend would
 * reject. So does `platform_km` — the radius the dispatcher itself offers at —
 * which is the number a rider most needs beside their own: sitting on 3 km
 * while dispatch offers at 6 km halves their own work, and nothing in the app
 * has ever told them so.
 */
import { asCount, asDict, asFlag, asObjectList, asText } from "@/lib/riderShape";
import { request, type Fetchers, type Result } from "@/lib/request";

/**
 * Where this rider's work comes from — one of the two switches.
 *
 * **These used to be read-only lamps.** They reported `Rider.pool` under a note
 * saying support decided them, which conflated two different questions: `pool`
 * is *membership* (whose roster, and therefore which platform percentage the
 * rider's deliveries are charged at) and support still owns it, while
 * `accepts_pool_offers` / `accepts_branch_offers` are *availability* and the
 * rider owns those. "I am on the Osu roster" and "I want Osu's bags this
 * afternoon" are not the same statement.
 *
 * `can_toggle` is **served, never inferred**. A rider on the platform pool has
 * no counter, so the pharmacy row has nothing to switch on; the row is still
 * served, with `note` saying why, because a row that vanishes is a feature a
 * rider cannot ask about.
 */
export type RadiusSource = {
  code: string;
  label: string;
  on: boolean;
  /** False when this rider has nothing behind the switch — see `note`. */
  can_toggle: boolean;
  note: string;
};

/** The answer from `me/sources/`. `saved_note` is empty on a read. */
export type RiderOfferSources = {
  sources: RadiusSource[];
  locked_note: string;
  saved_note: string;
};

export type RiderRadius = {
  /** The rider's own radius in km. */
  km: number;
  /**
   * Whether this rider has answered yet. Before their first save the served
   * `km` is the platform's own figure; there is no longer any way to go back
   * to it (see the note in `RadiusControl.tsx`), so this is only ever false
   * once.
   */
  is_set: boolean;
  min_km: number;
  max_km: number;
  step_km: number;
  /** The dispatcher's own offer radius, for the second ring. */
  platform_km: number;
  platform_label: string;
  /** NARROW · BALANCED · WIDE · VERY WIDE, decided by the backend. */
  tone: string;
  tone_note: string;
  sources: RadiusSource[];
  locked_note: string;
  /**
   * The sentence under the slider. Served, and rendered verbatim: it is the
   * one that says a request from further out is never sent rather than
   * declined on the rider's behalf.
   */
  note: string;
  /** Only on a save. Empty on a read. */
  saved_note: string;
};

export function normalizeRadius(raw: unknown): RiderRadius {
  const o = asDict(raw);
  return {
    km: asCount(o.km, 0),
    is_set: asFlag(o.is_set),
    // Defaults match the serializer's own bounds, so a thin payload still
    // yields a slider that cannot send a value the backend will reject.
    min_km: asCount(o.min_km, 1),
    max_km: asCount(o.max_km, 20),
    step_km: asCount(o.step_km, 0.5),
    platform_km: asCount(o.platform_km, 0),
    platform_label: asText(o.platform_label),
    tone: asText(o.tone),
    tone_note: asText(o.tone_note),
    sources: asObjectList<RadiusSource>(o.sources, (item) => {
      const s = asDict(item);
      return {
        code: asText(s.code),
        label: asText(s.label),
        on: asFlag(s.on),
        // Defaults to **false**: a payload that does not say whether a switch
        // can move must not draw one that can. A dead switch a rider can press
        // is worse than a row that explains itself.
        can_toggle: asFlag(s.can_toggle),
        note: asText(s.note),
      };
    }),
    locked_note: asText(o.locked_note),
    note: asText(o.note),
    saved_note: asText(o.saved_note),
  };
}

export function fetchRadius(f: Fetchers): Promise<Result<RiderRadius>> {
  return request<RiderRadius>(
    () => f.get("/v1/rider/me/radius/"),
    "Could not read how far you ride.",
    normalizeRadius,
  );
}

/**
 * Save it. `null` means "follow the platform".
 *
 * **Omitting the key and sending `null` are different things** on this
 * endpoint: an absent key is rejected with "Send the distance, or null to
 * follow the platform." So the argument is explicit rather than optional.
 */
export function setRadius(f: Fetchers, km: number | null): Promise<Result<RiderRadius>> {
  return request<RiderRadius>(
    () => f.patch("/v1/rider/me/radius/", { max_pickup_km: km }),
    "Could not save how far you ride.",
    normalizeRadius,
  );
}

export function normalizeOfferSources(raw: unknown): RiderOfferSources {
  const o = asDict(raw);
  return {
    sources: asObjectList<RadiusSource>(o.sources, (item) => {
      const s = asDict(item);
      return {
        code: asText(s.code),
        label: asText(s.label),
        on: asFlag(s.on),
        can_toggle: asFlag(s.can_toggle),
        note: asText(s.note),
      };
    }),
    locked_note: asText(o.locked_note),
    saved_note: asText(o.saved_note),
  };
}

/**
 * Flip one of the two source switches.
 *
 * **One key, not both.** The rider tapped one row, so one row is sent; the
 * backend fills the other from what it already holds. Restating both would
 * make every tap a write of a value the app read some seconds ago, which is
 * how a stale screen quietly undoes the other switch.
 *
 * Both off is **refused by the backend**, with its own sentence — a rider with
 * no source is online, eligible and will never ring, which from the saddle is
 * indistinguishable from a phone that has stopped working. That refusal is
 * served copy and is rendered verbatim; this app does not pre-empt it with a
 * disabled switch, because the rule belongs to the dispatcher.
 */
export function setOfferSources(
  f: Fetchers,
  patch: { accepts_pool_offers: boolean } | { accepts_branch_offers: boolean },
): Promise<Result<RiderOfferSources>> {
  return request<RiderOfferSources>(
    () => f.patch("/v1/rider/me/sources/", patch),
    "Could not save where your work comes from.",
    normalizeOfferSources,
  );
}
