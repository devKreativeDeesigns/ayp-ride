/**
 * Root layout. Loads the fonts the boards use, holds the session, and routes
 * the rider to the right stack for their state.
 */
import { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Montserrat_600SemiBold,
  Montserrat_700Bold,
  Montserrat_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/montserrat";
import { PublicSans_700Bold } from "@expo-google-fonts/public-sans";
import { RiderAuthProvider, useRiderAuth } from "@/context/RiderAuthContext";
import { AppearanceProvider, useAppearance } from "@/theme";

SplashScreen.preventAutoHideAsync();

/**
 * Data is refetched explicitly, not implicitly — the same posture as the web
 * frontend's query client. A rider on mobile data must not have the app
 * re-fetching every board each time they switch away and back.
 *
 * Live offers are the one exception and poll on their own screen.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: false,
      retry: 1,
    },
  },
});

/**
 * Where a rider belongs, given the session and where they are standing.
 *
 * Pulled out of the effect and exported so it can be tested: three separate
 * routing bugs have shipped from this decision (the splash dead end, the
 * pending rider bounced to onboarding on every cold start, and the Sign out
 * that moved nobody), and none of them was catchable without mounting the
 * app. `null` means "stay where you are".
 */
export function nextRoute(
  phase: "loading" | "signed_out" | "signed_in",
  status: string | undefined,
  segments: string[],
): "/(onboarding)/splash" | "/(auth)/application-status" | "/(rider)/home" | null {
  if (phase === "loading") return null;

  const group = segments[0];
  const inAuth = group === "(auth)" || group === "(onboarding)";

  /**
   * `src/app/index.tsx` — the brand splash, which is the first route of a
   * cold start and deliberately never navigates itself.
   *
   * It has to be named here. `segments` is empty on it, so it is in no
   * group: it is neither `inAuth` nor anywhere a signed-in rider belongs.
   * The signed-in branch below used to move a rider only when they were
   * `inAuth`, so an approved rider restoring a session held on the splash
   * for ever — a blue screen with the logo and no way out but force-quit.
   */
  const onSplash = segments.length === 0;

  /**
   * `(auth)/application-status` sits in the auth group but it is a
   * **signed-in** screen: it reads `/v1/rider/auth/status/` with the rider's
   * own token and offers them Sign out.
   *
   * It must therefore be excluded from the signed-out branch. It was not,
   * and `inAuth` was true on it, so signing out there moved nobody: the
   * session was cleared, the tokens were gone, and the screen went on
   * drawing the cached application with its own Sign out button. A pending
   * rider could press it all afternoon and conclude the button was dead.
   */
  const inIntro = inAuth && segments[1] !== "application-status";

  if (phase === "signed_out") {
    // Boards 01-03 first: the brand splash, then onboarding, then sign-in.
    // Every screen in the intro can skip straight past the rest, so this is
    // the only place that sends a signed-out rider into it.
    return inIntro ? null : "/(onboarding)/splash";
  }

  // Signed in but still waiting on support: they may look at their
  // application and upload documents, and nothing else.
  if (status === "pending" || status === "rejected") {
    return group === "(auth)" || group === "documents"
      ? null
      : "/(auth)/application-status";
  }

  // Approved, or suspended and entitled to see why: the intro and the
  // splash are behind them either way.
  return inAuth || onSplash ? "/(rider)/home" : null;
}

function SessionRouter() {
  const { phase, profile } = useRiderAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (phase === "loading") return;
    void SplashScreen.hideAsync();

    // `segments` is typed from the route tree and has no empty case, so it
    // is widened here rather than compared against `0` inside the helper.
    const where = nextRoute(phase, profile?.status, segments as unknown as string[]);
    if (where) router.replace(where);
  }, [phase, profile?.status, segments, router]);

  return (
    <Stack screenOptions={{ headerShown: false, animation: "slide_from_right" }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(onboarding)" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(rider)" />
      {/* Names here are **route names**, not folder names. `offers`, `ride`,
          `payouts` and `documents` are directories with no `_layout` of their
          own, so expo-router flattens them into `offers/[id]`,
          `ride/[id]/index` and so on. Declaring the folder names instead
          printed four "[Layout children]: No route named …" warnings on every
          cold start — which is the LogBox toast a rider was seeing over the
          splash. Only `report-problem` needs an option; the rest inherit the
          stack's, so they are not listed at all. */}
      <Stack.Screen name="report-problem" options={{ presentation: "modal" }} />
    </Stack>
  );
}

/**
 * The status bar follows the *resolved* appearance, not the OS — a rider who
 * picked Dark on board 19 while the phone is in light mode would otherwise get
 * dark icons on a dark bar and see nothing at all.
 */
function ThemedStatusBar() {
  const appearance = useAppearance();
  return <StatusBar style={appearance?.resolved === "dark" ? "light" : "dark"} />;
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Montserrat_600SemiBold,
    Montserrat_700Bold,
    Montserrat_800ExtraBold,
    PublicSans_700Bold,
  });

  if (!fontsLoaded) return null;

  // `GestureHandlerRootView` has to wrap the whole app, not a screen: a
  // `GestureDetector` below an unwrapped tree silently never fires on Android,
  // which is exactly how the intro's swipe looked "implemented but dead".
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <AppearanceProvider>
          <RiderAuthProvider>
            <ThemedStatusBar />
            <SessionRouter />
          </RiderAuthProvider>
        </AppearanceProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
