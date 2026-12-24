/**
 * Changing what the rider rides — the class itself, not its number plate.
 *
 * This is deliberately **not** part of `PATCH /v1/rider/me/vehicle/`, which
 * accepts six detail fields and refuses `vehicle_type` outright. The class
 * decides `required_document_kinds()` on the backend — a car owes a
 * roadworthy, a bicycle owes no insurance — so switching it is a policy event
 * with consequences, not a field edit:
 *
 * - it is **refused while a bag is live**, the same way going off shift is;
 * - the document checklist is re-derived, and the rows the new class needs are
 *   created;
 * - the three **vehicle-bound** documents lose their verification, because
 *   they picture a vehicle the rider no longer rides. Their files are kept —
 *   support needs to see what is on record, and a self-service tap must not
 *   destroy a rider's uploads;
 * - and the rider goes back to **pending**. That last one is the point.
 *   Documents are not a dispatch gate on this platform; approval is. Leaving
 *   the rider approved would let them take car jobs on motorcycle papers.
 *
 * So the caller must treat a success as "you are signed out of work until an
 * support looks at this", and send the rider to their documents — not back to
 * the map. See `note`, which says exactly that in the backend's own words.
 */
import { asDict, asList, asText } from "@/lib/riderShape";
import {
  normalizeChecklist,
  normalizeRiderProfile,
  type DocumentChecklist,
  type DocumentKind,
  type RiderProfile,
  type RiderStatus,
  type VehicleType,
} from "@/lib/riderProfileApi";
import { request, type Fetchers, type Result } from "@/lib/request";

/**
 * The new vehicle's details ride along with the class.
 *
 * The old plate and model describe a vehicle the rider no longer has, so they
 * are asked for here rather than carried over. Which of them are *required*
 * is served by the catalogue (`vehicle_types[].required_fields`) — do not
 * hardcode the split, it differs by class and a bicycle has no plate.
 */
export type VehicleClassChange = {
  vehicle_type: VehicleType;
  vehicle_plate?: string;
  vehicle_brand?: string;
  vehicle_model?: string;
  vehicle_colour?: string;
  bike_name?: string;
  year_of_make?: number | null;
};

export type VehicleClassResult = {
  /** The whole refreshed profile, inline — see the note on `GET me/` above. */
  profile: RiderProfile;
  /** The re-derived checklist, inline for the same reason. */
  documents: DocumentChecklist;
  vehicle_type: VehicleType;
  vehicle_type_label: string;
  previous_vehicle_type: string;
  previous_vehicle_type_label: string;
  /** Where the rider now stands. Expect `pending`. */
  status: RiderStatus;
  status_label: string;
  /** The documents that just lost their verification and need re-shooting. */
  unverified_kinds: DocumentKind[];
  /** Kinds the old class never owed. */
  newly_required_kinds: DocumentKind[];
  /** One served sentence. Render it verbatim; compose nothing. */
  note: string;
};

export function normalizeVehicleClassResult(raw: unknown): VehicleClassResult {
  const o = asDict(raw);
  return {
    profile: normalizeRiderProfile(o.profile),
    documents: normalizeChecklist(o.documents),
    vehicle_type: asText(o.vehicle_type, "motorcycle") as VehicleType,
    vehicle_type_label: asText(o.vehicle_type_label),
    previous_vehicle_type: asText(o.previous_vehicle_type),
    previous_vehicle_type_label: asText(o.previous_vehicle_type_label),
    status: asText(o.status, "pending") as RiderStatus,
    status_label: asText(o.status_label),
    unverified_kinds: asList<string>(o.unverified_kinds).filter(
      (k): k is DocumentKind => typeof k === "string",
    ) as DocumentKind[],
    newly_required_kinds: asList<string>(o.newly_required_kinds).filter(
      (k): k is DocumentKind => typeof k === "string",
    ) as DocumentKind[],
    note: asText(o.note),
  };
}

export function changeVehicleClass(
  f: Fetchers,
  body: VehicleClassChange,
): Promise<Result<VehicleClassResult>> {
  return request<VehicleClassResult>(
    () => f.post("/v1/rider/me/vehicle/class/", body),
    "Could not change your vehicle class.",
    normalizeVehicleClassResult,
  );
}
