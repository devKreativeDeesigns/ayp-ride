/**
 * Sign in and self-application — boards 07 · Sign in / apply, 08 · Verify +
 * approval.
 *
 * Auth is the same Django JWT the web frontend uses (access + refresh), **not**
 * better-auth and not Firebase Auth. Firebase is only ever a chat custom token.
 *
 * ## The flow, as the server actually implements it
 *
 * `start` → `{ request_id, … }`. **The `request_id` is the handle for the whole
 * attempt**: `verify` and `resend` both take it, not the phone number. That is
 * deliberate on the server's side — a code is tied to one request, so a second
 * caller who knows someone's number cannot resend or burn attempts against it.
 *
 * `verify` answers for *every* outcome, including a number nobody rides on:
 * `access.can_apply` is then true and `needs_application` says so. A stranger
 * and a rider get the **same** answer from `start`, so the endpoint cannot be
 * used to find out who rides for the platform.
 *
 * Contract: `docs/rider-app-and-delivery-management.md` §2.
 */
import { asCount, asDict, asFlag, asList, asNullableText, asText, type Dict } from "@/lib/riderShape";
import { normalizeRiderProfile, type RiderProfile } from "@/lib/riderProfileApi";
import { request, type Fetchers, type Result } from "@/lib/request";

export type AuthTokens = { access: string; refresh: string };

/**
 * What this rider may do, and **why** — served, never worked out on the phone.
 *
 * A rider told "waiting" with no sentence beside it has no move except ringing
 * the office, so `note` is part of the contract and is always rendered.
 */
export type RiderAccess = {
  state: "unknown" | "approved" | "waiting" | "suspended" | "rejected";
  label: string;
  can_ride: boolean;
  /** A rejected rider may apply again — circumstances change. */
  can_apply: boolean;
  note: string;
  /** Present on `waiting`: the document kinds an admin has not ticked yet. */
  missing_documents: string[];
  /** Present on `suspended`. */
  until: string | null;
};

export function normalizeAccess(raw: unknown): RiderAccess {
  const o = asDict(raw);
  return {
    state: (asText(o.state, "unknown") as RiderAccess["state"]),
    label: asText(o.label),
    can_ride: asFlag(o.can_ride),
    can_apply: asFlag(o.can_apply),
    note: asText(o.note),
    missing_documents: asList<string>(o.missing_documents),
    until: asNullableText(o.until),
  };
}

function normalizeTokens(raw: unknown): AuthTokens | null {
  const o = asDict(raw);
  const access = asText(o.access ?? o.access_token);
  const refresh = asText(o.refresh ?? o.refresh_token);
  // Half a token pair is no session. The server sends `tokens: null` for a
  // rider record with no login behind it, and says so in `note`.
  if (!access || !refresh) return null;
  return { access, refresh };
}

/** Which address the code went to. */
export type SignInChannel = "sms" | "email";

export type SignInStart = {
  /** Pass this back to `verifySignIn` and `resendCode`. */
  request_id: string;
  /** Masked, e.g. `+233 24••••21`. Shown so the rider can check it. */
  phone_number: string;
  /** Masked, e.g. `kw••••ah@gmail.com`. Blank on the SMS path. */
  email: string;
  channel: SignInChannel;
  /** The masked address for whichever channel carried the code. */
  destination: string;
  code_length: number;
  expires_in_seconds: number;
  resend_in_seconds: number;
  /** False when the gateway refused — show `note`, do not pretend it sent. */
  sms_sent: boolean;
  resent: boolean;
  note: string;
};

export function normalizeStart(raw: unknown): SignInStart {
  const o = asDict(raw);
  const phone = asText(o.phone_number);
  const email = asText(o.email);
  // Older servers answer without `channel`; an email in the payload is the
  // only honest way to tell, and the default stays SMS.
  const channel: SignInChannel = asText(o.channel) === "email" || (!!email && !phone)
    ? "email"
    : "sms";
  return {
    request_id: asText(o.request_id),
    phone_number: phone,
    email,
    channel,
    // `||`, not a fallback argument: a served empty string is a server that
    // does not know this field yet, and the masked address is right there.
    destination: asText(o.destination) || (channel === "email" ? email : phone),
    code_length: asCount(o.code_length, 6),
    expires_in_seconds: asCount(o.expires_in_seconds),
    resend_in_seconds: asCount(o.resend_in_seconds),
    sms_sent: asFlag(o.sms_sent, true),
    resent: asFlag(o.resent),
    note: asText(o.note),
  };
}

/**
 * A rider asks for a code — on their phone number, or on their email address.
 *
 * There is no password: a rider signs in on one device in a hurry, often
 * outdoors. Email is the second door to the same room, for a rider whose
 * number cannot take an SMS right now; the server sends the same code and the
 * rest of the flow does not branch, because everything after this is keyed on
 * `request_id` rather than on the address.
 *
 * Exactly one of `phone` / `email`. Sending both is a 400 by design — the
 * server will not pick a channel on the rider's behalf.
 */
export function startSignIn(
  f: Fetchers,
  destination: { phone: string } | { email: string },
  purpose: "sign_in" | "apply" = "sign_in",
): Promise<Result<SignInStart>> {
  const body =
    "email" in destination
      ? { email: destination.email, purpose }
      : { phone_number: destination.phone, purpose };
  return request<SignInStart>(
    () => f.post("/v1/rider/auth/start/", body),
    "Could not send your code.",
    normalizeStart,
  );
}

/** Same code, sent again. Takes the request, not the number. */
export function resendCode(f: Fetchers, requestId: string): Promise<Result<SignInStart>> {
  return request<SignInStart>(
    () => f.post("/v1/rider/auth/resend/", { request_id: requestId }),
    "Could not resend your code.",
    normalizeStart,
  );
}

/**
 * The outcome of a correct code. Board 08 draws all four:
 *
 * - approved rider → `tokens` set, `access.can_ride`
 * - pending / suspended / rejected rider → `tokens` set, `can_ride` false.
 *   They are signed in **on purpose**: a rider who cannot see their own status
 *   has no way to find out why they are getting no offers.
 * - unknown number → `tokens` null, `needs_application`, `access.can_apply`
 */
export type VerifiedSignIn = {
  request_id: string;
  access: RiderAccess;
  rider: RiderProfile | null;
  tokens: AuthTokens | null;
  needs_application: boolean;
  /** Set when a rider record exists but has no login behind it. */
  note: string;
};

function normalizeVerified(raw: unknown): VerifiedSignIn {
  const o = asDict(raw);
  return {
    request_id: asText(o.request_id),
    access: normalizeAccess(o.access),
    rider: o.rider ? normalizeRiderProfile(o.rider) : null,
    tokens: normalizeTokens(o.tokens),
    needs_application: asFlag(o.needs_application),
    note: asText(o.note),
  };
}

export function verifySignIn(
  f: Fetchers,
  body: { request_id: string; code: string },
): Promise<Result<VerifiedSignIn>> {
  return request<VerifiedSignIn>(
    () => f.post("/v1/rider/auth/verify/", body),
    "Could not verify that code.",
    normalizeVerified,
  );
}

/**
 * Self-application, with a verified number.
 *
 * `request_id` is the verified sign-in request — it is the proof the number is
 * this applicant's, which is why there is no second code to type. The phone
 * number itself is **not** sent: the server takes it from that request, so an
 * applicant cannot apply on somebody else's line.
 *
 * Documents are **not** here. The rider applies, gets in, and then uploads
 * through `uploadRiderDocument`. Demanding four photographs before an account
 * exists loses applicants, and a half-finished upload would have nowhere to live.
 */
export type RiderApplicationBody = {
  request_id: string;
  full_name: string;
  /**
   * Only for an applicant who verified by **email**: the platform dispatches
   * to a number, so one is required before a rider record can exist. The
   * server ignores it when the verified request already carries a number.
   */
  phone_number?: string;
  email?: string;
  city?: string;
  home_area?: string;
  /** Server-side choices: these three strings exactly. */
  vehicle_type: "motorcycle" | "bicycle" | "car";
  /** Required for a motorcycle or a car; a bicycle has no plate. */
  vehicle_plate?: string;
  vehicle_brand?: string;
  vehicle_model?: string;
  year_of_make?: number;
  vehicle_colour?: string;
  bike_name?: string;
};

export type RiderApplicationResult = {
  rider: RiderProfile | null;
  access: RiderAccess;
  documents: Dict[];
  tokens: AuthTokens | null;
  next: string;
};

export function applyAsRider(
  f: Fetchers,
  body: RiderApplicationBody,
): Promise<Result<RiderApplicationResult>> {
  return request<RiderApplicationResult>(
    () => f.post("/v1/rider/auth/apply/", body),
    "Could not send your application.",
    (data) => {
      const o = asDict(data);
      return {
        rider: o.rider ? normalizeRiderProfile(o.rider) : null,
        access: normalizeAccess(o.access),
        documents: asList<Dict>(o.documents),
        tokens: normalizeTokens(o.tokens),
        next: asText(o.next),
      };
    },
  );
}

export function refreshAccessToken(f: Fetchers, refresh: string): Promise<Result<AuthTokens>> {
  return request<AuthTokens>(
    () => f.post("/v1/auth/token/refresh/", { refresh }),
    "Your session could not be renewed.",
    (data) => {
      const o = asDict(data);
      return {
        access: asText(o.access ?? o.access_token),
        // Some refresh responses rotate the refresh token; some do not.
        refresh: asText(o.refresh ?? o.refresh_token, refresh),
      };
    },
  );
}

/**
 * Where this rider stands, polled on launch. A rider approved overnight should
 * not have to sign out and in again to find out.
 */
export function fetchApplicationStatus(f: Fetchers): Promise<Result<{
  access: RiderAccess;
  rider: RiderProfile | null;
  documents: Dict[];
}>> {
  return request(
    () => f.get("/v1/rider/auth/status/"),
    "Could not check your application.",
    (data) => {
      const o = asDict(data);
      return {
        access: normalizeAccess(o.access),
        rider: o.rider ? normalizeRiderProfile(o.rider) : null,
        documents: asList<Dict>(o.documents),
      };
    },
  );
}

export function signOut(f: Fetchers, refresh: string): Promise<Result<Dict>> {
  return request<Dict>(
    () => f.post("/v1/auth/logout/", { refresh }),
    "Could not sign you out.",
    (data) => asDict(data),
  );
}
