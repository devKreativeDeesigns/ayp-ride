/**
 * Self-application. Board 07's "apply" path.
 *
 * Collects **exactly the fields an admin or a pharmacy would fill** — the three
 * creation paths differ only in whether the result needs approval, never in
 * what is asked (contract §2). Keeping one field set is what makes the three
 * paths comparable when an admin reviews them side by side.
 *
 * The vehicle section is a **matrix, not a field list** (contract §5): a
 * bicycle rider gives the name of the bike and its colour and nothing else; a
 * motorbike or car rider gives brand, model, year and plate. Which fields are
 * required comes from `GET /v1/delivery/vehicle-options/` — so adding a vehicle
 * class is a backend change and this file does not move.
 */
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  Loading,
  MetaLabel,
  PrimaryButton,
  Row,
  Screen,
  ScreenHeader,
} from "@/components/kit";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { applyAsRider, type RiderApplicationBody } from "@/lib/riderAuthApi";
import {
  fetchVehicleOptions,
  type VehicleOption,
  type VehicleOptions,
  type VehicleType,
} from "@/lib/riderProfileApi";

/** Labels for every field the matrix can require. */
const FIELD_LABEL: Record<string, { label: string; placeholder: string; keyboard?: "numeric" }> = {
  vehicle_colour: { label: "Colour", placeholder: "Red" },
  bike_name: { label: "Name of the bike", placeholder: "As written on the frame" },
  vehicle_brand: { label: "Brand", placeholder: "Honda" },
  vehicle_model: { label: "Model", placeholder: "CB125" },
  year_of_make: { label: "Year of make", placeholder: "2021", keyboard: "numeric" },
  vehicle_plate: { label: "Number plate", placeholder: "GR 1234-21" },
};

function Field({
  label,
  value,
  onChange,
  placeholder,
  keyboard,
  autoCapitalize = "words",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  keyboard?: "numeric" | "phone-pad" | "email-address";
  autoCapitalize?: "none" | "words" | "characters";
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 5 }}>
      <MetaLabel color={t.muted}>{label.toUpperCase()}</MetaLabel>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={t.faint}
        keyboardType={keyboard ?? "default"}
        autoCapitalize={autoCapitalize}
        accessibilityLabel={label}
        style={{
          minHeight: 46,
          borderRadius: t.radius.card,
          borderWidth: 1.5,
          borderColor: t.border,
          paddingHorizontal: 12,
          fontFamily: t.fontFamily.montserrat,
          fontSize: t.fontSize.bodyLg,
          color: t.ink,
          backgroundColor: t.surface,
        }}
      />
    </View>
  );
}

function Choice({
  label,
  note,
  selected,
  onPress,
}: {
  label: string;
  note?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        borderRadius: t.radius.card,
        borderWidth: 1.5,
        borderColor: selected ? t.brand.blue : t.border,
        backgroundColor: selected ? (t.mode === "dark" ? "#10243A" : "#F2F8FF") : t.surface,
        padding: 12,
        gap: 3,
      }}
    >
      <Row gap={8}>
        <View
          style={{
            width: 18,
            height: 18,
            borderRadius: 9,
            borderWidth: 2,
            borderColor: selected ? t.brand.blue : t.border,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {selected ? (
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.brand.blue }} />
          ) : null}
        </View>
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: t.fontSize.bodyLg,
            color: t.ink,
            flexShrink: 1,
          }}
        >
          {label}
        </Text>
      </Row>
      {note ? <Body style={{ paddingLeft: 26, fontSize: t.fontSize.small }}>{note}</Body> : null}
    </Pressable>
  );
}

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

  const [options, setOptions] = useState<VehicleOptions | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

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
  const [vehicleType, setVehicleType] = useState<VehicleType>("motorcycle");

  const set = (key: string) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    void (async () => {
      // Open copy of the catalogue: the applicant has no token yet.
      const result = await fetchVehicleOptions(api, vehicleType, { open: true });
      if (result.ok === false) {
        setLoadError(result.message);
        return;
      }
      setOptions(result.data);
      if (result.data.vehicle_types[0]) setVehicleType(result.data.vehicle_types[0].code);
    })();
    // Refetched when the class changes: which papers it owes is served per
    // vehicle type, so a rider switching from bicycle to car must see the
    // car's list, not the bicycle's.
  }, [api, vehicleType]);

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
  const requiredDocumentLabels = (options?.documents ?? [])
    .filter((d) => d.required)
    .map((d) => d.label);

  // The number was proved by the code the rider just typed, so it is not asked
  // for again — the server reads it off the verified request. The Ghana Card
  // *number* goes in with its photograph, where an approver can compare the
  // two; typing it here and photographing it there would be two records of the
  // same thing with nothing reconciling them.
  const identityComplete =
    form.full_name.trim().length > 1 &&
    (!owesPhone || form.phone_number.replace(/\D/g, "").length >= 9);

  const vehicleComplete = requiredVehicleFields.every(
    (key) => (form[key] ?? "").trim().length > 0,
  );

  const submit = async () => {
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
      vehicle_colour: form.vehicle_colour.trim() || undefined,
      // Only send what this vehicle class actually asks for — a bicycle
      // application carrying an empty `vehicle_plate` invites a 400.
      ...(form.bike_name.trim() ? { bike_name: form.bike_name.trim() } : {}),
      ...(form.vehicle_brand.trim() ? { vehicle_brand: form.vehicle_brand.trim() } : {}),
      ...(form.vehicle_model.trim() ? { vehicle_model: form.vehicle_model.trim() } : {}),
      ...(form.year_of_make.trim() ? { year_of_make: Number(form.year_of_make.trim()) } : {}),
      ...(form.vehicle_plate.trim() ? { vehicle_plate: form.vehicle_plate.trim() } : {}),
    };

    const result = await applyAsRider(api, body);
    setBusy(false);

    if (result.ok === false) {
      setError(result.message);
      if (result.fieldErrors) setFieldErrors(result.fieldErrors);
      return;
    }

    const { tokens, rider } = result.data;
    if (!tokens) {
      // The application was taken but no login came back. Say so rather than
      // dropping the rider on a screen that will 401 on its first call.
      setError(
        "Your application was received, but we could not sign you in. Call the office and they will finish it.",
      );
      return;
    }
    await signIn(tokens, rider);
    // Documents come next, never before the account exists — a half-finished
    // upload would have nowhere to live.
    router.replace("/documents");
  };

  if (loadError) {
    return (
      <Screen>
        <ScreenHeader title="Apply to ride" />
        <ErrorCard message={loadError} />
      </Screen>
    );
  }

  if (!requestId) {
    return (
      <Screen>
        <ScreenHeader title="Apply to ride" />
        <ErrorCard message="Start from your phone number so we can send you a code first." />
        <PrimaryButton label="Back to sign in" onPress={() => router.replace("/(auth)/sign-in")} />
      </Screen>
    );
  }

  if (!options) return <Screen><Loading label="Loading the form" /></Screen>;

  return (
    <Screen>
      <ScreenHeader
        title="Apply to ride"
        subtitle="An admin checks every application by hand. You will upload your documents straight after this."
      />

      {error ? <ErrorCard message={error} /> : null}

      <Card>
        <CardTitle>About you</CardTitle>
        <Field label="Full name" value={form.full_name} onChange={set("full_name")} placeholder="Kwame Mensah" />
        {/* Only asked of an email applicant: an SMS applicant already proved a
            number with the code they typed, and the server reads it off the
            verified request rather than trusting the form. */}
        {owesPhone ? (
          <Field
            label="Phone number"
            value={form.phone_number}
            onChange={set("phone_number")}
            placeholder="024 118 4402"
            keyboard="phone-pad"
            autoCapitalize="none"
          />
        ) : null}
        <Field
          label="Email (optional)"
          value={form.email}
          onChange={set("email")}
          placeholder="you@example.com"
          keyboard="email-address"
          autoCapitalize="none"
        />
        <Field label="City or town" value={form.city} onChange={set("city")} placeholder="Accra" />
        <Field
          label="Which part of town (optional)"
          value={form.home_area}
          onChange={set("home_area")}
          placeholder="Osu"
        />
        <Body style={{ fontSize: t.fontSize.small }}>
          You will photograph your Ghana Card next, and type the number printed on it there.
        </Body>
        {Object.keys(fieldErrors).length ? (
          <Body style={{ color: t.bad }}>
            {Object.entries(fieldErrors)
              .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
              .join("\n")}
          </Body>
        ) : null}
      </Card>

      <Card>
        <CardTitle>What you ride</CardTitle>
        {options.vehicle_types.map((v) => (
          <Choice
            key={v.code}
            label={v.label}
            selected={vehicleType === v.code}
            onPress={() => setVehicleType(v.code)}
          />
        ))}

        {requiredVehicleFields.map((key: string) => {
          const meta = FIELD_LABEL[key];
          if (!meta) return null;
          return (
            <Field
              key={key}
              label={meta.label}
              value={form[key] ?? ""}
              onChange={set(key)}
              placeholder={meta.placeholder}
              keyboard={meta.keyboard}
              autoCapitalize={key === "vehicle_plate" ? "characters" : "words"}
            />
          );
        })}

        {optionalVehicleFields.map((key: string) => {
          const meta = FIELD_LABEL[key];
          if (!meta) return null;
          return (
            <Field
              key={key}
              label={`${meta.label} (optional)`}
              value={form[key] ?? ""}
              onChange={set(key)}
              placeholder={meta.placeholder}
              keyboard={meta.keyboard}
            />
          );
        })}

        {/* Which papers this class owes is the server's list, fetched for the
            chosen vehicle — a car owes a roadworthy and a bicycle owes no
            insurance, so it is not a fixed four. */}
        {requiredDocumentLabels.length === 0 ? (
          <Body style={{ color: t.ok }}>
            Nothing extra to upload for this — you can start as soon as you are approved.
          </Body>
        ) : (
          <Body style={{ fontSize: t.fontSize.small }}>
            {`You will need to upload: ${requiredDocumentLabels.join(", ")}.`}
          </Body>
        )}
      </Card>

      <Card>
        <CardTitle>Where your jobs come from</CardTitle>
        {/* Not a choice the rider makes. The platform decides which pool a new
            rider lands in, and an admin moves them. A switch here would look
            like a setting and change nothing. */}
        <Body style={{ fontSize: t.fontSize.small }}>
          New riders join the platform pool, so you are offered deliveries from any pharmacy near
          you. If you ride for one pharmacy only, the office sets that up for you.
        </Body>
      </Card>

      <PrimaryButton
        label={busy ? "Sending…" : "Send my application"}
        onPress={() => void submit()}
        disabled={!identityComplete || !vehicleComplete}
        loading={busy}
      />
    </Screen>
  );
}
