/**
 * Board 01 · Splash.
 *
 * Holds the brand while the root layout restores the session, then the
 * `SessionRouter` in `_layout.tsx` replaces this with onboarding, the
 * application screen, or the map — whichever the rider's state calls for. It
 * never navigates itself, so there is exactly one place that decides.
 */
import { View } from "react-native";
import { AypRideLockup } from "@/components/brand/AypRideMark";
import { useTheme } from "@/theme";

export default function SplashRoute() {
  const t = useTheme();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: t.brand.blue,
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
      }}
    >
      {/* The same mark the intro, the onboarding header and the sign-in
          screen carry — this is the first frame a rider ever sees. */}
      <AypRideLockup stacked size={104} wordSize={34} />
    </View>
  );
}
