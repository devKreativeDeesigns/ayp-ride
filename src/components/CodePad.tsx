/**
 * The six-slot code card and its keypad — boards 08 and 14.
 *
 * Both screens ask a rider to key in a six-digit code, and both draw the same
 * control: a row of slots in a raised card, then a 3×4 pad with C and ⌫ in the
 * soft tone. Board 08 verifies a sign-in; board 14 verifies a customer at the
 * door, in the street, with one hand.
 *
 * It lives here rather than in each screen because the two drifted apart once
 * already in the design itself, and a rider who learns the pad on sign-in
 * should not meet a different one at the doorstep.
 *
 * ## Why a pad *and* the keyboard
 *
 * The pad is the board's decision and it is right at a doorstep: the rider is
 * reading digits off someone else's phone, one-handed, and the targets have to
 * be large, fixed and never move.
 *
 * It is **not** the only way in. Passing `onChangeCode` lays a transparent
 * `TextInput` over the slot row, so tapping the slots raises the system
 * keyboard and the rider can type — and, more usefully, the OS can fill the
 * code straight from the SMS it just received (`textContentType="oneTimeCode"`
 * on iOS, `autoComplete="sms-otp"` on Android). A pad alone made that
 * impossible: a rider had to leave the app, read the text, come back and key
 * six digits they had memorised, and a paste-from-clipboard had nowhere to go.
 * Both routes write the same string, so there is still one code and one rule.
 */
import { Pressable, Text, TextInput, View } from "react-native";
import { useTheme } from "@/theme";

export const CODE_SLOTS = 6;
/** The board's own order, including its two soft keys. */
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"];

/** Apply a key press to a code. Exported so the screens share one rule. */
export function applyKey(code: string, key: string, slots = CODE_SLOTS): string {
  if (key === "C") return "";
  if (key === "⌫") return code.slice(0, -1);
  if (!/^\d$/.test(key)) return code;
  return code.length >= slots ? code : code + key;
}

/** Digits only, never longer than the card. One rule for pad and keyboard. */
export function cleanCode(raw: string, slots = CODE_SLOTS): string {
  return raw.replace(/\D/g, "").slice(0, slots);
}

export function CodeSlots({
  code,
  slots = CODE_SLOTS,
  bad = false,
  onChangeCode,
  autoFocus = false,
  label = "Verification code",
}: {
  code: string;
  slots?: number;
  bad?: boolean;
  /**
   * Given, the row becomes a real input: the system keyboard and the OS's own
   * SMS autofill can write the code. Omitted, the row is display only and the
   * keypad is the only way in.
   */
  onChangeCode?: (code: string) => void;
  autoFocus?: boolean;
  label?: string;
}) {
  const t = useTheme();
  const typeable = typeof onChangeCode === "function";

  return (
    <View style={{ flexDirection: "row", gap: 8, justifyContent: "space-between" }}>
      {typeable ? (
        <TextInput
          value={code}
          onChangeText={(next) => onChangeCode?.(cleanCode(next, slots))}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={slots}
          autoFocus={autoFocus}
          caretHidden
          // The OS fills this from the message itself. `oneTimeCode` is the
          // iOS keyboard's "from Messages" row; `sms-otp` is Android's.
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          importantForAutofill="yes"
          accessibilityLabel={`${label}, ${slots} digits`}
          // Transparent and on top of the whole row: the slots below are what
          // the rider sees, and a tap anywhere on them raises the keyboard.
          // `color: transparent` rather than `opacity: 0` because an input at
          // zero opacity is skipped by TalkBack on Android.
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            zIndex: 2,
            color: "transparent",
            // Android draws a selection handle even with the caret hidden.
            textAlign: "center",
            fontSize: 1,
          }}
          selectionColor="transparent"
        />
      ) : null}
      {Array.from({ length: slots }).map((_, index) => {
        const filled = index < code.length;
        const active = index === code.length;
        return (
          <View
            key={index}
            accessibilityLabel={`Digit ${index + 1} of ${slots}`}
            style={{
              flex: 1,
              height: 62,
              borderRadius: 16,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 2,
              backgroundColor: bad
                ? t.badTint
                : filled
                  ? t.mode === "dark"
                    ? t.surfaceSunken
                    : "#EEF3FF"
                  : t.surfaceSunken,
              borderColor: bad
                ? t.bad
                : active
                  ? t.brand.blue
                  : filled
                    ? t.mode === "dark"
                      ? t.border
                      : "#C6D8FF"
                    : t.borderSoft,
            }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: 25,
                color: bad ? t.bad : t.ink,
              }}
            >
              {filled ? code.charAt(index) : ""}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function Keypad({ onKey, disabled = false }: { onKey: (key: string) => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        justifyContent: "space-between",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {KEYS.map((key) => {
        const soft = key === "C" || key === "⌫";
        return (
          <Pressable
            key={key}
            onPress={() => onKey(key)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={
              key === "C"
                ? "Clear the code"
                : key === "⌫"
                  ? "Delete the last digit"
                  : `Digit ${key}`
            }
            style={{
              width: "31.5%",
              flexGrow: 1,
              minHeight: 56,
              borderRadius: 18,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: soft ? t.surfaceSunken : t.surface,
              ...t.shadow.card,
            }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: 22,
                color: soft ? t.muted : t.ink,
              }}
            >
              {key}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
