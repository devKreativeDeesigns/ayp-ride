/**
 * Board 19's appearance control: Light · Dark · Auto.
 *
 * The design ships a complete dark set (D1–D13), not a dark tint, and board 19
 * puts the choice in the rider's hands with "Auto" as the default and the
 * board's own caption "auto turns it dark at dusk". Until now `useTheme` read
 * the OS and nothing else, so two thirds of that control had nowhere to go.
 *
 * ## Why SecureStore, and why the read is synchronous
 *
 * There is no AsyncStorage in this app (and by project rule there will not be
 * one holding anything that matters), so `expo-secure-store` is the only store
 * on hand. A theme preference is not a secret; it sits there because that is
 * where storage is.
 *
 * The read is `SecureStore.getItem` — the **synchronous** getter — and it runs
 * once at module scope. That is not a micro-optimisation: the React Compiler
 * rejects `set-state-in-effect`, so "read storage in an effect, then setState"
 * is not available, and it would also flash the wrong theme for a frame on
 * every cold start. Reading before the first render avoids both.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";
import { themeFor, type Theme } from "@/theme/tokens";

export type AppearanceChoice = "light" | "dark" | "auto";

const KEY = "ayp.rider.appearance";

function isChoice(value: string | null): value is AppearanceChoice {
  return value === "light" || value === "dark" || value === "auto";
}

/**
 * Read once, before React starts. A throw here must not take the app with it:
 * on a device where the keychain is unavailable the rider gets "auto", which is
 * the default anyway.
 */
function storedChoice(): AppearanceChoice {
  try {
    const value = SecureStore.getItem(KEY);
    return isChoice(value) ? value : "auto";
  } catch {
    return "auto";
  }
}

const initialChoice = storedChoice();

type AppearanceValue = {
  choice: AppearanceChoice;
  /** What the choice resolved to once the OS had its say. */
  resolved: "light" | "dark";
  theme: Theme;
  setChoice: (choice: AppearanceChoice) => void;
};

const AppearanceContext = createContext<AppearanceValue | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const [choice, setStateChoice] = useState<AppearanceChoice>(initialChoice);

  const value = useMemo<AppearanceValue>(() => {
    const resolved: "light" | "dark" =
      choice === "auto" ? (scheme === "dark" ? "dark" : "light") : choice;
    return {
      choice,
      resolved,
      theme: themeFor(resolved),
      setChoice: (next) => {
        setStateChoice(next);
        // Written outside the render path, and a failure is survivable: the
        // rider keeps the theme for this session and picks it again next time.
        try {
          SecureStore.setItem(KEY, next);
        } catch {
          /* no store on this device — the choice still applies right now */
        }
      },
    };
  }, [choice, scheme]);

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

/**
 * The appearance control's own hook. Returns `null` outside the provider so a
 * screen rendered in isolation — a test, a storybook — still works; `useTheme`
 * falls back to the OS in that case.
 */
export function useAppearance(): AppearanceValue | null {
  return useContext(AppearanceContext);
}
