/**
 * The single source of truth for the backend origin.
 *
 * The Django API is a separate repo, shared with `askyourpharm-frontend` and
 * `ayp-mobile`. On a device, `localhost` is the device itself, so a LAN IP, a
 * tunnel or the emulator alias is required in development — hence an
 * environment variable rather than a hardcoded host.
 */
import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";

export const PRODUCTION_API_BASE_URL = "https://api.askyourpharmgh.com";

/** `http://localhost` / `http://127.0.0.1`, scheme captured so it is kept. */
const LOOPBACK_ORIGIN = /^(https?:\/\/)(localhost|127\.0\.0\.1)(?=[:/]|$)/;

const clean = (value: string) => value.replace(/\/+$/, "");

const trimmed = (value: string | undefined): string => (value ?? "").trim();

/**
 * Point a loopback dev URL at an address the running Android target can reach.
 *
 * - **Emulator** — the host machine is `10.0.2.2`; `localhost` is the emulator.
 * - **Physical Android device** — `10.0.2.2` is an emulator-only alias and is
 *   unroutable there, so loopback is left alone and `adb reverse tcp:6543
 *   tcp:6543` carries the API over the cable. That keeps Django on its default
 *   127.0.0.1 bind and inside the existing `ALLOWED_HOSTS`. To reach it over
 *   Wi-Fi instead, set a LAN address — a non-loopback URL passes through
 *   untouched — and open the backend's bind address and `ALLOWED_HOSTS` to
 *   match.
 *
 * iOS (simulator and device-over-Wi-Fi both share the host's network) and web
 * are untouched. Copied from `ayp-mobile`'s `src/services/config.ts` on
 * purpose: the two apps share a `.env` and must read it the same way.
 */
function forDevice(url: string): string {
  if (Platform.OS !== "android" || !LOOPBACK_ORIGIN.test(url)) return url;
  if (Device.isDevice) return url;
  return url.replace(LOOPBACK_ORIGIN, "$110.0.2.2");
}

/**
 * Resolve the origin for a given build flavour. Exported for the unit test —
 * `__DEV__` cannot be toggled per-case from inside a test run.
 *
 * Order, and why:
 *
 * 1. `EXPO_PUBLIC_API_BASE_URL` — one name, one host, both flavours. Set it
 *    and nothing else is consulted. This is the override for a tunnel.
 * 2. `EXPO_PUBLIC_API_BASE_URL_DEV` — **what the other Expo app in this
 *    workspace uses** (`ayp-mobile`), so a `.env` shared between the two
 *    configures both. Dev bundles only.
 * 3. `EXPO_PUBLIC_API_BASE_URL_PROD`.
 * 4. `expo.extra.apiBaseUrl` in the app config.
 * 5. Production.
 *
 * Before this read `_DEV` / `_PROD`, a `.env` copied across from `ayp-mobile`
 * defined only those names, this app read nothing from it and fell silently
 * back to production — which has no rider endpoints on it — so every sign-in
 * answered "could not send your code" with no way to tell that from a bad
 * number.
 *
 * A release bundle never falls back to `_DEV`. Deliberate, and the reason for
 * the `__DEV__ &&` below rather than `isDev` alone: `__DEV__` is compiled to
 * `false` in a release build, so that whole branch — and the development host
 * baked into it — is eliminated from the bundle that ships to phones. A
 * release pointed at somebody's laptop is a worse failure than one pointed at
 * production.
 */
export function resolveApiBase(isDev: boolean): string {
  const explicit = trimmed(process.env.EXPO_PUBLIC_API_BASE_URL);
  if (explicit) return forDevice(clean(explicit));

  if (__DEV__ && isDev) {
    const dev = trimmed(process.env.EXPO_PUBLIC_API_BASE_URL_DEV);
    if (dev) return forDevice(clean(dev));
  }

  const prod = trimmed(process.env.EXPO_PUBLIC_API_BASE_URL_PROD);
  if (prod) return forDevice(clean(prod));

  const fromConfig = trimmed(
    (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl,
  );
  if (fromConfig) return forDevice(clean(fromConfig));

  return PRODUCTION_API_BASE_URL;
}

/** The backend origin for this bundle. */
export function getApiBase(): string {
  const isDev = typeof __DEV__ !== "undefined" ? __DEV__ : process.env.NODE_ENV !== "production";
  return resolveApiBase(isDev);
}

/** `apiUrl("/v1/rider/offers/")` → absolute URL. */
export function apiUrl(path: string): string {
  const base = getApiBase();
  return `${base}/api${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Every request carries these, matching `docs/client-platform-tracking.md` in
 * the frontend repo: the backend attributes activity and orders to a platform,
 * and a rider app that lies about its platform corrupts those figures.
 */
export const PLATFORM_HEADERS = {
  "X-App-Platform": "rider",
} as const;
