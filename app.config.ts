import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * The dynamic half of the app config. `app.json` stays the static base —
 * everything that never depends on the machine the build runs on — and this
 * file layers on the values that come out of `.env`.
 *
 * Why a second file at all: only `EXPO_PUBLIC_*` names reach the JS bundle.
 * The Google Maps SDK keys are **native** config — they are baked into
 * `AndroidManifest.xml` and `Info.plist` at prebuild time — so they have to be
 * read here, where the config is evaluated, and they must NOT be given an
 * `EXPO_PUBLIC_` prefix or they would also be inlined into the JS bundle for
 * no reason.
 *
 * Expo loads `.env` for every command, and `.env.production` / `.env.local`
 * on top of it where they apply, so this file reads the same names in dev and
 * in a release build. On EAS, declare the same names as EAS environment
 * variables — a build machine has no `.env` (it is gitignored).
 */

/**
 * The production backend, baked into the config.
 *
 * `src/lib/apiBase.ts` already falls back to this string, but the fallback is
 * the *last* thing it tries and nothing in a built app says which rung it
 * landed on. Publishing it as `extra.apiBaseUrl` puts the production origin
 * in the built config, where `npx expo config` and a crash report can both
 * see it — and gives the resolver a real fourth rung rather than a constant.
 *
 * Deliberately **not** read from `EXPO_PUBLIC_API_BASE_URL_PROD` alone: on EAS
 * the build machine has no `.env`, so an unset variable would otherwise ship
 * an app config with no origin in it at all.
 *
 * Kept as a literal rather than imported from `src/lib/apiBase.ts`: that
 * module imports `react-native`, which cannot be loaded while the config is
 * being evaluated by Node. The unit test in `__tests__/apiBase.test.ts` pins
 * the two together.
 */
const PRODUCTION_API_BASE_URL = "https://api.askyourpharmgh.com";

const API_BASE_URL_PROD =
  process.env.EXPO_PUBLIC_API_BASE_URL_PROD?.trim() || PRODUCTION_API_BASE_URL;

const GOOGLE_MAPS_IOS_API_KEY = process.env.GOOGLE_MAPS_IOS_KEY?.trim();
const GOOGLE_MAPS_ANDROID_API_KEY = (
  process.env.GOOGLE_MAPS_ANDROID_KEY ?? process.env.GOOGLE_MAPS_ANDROID_API_KEY
)?.trim();

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  ios: {
    ...config.ios,
    // Spread conditionally: an empty `googleMapsApiKey` is worse than none —
    // the SDK reads the key as present and fails at the first map view.
    ...(GOOGLE_MAPS_IOS_API_KEY
      ? { config: { ...config.ios?.config, googleMapsApiKey: GOOGLE_MAPS_IOS_API_KEY } }
      : {}),
  },
  android: {
    ...config.android,
    ...(GOOGLE_MAPS_ANDROID_API_KEY
      ? {
          config: {
            ...config.android?.config,
            googleMaps: { apiKey: GOOGLE_MAPS_ANDROID_API_KEY },
          },
        }
      : {}),
  },
  extra: {
    ...config.extra,
    /**
     * Rung four of `resolveApiBase`. A release that reaches here has no
     * `EXPO_PUBLIC_API_BASE_URL` and no `_PROD` in its bundle — an EAS build
     * with the environment variables unset — and lands on production rather
     * than on nothing.
     */
    apiBaseUrl: API_BASE_URL_PROD,
    /**
     * Without a key the Google Maps SDK aborts the Android app as soon as a
     * map view is created — a blank screen is recoverable, a crash on the home
     * screen is not. Boards 09 and 12 can read this and render the sheet alone.
     */
    androidMapsConfigured: Boolean(GOOGLE_MAPS_ANDROID_API_KEY),
    iosMapsConfigured: Boolean(GOOGLE_MAPS_IOS_API_KEY),
  },
});
