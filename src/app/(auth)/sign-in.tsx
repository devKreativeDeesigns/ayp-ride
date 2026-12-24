/**
 * Board 07 · Sign in / apply (`AuthPhone.dc.html`).
 *
 * The board is one screen with two tabs, not two screens: **Sign in** asks for
 * the address and nothing else; **Apply to ride** asks for a name as well, and
 * sends the same code. Both land on the code screen, because the server will
 * not create a rider off an unverified number — the verified `request_id` *is*
 * the proof the address belongs to the applicant, which is why the apply form
 * that follows never asks for a second code.
 *
 * What this screen gained over the plain card stack it replaced:
 *
 *  - the board's blue plate, the AYP RIDE mark, the overlapping white sheet,
 *    the gradient CTA with its white knob — all of it extracted from the board
 *    rather than approximated;
 *  - **the flag and the +233 prefix.** The input now holds a national number
 *    (`24 118 4402`) and the country code is fixed furniture, so a rider
 *    cannot send `0244…` to an endpoint expecting `+233244…` and get a
 *    normalise error back for their trouble;
 *  - **a channel switch.** Phone or email, same code, same `request_id`. The
 *    FlashSMS sender for codes can be on hold and a rider's number can be out
 *    of credit; without a second door those riders simply cannot get in.
 *
 * The three chips on the plate are the board's shape with honest content —
 * see `AuthProofRow`. They are not the board's invented platform statistics.
 */
import { useState } from "react";
import { Keyboard, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  AuthCta,
  AuthHeader,
  AuthNote,
  AuthProofRow,
  AuthSheet,
  AuthTabs,
  FieldLabel,
  FieldShell,
  FieldTick,
  GhanaFlag,
  MailIcon,
  PersonIcon,
} from "@/components/auth/AuthChrome";
import { ErrorCard } from "@/components/kit";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { startSignIn } from "@/lib/riderAuthApi";
import { getApiBase } from "@/lib/apiBase";

type Mode = "sign_in" | "apply";
type Channel = "phone" | "email";

/** `24 118 4402` as the rider types `241184402`. Display only. */
function groupNational(digits: string): string {
  const d = digits.slice(0, 9);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)} ${d.slice(2)}`;
  return `${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5)}`;
}

/**
 * National digits from whatever was typed.
 *
 * Riders write their number four ways and all four are the same number, so
 * `0244118440`, `+233244118440`, `233244118440` and `244118440` all come out
 * as the nine national digits the `+233` prefix is already showing.
 */
function nationalDigits(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("233")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 9);
}

const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

export default function SignInScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api } = useRiderAuth();

  const [mode, setMode] = useState<Mode>("sign_in");
  const [channel, setChannel] = useState<Channel>("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const applying = mode === "apply";
  const digits = nationalDigits(phone);
  const phoneReady = digits.length === 9;
  const emailReady = looksLikeEmail(email);
  const addressReady = channel === "email" ? emailReady : phoneReady;
  const nameReady = !applying || name.trim().length > 1;
  const ready = addressReady && nameReady;

  const submit = async () => {
    if (!ready || busy) return;
    Keyboard.dismiss();
    setBusy(true);
    setError("");

    const result = await startSignIn(
      api,
      channel === "email" ? { email: email.trim() } : { phone: `+233${digits}` },
      applying ? "apply" : "sign_in",
    );
    setBusy(false);

    if (result.ok === false) {
      // Two failures are worth naming over the served wording, because neither
      // is about the rider's number and both read exactly like one:
      //
      //  404 — the app is pointed at a server with no rider sign-in on it.
      //  0   — nothing answered at all (`request` returns status 0 for a
      //        network error), which on a dev build is almost always Django
      //        not running, or `localhost` meaning the phone rather than the
      //        laptop.
      //
      // The host is named only in a dev bundle: `__DEV__` is compiled out of a
      // release, so a rider never reads a URL, and the string is built from
      // `getApiBase()` rather than the env name so it shows what the app
      // actually resolved — which is the thing in doubt.
      setError(
        result.status === 404
          ? `This app is pointed at a server with no rider sign-in on it yet${
              __DEV__ ? ` (${getApiBase()})` : ""
            }. Check EXPO_PUBLIC_API_BASE_URL.`
          : result.status === 0 && __DEV__
            ? `Could not reach ${getApiBase()}. Is the backend running, and reachable from this device?`
            : // 429. The sign-in endpoints are capped per IP because every one
              // of them can send an SMS the platform pays for. DRF's own
              // wording ("Request was throttled. Expected available in 55
              // seconds") reads like a rejection of the number, which is the
              // one thing it does not mean.
              result.status === 429
              ? "Too many codes asked for from this connection. Wait about a minute, then try again — your number is fine."
              : result.message,
      );
      return;
    }

    // `request_id` is the handle for the whole attempt — verify and resend both
    // take it, not the address. The address comes back masked, for display.
    router.push({
      pathname: "/(auth)/verify",
      params: {
        requestId: result.data.request_id,
        destination:
          result.data.destination ||
          (channel === "email" ? email.trim() : `+233 ${groupNational(digits)}`),
        channel: result.data.channel,
        resendIn: String(result.data.resend_in_seconds),
        codeLength: String(result.data.code_length),
        smsSent: result.data.sms_sent ? "1" : "0",
        note: result.data.note,
        mode,
        name: applying ? name.trim() : "",
      },
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.canvas }}>
      <AuthHeader
        onBack={() => router.replace("/(onboarding)/welcome")}
        onHelp={() => router.push("/(rider)/help")}
        title={applying ? "Ride with AYP" : "Welcome back"}
        subtitle={
          applying
            ? "A name, a number and one code. AYP support checks the rest — most riders hear back the same day."
            : "Enter the number on your rider account and we will send you a code."
        }
      >
        {/* The board's chip row. Shape from the board, content that is true
            without asking a server — see `AuthProofRow`. */}
        <AuthProofRow
          items={[
            { value: "6-digit", label: "SIGN-IN CODE" },
            { value: "10 min", label: "CODE VALIDITY" },
            { value: "None", label: "PASSWORDS" },
          ]}
        />
      </AuthHeader>

      <AuthSheet>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 12, paddingBottom: 4, flexGrow: 1 }}
        >
          <AuthTabs<Mode>
            value={mode}
            onChange={(next) => {
              setMode(next);
              setError("");
            }}
            options={[
              { value: "sign_in", label: "Sign in" },
              { value: "apply", label: "Apply to ride" },
            ]}
          />

          {error ? <ErrorCard message={error} /> : null}

          {applying ? (
            <View>
              <FieldLabel>FULL NAME · AS ON YOUR GHANA CARD</FieldLabel>
              <FieldShell active={name.trim().length > 1} paddingRight={12}>
                <PersonIcon />
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Kwame Mensah"
                  placeholderTextColor={t.faint}
                  autoCapitalize="words"
                  autoComplete="name"
                  accessibilityLabel="Full name"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 52,
                    fontFamily: t.fontFamily.montserrat,
                    fontSize: 15,
                    color: t.ink,
                  }}
                />
              </FieldShell>
            </View>
          ) : null}

          {/* Phone or email. One control, because they are the same request
              with a different carrier — not two sign-in systems. */}
          <View style={{ gap: 6 }}>
            <FieldLabel>SEND MY CODE BY</FieldLabel>
            <AuthTabs<Channel>
              compact
              value={channel}
              onChange={(next) => {
                setChannel(next);
                setError("");
              }}
              options={[
                { value: "phone", label: "Text message" },
                { value: "email", label: "Email" },
              ]}
            />
          </View>

          {channel === "phone" ? (
            <View>
              <FieldLabel>PHONE NUMBER</FieldLabel>
              <FieldShell active={phoneReady}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                  <GhanaFlag />
                  <Text
                    style={{
                      fontFamily: t.fontFamily.montserrat,
                      fontSize: 16,
                      color: t.ink,
                    }}
                  >
                    +233
                  </Text>
                  <View style={{ width: 1, height: 22, backgroundColor: t.borderSoft }} />
                </View>
                <TextInput
                  value={groupNational(digits)}
                  onChangeText={(value) => setPhone(nationalDigits(value))}
                  placeholder="24 118 4402"
                  placeholderTextColor={t.faint}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  accessibilityLabel="Phone number, without the country code"
                  // The keyboard's own key sends the code. The CTA sits at the
                  // foot of the sheet and the sheet now lifts above the
                  // keyboard, but a rider who has just typed their number
                  // should not have to go looking for a button at all.
                  returnKeyType="send"
                  enterKeyHint="send"
                  onSubmitEditing={() => {
                    if (ready) void submit();
                  }}
                  style={{
                    flex: 1,
                    // `minWidth: 0` is the board's own `min-width: 0`, and it
                    // is load-bearing: without it a flex child will not shrink
                    // below its content, so the 19px number pushed the green
                    // tick clean off the right edge of the field.
                    minWidth: 0,
                    minHeight: 56,
                    fontFamily: t.fontFamily.montserratExtraBold,
                    fontSize: 19,
                    letterSpacing: 0.6,
                    color: t.ink,
                  }}
                />
                <FieldTick show={phoneReady} />
              </FieldShell>
            </View>
          ) : (
            <View>
              <FieldLabel>EMAIL ADDRESS</FieldLabel>
              <FieldShell active={emailReady}>
                <MailIcon />
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={t.faint}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  accessibilityLabel="Email address"
                  returnKeyType="send"
                  enterKeyHint="send"
                  onSubmitEditing={() => {
                    if (ready) void submit();
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 56,
                    fontFamily: t.fontFamily.montserrat,
                    fontSize: 16,
                    color: t.ink,
                  }}
                />
                <FieldTick show={emailReady} />
              </FieldShell>
              <Text
                style={{
                  marginTop: 7,
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: 11,
                  lineHeight: 16,
                  color: t.muted,
                }}
              >
                {applying
                  ? "We will still need a phone number before you can be dispatched — you give it on the next form."
                  : "Use the address on your rider account. Deliveries themselves are still dispatched to your phone."}
              </Text>
            </View>
          )}

          <View style={{ flex: 1 }} />

          <AuthCta
            label={busy ? "Sending…" : applying ? "Send my code" : "Sign in"}
            onPress={() => void submit()}
            disabled={!ready}
            busy={busy}
          />

          <AuthNote>
            {applying
              ? "Your Ghana Card and licence upload after approval, into private storage only AYP support can open. We never show your documents to a pharmacy or a customer."
              : "Riders sign in through this app only. The AYP web portal turns a rider login away — that is by design, not a fault."}
          </AuthNote>
        </ScrollView>
      </AuthSheet>

      {/* The sheet runs to the bottom edge, so the home indicator sits on
          sheet white rather than on the canvas behind it. */}
      <SafeAreaView edges={["bottom"]} style={{ backgroundColor: t.surface }} />
    </View>
  );
}
