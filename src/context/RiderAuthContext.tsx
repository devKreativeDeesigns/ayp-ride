/**
 * The session: tokens at rest, the bound fetchers, and the rider's profile.
 *
 * Tokens live in `expo-secure-store` (Keychain / Keystore) via
 * `@/lib/tokenStore`, which falls back to `localStorage` on web, never
 * AsyncStorage — AsyncStorage is plaintext on disk, and these tokens authorise
 * payouts.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { deleteToken, getToken, setToken } from "@/lib/tokenStore";
import { buildFetchers, type Fetchers } from "@/lib/request";
import {
  fetchApplicationStatus,
  refreshAccessToken,
  signOut as signOutCall,
  type AuthTokens,
} from "@/lib/riderAuthApi";
import { fetchRiderProfile, type RiderProfile } from "@/lib/riderProfileApi";

/**
 * The signed-in rider's tokens. Module-scoped because there is one session per
 * running app — see the note in `RiderAuthProvider`. Never export it: every
 * reader goes through `api` so the Authorization header is applied in one place.
 */
let currentTokens: AuthTokens | null = null;

const ACCESS_KEY = "ayp_ride_access";
const REFRESH_KEY = "ayp_ride_refresh";

type Phase = "loading" | "signed_out" | "signed_in";

type RiderAuthValue = {
  phase: Phase;
  profile: RiderProfile | null;
  /** Pass these to any `src/lib/*Api.ts` function. */
  api: Fetchers;
  /**
   * Starts a session from a verified sign-in. The profile is whatever
   * `verify` returned — it may be a rider who is pending, suspended or
   * rejected, and they are signed in on purpose so they can read their own
   * status. `null` is allowed: the app then loads the profile itself.
   */
  signIn: (tokens: AuthTokens, profile?: RiderProfile | null) => Promise<void>;
  signOut: () => Promise<void>;
  /** Re-reads `/v1/rider/me/`. Call after an upload or a scope change. */
  reloadProfile: () => Promise<void>;
  /** True while the rider is approved but blocked on paperwork — see §4.3. */
  blockedOnDocuments: boolean;
};

const RiderAuthContext = createContext<RiderAuthValue | null>(null);

export function RiderAuthProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [profile, setProfile] = useState<RiderProfile | null>(null);

  /**
   * Module-scoped rather than a ref, deliberately.
   *
   * `api` must be a stable object — a new one each render would retrigger
   * every effect and every query that depends on it — so the token has to be
   * read through a closure rather than passed in. Reading a ref inside that
   * closure is what React's `refs` lint rule (rightly) objects to, since the
   * closure is created during render. There is exactly one provider in the
   * app, so a module-level value is both honest about the singleton and free
   * of that problem.
   */
  const api = useMemo(() => buildFetchers(() => currentTokens?.access ?? null), []);

  const persist = useCallback(async (tokens: AuthTokens | null) => {
    currentTokens = tokens;
    if (tokens) {
      await setToken(ACCESS_KEY, tokens.access);
      await setToken(REFRESH_KEY, tokens.refresh);
    } else {
      await deleteToken(ACCESS_KEY);
      await deleteToken(REFRESH_KEY);
    }
  }, []);

  const loadProfile = useCallback(async (): Promise<boolean> => {
    const result = await fetchRiderProfile(api);
    if (result.ok === false) {
      // 401 here means the access token is stale; the caller decides whether
      // to refresh. Any other failure leaves the session alone — a rider on a
      // bad connection must not be signed out.
      return false;
    }
    setProfile(result.data);
    return true;
  }, [api]);

  // Restore a session on cold start.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const access = await getToken(ACCESS_KEY);
      const refresh = await getToken(REFRESH_KEY);

      if (!access || !refresh) {
        if (!cancelled) setPhase("signed_out");
        return;
      }

      currentTokens = { access, refresh };

      if (await loadProfile()) {
        if (!cancelled) setPhase("signed_in");
        return;
      }

      // One refresh attempt, then give up and show sign-in.
      const refreshed = await refreshAccessToken(api, refresh);
      if (refreshed.ok === true) {
        await persist(refreshed.data);
        if (await loadProfile()) {
          if (!cancelled) setPhase("signed_in");
          return;
        }
      }

      await persist(null);
      if (!cancelled) {
        setProfile(null);
        setPhase("signed_out");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [api, loadProfile, persist]);

  const signIn = useCallback(
    async (tokens: AuthTokens, nextProfile?: RiderProfile | null) => {
      await persist(tokens);
      if (nextProfile) {
        setProfile(nextProfile);
        setPhase("signed_in");
        return;
      }
      // No profile came back with the tokens: read it, but still sign the
      // rider in. A rider held outside the app cannot find out why.
      await loadProfile();
      setPhase("signed_in");
    },
    [loadProfile, persist],
  );

  const signOut = useCallback(async () => {
    const refresh = currentTokens?.refresh;
    if (refresh) {
      // Best effort: a failed server-side logout must not trap the rider in
      // the app, so the local session is cleared either way.
      await signOutCall(api, refresh);
    }
    await persist(null);
    setProfile(null);
    setPhase("signed_out");
  }, [api, persist]);

  const reloadProfile = useCallback(async () => {
    await loadProfile();
  }, [loadProfile]);

  const value = useMemo<RiderAuthValue>(
    () => ({
      phase,
      profile,
      api,
      signIn,
      signOut,
      reloadProfile,
      // Approved by an admin, but the server still will not ring them. The
      // reason is served — never worked out here.
      blockedOnDocuments:
        profile?.status === "approved" &&
        profile?.offer_eligibility.can_receive_offers === false &&
        profile?.offer_eligibility.reason_code !== "offline",
    }),
    [phase, profile, api, signIn, signOut, reloadProfile],
  );

  return <RiderAuthContext.Provider value={value}>{children}</RiderAuthContext.Provider>;
}

export function useRiderAuth(): RiderAuthValue {
  const value = useContext(RiderAuthContext);
  if (!value) throw new Error("useRiderAuth must be used inside <RiderAuthProvider>");
  return value;
}

/** The application-status poll, for the pending screen (board 08). */
export function useApplicationStatus() {
  const { api } = useRiderAuth();
  return useCallback(() => fetchApplicationStatus(api), [api]);
}
