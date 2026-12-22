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

function SessionRouter() {
  const { phase, profile } = useRiderAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (phase === "loading") return;
    void SplashScreen.hideAsync();

    const group = segments[0];
    const inAuth = group === "(auth)" || group === "(onboarding)";

    if (phase === "signed_out") {
      // Boards 01-03 first: the brand splash, then onboarding, then sign-in.
      // Every screen in the intro can skip straight past the rest, so this is
      // the only place that sends a signed-out rider into it.
      if (!inAuth) router.replace("/(onboarding)/splash");
      return;
    }

    // Signed in but still waiting on an admin: they may look at their
    // application and upload documents, and nothing else.
    if (profile?.status === "pending" || profile?.status === "rejected") {
      if (group !== "(auth)" && group !== "documents") {
        router.replace("/(auth)/application-status");
      }
      return;
    }

    if (inAuth) router.replace("/(rider)/home");
  }, [phase, profile?.status, segments, router]);

  return (
    <Stack screenOptions={{ headerShown: false, animation: "slide_from_right" }}>
      <Stack.Screen name="(onboarding)" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(rider)" />
      <Stack.Screen name="offers" />
      <Stack.Screen name="ride" />
      <Stack.Screen name="payouts" />
      <Stack.Screen name="documents" />
      <Stack.Screen name="report-problem" options={{ presentation: "modal" }} />
      <Stack.Screen name="bonuses" />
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
