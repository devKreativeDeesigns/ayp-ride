/**
 * Self-application. Board 07's "apply" path, second half.
 *
 * Collects **exactly the fields support or a pharmacy would fill** — the three
 * creation paths differ only in whether the result needs approval, never in
 * what is asked (contract §2). Keeping one field set is what makes the three
 * paths comparable when support reviews them side by side.
 *
 * The vehicle section is a **matrix, not a field list** (contract §5): a
 * bicycle rider gives the name of the bike and its colour and nothing else; a
 * motorbike or car rider gives brand, model, year and plate. Which fields are
 * required comes from `GET /v1/rider/auth/vehicle-options/` — so adding a
 * vehicle class is a backend change and this file does not move.
 *
 * ## Two things this screen got wrong, worth not repeating
 *
 * **The vehicle class could not be changed.** The catalogue was loaded in a
 * `useEffect` that listed `vehicleType` in its dependencies *and* reset
 * `vehicleType` to the catalogue's first entry on every response. Tapping
 * "Car" therefore fetched the car catalogue, which snapped the selection back
 * to Motorcycle, which fetched again — a loop, with the radio nailed to the
 * first class in the list. Each turn of it was one more request against
 * `rider_auth` (12/min per IP), so the form threw "Request was throttled,
 * expected available in 55 seconds" after a few taps and stayed dead for the
 * minute. The catalogue now loads through `useApiQuery`, keyed on the chosen
 * class: React Query dedupes and caches it, and **nothing writes the selection
 * except the rider**.
 *
 * **Brands, models, years and colours were free text.** The server serves a
 * catalogue precisely so that two riders on the same bike cannot spell it two
 * ways; a text box next to it throws that away. They are pickers now, built
 * from the payload, with the plate left as text because a plate is not a
 * catalogue.
 *
 * ## The documents are taken here
 *
 * Section 3 used to be a **list of what the rider would be asked for next**,
 * and the asking happened on `/documents` after the application was in. Two
 * screens, two sittings, and the second one is the one a rider abandons:
 * everything that holds up an approval lives there, so an application with no
 * papers behind it is an application nobody can act on.
 *
 * So the photographs are taken on this form, held locally, and sent the
 * moment the application comes back with a session — which it now does, since
 * `apply` issues tokens (contract §"four outcomes"). `/documents` is still
 * there and is still where a rider returns for whatever is left; this form
 * just means there is usually nothing left.
 *
 * **One kind can want two photographs.** A Ghana Card and a licence are one
 * row on the server with a front and a back, so the tiles are keyed
 * `kind:side` and the upload names its `side` — a back sent without it
 * overwrites the front.
 */
import { useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  AuthCta,
  AuthHeader,
  AuthNote,
  AuthProofRow,
  AuthSheet,
  CheckIcon,
  FieldLabel,
  FieldShell,
  FieldTick,
  GhanaFlag,
  MailIcon,
  PersonIcon,
  SectionHeading,
  VehicleGlyph,
} from "@/components/auth/AuthChrome";
import { ErrorCard, Loading } from "@/components/kit";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { useApiQuery, qk } from "@/lib/useApi";
import { applyAsRider, type RiderApplicationBody } from "@/lib/riderAuthApi";
import {
  fetchVehicleOptions,
  uploadRiderDocument,
  type DocumentSide,
  type VehicleDocumentOption,
  type VehicleOption,
  type VehicleOptions,
  type VehicleType,
} from "@/lib/riderProfileApi";
import {
  PhotoTile,
  photoKey,
  useDocumentCapture,
  type CapturedPhoto,
} from "@/components/DocumentCapture";

/* ------------------------------------------------------------------ parts */

/** A plain bordered text field in the sheet's idiom, not the kit's. */
function Field({
  label,
  value,
  onChange,
  placeholder,
  keyboard,
  autoCapitalize = "words",
  icon,
  ready,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  keyboard?: "numeric" | "phone-pad" | "email-address";
  autoCapitalize?: "none" | "words" | "characters";
  icon?: React.ReactNode;
  ready?: boolean;
  error?: string;
  hint?: string;
}) {
  const t = useTheme();
  /**
   * So the whole bordered box focuses the input, not just the glyphs.
   *
   * Read only inside the press handler — never during render — which is what
   * the React Compiler's `refs` rule is about.
   */
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <View>
      <FieldLabel>{label.toUpperCase()}</FieldLabel>
      <FieldShell
        active={!!ready}
        tone={error ? "bad" : "idle"}
        paddingRight={6}
        onPress={() => input.current?.focus()}
      >
        {icon ?? null}
        <TextInput
          ref={input}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={t.faint}
          keyboardType={keyboard ?? "default"}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          accessibilityLabel={label}
          // The field keeps the keyboard and the caret until the rider taps
          // somewhere else. Nothing on this form moves focus on its own: a
          // form that jumps to the next box mid-word is a form that records
          // half a name in the wrong field.
          blurOnSubmit={false}
          submitBehavior="submit"
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 52,
            fontFamily: t.fontFamily.montserrat,
            fontSize: 15,
            color: t.ink,
          }}
        />
        <FieldTick show={!!ready} />
      </FieldShell>
      {error || hint ? (
        <Text
          style={{
            marginTop: 6,
            fontFamily: t.fontFamily.montserrat,
            fontSize: 11,
            lineHeight: 16,
            color: error ? t.bad : t.muted,
          }}
        >
          {error || hint}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A row of catalogue choices.
 *
 * Horizontal rather than wrapped: the motorcycle list is eight brands and some
 * have a dozen models, and a wrapped grid of that pushes the plate field —
 * the one field the server actually requires — below the fold.
 */
function ChipRow({
  label,
  options,
  value,
  onPick,
  empty,
}: {
  label: string;
  options: { key: string; label: string }[];
  value: string;
  onPick: (value: string) => void;
  empty?: string;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 7 }}>
      <FieldLabel>{label.toUpperCase()}</FieldLabel>
      {options.length === 0 ? (
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: 11,
            color: t.faint,
          }}
        >
          {empty ?? "Nothing to choose here."}
        </Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 7, paddingRight: 8 }}
        >
          {options.map((option) => {
            const on = option.key === value;
            return (
              <Pressable
                key={option.key}
                onPress={() => onPick(on ? "" : option.key)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={option.label}
                style={{
                  paddingHorizontal: 14,
                  minHeight: 40,
                  justifyContent: "center",
                  borderRadius: 13,
                  borderWidth: 1.5,
                  borderColor: on ? t.brand.blue : t.borderSoft,
                  backgroundColor: on ? t.category.deliveryTint : t.surface,
                }}
              >
                <Text
                  style={{
                    fontFamily: on
                      ? t.fontFamily.montserratExtraBold
                      : t.fontFamily.montserrat,
                    fontSize: 13,
                    color: on ? t.brand.blue : t.ink,
                  }}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

/** The colour swatches, drawn in the colour they name. */
function ColourRow({
  colours,
  value,
  onPick,
}: {
  colours: VehicleOptions["colours"];
  value: string;
  onPick: (label: string) => void;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 7 }}>
      <FieldLabel>COLOUR</FieldLabel>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 9, paddingRight: 8, paddingVertical: 2 }}
      >
        {colours.map((colour) => {
          const on = colour.label === value;
          return (
            <Pressable
              key={colour.id || colour.code}
              onPress={() => onPick(on ? "" : colour.label)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={colour.label}
              style={{ alignItems: "center", gap: 4, width: 54 }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 12,
                  backgroundColor: colour.hex || t.surfaceSunken,
                  borderWidth: on ? 2.5 : 1.5,
                  borderColor: on ? t.brand.blue : t.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {on ? (
                  <CheckIcon
                    size={16}
                    // A tick in the swatch's own ink would vanish on it.
                    colour={colour.hex?.toLowerCase() === "#f9fafb" ? t.ink : "#FFFFFF"}
                  />
                ) : null}
              </View>
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: 10,
                  color: on ? t.brand.blue : t.muted,
                }}
              >
                {colour.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/* ----------------------------------------------------------------- screen */

export default function ApplyScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api, signIn } = useRiderAuth();
  /**
   * The verified sign-in request. It is the proof the number belongs to this
   * applicant, which is why the form does not ask for the number again and
   * there is no second code to type. Without it the server refuses the
   * application, so the screen says so rather than letting them fill a form
   * that cannot be sent.
   */
  const { requestId, name, channel } = useLocalSearchParams<{
    requestId?: string;
    /** Carried from the sign-in screen's apply tab, so it is not typed twice. */
    name?: string;
    /** `email` when the code went to an address: then a number is owed here. */
    channel?: string;
  }>();
  /**
   * An applicant who verified by **email** has no number on the verified
   * request, and the platform dispatches to a number — so this form asks for
   * one, and the server checks it is not already somebody's.
   */
  const owesPhone = channel === "email";

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  /**
   * The application was taken but no session came back.
   *
   * It is a **finished** application, not a failure, and the screen used to
   * treat it as one: it showed a red card over a form still full of answers,
   * and the only thing a rider could do with that form was send it again —
   * which the server then refused, correctly, with "this number already rides
   * for the platform". So the form is replaced by what actually happened, in
   * the server's own words.
   */
  const [sent, setSent] = useState<{ note: string; next: string } | null>(null);

  const [form, setForm] = useState<Record<string, string>>({
    full_name: typeof name === "string" ? name : "",
    phone_number: "",
    email: "",
    city: "",
    home_area: "",
    vehicle_colour: "",
    bike_name: "",
    vehicle_brand: "",
    vehicle_model: "",
    year_of_make: "",
    vehicle_plate: "",
  });
  /**
   * The rider's choice, and **only** the rider's choice. Nothing in the data
   * path writes it — see the note at the top of the file.
   */
  const [vehicleType, setVehicleType] = useState<VehicleType>("motorcycle");

  /**
   * The photographs, keyed `kind:side`, held on the phone until there is an
   * account to attach them to. Nothing leaves the device before the
   * application is accepted: an upload needs a rider row to hang off, and a
   * half-sent set belonging to nobody is the thing that cannot be cleaned up.
   */
  const [photos, setPhotos] = useState<Record<string, CapturedPhoto>>({});
  /** Card and certificate numbers, keyed by kind, for the kinds that print one. */
  const [references, setReferences] = useState<Record<string, string>>({});
  /** `{done, total}` while the photographs go up, for the CTA to count out. */
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);
  const { capture, notify, sheet } = useDocumentCapture();

  const set = (key: string) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  /**
   * The catalogue, per class.
   *
   * `vehicle_types` is the same whichever class is asked for; `documents` is
   * not — a car owes a roadworthy and a bicycle owes no insurance — so the key
   * carries the class and React Query keeps one cached copy of each. The open
   * endpoint is used because an applicant has no token yet and cannot get one
   * before they are a rider; the gated path 401s there.
   */
  const catalogue = useApiQuery<VehicleOptions>(
    [...qk.vehicleOptions, "apply", vehicleType],
    (f) => fetchVehicleOptions(f, vehicleType, { open: true }),
    // The key carries the class, so picking a different one is a different
    // query. Without this the whole vehicle section — every field in it —
    // unmounts while the new catalogue loads, and a rider half-way through
    // their plate loses the box they were typing in.
    { keepPrevious: true },
  );
  const options = catalogue.data;

  const activeVehicle: VehicleOption | undefined = useMemo(
    () => options?.vehicle_types.find((v) => v.code === vehicleType),
    [options, vehicleType],
  );

  /**
   * The matrix in action: the server names the required fields, so this list is
   * whatever the backend says it is for the chosen vehicle.
   */
  const requiredVehicleFields = activeVehicle?.required_fields ?? [];
  const optionalVehicleFields = activeVehicle?.optional_fields ?? [];
  const vehicleFields = [...requiredVehicleFields, ...optionalVehicleFields];
  const wants = (key: string) => vehicleFields.includes(key);
  const isRequired = (key: string) => requiredVehicleFields.includes(key);

  const brands = useMemo(() => activeVehicle?.brands ?? [], [activeVehicle]);
  const models = useMemo(
    () => brands.find((b) => b.name === form.vehicle_brand)?.models ?? [],
    [brands, form.vehicle_brand],
  );

  const requiredDocuments = useMemo(
    () => (options?.documents ?? []).filter((d) => d.required),
    [options],
  );

  /**
   * One tile per **photograph**, not per kind: a Ghana Card is one row on the
   * server and two pictures in the hand.
   */
  const photoSlots = useMemo(() => {
    const slots: { doc: VehicleDocumentOption; side: DocumentSide; label: string; hint: string }[] =
      [];
    for (const doc of requiredDocuments) {
      slots.push({
        doc,
        side: "front",
        label: doc.two_sided ? `${doc.label} · ${doc.front_label}` : doc.label,
        hint: doc.two_sided ? doc.front_hint : doc.hint,
      });
      if (doc.two_sided) {
        slots.push({
          doc,
          side: "back",
          label: `${doc.label} · ${doc.back_label}`,
          hint: doc.back_hint,
        });
      }
    }
    return slots;
  }, [requiredDocuments]);

  const photosTaken = photoSlots.filter((slot) => photos[photoKey(slot.doc.kind, slot.side)]).length;
  const photosWanted = photoSlots.length;

  /**
   * Documents whose **front** has been photographed but whose printed number
   * has not been typed.
   *
   * `RiderDocumentUploadSerializer.validate()` refuses exactly this pair —
   * "the upload is the evidence, the number is the claim" — so sending it
   * anyway buys a 400 per picture. The rider has the card in their hand and
   * the field on this screen, so the honest place to stop is here, not in a
   * failure report after the application has gone.
   *
   * Only the front: the back on its own is a second picture of a card whose
   * number is already on the row, and the backend waives it there.
   */
  const missingReferences = useMemo(
    () =>
      requiredDocuments.filter(
        (doc) =>
          doc.wants_reference &&
          Boolean(photos[photoKey(doc.kind, "front")]) &&
          !(references[doc.kind] ?? "").trim(),
      ),
    [requiredDocuments, photos, references],
  );
  /**
   * The photographs are **not** a bar on sending the application.
   *
   * An applicant standing in the street with one bar of signal should be able
   * to get the application in and finish the pictures from `/documents` on
   * wifi. Blocking here is what sends them away to "do it properly later",
   * and later does not come. The screen says what is still wanted instead.
   */
  const documentsComplete = photosWanted > 0 && photosTaken === photosWanted;

  const pickPhoto = async (kind: string, side: DocumentSide, label: string) => {
    const shot = await capture(label);
    if (!shot) return;
    setPhotos((prev) => ({ ...prev, [`${kind}:${side}`]: shot }));
  };

  // The number was proved by the code the rider just typed, so it is not asked
  // for again — the server reads it off the verified request. The Ghana Card
  // *number* goes in with its photograph, where an approver can compare the
  // two; typing it here and photographing it there would be two records of the
  // same thing with nothing reconciling them.
  const nameReady = form.full_name.trim().length > 1;
  const phoneReady = form.phone_number.replace(/\D/g, "").length >= 9;
  const identityComplete = nameReady && (!owesPhone || phoneReady);

  const vehicleComplete = requiredVehicleFields.every(
    (key) => (form[key] ?? "").trim().length > 0,
  );

  const submit = async () => {
    if (busy) return;

    // A photographed card with no number typed under it is a 400 waiting to
    // happen, and the photograph only lives in this screen's state — walking
    // on would lose it. Named in the backend's own label for the field.
    if (missingReferences.length) {
      setError(
        missingReferences.length === 1
          ? `${missingReferences[0].label}: type the number printed on it. It goes up with the photograph, so the approver can compare the two.`
          : "Type the printed number under each card you photographed — each one goes up with its picture.",
      );
      setFieldErrors(
        Object.fromEntries(
          missingReferences.map((doc) => [
            doc.reference_label || doc.label,
            "Wanted with the front photograph.",
          ]),
        ),
      );
      return;
    }

    setBusy(true);
    setError("");
    setFieldErrors({});

    const body: RiderApplicationBody = {
      request_id: requestId ?? "",
      full_name: form.full_name.trim(),
      ...(owesPhone ? { phone_number: form.phone_number.trim() } : {}),
      email: form.email.trim() || undefined,
      city: form.city.trim() || undefined,
      home_area: form.home_area.trim() || undefined,
      vehicle_type: vehicleType,
      // Only send what this vehicle class actually asks for — a bicycle
      // application carrying an empty `vehicle_plate` invites a 400, and a
      // motorcycle carrying a stale `bike_name` from a class the rider tried
      // and moved off records a bike that does not exist.
      ...(wants("vehicle_colour") && form.vehicle_colour.trim()
        ? { vehicle_colour: form.vehicle_colour.trim() }
        : {}),
      ...(wants("bike_name") && form.bike_name.trim()
        ? { bike_name: form.bike_name.trim() }
        : {}),
      ...(wants("vehicle_brand") && form.vehicle_brand.trim()
        ? { vehicle_brand: form.vehicle_brand.trim() }
        : {}),
      ...(wants("vehicle_model") && form.vehicle_model.trim()
        ? { vehicle_model: form.vehicle_model.trim() }
        : {}),
      ...(wants("year_of_make") && form.year_of_make.trim()
        ? { year_of_make: Number(form.year_of_make.trim()) }
        : {}),
      ...(wants("vehicle_plate") && form.vehicle_plate.trim()
        ? { vehicle_plate: form.vehicle_plate.trim() }
        : {}),
    };

    const result = await applyAsRider(api, body);
    setBusy(false);

    if (result.ok === false) {
      // 429 is the one failure whose served wording helps nobody: DRF says
      // "Request was throttled. Expected available in 55 seconds", which reads
      // to an applicant as though their application was rejected.
      setError(
        result.status === 429
          ? "Too many tries from this connection just now. Wait about a minute and send it again — nothing you typed is lost."
          : result.message,
      );
      if (result.fieldErrors) setFieldErrors(result.fieldErrors);
      return;
    }

    const { tokens, rider, access, next } = result.data;
    if (!tokens) {
      // No login came back. Served copy first — `access.note` is the sentence
      // the backend acted on — with a fallback for a server that sends none.
      setSent({
        note:
          access.note ||
          "Your application is in. Support checks it by hand, and we will text you the moment there is a decision.",
        next: next || "Sign in with this number once you hear from us.",
      });
      return;
    }
    await signIn(tokens, rider);

    // Now, and only now, the photographs: an upload needs a rider row to hang
    // off, and `signIn` is what puts the token behind `api`.
    const failures = await sendPhotos();
    if (failures.length) {
      // The application is in and the session is live, so this is not an
      // error state for the form — it is a report. `/documents` is where the
      // rider retakes them, and it is the screen behind this sheet.
      notify({
        tone: "warn",
        badge: "Your application is in",
        title:
          failures.length === 1
            ? "One photograph did not go"
            : `${failures.length} photographs did not go`,
        body: `${failures.join("\n\n")}\n\nAdd them on the next screen — nothing else is lost.`,
      });
    }

    // `/documents` is the home of whatever is still missing — including
    // everything, if the rider skipped the camera, and nothing, if they did
    // not. It reads the server's own checklist rather than this screen's.
    router.replace("/documents");
  };

  /**
   * Sends every photograph that was taken, one at a time.
   *
   * Sequential rather than parallel on purpose: eight multipart uploads at
   * once on a Ghanaian mobile connection is how they all time out together,
   * and the counter in the CTA would be a lie. A failure is **not** fatal —
   * the rider has an account and a session by this point, and `/documents`
   * will show exactly which pictures did not land, so stopping the whole flow
   * to report one failed upload costs them the application they just made.
   *
   * It is **not** silent, though. `uploadRiderDocument` returns a `Result`
   * and never throws, and an earlier cut of this screen ignored that return:
   * every photograph of a document that carries a printed number came back
   * 400 (`reference_number: "Type the card number, as printed."`), the loop
   * walked on, and the rider landed on `/documents` to be told NOT UPLOADED
   * with nothing saying why. Whatever did not land is named here, in the
   * backend's own wording, and the caller shows it.
   */
  const sendPhotos = async (): Promise<string[]> => {
    const pending = photoSlots
      .map((slot) => ({ slot, photo: photos[photoKey(slot.doc.kind, slot.side)] }))
      .filter((entry): entry is { slot: (typeof photoSlots)[number]; photo: CapturedPhoto } =>
        Boolean(entry.photo),
      );
    if (pending.length === 0) return [];

    const failures: string[] = [];
    setSending({ done: 0, total: pending.length });
    for (let i = 0; i < pending.length; i += 1) {
      const { slot, photo } = pending[i];
      const result = await uploadRiderDocument(api, {
        kind: slot.doc.kind,
        side: slot.side,
        uri: photo.uri,
        mimeType: photo.mimeType,
        fileName: photo.fileName,
        // The number printed on the card goes up **with** the picture, so an
        // approver compares the two and a mismatch is the signal.
        referenceNumber: references[slot.doc.kind]?.trim() || undefined,
      });
      if (result.ok === false) {
        failures.push(`${slot.label}: ${result.message}`);
      }
      setSending({ done: i + 1, total: pending.length });
    }
    setSending(null);
    return failures;
  };

  /* ------------------------------------------------------------- guards */

  if (sent) {
    return (
      <View style={{ flex: 1, backgroundColor: t.canvas }}>
        <AuthHeader
          height={250}
          title="Your application is in"
          subtitle="AYP support checks every application by hand."
        >
          <AuthProofRow
            items={[
              { value: "Received", label: "YOUR APPLICATION" },
              { value: "By hand", label: "EVERY CHECK" },
              { value: "By text", label: "HOW WE ANSWER" },
            ]}
          />
        </AuthHeader>
        <AuthSheet>
          <SectionHeading title="What happens now" />
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: 13,
              lineHeight: 20,
              color: t.ink,
            }}
          >
            {sent.note}
          </Text>
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: 12,
              lineHeight: 18,
              color: t.muted,
            }}
          >
            {sent.next}
          </Text>
          <View style={{ flex: 1 }} />
          <AuthCta
            label="Back to sign in"
            onPress={() => router.replace("/(auth)/sign-in")}
            icon="check"
            tone="done"
          />
          <AuthNote>
            Do not send a second application on this number — it is already on the list, and a
            duplicate only slows the check down.
          </AuthNote>
        </AuthSheet>
        <SafeAreaView edges={["bottom"]} style={{ backgroundColor: t.surface }} />
      </View>
    );
  }

  if (!requestId) {
    return (
      <View style={{ flex: 1, backgroundColor: t.canvas }}>
        <AuthHeader
          onBack={() => router.replace("/(auth)/sign-in")}
          title="Apply to ride"
          subtitle="We need to know the number is yours before we can take an application."
        />
        <AuthSheet>
          <ErrorCard message="Start from your phone number so we can send you a code first." />
          <AuthCta
            label="Back to sign in"
            onPress={() => router.replace("/(auth)/sign-in")}
          />
        </AuthSheet>
        <SafeAreaView edges={["bottom"]} style={{ backgroundColor: t.surface }} />
      </View>
    );
  }

  const ready = identityComplete && vehicleComplete && !!options;

  return (
    <View style={{ flex: 1, backgroundColor: t.canvas }}>
      <AuthHeader
        height={250}
        onBack={() => router.back()}
        onHelp={() => router.push("/(rider)/help")}
        title="Ride with AYP"
        subtitle="Your number is verified. Tell us who you are and what you ride — AYP support checks every application by hand."
      >
        <AuthProofRow
          items={[
            { value: "Verified", label: "YOUR NUMBER" },
            { value: "Step 2", label: "OF THREE" },
            { value: "Same day", label: "MOST DECISIONS" },
          ]}
        />
      </AuthHeader>

      <AuthSheet style={{ paddingTop: 14 }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 14, paddingBottom: 10 }}
        >
          {error ? <ErrorCard message={error} /> : null}

          {/* ------------------------------------------------- about you */}

          <SectionHeading step="1" title="About you" />

          <Field
            label="Full name · as on your Ghana Card"
            value={form.full_name}
            onChange={set("full_name")}
            placeholder="Kwame Mensah"
            icon={<PersonIcon />}
            ready={nameReady}
            error={fieldErrors.full_name}
          />

          {/* Only asked of an email applicant: an SMS applicant already proved
              a number with the code they typed, and the server reads it off
              the verified request rather than trusting the form. */}
          {owesPhone ? (
            <Field
              label="Phone number"
              value={form.phone_number}
              onChange={set("phone_number")}
              placeholder="024 118 4402"
              keyboard="phone-pad"
              autoCapitalize="none"
              icon={<GhanaFlag width={22} />}
              ready={phoneReady}
              error={fieldErrors.phone_number}
              hint="Deliveries are dispatched to this number."
            />
          ) : null}

          <Field
            label="Email (optional)"
            value={form.email}
            onChange={set("email")}
            placeholder="you@example.com"
            keyboard="email-address"
            autoCapitalize="none"
            icon={<MailIcon />}
            ready={/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())}
            error={fieldErrors.email}
          />

          <Field
            label="City or town"
            value={form.city}
            onChange={set("city")}
            placeholder="Accra"
            ready={form.city.trim().length > 1}
            error={fieldErrors.city}
          />

          <Field
            label="Which part of town (optional)"
            value={form.home_area}
            onChange={set("home_area")}
            placeholder="Osu"
            error={fieldErrors.home_area}
            hint="We offer you deliveries near here first."
          />

          {/* ---------------------------------------------- what you ride */}

          <SectionHeading
            step="2"
            title="What you ride"
            note={options?.note || "Pick your class first — the rest of this section changes with it."}
          />

          {catalogue.error && !options ? (
            <ErrorCard
              message={
                catalogue.error.includes("throttled")
                  ? "Too many tries from this connection just now. Wait about a minute, then tap Try again."
                  : catalogue.error
              }
              onRetry={catalogue.reload}
            />
          ) : null}

          {!options && catalogue.loading ? (
            <Loading label="Loading the vehicle list" />
          ) : null}

          {options ? (
            <>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {options.vehicle_types.map((v) => {
                  const on = v.code === vehicleType;
                  return (
                    <Pressable
                      key={v.code}
                      onPress={() => setVehicleType(v.code)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={v.label}
                      style={{
                        flex: 1,
                        paddingVertical: 13,
                        gap: 7,
                        alignItems: "center",
                        borderRadius: 16,
                        borderWidth: on ? 2 : 1.5,
                        borderColor: on ? t.brand.blue : t.borderSoft,
                        backgroundColor: on ? t.category.deliveryTint : t.surface,
                      }}
                    >
                      <VehicleGlyph code={v.code} colour={on ? t.brand.blue : t.muted} />
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: on
                            ? t.fontFamily.montserratExtraBold
                            : t.fontFamily.montserrat,
                          fontSize: 12,
                          color: on ? t.brand.blue : t.ink,
                        }}
                      >
                        {v.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* The catalogue is still refreshing for the class just picked.
                  Said out loud rather than freezing the section, because the
                  previous class's answer is what is on screen underneath. */}
              {catalogue.refreshing ? (
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserrat,
                    fontSize: 11,
                    color: t.muted,
                  }}
                >
                  Loading what a {activeVehicle?.label.toLowerCase() ?? "rider"} needs…
                </Text>
              ) : null}

              {wants("vehicle_brand") ? (
                <ChipRow
                  label="Brand"
                  options={brands.map((b) => ({ key: b.name, label: b.name }))}
                  value={form.vehicle_brand}
                  onPick={(next) =>
                    // A model belongs to a brand: changing the brand without
                    // clearing the model records a Honda Pulsar.
                    setForm((prev) => ({ ...prev, vehicle_brand: next, vehicle_model: "" }))
                  }
                  empty="No brands in the catalogue for this class yet."
                />
              ) : null}

              {wants("vehicle_model") ? (
                <ChipRow
                  label="Model"
                  options={models.map((m) => ({ key: m.name, label: m.name }))}
                  value={form.vehicle_model}
                  onPick={set("vehicle_model")}
                  empty={
                    form.vehicle_brand
                      ? "No models listed for that brand."
                      : "Pick a brand first."
                  }
                />
              ) : null}

              {wants("year_of_make") ? (
                <ChipRow
                  label="Year of make"
                  options={options.years.map((y) => ({ key: y, label: y }))}
                  value={form.year_of_make}
                  onPick={set("year_of_make")}
                />
              ) : null}

              {wants("vehicle_colour") ? (
                <ColourRow
                  colours={options.colours}
                  value={form.vehicle_colour}
                  onPick={set("vehicle_colour")}
                />
              ) : null}

              {wants("bike_name") ? (
                <Field
                  label="Name of the bike"
                  value={form.bike_name}
                  onChange={set("bike_name")}
                  placeholder="As written on the frame"
                  ready={form.bike_name.trim().length > 0}
                  error={fieldErrors.bike_name}
                />
              ) : null}

              {wants("vehicle_plate") ? (
                <Field
                  label={isRequired("vehicle_plate") ? "Number plate" : "Number plate (optional)"}
                  value={form.vehicle_plate}
                  onChange={(v) => set("vehicle_plate")(v.toUpperCase())}
                  placeholder="GR 1234-21"
                  autoCapitalize="characters"
                  ready={form.vehicle_plate.trim().length > 3}
                  error={fieldErrors.vehicle_plate}
                  hint={
                    isRequired("vehicle_plate")
                      ? "The one field we cannot take an application without."
                      : undefined
                  }
                />
              ) : null}

              {/* --------------------------------------------- documents */}

              <SectionHeading
                step="3"
                title="Your documents"
                note={
                  photosWanted === 0
                    ? "Nothing to send for this class."
                    : `${photosTaken} of ${photosWanted} photographs. They go into private storage only AYP support can open — never a pharmacy, never a customer.`
                }
              />

              {photoSlots.length === 0 ? (
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserrat,
                    fontSize: 12,
                    color: t.ok,
                  }}
                >
                  Nothing extra to upload for this — you can start as soon as you are approved.
                </Text>
              ) : (
                <View style={{ gap: 14 }}>
                  {requiredDocuments.map((doc) => {
                    const sides: DocumentSide[] = doc.two_sided ? ["front", "back"] : ["front"];
                    return (
                      <View key={doc.kind} style={{ gap: 8 }}>
                        <View style={{ gap: 2 }}>
                          <Text
                            style={{
                              fontFamily: t.fontFamily.montserratExtraBold,
                              fontSize: 12.5,
                              color: t.ink,
                            }}
                          >
                            {doc.label}
                          </Text>
                          {doc.hint ? (
                            <Text
                              style={{
                                fontFamily: t.fontFamily.montserrat,
                                fontSize: 11,
                                lineHeight: 15,
                                color: t.muted,
                              }}
                            >
                              {doc.hint}
                            </Text>
                          ) : null}
                        </View>

                        <View style={{ flexDirection: "row", gap: 10 }}>
                          {sides.map((side) => {
                            const label = doc.two_sided
                              ? side === "front"
                                ? doc.front_label
                                : doc.back_label
                              : doc.front_label;
                            const hint = doc.two_sided
                              ? side === "front"
                                ? doc.front_hint
                                : doc.back_hint
                              : "";
                            const key = photoKey(doc.kind, side);
                            return (
                              <PhotoTile
                                key={key}
                                label={label}
                                hint={hint}
                                required
                                photo={photos[key]}
                                onPick={() =>
                                  void pickPhoto(doc.kind, side, `${doc.label} · ${label}`)
                                }
                                onClear={() =>
                                  setPhotos((prev) => {
                                    const next = { ...prev };
                                    delete next[key];
                                    return next;
                                  })
                                }
                              />
                            );
                          })}
                          {/* A one-sided kind keeps the two-column rhythm
                              rather than stretching one tile across the
                              sheet, so the grid reads as a grid. */}
                          {sides.length === 1 ? <View style={{ flex: 1 }} /> : null}
                        </View>

                        {doc.wants_reference ? (
                          <Field
                            label={doc.reference_label || "Reference number"}
                            value={references[doc.kind] ?? ""}
                            onChange={(v) =>
                              setReferences((prev) => ({ ...prev, [doc.kind]: v.toUpperCase() }))
                            }
                            placeholder="As printed on the card"
                            autoCapitalize="characters"
                            ready={(references[doc.kind] ?? "").trim().length > 3}
                            error={
                              missingReferences.some((d) => d.kind === doc.kind)
                                ? "Wanted with the front photograph."
                                : undefined
                            }
                            hint="Typed as printed, so the approver can compare it with the photograph."
                          />
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )}

            </>
          ) : null}

          {/* ------------------------------------------ where jobs come from */}

          {/* Not a choice the rider makes. The platform decides which pool a
              new rider lands in, and support moves them. A switch here would
              look like a setting and change nothing. */}
          <View
            style={{
              padding: 13,
              borderRadius: 16,
              gap: 5,
              backgroundColor: t.category.deliveryTint,
            }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: 11,
                letterSpacing: 0.3,
                color: t.brand.blue,
              }}
            >
              WHERE YOUR JOBS COME FROM
            </Text>
            <Text
              style={{
                flex: 1,
                fontFamily: t.fontFamily.montserrat,
                fontSize: 11,
                lineHeight: 17,
                color: t.ink,
              }}
            >
              New riders join the platform pool, so you are offered deliveries from any pharmacy
              near you. If you ride for one pharmacy only, the office sets that up for you.
            </Text>
          </View>

          {/* Field errors the form has no field for — a server that rejected
              something this screen does not draw must still be readable. */}
          {Object.keys(fieldErrors).length ? (
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: 11,
                lineHeight: 17,
                color: t.bad,
              }}
            >
              {Object.entries(fieldErrors)
                .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
                .join("\n")}
            </Text>
          ) : null}

          <AuthCta
            label={
              sending
                ? `Sending photo ${sending.done + 1} of ${sending.total}…`
                : busy
                  ? "Sending…"
                  : photosTaken > 0
                    ? `Send my application and ${photosTaken} photo${photosTaken === 1 ? "" : "s"}`
                    : "Send my application"
            }
            onPress={() => void submit()}
            disabled={!ready}
            busy={busy || Boolean(sending)}
            icon={documentsComplete ? "check" : "arrow"}
            tone={documentsComplete ? "done" : "blue"}
          />

          {!ready && options ? (
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: 11,
                lineHeight: 16,
                color: t.muted,
              }}
            >
              {!nameReady
                ? "Your full name, as it is on your Ghana Card, to carry on."
                : owesPhone && !phoneReady
                  ? "We need a phone number to dispatch deliveries to."
                  : `A ${activeVehicle?.label.toLowerCase() ?? "vehicle"} needs its ${requiredVehicleFields
                      .map((k) => k.replace(/^vehicle_/, "").replace(/_/g, " "))
                      .join(" and ")}.`}
            </Text>
          ) : null}

          {/* Said once, plainly, under the button rather than beside every
              tile: a rider handing over a photograph of their Ghana Card is
              owed a straight answer about where it goes. */}
          <AuthNote>
            {photosWanted > 0 && photosTaken < photosWanted
              ? `You can send the application now and add the last ${
                  photosWanted - photosTaken
                } photograph${photosWanted - photosTaken === 1 ? "" : "s"} straight after — we will take you there. Your documents go into private storage only AYP support can open; never a pharmacy, never a customer.`
              : "Your documents go into private storage only AYP support can open. We never show them to a pharmacy or a customer."}
          </AuthNote>
        </ScrollView>
      </AuthSheet>

      <SafeAreaView edges={["bottom"]} style={{ backgroundColor: t.surface }} />

      {/* The source chooser and every notice the capture flow raises, drawn
          in the sheet's own idiom rather than the platform's alert box. */}
      {sheet}
    </View>
  );
}
