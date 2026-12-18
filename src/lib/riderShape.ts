/**
 * Shape coercion for every API payload this app renders.
 *
 * **Read this before writing a new API module.** The web frontend shipped its
 * delivery screens by casting `json.data` straight to the response type. A
 * success envelope that was simply missing a nested key then handed the screen
 * an object whose arrays were `undefined`; the screen guarded only the top
 * level, so the next `.map()` threw during render and unmounted the entire app.
 * Every delivery screen went blank and stayed blank until a hard reload. On a
 * phone, that is a rider who cannot work and cannot see why.
 *
 * So: no module in `src/lib/` casts a payload. Each one passes it through a
 * total normalizer built from these helpers. Absent lists become empty, absent
 * objects become fully-keyed defaults, and nothing is invented — a thin payload
 * renders the screen's own empty state, which is the honest outcome.
 */

export type Dict = Record<string, unknown>;

export function asDict(value: unknown): Dict {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Dict) : {};
}

export function asList<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function asText(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
}

export function asCount(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function asFlag(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function asNullableText(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function asDictOrNull(value: unknown): Dict | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Dict) : null;
}

/** A money string. Always a string, never a float — GH₵ arithmetic is decimal. */
export function asMoney(value: unknown): string {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value.toFixed(2);
  return "0.00";
}

/** Fills the named keys with `[]` when they are absent or not arrays. */
export function withLists<T>(value: unknown, keys: string[]): T {
  const o = { ...asDict(value) };
  keys.forEach((key) => {
    if (!Array.isArray(o[key])) o[key] = [];
  });
  return o as T;
}
