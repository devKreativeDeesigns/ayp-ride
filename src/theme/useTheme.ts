import { useColorScheme } from "react-native";
import { useAppearance } from "@/theme/AppearanceContext";
import { themeFor, type Theme } from "@/theme/tokens";

/**
 * The active theme.
 *
 * The design ships a full dark set (D1–D13) rather than a dark tint, because a
 * rider works at night. Board 19 lets them choose Light, Dark or Auto, so the
 * preference wins where one is set and the OS decides otherwise.
 *
 * Outside `AppearanceProvider` — a unit test, a component rendered on its own —
 * this falls back to the OS rather than throwing, so no screen is coupled to
 * the provider being mounted.
 */
export function useTheme(): Theme {
  const appearance = useAppearance();
  const scheme = useColorScheme();
  if (appearance) return appearance.theme;
  return themeFor(scheme === "dark" ? "dark" : "light");
}
