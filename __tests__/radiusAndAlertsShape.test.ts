/**
 * The two newest normalizers, against **real server payloads**.
 *
 * Same reasoning as `riderContract.test.ts`: a normalizer that plucks a field
 * by a name the API never sends fails silently — `undefined` falls through to
 * a default, nothing throws, nothing type-errors, and the rider is shown a
 * confident wrong number. These two are worth guarding more than most:
 *
 * - the radius is a **hard dispatch filter**, so a slider reading the wrong
 *   field would show a rider a reach they do not have, and a save writing the
 *   wrong key would quietly change nothing;
 * - the alert list is the first thing in this app to read the shared
 *   `/v1/notifications/` endpoints, whose row shape is owned by another app
 *   entirely and was never written with a rider in mind.
 *
 * The fixtures are copied from the Django side — `RiderPickupRadiusSerializer`
 * and `presenters.RADIUS_BANDS` for the first, `NotificationSerializer` for the
 * second — not from the TypeScript types.
 */
import { normalizeOfferSources, normalizeRadius } from "@/lib/riderRadiusApi";
import { normalizeNotification } from "@/lib/riderNotificationsApi";

// --- GET /v1/rider/me/radius/ ---------------------------------------------

const RADIUS = {
  km: 7.5,
  is_set: true,
  min_km: 1,
  max_km: 20,
  step_km: 0.5,
  platform_km: 6.0,
  platform_label: "The platform offers at 6 km",
  tone: "BALANCED",
  tone_note: "Most counters near you reach you at this distance.",
  // Copied from `presenters.rider_offer_sources`. The second row's code is
  // **`pharmacy`**, not `branch` — this fixture carried `branch` for a while,
  // which is exactly the drift its own header warns about.
  sources: [
    {
      code: "platform",
      label: "Platform pool",
      on: true,
      can_toggle: true,
      note: "AskyourpharmGH's own deliveries, and any pharmacy in your region.",
    },
    {
      code: "pharmacy",
      label: "Your pharmacy",
      on: false,
      can_toggle: false,
      note:
        "You are not on a pharmacy's roster, so there is no counter sending you bags. Support adds you to one.",
    },
  ],
  locked_note:
    "Support decides which roster you are on. What you take, and how far you ride for it, is yours.",
  note:
    "A request from further out than this is never sent to you. It is not declined on your behalf — you simply never see it.",
};

describe("normalizeRadius", () => {
  it("reads every field the serializer sends", () => {
    const r = normalizeRadius(RADIUS);
    expect(r.km).toBe(7.5);
    expect(r.is_set).toBe(true);
    expect(r.min_km).toBe(1);
    expect(r.max_km).toBe(20);
    expect(r.step_km).toBe(0.5);
    expect(r.platform_km).toBe(6);
    expect(r.platform_label).toBe("The platform offers at 6 km");
    expect(r.tone).toBe("BALANCED");
    expect(r.tone_note).toBe(RADIUS.tone_note);
    expect(r.note).toBe(RADIUS.note);
    expect(r.sources).toHaveLength(2);
    expect(r.sources[1]).toEqual(RADIUS.sources[1]);
  });

  it("defaults can_toggle to false, so an unsayable switch is never drawn live", () => {
    // A payload that does not say whether a switch can move must not produce
    // one the rider can press. The row explains itself instead.
    const r = normalizeRadius({
      ...RADIUS,
      sources: [{ code: "platform", label: "Platform pool", on: true, note: "" }],
    });
    expect(r.sources[0].can_toggle).toBe(false);
  });

  it("carries a decimal string through, because DRF serializes Decimal as a string", () => {
    // `max_pickup_km` is a DecimalField. DRF's default renders it "7.5", not
    // 7.5, and a slider that reads NaN here would snap to its minimum.
    expect(normalizeRadius({ ...RADIUS, km: "7.5" }).km).toBe(7.5);
  });

  it("falls back to the serializer's own bounds, never to invented ones", () => {
    // A thin payload must still yield a slider that cannot send a value the
    // backend would reject with a 400.
    const r = normalizeRadius({});
    expect(r.min_km).toBe(1);
    expect(r.max_km).toBe(20);
    expect(r.step_km).toBe(0.5);
  });

  it("survives a payload with nothing in it at all", () => {
    for (const thin of [null, undefined, "", 0, []]) {
      const r = normalizeRadius(thin);
      expect(r.sources).toEqual([]);
      expect(r.note).toBe("");
      expect(r.saved_note).toBe("");
    }
  });

  it("keeps a non-object in the sources list from reaching the screen as one", () => {
    // `asObjectList` normalizes the elements too. A plain cast would hand the
    // screen a string and the next `.label` read would be undefined.
    const r = normalizeRadius({ ...RADIUS, sources: ["platform", null, 7] });
    expect(r.sources).toHaveLength(3);
    r.sources.forEach((s) => expect(typeof s.label).toBe("string"));
  });

  it("reads saved_note, which only a PATCH sends", () => {
    expect(normalizeRadius({ ...RADIUS, saved_note: "Saved. You now ride up to 7.5 km." }).saved_note)
      .toBe("Saved. You now ride up to 7.5 km.");
    expect(normalizeRadius(RADIUS).saved_note).toBe("");
  });
});

// --- PATCH /v1/rider/me/sources/ ------------------------------------------

describe("normalizeOfferSources", () => {
  it("reads the PATCH answer, saved_note included", () => {
    const r = normalizeOfferSources({
      sources: RADIUS.sources,
      locked_note: RADIUS.locked_note,
      saved_note: "Taking work from Platform pool.",
    });
    expect(r.sources).toHaveLength(2);
    expect(r.sources[0].on).toBe(true);
    expect(r.sources[0].can_toggle).toBe(true);
    expect(r.sources[1].can_toggle).toBe(false);
    expect(r.saved_note).toBe("Taking work from Platform pool.");
    expect(r.locked_note).toBe(RADIUS.locked_note);
  });

  it("renders the screen's own empty state on a thin payload, inventing no switch", () => {
    for (const thin of [null, undefined, {}, "", []]) {
      const r = normalizeOfferSources(thin);
      expect(r.sources).toEqual([]);
      expect(r.saved_note).toBe("");
      expect(r.locked_note).toBe("");
    }
  });
});

// --- GET /v1/notifications/ -----------------------------------------------

const NOTIFICATION = {
  // An integer primary key on this model, not a UUID.
  id: 48213,
  title: "A pool job went to the board",
  body: "Cantonments Chemist · GH₵ 11.20 net · nobody answered it.",
  notification_type: "delivery_offer",
  data: { type: "delivery_offer", offer_id: "e1f2", job_id: "a9c0", job_reference: "DLV-2026-000124" },
  is_read: false,
  is_archived: false,
  sent_at: "2026-12-23T09:12:04Z",
  updated_at: "2026-12-23T09:12:04Z",
};

describe("normalizeNotification", () => {
  it("reads every field the serializer sends", () => {
    const n = normalizeNotification(NOTIFICATION);
    expect(n.id).toBe("48213");
    expect(n.title).toBe(NOTIFICATION.title);
    expect(n.body).toBe(NOTIFICATION.body);
    expect(n.notification_type).toBe("delivery_offer");
    expect(n.is_read).toBe(false);
    expect(n.sent_at).toBe("2026-12-23T09:12:04Z");
  });

  it("keeps the integer id as a string, so it can be put in a URL unchanged", () => {
    expect(typeof normalizeNotification(NOTIFICATION).id).toBe("string");
  });

  it("keeps the attached data, which is how a row knows where it routes", () => {
    const n = normalizeNotification(NOTIFICATION);
    expect(n.data.offer_id).toBe("e1f2");
    expect(n.data.job_reference).toBe("DLV-2026-000124");
  });

  it("passes an unknown kind through rather than flattening it", () => {
    // Several rider kinds are missing from the backend's own TYPE_CHOICES and
    // more will be added. The screen renders an unheard-of kind with a default
    // icon; it must never be the thing that decides a rider is not told.
    const n = normalizeNotification({ ...NOTIFICATION, notification_type: "rider_something_new" });
    expect(n.notification_type).toBe("rider_something_new");
  });

  it("survives a row with a missing data object and a missing timestamp", () => {
    const n = normalizeNotification({ id: 7, title: "t", body: "b", notification_type: "rider_ops" });
    expect(n.data).toEqual({});
    expect(n.sent_at).toBeNull();
    expect(n.is_read).toBe(false);
  });

  it("survives nothing at all", () => {
    for (const thin of [null, undefined, "", 0, []]) {
      const n = normalizeNotification(thin);
      expect(n.title).toBe("");
      expect(n.data).toEqual({});
    }
  });
});
