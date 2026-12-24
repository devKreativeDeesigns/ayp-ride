/**
 * The origin the app talks to.
 *
 * This is covered because getting it wrong is silent: the app points at a
 * server with no rider endpoints, every call 404s, and the screens report the
 * server's own wording — "could not send your code" — which reads exactly like
 * a bad phone number. A test that pins the precedence is cheaper than that
 * afternoon.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Platform } from "react-native";

/**
 * `jest.resetModules()` between cases hands each `require` a fresh copy of the
 * mock, so a value captured in the factory's closure would reset with it. The
 * flag lives on `globalThis`, which survives the registry reset, and the mock
 * reads it through a getter at call time.
 */
type DeviceFlag = { __aypIsPhysicalDevice?: boolean };

jest.mock("expo-device", () => ({
  get isDevice() {
    return (global as unknown as DeviceFlag).__aypIsPhysicalDevice ?? false;
  },
}));

const ENV_NAMES = [
  "EXPO_PUBLIC_API_BASE_URL",
  "EXPO_PUBLIC_API_BASE_URL_DEV",
  "EXPO_PUBLIC_API_BASE_URL_PROD",
] as const;

const saved: Record<string, string | undefined> = {};

// `.env` is loaded into `process.env` by the Expo jest preset, so each case has
// to start from a known-empty slate or it would assert against this machine.
beforeEach(() => {
  ENV_NAMES.forEach((name) => {
    saved[name] = process.env[name];
    delete process.env[name];
  });
  (global as unknown as DeviceFlag).__aypIsPhysicalDevice = false;
  Platform.OS = "ios";
});

afterEach(() => {
  ENV_NAMES.forEach((name) => {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  });
  jest.resetModules();
});

// Required after the env is mutated: the module reads `process.env` at call
// time, but importing fresh keeps each case independent of module state.
const load = () => require("@/lib/apiBase") as typeof import("@/lib/apiBase");

describe("resolveApiBase", () => {
  it("prefers EXPO_PUBLIC_API_BASE_URL over everything, in both flavours", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = "https://tunnel.example/";
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://localhost:6543";
    process.env.EXPO_PUBLIC_API_BASE_URL_PROD = "https://api.askyourpharmgh.com";
    const { resolveApiBase } = load();
    expect(resolveApiBase(true)).toBe("https://tunnel.example");
    expect(resolveApiBase(false)).toBe("https://tunnel.example");
  });

  it("takes _DEV in a dev bundle and _PROD in a release bundle", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://localhost:6543";
    process.env.EXPO_PUBLIC_API_BASE_URL_PROD = "https://api.askyourpharmgh.com";
    const { resolveApiBase } = load();
    expect(resolveApiBase(true)).toBe("http://localhost:6543");
    expect(resolveApiBase(false)).toBe("https://api.askyourpharmgh.com");
  });

  it("falls back to _PROD in a dev bundle when _DEV is unset", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL_PROD = "https://api.askyourpharmgh.com";
    expect(load().resolveApiBase(true)).toBe("https://api.askyourpharmgh.com");
  });

  // The other direction must NOT hold: a release build pointed at somebody's
  // laptop is a worse failure than one pointed at production, and the `__DEV__`
  // guard that makes this true is also what strips the dev host out of the
  // shipped bundle.
  it("never falls back to _DEV in a release bundle", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://localhost:6543";
    const { resolveApiBase, PRODUCTION_API_BASE_URL } = load();
    expect(resolveApiBase(false)).toBe(PRODUCTION_API_BASE_URL);
  });

  it("falls back to production when nothing is configured", () => {
    const { resolveApiBase, PRODUCTION_API_BASE_URL } = load();
    expect(resolveApiBase(true)).toBe(PRODUCTION_API_BASE_URL);
    expect(resolveApiBase(false)).toBe(PRODUCTION_API_BASE_URL);
  });

  /**
   * `app.config.ts` cannot import this module — it is evaluated by Node while
   * the config is built, and `apiBase.ts` pulls in `react-native` — so it
   * repeats the production host as a literal. Two copies of one string drift;
   * this is the thing that notices.
   */
  it("publishes the same production origin in the app config", () => {
    const { PRODUCTION_API_BASE_URL } = load();
    const configSource = readFileSync(resolve(__dirname, "../app.config.ts"), "utf8");
    expect(configSource).toContain(`"${PRODUCTION_API_BASE_URL}"`);
  });

  /**
   * Rung four. A release built on EAS with no environment variables set has no
   * `_PROD` in its bundle, and before `extra.apiBaseUrl` existed the config
   * carried no origin at all — the app reached the hardcoded fallback and
   * nothing in the built artefact said so.
   */
  it("reads expo.extra.apiBaseUrl before the hardcoded fallback", () => {
    jest.doMock("expo-constants", () => ({
      __esModule: true,
      default: { expoConfig: { extra: { apiBaseUrl: "https://staging.example.test" } } },
    }));
    expect(load().resolveApiBase(false)).toBe("https://staging.example.test");
    jest.dontMock("expo-constants");
  });

  it("ignores a blank or whitespace value rather than pointing at nothing", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = "   ";
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://localhost:6543";
    expect(load().resolveApiBase(true)).toBe("http://localhost:6543");
  });

  it("strips a trailing slash so apiUrl never doubles it", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://localhost:6543///";
    const { apiUrl } = load();
    expect(apiUrl("/v1/rider/auth/start/")).toBe("http://localhost:6543/api/v1/rider/auth/start/");
  });

  it("adds the leading slash when a path is passed without one", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://localhost:6543";
    expect(load().apiUrl("v1/rider/offers/")).toBe("http://localhost:6543/api/v1/rider/offers/");
  });
});

describe("Android loopback", () => {
  beforeEach(() => {
    Platform.OS = "android";
  });

  it("rewrites localhost to the emulator's host alias", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://localhost:6543";
    expect(load().resolveApiBase(true)).toBe("http://10.0.2.2:6543");
  });

  it("rewrites 127.0.0.1 too, keeping the scheme", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://127.0.0.1:6543";
    expect(load().resolveApiBase(true)).toBe("http://10.0.2.2:6543");
  });

  it("leaves a LAN address alone", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://192.168.1.10:6543";
    expect(load().resolveApiBase(true)).toBe("http://192.168.1.10:6543");
  });

  it("leaves loopback alone on a physical device, where 10.0.2.2 is unroutable", () => {
    (global as unknown as DeviceFlag).__aypIsPhysicalDevice = true;
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://localhost:6543";
    expect(load().resolveApiBase(true)).toBe("http://localhost:6543");
  });

  it("does not touch a hostname that merely starts with localhost", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL_DEV = "http://localhost.ayp.test:6543";
    expect(load().resolveApiBase(true)).toBe("http://localhost.ayp.test:6543");
  });
});
