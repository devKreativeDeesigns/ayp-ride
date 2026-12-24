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
import { useQueryClient } from "@tanstack/react-query";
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
  /**
   * Replaces the held record with one an endpoint already returned, with no
   * request of its own.
   *
   * Some writes serve the whole refreshed profile inline precisely so the app
   * does not have to re-read it — `POST me/vehicle/class/` is the one that
   * forced this. A class change sets the rider back to `pending`, and
   * `GET me/` **403s anyone who is not approved**: it is the work card, not
   * the record. `reloadProfile()` survives that (it falls back to
   * `auth/status/`) but it spends two requests to end up with a thinner object
   * than the one already in hand.
   *
   * Only pass a profile the backend served. This is not a place to edit a
   * field the app thinks changed.
   */
  applyProfile: (next: RiderProfile) => void;
  /** True while the rider is approved but blocked on paperwork — see §4.3. */
  blockedOnDocuments: boolean;
};

const RiderAuthContext = createContext<RiderAuthValue | null>(null);

export function RiderAuthProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [profile, setProfile] = useState<RiderProfile | null>(null);
  // The provider is mounted inside `QueryClientProvider` (see `_layout.tsx`),
  // so signing out can empty the cache the screens read from.
  const queryClient = useQueryClient();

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
    if (result.ok === true) {
      setProfile(result.data);
      return true;
    }

    /**
     * A 403 is not a dead session.
     *
     * `/v1/rider/me/` is today's *work* card, and the backend's `_rider()`
     * guard refuses it to anyone who is not approved — pending, rejected and
     * suspended riders all get 403 with a served reason. Those riders are
     * signed in **on purpose**: a rider who cannot read their own status has
     * no way to learn why they get no offers.
     *
     * Treating that 403 as a dead token is what sent a pending rider back to
     * the onboarding deck on every cold start, where the only way back in was
     * another OTP — and then straight out again the next time they closed the
     * app. `/v1/rider/auth/status/` is the endpoint built for exactly these
     * riders: `IsAuthenticated` alone, and it serves the same profile object.
     */
    if (result.status === 403) {
      const standing = await fetchApplicationStatus(api);
      if (standing.ok === true && standing.data.rider) {
        setProfile(standing.data.rider);
        return true;
      }
    }

    // 401 here means the access token is stale; the caller decides whether
    // to refresh. Any other failure leaves the session alone — a rider on a
    // bad connection must not be signed out.
    return false;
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
    // Every query is keyed by screen, not by rider, so a cached earnings
    // ledger or document checklist would still be sitting there when the
    // next person signs in on the same phone — and riders share phones.
    // Clearing last means nothing refetches with a token that still works.
    queryClient.clear();
  }, [api, persist, queryClient]);

  const reloadProfile = useCallback(async () => {
    await loadProfile();
  }, [loadProfile]);

  const applyProfile = useCallback((next: RiderProfile) => {
    setProfile(next);
  }, []);

  const value = useMemo<RiderAuthValue>(
    () => ({
      phase,
      profile,
      api,
      signIn,
      signOut,
      reloadProfile,
      applyProfile,
      // Approved by support, but the server still will not ring them. The
      // reason is served — never worked out here.
      blockedOnDocuments:
        profile?.status === "approved" &&
        profile?.offer_eligibility.can_receive_offers === false &&
        profile?.offer_eligibility.reason_code !== "offline",
    }),
    [phase, profile, api, signIn, signOut, reloadProfile, applyProfile],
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
