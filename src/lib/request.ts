/**
 * The HTTP layer. Mirrors `src/lib/*Api.ts` in the web frontend so the two
 * stay legible side by side.
 *
 * Envelope: 2xx responses are `{ status, message, data }`. **4xx/5xx are not** —
 * the backend has no DRF `EXCEPTION_HANDLER`, so errors arrive in DRF's own
 * shapes: `{ "field": ["msg"] }` for validation, `{ "detail": "…" }` for
 * 401/403/404. Success is only `res.ok && json.status === "success" && json.data != null`.
 *
 * The result is a discriminated union. Compare against the literal —
 * `if (result.ok === false)` — not `if (result.ok)`: this project has
 * `strict: true`, so either narrows correctly here, but the web frontend has
 * `strictNullChecks` off where only the literal form works. Keeping one habit
 * across both repos avoids a class of confusing review comments.
 */
import { apiUrl, PLATFORM_HEADERS } from "@/lib/apiBase";

export type Ok<T> = { ok: true; data: T; message: string };
export type Err = {
  ok: false;
  status: number;
  message: string;
  fieldErrors?: Record<string, string>;
};
export type Result<T> = Ok<T> | Err;

export function isErr<T>(result: Result<T>): result is Err {
  return result.ok === false;
}

type Json = Record<string, unknown>;

async function readJson(response: Response): Promise<Json> {
  try {
    const parsed = await response.json();
    return parsed && typeof parsed === "object" ? (parsed as Json) : {};
  } catch {
    return {};
  }
}

function parseFieldErrors(json: Json): Record<string, string> {
  const out: Record<string, string> = {};
  Object.entries(json).forEach(([key, value]) => {
    if (key === "detail" || key === "status" || key === "message" || key === "data") return;
    if (Array.isArray(value) && typeof value[0] === "string") out[key] = value[0];
    else if (typeof value === "string") out[key] = value;
  });
  return out;
}

export type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;

/**
 * Runs a call and normalizes the payload.
 *
 * `normalize` is **required**, deliberately. A default that cast `data` to `T`
 * is exactly what blanked every delivery screen in the web frontend: it is
 * invisible at the call site and silently wrong. Making it required means a new
 * endpoint cannot be wired without deciding what an incomplete payload means.
 * See `src/lib/riderShape.ts`.
 */
export async function request<T>(
  call: () => Promise<Response>,
  fallback: string,
  normalize: (data: unknown) => T,
): Promise<Result<T>> {
  try {
    const response = await call();
    const json = await readJson(response);

    if (response.ok && json.status === "success" && json.data != null) {
      return {
        ok: true,
        data: normalize(json.data),
        message: typeof json.message === "string" ? json.message : fallback,
      };
    }

    const detail = typeof json.detail === "string" ? json.detail : "";
    const envelope = typeof json.message === "string" ? json.message : "";
    const fieldErrors = parseFieldErrors(json);
    const firstField = Object.values(fieldErrors)[0];

    return {
      ok: false,
      status: response.status,
      message: detail || envelope || firstField || fallback,
      ...(Object.keys(fieldErrors).length ? { fieldErrors } : {}),
    };
  } catch (cause) {
    // The rider is told the honest, useful thing — the request never left —
    // but a developer needs the throw itself. A multipart upload that fails
    // inside `fetch` is indistinguishable from flight mode without it, and
    // this branch swallowed one for a whole afternoon.
    if (__DEV__) console.warn("[request] threw before a response:", cause);
    return { ok: false, status: 0, message: `No connection — ${fallback.toLowerCase()}` };
  }
}

/** Builds the four verbs bound to a token getter. Used by `RiderAuthContext`. */
export function buildFetchers(getToken: () => string | null) {
  const headers = (extra?: Record<string, string>): Record<string, string> => {
    const token = getToken();
    return {
      Accept: "application/json",
      ...PLATFORM_HEADERS,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extra,
    };
  };

  return {
    get: (path: string) => fetch(apiUrl(path), { method: "GET", headers: headers() }),

    /**
     * `extra` carries per-call headers — in practice `Idempotency-Key`, so a
     * POST that is safe to repeat says so at the call site rather than in a
     * comment. See `acceptOffer`.
     */
    post: (path: string, body?: unknown, extra?: Record<string, string>) =>
      fetch(apiUrl(path), {
        method: "POST",
        headers: headers({ "Content-Type": "application/json", ...extra }),
        body: JSON.stringify(body ?? {}),
      }),

    patch: (path: string, body?: unknown) =>
      fetch(apiUrl(path), {
        method: "PATCH",
        headers: headers({ "Content-Type": "application/json" }),
        body: JSON.stringify(body ?? {}),
      }),

    del: (path: string) => fetch(apiUrl(path), { method: "DELETE", headers: headers() }),

    /**
     * Multipart, for document capture. `Content-Type` is deliberately omitted:
     * fetch must set it itself so the boundary is correct. Setting it by hand
     * is the classic reason an upload 400s with "no file was submitted".
     */
    postForm: (path: string, form: FormData) =>
      fetch(apiUrl(path), { method: "POST", headers: headers(), body: form }),
  };
}

export type Fetchers = ReturnType<typeof buildFetchers>;

/** `query({ page: 2, status: undefined })` → `"?page=2"`. */
export function query(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === "" || value === "all") return;
    search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : "";
}
