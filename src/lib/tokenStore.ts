/**
 * Where the rider's JWTs live.
 *
 * On a device that is `expo-secure-store` — the Keychain on iOS, the Keystore
 * on Android — because an access token for a signed-in rider is a credential,
 * not a preference.
 *
 * `expo-secure-store` has **no web implementation**: calling it in a browser
 * throws `ExpoSecureStore.default.getValueWithKeyAsync is not a function`,
 * which in Expo Router fires during session restore, leaves the session stuck
 * in `loading` for ever and puts a red error overlay over whatever screen was
 * being shown. That is exactly what happened when the app was opened on web —
 * the splash rendered underneath an error box.
 *
 * So web falls back to `localStorage`. It is a weaker store, and this is a
 * deliberate, stated trade: the web target exists for previewing screens in a
 * browser, not as a shipping rider surface (`CLAUDE.md` §1 — "there is no
 * rider portal on the web, by design"). Nothing here changes device
 * behaviour: on iOS and Android the Keychain path is the only one taken.
 */
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const web = Platform.OS === "web";

/** `localStorage` if the browser has it, else a no-op so SSR cannot throw. */
function browserStore(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
  } catch {
    // Safari in private mode throws on access rather than returning null.
  }
  return null;
}

export async function getToken(key: string): Promise<string | null> {
  if (web) return browserStore()?.getItem(key) ?? null;
  return SecureStore.getItemAsync(key);
}

export async function setToken(key: string, value: string): Promise<void> {
  if (web) {
    browserStore()?.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function deleteToken(key: string): Promise<void> {
  if (web) {
    browserStore()?.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
