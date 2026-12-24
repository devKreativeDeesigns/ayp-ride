/**
 * Board 08 · Verify (`AuthOtp.dc.html`).
 *
 * Six slots, a hint row under them, a resend ring that counts down, and the
 * board's own 3×4 keypad. The keypad is the board's decision and it is a good
 * one: a rider types this one-handed, often with the phone in the hand that is
 * not holding a crate.
 *
 * It is no longer the *only* way in. The slot row is a real input as well, so
 * tapping it raises the system keyboard and — the part that matters — lets the
 * OS fill the code straight from the SMS that just arrived. The pad steps out
 * of the way while that keyboard is up, because on Android the window resizes
 * and a pad squeezed into 80px is worse than no pad. Both routes write the
 * same string through the same rule.
 *
 * The four outcomes of a correct code are all normal — see `verifySignIn`:
 *
 * - approved rider → straight in
 * - pending / suspended / rejected rider → in, but no work yet, with the
 *   reason. Treating "pending" as a failed login would strand the very riders
 *   who need to get in and upload what is missing.
 * - an address nobody rides on → `needs_application`, on to the apply form.
 *   The code proved the address is theirs, so there is no second code.
 * - a rider record with no login behind it → `tokens` is null and `note` says
 *   what to do. Signing "in" with half a token pair would fail on the next
 *   call with nothing to explain it.
 *
 * The countdown derives the remaining seconds from a timestamp fixed when the
 * request was made rather than counting a local variable down, so a re-render
 * cannot restart it and the React Compiler's "no impure calls during render"
 * rule is not broken: `Date.now()` is read inside the interval, never in the
 * render body.
 */
import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import {
  AuthCta,
  AuthHeader,
  CheckIcon,
  MessageIcon,
  MailIcon,
} from "@/components/auth/AuthChrome";
import { CODE_SLOTS, CodeSlots, Keypad, applyKey, cleanCode } from "@/components/CodePad";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { resendCode, verifySignIn } from "@/lib/riderAuthApi";

const SLOTS = CODE_SLOTS;

export default function VerifyScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api, signIn } = useRiderAuth();
  const {
    requestId,
    destination,
    channel,
    resendIn,
    smsSent,
    note,
    mode,
    name,
  } = useLocalSearchParams<{
    requestId?: string;
    destination?: string;
    channel?: string;
    resendIn?: string;
    smsSent?: string;
    note?: string;
    mode?: string;
    name?: string;
  }>();

  const byEmail = channel === "email";
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resending, setResending] = useState(false);

  /**
   * When the resend becomes available, as an absolute moment.
   *
   * The clock is read **inside the effect and inside the interval**, never in
   * the render body — `Date.now()` during render makes the output depend on
   * when React happens to re-render, and the React Compiler rejects it
   * outright (`react-hooks/purity`). Deriving the seconds left from a fixed
   * moment also means a re-render cannot restart the countdown under a rider
   * who is mid-type.
   */
  const readyAt = useRef(0);
  const [left, setLeft] = useState(Number(resendIn ?? 45));

  useEffect(() => {
    readyAt.current = Date.now() + Number(resendIn ?? 45) * 1000;
    const tick = () =>
      setLeft(Math.max(0, Math.ceil((readyAt.current - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  const full = code.length === SLOTS;

  /**
   * The system keyboard's height, if it is up.
   *
   * It used to be a boolean, and the pad stood down whenever the keyboard
   * came up — one input at a time. That is the wrong trade: a rider reading a
   * code off a text message uses the pad, a rider with the code in their head
   * types it, and a rider whose autofill put five of six digits in wants to
   * finish on whichever is in front of them. **Both are live at once**; the
   * height is used to keep the pad and the button above the keyboard rather
   * than to hide them.
   *
   * `setState` runs from a subscription callback, not from the effect body,
   * so the React Compiler's `set-state-in-effect` rule is not in play.
   */
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", (e) =>
      setKeyboard(e.endCoordinates.height),
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  const press = (key: string) => {
    setError("");
    // One rule for both code screens, so C and ⌫ cannot come to mean
    // different things on sign-in and at the doorstep.
    setCode((current) => applyKey(current, key, SLOTS));
  };

  const submit = async () => {
    if (!requestId || !full || busy) return;
    setBusy(true);
    setError("");
    const result = await verifySignIn(api, { request_id: requestId, code });
    setBusy(false);

    if (result.ok === false) {
      setError(result.message);
      setCode("");
      return;
    }

    const { tokens, rider, needs_application, note: served } = result.data;

    if (needs_application) {
      // Nobody rides on this address yet. The verified request is the proof it
      // is theirs, so the apply form carries it instead of asking again — and
      // carries the name and the channel, so an email applicant is asked for
      // the phone number the platform will dispatch to.
      router.replace({
        pathname: "/(auth)/apply",
        params: { requestId, name: name ?? "", channel: channel ?? "sms" },
      });
      return;
    }

    if (!tokens) {
      setError(served || "Your rider record has no login yet. Contact support.");
      return;
    }

    await signIn(tokens, rider);
    // The root layout routes from here on the profile's own status, so a
    // pending rider lands on their application rather than the map.
    router.replace("/(rider)/home");
  };

  const resend = async () => {
    if (!requestId || left > 0 || resending) return;
    setResending(true);
    setError("");
    const result = await resendCode(api, requestId);
    setResending(false);
    if (result.ok === false) {
      setError(result.message);
      return;
    }
    readyAt.current = Date.now() + result.data.resend_in_seconds * 1000;
    setLeft(result.data.resend_in_seconds);
    setCode("");
  };

  /* ------------------------------------------------------------- hint row */

  const failedToSend = smsSent === "0";
  const hint = error
    ? error
    : failedToSend
      ? byEmail
        ? "We could not send that email. Try again, or sign in with your phone number instead."
        : "We could not send the text just now. Try again, or ask the office to call you."
      : full
        ? "Code complete — verify to continue."
        : `Six digits, valid ten minutes. Use the pad below, or tap the boxes for your own keyboard — both work.${
            byEmail ? " Check your spam folder too." : ""
          }`;
  const hintTone = error || failedToSend ? "bad" : "idle";

  const ring = 88;
  const span = left > 0 ? Math.round((left / Math.max(1, Number(resendIn ?? 45))) * ring) : ring;

  return (
    <View style={{ flex: 1, backgroundColor: t.canvas }}>
      <AuthHeader
        height={206}
        mark={false}
        onBack={() => router.back()}
        helpLabel="No code?"
        onHelp={() => router.push("/(rider)/help")}
        title={byEmail ? "Check your inbox" : "Check your messages"}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "flex-start",
            gap: 8,
            paddingHorizontal: 13,
            paddingVertical: 8,
            borderRadius: 13,
            backgroundColor: "rgba(255,255,255,0.16)",
          }}
        >
          {byEmail ? <MailIcon size={15} colour={t.brand.onBrand} /> : <MessageIcon />}
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: 13,
              color: t.brand.onBrand,
            }}
          >
            {destination || "your account"}
          </Text>
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: 11,
                color: t.brand.cyanSoft,
                textDecorationLine: "underline",
              }}
            >
              Change
            </Text>
          </Pressable>
        </View>
      </AuthHeader>

      {/* `keyboardShouldPersistTaps="always"` is what makes the two inputs
          coexist: without it the first tap on the pad is swallowed to dismiss
          the system keyboard, so a rider mixing the two loses a digit every
          time they switch. With it the tap reaches the key, the keyboard
          stays, and both carry on working. */}
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="none"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: keyboard,
          gap: 12,
        }}
      >
        <View
          style={{
            padding: 18,
            borderRadius: 26,
            backgroundColor: t.surface,
            ...t.shadow.card,
          }}
        >
          <CodeSlots
            code={code}
            bad={hintTone === "bad"}
            onChangeCode={(next) => {
              setError("");
              setCode(cleanCode(next, SLOTS));
              // The keyboard is **not** dismissed on the sixth digit. It was,
              // because the CTA sat under it; the screen scrolls and pads for
              // the keyboard now, so closing it would only take away the
              // input the rider had chosen in order to fix a typo.
            }}
          />

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 9,
              marginTop: 13,
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: 13,
              backgroundColor: hintTone === "bad" ? t.badTint : t.surfaceSunken,
            }}
          >
            {hintTone === "bad" ? (
              <Svg width={15} height={15} viewBox="0 0 24 24">
                <Path
                  d="M12 3l9 16H3z"
                  fill="none"
                  stroke={t.bad}
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
                <Path d="M12 10v4" stroke={t.bad} strokeWidth={2} strokeLinecap="round" />
              </Svg>
            ) : full ? (
              <CheckIcon size={15} />
            ) : byEmail ? (
              <MailIcon size={15} colour={t.muted} />
            ) : (
              <MessageIcon colour={t.muted} />
            )}
            <Text
              style={{
                flex: 1,
                fontFamily: t.fontFamily.montserrat,
                fontSize: 11,
                lineHeight: 16,
                color: hintTone === "bad" ? t.bad : t.muted,
              }}
            >
              {hint}
            </Text>
          </View>
        </View>

        {/* The resend ring: it empties as the cooldown runs out, then the row
            becomes the button. */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4 }}>
          <Svg width={34} height={34} viewBox="0 0 34 34">
            <Circle cx={17} cy={17} r={14} fill="none" stroke={t.borderSoft} strokeWidth={4} />
            <Circle
              cx={17}
              cy={17}
              r={14}
              fill="none"
              stroke={t.brand.blue}
              strokeWidth={4}
              strokeLinecap="round"
              strokeDasharray={`${span} ${ring}`}
              transform="rotate(-90 17 17)"
            />
          </Svg>
          <Text
            style={{
              flex: 1,
              fontFamily: t.fontFamily.montserrat,
              fontSize: 12,
              color: t.muted,
            }}
          >
            {left > 0
              ? `Resend the code in 0:${String(left).padStart(2, "0")}`
              : "You can ask for a new code now"}
          </Text>
          <Pressable
            onPress={() => void resend()}
            disabled={left > 0 || resending}
            accessibilityRole="button"
            accessibilityState={{ disabled: left > 0 || resending }}
            style={{
              paddingHorizontal: 13,
              paddingVertical: 9,
              borderRadius: 12,
              borderWidth: 1.5,
              borderColor: left > 0 ? t.borderSoft : t.brand.blue,
              backgroundColor: t.surface,
            }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: 12,
                color: left > 0 ? t.faint : t.brand.blue,
              }}
            >
              {resending ? "Sending…" : "Send it again"}
            </Text>
          </Pressable>
        </View>

        {/* The shared pad: one control for board 08 and board 14, so the pad a
            rider learns on sign-in is the pad they meet at the doorstep. It is
            always here, keyboard or no keyboard. */}
        <Keypad onKey={press} />

        {keyboard > 0 ? (
          <Pressable
            onPress={() => Keyboard.dismiss()}
            accessibilityRole="button"
            hitSlop={8}
            style={{ paddingVertical: 8, alignItems: "center" }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: 11,
                color: t.brand.blue,
              }}
            >
              Hide the keyboard
            </Text>
          </Pressable>
        ) : null}

        <View style={{ flex: 1 }} />

        {note && !error ? (
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: 11,
              lineHeight: 16,
              color: t.muted,
            }}
          >
            {note}
          </Text>
        ) : null}

        <AuthCta
          label={busy ? "Checking…" : "Verify and continue"}
          onPress={() => void submit()}
          disabled={!full}
          busy={busy}
          icon="check"
          tone={full ? "done" : "blue"}
        />

        {mode === "apply" ? (
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: 11,
              lineHeight: 16,
              color: t.muted,
            }}
          >
            Once the code checks out we will ask for your vehicle, and support takes it from
            there.
          </Text>
        ) : null}
      </ScrollView>

      <SafeAreaView edges={["bottom"]} />
    </View>
  );
}
