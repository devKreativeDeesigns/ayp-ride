/**
 * The rider's own record: identity, vehicle, documents, dispatch scope and
 * whether they may currently be offered work.
 *
 * Contract: `docs/rider-app-and-delivery-management.md` §4, §5, §6, §9.
 */
import { asCount, asDict, asFlag, asList, asNullableText,
  asObjectList, asText, type Dict } from "@/lib/riderShape";
import { request, query, type Fetchers, type Result } from "@/lib/request";
// Aliased: `File` is also a DOM global in the TypeScript lib, and the one
// that can be put in a `FormData` here is this one.
import { File as FsFile } from "expo-file-system";

// --- documents (§4) --------------------------------------------------------

/** The server's own kinds, verbatim — `licence`, not `drivers_licence`. */
export type DocumentKind =
  | "ghana_card"
  | "licence"
  | "insurance"
  | "vehicle_photo"
  | "roadworthy"
  | "profile_photo";

/**
 * One row per document **kind this rider's vehicle needs**, uploaded or not —
 * never one row per uploaded file. A list of what exists cannot show what is
 * missing, and "what is missing" is the only question an applicant has.
 */
export type RiderDocument = {
  kind: DocumentKind;
  label: string;
  hint: string;
  required: boolean;
  detail: string;
  reference_number: string;
  reference_label: string;
  /** Whether this kind wants the number printed on the card. */
  wants_reference: boolean;
  /** Support has checked it. Re-uploading clears this. */
  verified: boolean;
  has_file: boolean;
  filename: string;
  /** Short-lived signed URL. Never cache it — it is an identity document. */
  file_url: string | null;
  uploaded_at: string | null;
  expires_at: string | null;
  expiring_soon: boolean;

  // --- the two sides -------------------------------------------------------
  //
  // A Ghana Card and a licence are one row with two pictures. `has_file` is
  // the front alone, so **`complete` is the flag to gate on** — a card with
  // only its front is half a document, and treating it as done is how a rider
  // sits at "waiting on approval" believing they sent everything.
  /** Both sides wanted. */
  two_sided: boolean;
  front_label: string;
  back_label: string;
  front_hint: string;
  back_hint: string;
  has_back: boolean;
  file_back_url: string | null;
  /** Every side wanted is on file. */
  complete: boolean;
  /** `"front"`, `"back"` or `""` — the next picture this row is waiting for. */
  missing_side: string;
  /** Served sentence for the side still owed, or `""`. Render it. */
  side_note: string;
};

export function normalizeDocument(raw: unknown): RiderDocument {
  const o = asDict(raw);
  return {
    kind: asText(o.kind) as DocumentKind,
    label: asText(o.label),
    hint: asText(o.hint),
    required: asFlag(o.required),
    detail: asText(o.detail),
    reference_number: asText(o.reference_number),
    reference_label: asText(o.reference_label),
    wants_reference: asFlag(o.wants_reference),
    verified: asFlag(o.verified),
    has_file: asFlag(o.has_file),
    filename: asText(o.filename),
    file_url: asNullableText(o.file_url),
    uploaded_at: asNullableText(o.uploaded_at),
    expires_at: asNullableText(o.expires_at),
    expiring_soon: asFlag(o.expiring_soon),

    two_sided: asFlag(o.two_sided),
    front_label: asText(o.front_label, "The photograph"),
    back_label: asText(o.back_label),
    front_hint: asText(o.front_hint),
    back_hint: asText(o.back_hint),
    has_back: asFlag(o.has_back),
    file_back_url: asNullableText(o.file_back_url),
    // A server that does not send `complete` has nothing two-sided on it, so
    // the front alone is the whole document.
    complete: "complete" in o ? asFlag(o.complete) : asFlag(o.has_file),
    missing_side: asText(o.missing_side),
    side_note: asText(o.side_note),
  };
}

// --- vehicle (§5) ----------------------------------------------------------

/** The server's own choices — `motorcycle`, not `motorbike`. */
export type VehicleType = "motorcycle" | "bicycle" | "car";

/**
 * The full field set. Which of these are required depends on `vehicle_type`,
 * and the server says which — see `VehicleOption.required_fields`. Do not
 * hardcode the matrix in a form: adding a vehicle class must be a backend
 * change alone.
 */
export type RiderVehicle = {
  vehicle_type: VehicleType;
  vehicle_type_label: string;
  vehicle_colour: string;
  /** Bicycles only: the make/model written on the frame. */
  bike_name: string;
  vehicle_brand: string;
  vehicle_model: string;
  year_of_make: string;
  vehicle_plate: string;
  summary_label: string;
};

function normalizeVehicle(raw: unknown): RiderVehicle {
  const o = asDict(raw);
  return {
    vehicle_type: (asText(o.vehicle_type, "motorcycle") as VehicleType),
    vehicle_type_label: asText(o.vehicle_type_label),
    vehicle_colour: asText(o.vehicle_colour),
    bike_name: asText(o.bike_name),
    vehicle_brand: asText(o.vehicle_brand),
    vehicle_model: asText(o.vehicle_model),
    year_of_make: asText(o.year_of_make),
    vehicle_plate: asText(o.vehicle_plate),
    summary_label: asText(o.summary_label),
  };
}

export type VehicleBrandOption = {
  id: string;
  name: string;
  models: { id: string; name: string }[];
};

export type VehicleOption = {
  code: VehicleType;
  label: string;
  brands: VehicleBrandOption[];
  /**
   * What the server actually enforces for this class — the plate, and nothing
   * else. A form that demands more is inventing a rule the backend does not
   * have, and a rider will be stuck on a field that was never required.
   */
  required_fields: string[];
  /** Detail a rider may give. Never block a submit on these. */
  optional_fields: string[];
};

/**
 * One document kind the chosen vehicle owes, as the catalogue describes it —
 * before the rider has an account and therefore before there is anything on
 * file. The same shape as a `RiderDocument` row minus the files.
 *
 * `two_sided` is the field the apply form cannot do without: a Ghana Card and
 * a licence are **one kind and two photographs**, so a form that counts kinds
 * asks for six pictures when eight are wanted, and the rider finds that out
 * one screen later.
 */
export type VehicleDocumentOption = {
  kind: DocumentKind;
  label: string;
  hint: string;
  /** Both sides wanted — see `front_label` / `back_label`. */
  two_sided: boolean;
  front_label: string;
  back_label: string;
  front_hint: string;
  back_hint: string;
  reference_label: string;
  wants_reference: boolean;
  required: boolean;
};

export function normalizeVehicleDocument(raw: unknown): VehicleDocumentOption {
  const o = asDict(raw);
  return {
    kind: asText(o.kind) as DocumentKind,
    label: asText(o.label),
    hint: asText(o.hint),
    two_sided: asFlag(o.two_sided),
    front_label: asText(o.front_label, "The photograph"),
    back_label: asText(o.back_label),
    front_hint: asText(o.front_hint),
    back_hint: asText(o.back_hint),
    reference_label: asText(o.reference_label),
    wants_reference: asFlag(o.wants_reference),
    required: asFlag(o.required),
  };
}

/**
 * The catalogue every form that asks "what do you ride" reads — the support
 * board, the pharmacy hub and this app alike, so the three cannot spell the
 * same bike differently.
 *
 * `documents` is served **for the `vehicle_type` passed in the query**: a car
 * owes a roadworthy and a bicycle owes no insurance, so the required list is
 * not a fixed four. Do not hardcode that matrix here — adding a vehicle class
 * must be a backend change alone.
 */
export type VehicleOptions = {
  vehicle_types: VehicleOption[];
  years: string[];
  colours: { id: string; code: string; label: string; hex: string }[];
  documents: VehicleDocumentOption[];
  note: string;
};

export function fetchVehicleOptions(
  f: Fetchers,
  vehicleType?: VehicleType,
  /**
   * The apply form has no token and cannot get one before it has created a
   * rider, so it reads the open copy of the same catalogue
   * (`/v1/rider/auth/vehicle-options/`). The gated path 401'd there, which
   * left the form with no `required_fields` and no way to submit anything.
   */
  options?: { open?: boolean },
): Promise<Result<VehicleOptions>> {
  const path = options?.open ? "/v1/rider/auth/vehicle-options/" : "/v1/rider/vehicle-options/";
  return request<VehicleOptions>(
    () => f.get(`${path}${query({ vehicle_type: vehicleType })}`),
    "Could not load the vehicle list.",
    (data) => {
      const o = asDict(data);
      return {
        vehicle_types: asList<Dict>(o.vehicle_types).map((v) => ({
          code: asText(v.code) as VehicleType,
          label: asText(v.label),
          brands: asList<Dict>(v.brands).map((b) => ({
            id: asText(b.id),
            name: asText(b.name),
            models: asList<Dict>(b.models).map((m) => ({
              id: asText(m.id),
              name: asText(m.name),
            })),
          })),
          // Through `asText`, not cast as `string[]`. These two drive which
          // fields the vehicle form draws at all, so a non-string element
          // would reach a `.includes()` as a number and silently hide a field
          // the backend asked for.
          required_fields: asList<unknown>(v.required_fields).map((n) => asText(n)),
          optional_fields: asList<unknown>(v.optional_fields).map((n) => asText(n)),
        })),
        years: asList<unknown>(o.years).map((y) => asText(y)),
        /**
         * Through a normalizer, not a cast. `hex` is rendered as an actual
         * swatch colour, so a thin payload casting straight through handed
         * React Native `undefined` for `backgroundColor` — which does not
         * throw, it just draws nothing, and the rider picks a colour from a
         * row of blank squares. An absent hex is `""`, which every caller
         * already falls back from, and **no colour is invented** for it.
         */
        colours: asList<unknown>(o.colours).map((c) => {
          const v = asDict(c);
          return {
            id: asText(v.id),
            code: asText(v.code),
            label: asText(v.label),
            hex: asText(v.hex),
          };
        }),
        // Through a normalizer, not a cast: a catalogue served without the
        // side fields would otherwise hand the apply form `undefined` for
        // `two_sided` and it would quietly ask for one picture of a card.
        documents: asList<unknown>(o.documents).map(normalizeVehicleDocument),
        note: asText(o.note),
      };
    },
  );
}

// --- dispatch scope (§6) ---------------------------------------------------

/**
 * Where this rider's work comes from.
 *
 * **Read-only.** The backend derives it from the rider's pool and has no
 * rider-settable scope behind it, so `dispatch_scope_locked` is always true
 * and the screen shows `dispatch_scope_note` instead of a switch. A toggle
 * that silently did nothing would be worse than no toggle.
 */
export type DispatchScope = "platform" | "branch";

// --- the rider record (§9) -------------------------------------------------

export type RiderStatus = "pending" | "approved" | "rejected" | "suspended";

/**
 * Why the rider can or cannot be offered work. Served, never computed here:
 * three surfaces (this app, the pharmacy hub, the support board) must give the
 * rider the same answer, and a client-side rule would drift.
 */
export type ExpiringDocument = {
  kind: DocumentKind;
  /**
   * The finished sentence to put on the screen. **Render this, do not rebuild
   * it** from `kind` and `expires_on`: composing it here shows the rider a raw
   * enum and an ISO date, and lets the app's wording drift from the wording the
   * backend acted on. Contract §4.3.
   */
  label: string;
  expires_on: string | null;
  days_left: number | null;
};

function normalizeExpiringDocument(raw: unknown): ExpiringDocument {
  const o = asDict(raw);
  return {
    kind: asText(o.kind) as DocumentKind,
    label: asText(o.label),
    expires_on: asNullableText(o.expires_on),
    days_left: typeof o.days_left === "number" ? o.days_left : null,
  };
}

export type OfferEligibility = {
  can_receive_offers: boolean;
  reason_code: string;
  reason: string;
  blocking_documents: DocumentKind[];
  expiring_soon: ExpiringDocument[];
};

export type RiderProfile = {
  id: string;
  reference: string;
  name: string;
  initials: string;
  phone_number: string;
  photo_url: string | null;
  /**
   * The rider's star rating, pre-formatted by the server: `"4.2"`, or `"—"`
   * when nobody has rated them yet.
   *
   * It is the mean of their `DeliveryRating.stars` rows — the same figure and
   * the same `:.1f` formatting as the `rating` metric on the performance
   * board, pinned by a backend test so the two cannot disagree.
   *
   * **Deliberately not `Rider.rating`.** That column has two writers that do
   * not agree: `job_service` folds each new star into the stored average
   * incrementally (so it drifts, and cannot undo a re-rate) while
   * `customer_views` recomputes from the rows. The two can legitimately
   * differ, so this app reads the recomputed label and never that column.
   *
   * `""` means the server did not send it, which is **not** the same as `"—"`:
   * `"—"` is the server saying there are no ratings. Drop the element rather
   * than drawing an empty one, and never substitute a figure of your own —
   * no `"5.0"`, no `"New"`.
   */
  rating_label: string;
  city: string;
  /**
   * About the person: did support let them in. Orthogonal to
   * `offer_eligibility`, which is about their paperwork. Support-created rider
   * is `approved` on creation yet may still be ineligible for offers.
   */
  status: RiderStatus;
  status_label: string;
  /** Null for a platform-pool rider; set for a pharmacy's own rider. */
  pharmacy: { id: string; name: string; branch_name: string } | null;
  dispatch_scope: DispatchScope;
  dispatch_scope_label: string;
  /** Always true today — see `DispatchScope`. Render the note, not a switch. */
  dispatch_scope_locked: boolean;
  dispatch_scope_note: string;
  vehicle: RiderVehicle;
  documents: RiderDocument[];
  offer_eligibility: OfferEligibility;
  is_online: boolean;
  on_shift: boolean;
  shift_started_at: string | null;
  shift_label: string;
};

export function normalizeRiderProfile(raw: unknown): RiderProfile {
  const o = asDict(raw);
  const pharmacy = asDict(o.pharmacy);
  const eligibility = asDict(o.offer_eligibility);

  return {
    id: asText(o.id),
    reference: asText(o.reference),
    name: asText(o.name),
    initials: asText(o.initials),
    phone_number: asText(o.phone_number),
    photo_url: asNullableText(o.photo_url),
    rating_label: asText(o.rating_label),
    city: asText(o.city),
    status: (asText(o.status, "pending") as RiderStatus),
    status_label: asText(o.status_label),
    pharmacy: o.pharmacy
      ? {
          id: asText(pharmacy.id),
          name: asText(pharmacy.name),
          branch_name: asText(pharmacy.branch_name),
        }
      : null,
    dispatch_scope: (asText(o.dispatch_scope, "platform") as DispatchScope),
    dispatch_scope_label: asText(o.dispatch_scope_label),
    dispatch_scope_locked: asFlag(o.dispatch_scope_locked, true),
    dispatch_scope_note: asText(o.dispatch_scope_note),
    vehicle: normalizeVehicle(o.vehicle),
    documents: asList<unknown>(o.documents).map(normalizeDocument),
    offer_eligibility: {
      can_receive_offers: asFlag(eligibility.can_receive_offers),
      reason_code: asText(eligibility.reason_code),
      reason: asText(eligibility.reason),
      blocking_documents: asList<DocumentKind>(eligibility.blocking_documents),
      expiring_soon: asObjectList(eligibility.expiring_soon, normalizeExpiringDocument),
    },
    is_online: asFlag(o.is_online),
    on_shift: asFlag(o.on_shift),
    shift_started_at: asNullableText(o.shift_started_at),
    shift_label: asText(o.shift_label),
  };
}

/**
 * `GET /v1/rider/me/` answers with the rider **plus** today's figures and the
 * bag in hand, so the profile is `data.rider`, not `data`. Reading the wrong
 * level is the exact mistake that blanked the web delivery screens: every
 * field would come back `undefined` and fall through to a default, with
 * nothing red-flagged.
 */
export function fetchRiderProfile(f: Fetchers): Promise<Result<RiderProfile>> {
  return request<RiderProfile>(
    () => f.get("/v1/rider/me/"),
    "Could not load your profile.",
    (data) => normalizeRiderProfile(asDict(data).rider ?? data),
  );
}

/** Today's card on the home screen: shift, drops, what has been earned. */
export type RiderToday = {
  profile: RiderProfile;
  on_shift: boolean;
  shift_started_at: string | null;
  drops_today: number;
  earned_today_ghs: string;
};

export function fetchRiderToday(f: Fetchers): Promise<Result<RiderToday>> {
  return request<RiderToday>(
    () => f.get("/v1/rider/me/"),
    "Could not load your day.",
    (data) => {
      const o = asDict(data);
      return {
        profile: normalizeRiderProfile(o.rider),
        on_shift: asFlag(o.on_shift),
        shift_started_at: asNullableText(o.shift_started_at),
        drops_today: asCount(o.drops_today),
        earned_today_ghs: asText(o.earned_today_ghs, "0.00"),
      };
    },
  );
}

export function updateRiderVehicle(
  f: Fetchers,
  body: Partial<Omit<RiderVehicle, "vehicle_type_label" | "summary_label">>,
): Promise<Result<RiderProfile>> {
  return request<RiderProfile>(
    () => f.patch("/v1/rider/me/vehicle/", body),
    "Could not save your vehicle details.",
    normalizeRiderProfile,
  );
}

/**
 * Taking offers, or not, **without ending the shift**.
 *
 * A rider stepping away for ten minutes — a prayer, a meal, a queue at the
 * pump — needs that to read as *do not ring me*, not as a rider who did not
 * answer. Ending the shift would lose the day's figures, so this is its own
 * state.
 *
 * Going off offers never abandons a bag already in hand: `has_live_job` with
 * `note` says so, and the app must show that sentence.
 */
export type AvailabilityState = {
  is_online: boolean;
  on_shift: boolean;
  has_live_job: boolean;
  note: string;
};

export function setOnline(
  f: Fetchers,
  isOnline: boolean,
  position?: { latitude: number; longitude: number },
): Promise<Result<AvailabilityState>> {
  return request<AvailabilityState>(
    () => f.patch("/v1/rider/availability/", { is_online: isOnline, ...(position ?? {}) }),
    isOnline ? "Could not take you online." : "Could not take you offline.",
    (data) => {
      const o = asDict(data);
      return {
        is_online: asFlag(o.is_online),
        on_shift: asFlag(o.on_shift),
        has_live_job: asFlag(o.has_live_job),
        note: asText(o.note),
      };
    },
  );
}

/**
 * Start or end a shift. Ending one is refused while a delivery is in hand —
 * the server answers 400 with the reason, which the screen shows as-is.
 */
export function setShift(
  f: Fetchers,
  online: boolean,
  position?: { latitude: number; longitude: number },
): Promise<Result<{ on_shift: boolean; shift_started_at: string | null }>> {
  return request(
    () => f.post("/v1/rider/shift/", { online, ...(position ?? {}) }),
    online ? "Could not start your shift." : "Could not end your shift.",
    (data) => {
      const o = asDict(data);
      return {
        on_shift: asFlag(o.on_shift),
        shift_started_at: asNullableText(o.shift_started_at),
      };
    },
  );
}

// --- the rider's own documents (§4.2) -------------------------------------
//
// These are `/v1/rider/documents/`, **not** `/v1/delivery/riders/<id>/documents/`.
// The second is the pharmacy hub's endpoint: a pharmacist uploading for their
// own rider. A rider calling it is 403ed, because a rider is not staff of the
// pharmacy they ride for.

export const DOCUMENT_MIME = ["image/jpeg", "image/png", "image/heic", "application/pdf"] as const;
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

export type DocumentChecklist = {
  documents: RiderDocument[];
  complete: boolean;
  /** Labels, ready to print: "Still wanted: Ghana Card, Insurance." */
  missing: string[];
  /** Kinds whose front is in and whose back is not. */
  awaiting_back: string[];
  /** Photographs, not kinds: a two-sided card counts twice. */
  photos_required: number;
  photos_on_file: number;
  /** Served: "3 of 8 photographs". */
  photos_label: string;
  note: string;
};

/**
 * Exported because the class-change endpoint returns this same block inline,
 * beside the refreshed profile — a rider whose class just changed is back at
 * `pending`, and `GET me/` 403s for a rider who is not approved, so the
 * checklist has to travel with the response rather than being fetched after.
 */
export function normalizeChecklist(raw: unknown): DocumentChecklist {
  const o = asDict(raw);
  return {
    documents: asList<unknown>(o.documents).map(normalizeDocument),
    complete: asFlag(o.complete),
    missing: asList<string>(o.missing),
    awaiting_back: asList<string>(o.awaiting_back),
    photos_required: typeof o.photos_required === "number" ? o.photos_required : 0,
    photos_on_file: typeof o.photos_on_file === "number" ? o.photos_on_file : 0,
    photos_label: asText(o.photos_label),
    note: asText(o.note),
  };
}

export function fetchRiderDocuments(f: Fetchers): Promise<Result<DocumentChecklist>> {
  return request<DocumentChecklist>(
    () => f.get("/v1/rider/documents/"),
    "Could not load your documents.",
    normalizeChecklist,
  );
}

export type DocumentSide = "front" | "back";

export type DocumentUpload = {
  kind: DocumentKind;
  /** Local file URI from expo-image-picker / expo-camera. */
  uri: string;
  mimeType: string;
  fileName: string;
  /**
   * Which photograph this is. Defaults to the front, which is also what the
   * server assumes — but a back sent without it **overwrites the front**, and
   * the rider then has two pictures of the back and no way to tell.
   */
  side?: DocumentSide;
  /** The number printed on the card, where the kind wants one. */
  referenceNumber?: string;
  detail?: string;
  /** `YYYY-MM-DD`, for the kinds that expire. */
  expiresAt?: string;
};

/**
 * Sends one photograph. Uploading again **replaces** the picture and clears the
 * tick: an approver verified the image they were shown, and a new image has
 * not been seen by anybody.
 */
export function uploadRiderDocument(
  f: Fetchers,
  upload: DocumentUpload,
): Promise<Result<DocumentChecklist>> {
  const form = new FormData();
  form.append("kind", upload.kind);
  form.append("side", upload.side ?? "front");
  if (upload.referenceNumber) form.append("reference_number", upload.referenceNumber);
  if (upload.detail) form.append("detail", upload.detail);
  if (upload.expiresAt) form.append("expires_at", upload.expiresAt);

  /*
   * The file part is an `expo-file-system` `File`, **not** the old React
   * Native `{ uri, name, type }` object.
   *
   * That object was the way to do this for years and every tutorial still
   * shows it. On SDK 54+ the runtime's `fetch` is the standards one, and it
   * rejects the legacy shape outright: `fetch` *throws*
   * `Error: Unsupported FormDataPart implementation` before a request is
   * ever made. `request()` catches the throw, so what a rider sees is "No
   * connection" on full bars — every photograph silently refused with the
   * one message that sends them to check their data bundle.
   *
   * `File` implements `Blob`, so this is the part the spec expects. The
   * filename is passed explicitly: Django reads it off the part, and a
   * nameless part arrives as a plain field, not an upload.
   */
  const file = new FsFile(upload.uri);
  form.append("file", file as unknown as Blob, upload.fileName);

  return request<DocumentChecklist>(
    () => f.postForm("/v1/rider/documents/", form),
    "Could not upload that document.",
    normalizeChecklist,
  );
}

// --- shifts ----------------------------------------------------------------

export type RiderShift = {
  id: string;
  started_at: string;
  ended_at: string | null;
  is_open: boolean;
  minutes: number;
  duration_label: string;
  /** Deliveries finished **inside this shift**, not the rider's lifetime count. */
  drops: number;
  net_ghs: string;
  tips_ghs: string;
};

export function fetchShiftHistory(f: Fetchers): Promise<Result<RiderShift[]>> {
  return request<RiderShift[]>(
    () => f.get("/v1/rider/shifts/"),
    "Could not load your shifts.",
    (data) => asList<Dict>(asDict(data).shifts).map((o) => ({
      id: asText(o.id),
      started_at: asText(o.started_at),
      ended_at: asNullableText(o.ended_at),
      is_open: asFlag(o.is_open),
      minutes: asCount(o.minutes),
      duration_label: asText(o.duration_label),
      drops: asCount(o.drops),
      net_ghs: asText(o.net_ghs, "0.00"),
      tips_ghs: asText(o.tips_ghs, "0.00"),
    })),
  );
}
