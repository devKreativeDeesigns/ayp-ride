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
 * ## Why a pad and not the keyboard
 *
 * The system keyboard covers the slots it is filling, autocorrects, and offers
 * a "done" key that does not finish anything. At a doorstep the rider is
 * reading digits off someone else's phone; the targets have to be large, fixed
 * and never move.
 */
import { Pressable, Text, View } from "react-native";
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

export function CodeSlots({
  code,
  slots = CODE_SLOTS,
  bad = false,
}: {
  code: string;
  slots?: number;
  bad?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 8, justifyContent: "space-between" }}>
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
