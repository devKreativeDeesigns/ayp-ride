/**
 * The one way screens load data.
 *
 * Why not `useEffect` + `useState`: the React Compiler's `set-state-in-effect`
 * rule rejects it, and it is right to. Fetch-on-mount with local state means
 * every screen hand-rolls loading, error, refetch and staleness, gets one of
 * them subtly wrong, and renders twice before the request even leaves. React
 * Query owns all four, so a screen declares what it needs and renders it.
 *
 * `Result<T>` is unwrapped here: a failed call throws its served `message`, so
 * `error` is always the backend's own wording rather than ours. See the note on
 * served copy in CLAUDE.md.
 */
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useRiderAuth } from "@/context/RiderAuthContext";
import type { Fetchers, Result } from "@/lib/request";

export type ApiQuery<T> = {
  data: T | null;
  /** The server's own message, or "" when nothing has failed. */
  error: string;
  loading: boolean;
  refreshing: boolean;
  reload: () => void;
};

export function useApiQuery<T>(
  key: QueryKey,
  call: (api: Fetchers) => Promise<Result<T>>,
  options: {
    enabled?: boolean;
    refetchIntervalMs?: number;
    /**
     * Keep the last answer on screen while a **different key** loads.
     *
     * For a query whose key carries a choice the rider just made — the
     * vehicle catalogue is keyed on the class — the default is to drop to
     * `null` until the new answer arrives. Everything rendered from it
     * unmounts, which on a form means the field the rider was typing in is
     * destroyed and the keyboard closes or lands on another field. That is
     * not a flicker; it is lost input.
     */
    keepPrevious?: boolean;
  } = {},
): ApiQuery<T> {
  const { api } = useRiderAuth();

  const query = useQuery<T>({
    queryKey: key,
    enabled: options.enabled ?? true,
    refetchInterval: options.refetchIntervalMs ?? false,
    ...(options.keepPrevious ? { placeholderData: keepPreviousData } : null),
    queryFn: async () => {
      const result = await call(api);
      if (result.ok === false) throw new Error(result.message);
      return result.data;
    },
  });

  return {
    data: query.data ?? null,
    error: query.error instanceof Error ? query.error.message : "",
    loading: query.isPending,
    refreshing: query.isFetching && !query.isPending,
    reload: () => void query.refetch(),
  };
}

/**
 * Drops cached data for a key prefix so the next render refetches. Call after a
 * mutation that changes something another screen shows — an uploaded document
 * changes the profile's `can_receive_offers`, which the home screen reads.
 */
export function useInvalidate() {
  const client = useQueryClient();
  return (key: QueryKey) => void client.invalidateQueries({ queryKey: key });
}

/** Query keys in one place, so an invalidation cannot miss a screen. */
export const qk = {
  profile: ["rider", "profile"] as const,
  documents: (riderId: string) => ["rider", "documents", riderId] as const,
  offers: ["rider", "offers"] as const,
  ride: ["rider", "ride"] as const,
  /** One ride by id — a different question from `ride`, which is "right now". */
  rideById: (rideId: string) => ["rider", "ride", rideId] as const,
  earnings: (range: string) => ["rider", "earnings", range] as const,
  performance: ["rider", "performance"] as const,
  payouts: ["rider", "payouts"] as const,
  payoutAccounts: ["rider", "payout-accounts"] as const,
  incentives: ["rider", "incentives"] as const,
  openBoard: ["rider", "open-board"] as const,
  helpTopics: ["rider", "help-topics"] as const,
  vehicleOptions: ["delivery", "vehicle-options"] as const,
  /** How far the rider will ride. Invalidated by the home sheet's slider. */
  radius: ["rider", "radius"] as const,
  /** The alerts list, and the bell's badge, which are separate requests. */
  notifications: ["rider", "notifications"] as const,
  unreadCount: ["rider", "notifications", "unread"] as const,
  applicationStatus: ["rider", "application-status"] as const,
};
