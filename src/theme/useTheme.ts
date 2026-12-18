import { useColorScheme } from "react-native";
import { themeFor, type Theme } from "@/theme/tokens";

/**
 * The active theme. Follows the OS because the design ships a full dark set
 * (D1–D13) rather than a dark tint — a rider works at night.
 */
export function useTheme(): Theme {
  const scheme = useColorScheme();
  return themeFor(scheme === "dark" ? "dark" : "light");
}
