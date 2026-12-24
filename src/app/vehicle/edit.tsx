/**
 * Change my vehicle — the details.
 *
 * Reached from Me. It replaces a button that used to push `/(auth)/apply`, the
 * signed-out application form: an approved rider was asked to apply again, and
 * nothing they typed could be saved.
 *
 * ### The class is not on this form, and that is not a UI choice
 *
 * `PATCH /v1/rider/me/vehicle/` accepts exactly six keys — `vehicle_plate`,
 * `vehicle_brand`, `vehicle_model`, `vehicle_colour`, `bike_name` and
 * `year_of_make` — and **`vehicle_type` is not one of them**. A class picker
 * here would appear to switch a rider from a motorcycle to a car, send a key
 * the endpoint drops, and come back with the old class still on the record. A
 * control that silently does nothing is the exact failure this codebase exists
 * to prevent, so the class is shown as a fact with its own door: the separate
 * class-change flow at `/vehicle/class`, where the paperwork consequence is
 * handled.
 *
 * Two more rules this screen is built around:
 *
 * - **`updateRiderVehicle` returns a `Result` and never throws.** Ignoring its
 *   return is a silent failure by construction — that mistake already shipped
 *   once here, in `apply.tsx`'s photo upload, and marched a rider to a screen
 *   that said NOT UPLOADED with nothing saying why. The result is read, the
 *   served message is shown, and per-field messages land under their field.
 * - **Nothing is sent that did not change.** The endpoint answers 400
 *   "Nothing to change." to an empty body, so Save stays disabled until
 *   something is actually different, and only the changed keys go up.
 *
 * The colour swatches are the **served** palette (`vehicle-options/` →
 * `colours[].hex`), the same catalogue the apply form and the support board
 * read, so a rider's "Blue" is the platform's blue everywhere.
 */
import { useEffect, useMemo, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { vehicleIcon } from "@/components/vehicleIcon";
import { AppBar, BarCard } from "@/components/AppBar";
import { Body, ErrorCard, Loading, Pill, Row, Screen } from "@/components/kit";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery, useInvalidate } from "@/lib/useApi";
import {
  fetchVehicleOptions,
  updateRiderVehicle,
  type RiderProfile,
  type VehicleOptions,
} from "@/lib/riderProfileApi";

/** The six keys the endpoint takes, and nothing else. */
type FormKey =
  | "vehicle_plate"
  | "vehicle_brand"
  | "vehicle_model"
  | "vehicle_colour"
  | "bike_name"
  | "year_of_make";

type Form = Record<FormKey, string>;

const FIELD_LABEL: Record<FormKey, string> = {
  vehicle_plate: "NUMBER PLATE",
  vehicle_brand: "MAKE",
  vehicle_model: "MODEL",
  vehicle_colour: "COLOUR",
  bike_name: "WHAT IS WRITTEN ON THE FRAME",
  year_of_make: "YEAR OF MAKE",
};

/** The server's own limits, so a rider is stopped here rather than at a 400. */
const MAX_LENGTH: Record<FormKey, number> = {
  vehicle_plate: 32,
  vehicle_brand: 60,
  vehicle_model: 80,
  vehicle_colour: 40,
  bike_name: 80,
  year_of_make: 4,
};


/** See the note on the same hook in `(rider)/profile.tsx`. */
function useEnter() {
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!reduced) return;
        anim.stopAnimation();
        anim.setValue(1);
      })
      .catch(() => {});
  }, [anim]);

  return {
    opacity: anim,
    transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
  };
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Text
      style={{
        fontFamily: t.fontFamily.montserrat,
        fontSize: t.fontSize.caption,
        letterSpacing: 0.4,
        color: t.faint,
      }}
    >
      {children}
    </Text>
  );
}

function Panel({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: t.surface,
          borderRadius: t.radius.cardXl,
          borderWidth: 1,
          borderColor: t.borderSoft,
          padding: 14,
          gap: 12,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** A text field with its label, its served error and a focus ring. */
function Field({
  label,
  value,
  onChange,
  placeholder,
  error,
  maxLength,
  autoCapitalize = "words",
  keyboardType = "default",
  note,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  error?: string;
  maxLength: number;
  autoCapitalize?: "none" | "words" | "characters";
  keyboardType?: "default" | "number-pad";
  note?: string;
}) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 7 }}>
      <FieldLabel>{label}</FieldLabel>
      <TextInput
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={t.faint}
        accessibilityLabel={label}
        maxLength={maxLength}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        keyboardType={keyboardType}
        style={{
          minHeight: 48,
          borderRadius: t.radius.card,
          borderWidth: 1.5,
          borderColor: error ? t.bad : focused ? t.brand.blue : t.border,
          backgroundColor: error ? t.badTint : focused ? t.category.deliveryTint : t.surface,
          paddingHorizontal: 13,
          fontFamily: t.fontFamily.montserrat,
          fontSize: t.fontSize.bodyLg,
          color: t.ink,
        }}
      />
      {error ? (
        <Body style={{ fontSize: t.fontSize.small, color: t.bad }}>{error}</Body>
      ) : note ? (
        <Body style={{ fontSize: t.fontSize.small }}>{note}</Body>
      ) : null}
    </View>
  );
}

/** Tap-to-fill suggestions off the served catalogue. Never a gate on free text. */
function Suggestions({
  items,
  value,
  onPick,
}: {
  items: string[];
  value: string;
  onPick: (next: string) => void;
}) {
  const t = useTheme();
  if (items.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 7, paddingRight: 8, paddingVertical: 2 }}
    >
      {items.map((item) => {
        const on = item.toLowerCase() === value.trim().toLowerCase();
        return (
          <Pressable
            key={item}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onPick(item)}
            style={({ pressed }) => ({
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: t.radius.chip,
              borderWidth: 1,
              borderColor: on ? t.brand.blue : t.border,
              backgroundColor: on
                ? t.category.deliveryTint
                : pressed
                  ? t.surfaceSunken
                  : t.surface,
            })}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: t.fontSize.body,
                color: on ? t.brand.blue : t.muted,
              }}
            >
              {item}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** The served palette, drawn in the colours it names. */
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
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 10, paddingRight: 8, paddingVertical: 2 }}
    >
      {colours.map((colour) => {
        const on = colour.label === value;
        return (
          <Pressable
            key={colour.id || colour.code || colour.label}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={colour.label}
            // Tapping the chosen one clears it: the field is optional, and a
            // rider who picked the wrong colour needs a way back to nothing.
            onPress={() => onPick(on ? "" : colour.label)}
            style={{ alignItems: "center", gap: 5, width: 56 }}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: t.radius.tile,
                backgroundColor: colour.hex || t.surfaceSunken,
                borderWidth: on ? 2.5 : 1.5,
                borderColor: on ? t.brand.blue : t.border,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {on ? (
                <Ionicons
                  name="checkmark"
                  size={17}
                  // A tick in the swatch's own ink would vanish on it, so
                  // it is measured rather than matched: this used to compare
                  // the served hex against the literal "#f9fafb", which put a
                  // white tick on every *other* pale colour the catalogue
                  // might serve — silver, cream, beige — and the rider could
                  // not see which one they had picked.
                  color={isPaleHex(colour.hex) ? t.ink : t.brand.onBrand}
                />
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: t.fontSize.caption,
                color: on ? t.brand.blue : t.muted,
              }}
            >
              {colour.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** The served year list. No client-side range: the catalogue is the range. */
function YearRow({
  years,
  value,
  onPick,
}: {
  years: string[];
  value: string;
  onPick: (year: string) => void;
}) {
  const t = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 7, paddingRight: 8, paddingVertical: 2 }}
    >
      {years.map((year) => {
        const on = year === value;
        return (
          <Pressable
            key={year}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onPick(on ? "" : year)}
            style={({ pressed }) => ({
              minWidth: 60,
              paddingVertical: 9,
              paddingHorizontal: 12,
              borderRadius: t.radius.chip,
              alignItems: "center",
              borderWidth: 1,
              borderColor: on ? t.brand.blue : t.border,
              backgroundColor: on
                ? t.brand.blue
                : pressed
                  ? t.surfaceSunken
                  : t.surface,
            })}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.body,
                color: on ? t.brand.onBrand : t.muted,
                fontVariant: ["tabular-nums"],
              }}
            >
              {year}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/* ------------------------------------------------------------------ screen */

/**
 * Is this colour pale enough that white ink disappears on it?
 *
 * The swatches are **served** — the catalogue decides which colours exist —
 * so the tick cannot be keyed to a hard-coded list of them. Luminance is the
 * WCAG relative-luminance formula; 0.55 is the point above which white drops
 * under 3:1 on the fill. Not arithmetic on anything the rider is shown, and
 * nothing is computed that the backend serves.
 */
function isPaleHex(hex: string): boolean {
  const value = hex.trim().replace("#", "");
  if (value.length !== 6) return false;
  const channel = (at: number) => {
    const c = parseInt(value.slice(at, at + 2), 16) / 255;
    if (Number.isNaN(c)) return 0;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return luminance > 0.55;
}

export default function VehicleEditScreen() {
  const { profile } = useRiderAuth();

  // The form is seeded from the record, so it is mounted only once there is a
  // record: seeding from `null` and letting the profile land later would make
  // every field read as "cleared" against it, and Save would wipe the lot.
  if (!profile) {
    return (
      <Screen>
        <Loading label="Loading your vehicle" />
      </Screen>
    );
  }
  return <VehicleEditForm profile={profile} />;
}

function VehicleEditForm({ profile }: { profile: RiderProfile }) {
  const t = useTheme();
  const router = useRouter();
  const { api, reloadProfile } = useRiderAuth();
  const invalidate = useInvalidate();
  const enter = useEnter();

  const vehicle = profile.vehicle;
  const initial: Form = useMemo(
    () => ({
      vehicle_plate: vehicle.vehicle_plate,
      vehicle_brand: vehicle.vehicle_brand,
      vehicle_model: vehicle.vehicle_model,
      vehicle_colour: vehicle.vehicle_colour,
      bike_name: vehicle.bike_name,
      year_of_make: vehicle.year_of_make,
    }),
    [vehicle],
  );

  const [form, setForm] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  /*
    The catalogue, for the colour swatches, the make suggestions and the year
    list. Keyed on the class so it is the right list, and `keepPrevious` so a
    refetch never unmounts the field a rider is typing in.
  */
  const catalogue = useApiQuery<VehicleOptions>(
    [...qk.vehicleOptions, "edit", vehicle.vehicle_type],
    (f) => fetchVehicleOptions(f, vehicle.vehicle_type),
    { keepPrevious: true },
  );
  const options = catalogue.data;

  const klass = useMemo(
    () => options?.vehicle_types.find((v) => v.code === vehicle.vehicle_type),
    [options, vehicle.vehicle_type],
  );

  /**
   * Which of the six this class actually uses — **asked, not hardcoded**. The
   * server names them per class (`required_fields` / `optional_fields`), which
   * is why adding a vehicle class can stay a backend change alone.
   *
   * Two safety valves: with no catalogue in hand every field is drawn rather
   * than none, and a field the rider already has a value in is always drawn,
   * so nothing on the record becomes invisible and uneditable.
   */
  const named = useMemo(
    () => [...(klass?.required_fields ?? []), ...(klass?.optional_fields ?? [])],
    [klass],
  );
  const wants = (key: FormKey) =>
    !options || named.length === 0 || named.includes(key) || Boolean(initial[key]);
  const isRequired = (key: FormKey) => (klass?.required_fields ?? []).includes(key);

  const brands = useMemo(() => (klass?.brands ?? []).map((b) => b.name), [klass]);
  const models = useMemo(() => {
    const match = (klass?.brands ?? []).find(
      (b) => b.name.toLowerCase() === form.vehicle_brand.trim().toLowerCase(),
    );
    return (match?.models ?? []).map((m) => m.name);
  }, [klass, form.vehicle_brand]);

  /** Only what moved. An empty body is the endpoint's own 400. */
  const changed = (Object.keys(initial) as FormKey[]).filter(
    (key) => form[key].trim() !== initial[key].trim(),
  );
  const dirty = changed.length > 0;

  const set = (key: FormKey) => (next: string) => {
    setForm((current) => ({ ...current, [key]: next }));
    setFieldErrors((current) => (current[key] ? { ...current, [key]: "" } : current));
  };

  // The save bar answers the form: dim and unavailable until something moved,
  // lit the moment it does. One state change, one animation.
  const [lift] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(lift, {
      toValue: dirty ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [dirty, lift]);

  const submit = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    setSaveError("");
    setFieldErrors({});

    const body: Partial<Form> = {};
    changed.forEach((key) => {
      body[key] = key === "vehicle_plate" ? form[key].trim().toUpperCase() : form[key].trim();
    });

    // Read the result. It never throws, so not reading it is a silent failure.
    const result = await updateRiderVehicle(api, body);
    setBusy(false);

    if (result.ok === false) {
      setSaveError(result.message);
      setFieldErrors(result.fieldErrors ?? {});
      return;
    }

    // The profile lives in the session as well as in the cache, and Me reads
    // the session copy — invalidating alone would leave the old summary on it.
    invalidate(qk.profile);
    void reloadProfile();
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  const years = options?.years ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: t.canvas }}>
      <AppBar
        title="Change my vehicle"
        subtitle="Your plate, make, colour and year. Correct them whenever they change — the plate on the record is the plate a pharmacy checks at the counter."
        onBack={() => router.back()}
      >
        <BarCard>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: t.radius.tile,
              backgroundColor: t.brand.glass,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name={vehicleIcon(vehicle.vehicle_type)} size={21} color={t.brand.onBrand} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.titleLg,
                letterSpacing: -0.3,
                color: t.brand.onBrand,
              }}
            >
              {vehicle.vehicle_type_label || vehicle.vehicle_type}
            </Text>
            {vehicle.summary_label ? (
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: t.fontSize.small,
                  color: t.brand.onBrandMuted,
                }}
              >
                {vehicle.summary_label}
              </Text>
            ) : null}
          </View>
          <View
            style={{
              paddingVertical: 4,
              paddingHorizontal: 9,
              borderRadius: t.radius.chip,
              backgroundColor: t.brand.glass,
              borderWidth: 1,
              borderColor: t.brand.glassLine,
            }}
          >
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.xs,
                letterSpacing: 0.4,
                color: t.brand.onBrand,
              }}
            >
              CURRENT
            </Text>
          </View>
        </BarCard>
      </AppBar>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 12 }}
      >
        <Animated.View style={[{ gap: 12 }, enter]}>
          {saveError ? <ErrorCard message={saveError} /> : null}
          {catalogue.error ? <ErrorCard message={catalogue.error} onRetry={catalogue.reload} /> : null}

          {/* ------------------------------------------- the class, and its door */}
          <Panel style={{ backgroundColor: t.warnTint, borderColor: t.warn }}>
            <Row gap={11} style={{ alignItems: "flex-start" }}>
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: t.radius.tile,
                  backgroundColor: `${t.warn}1A`,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="shield-checkmark" size={18} color={t.warn} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserratExtraBold,
                    fontSize: t.fontSize.title,
                    letterSpacing: -0.2,
                    color: t.ink,
                  }}
                >
                  Your class decides which papers are owed
                </Text>
                <Body style={{ color: t.warnDeep }}>
                  Switching between a motorcycle, a bicycle and a car means your vehicle papers are
                  checked again — insurance, roadworthy and the photograph with it. So the class is
                  changed in its own flow, not with your plate.
                </Body>
              </View>
            </Row>

            <Row style={{ justifyContent: "space-between" }} gap={10}>
              <View style={{ gap: 2, flexShrink: 1 }}>
                <FieldLabel>CLASS</FieldLabel>
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserratExtraBold,
                    fontSize: t.fontSize.titleLg,
                    letterSpacing: -0.3,
                    color: t.ink,
                  }}
                >
                  {vehicle.vehicle_type_label || vehicle.vehicle_type}
                </Text>
              </View>
              <Pill label="NOT ON THIS FORM" tone="idle" />
            </Row>

            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/vehicle/class")}
              style={({ pressed }) => ({
                minHeight: 46,
                borderRadius: t.radius.card,
                borderWidth: 1.5,
                borderColor: t.warn,
                backgroundColor: pressed ? `${t.warn}22` : "transparent",
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "row",
                gap: 8,
              })}
            >
              <Ionicons name="swap-horizontal" size={17} color={t.warnDeep} />
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.bodyLg,
                  color: t.warnDeep,
                }}
              >
                Change my vehicle class
              </Text>
            </Pressable>
          </Panel>

          {/* ------------------------------------------------------- the six */}
          <Panel>
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.title,
                letterSpacing: -0.2,
                color: t.ink,
              }}
            >
              Your details
            </Text>

            {wants("vehicle_plate") ? (
              <Field
                label={FIELD_LABEL.vehicle_plate}
                value={form.vehicle_plate}
                // Uppercased as it is typed, because the server uppercases it
                // on save: a rider must not watch their plate change after.
                onChange={(next) => set("vehicle_plate")(next.toUpperCase())}
                placeholder="GR 1234-24"
                autoCapitalize="characters"
                maxLength={MAX_LENGTH.vehicle_plate}
                error={fieldErrors.vehicle_plate}
                note={isRequired("vehicle_plate") ? "Required for your class." : undefined}
              />
            ) : null}

            {wants("vehicle_brand") ? (
              <View style={{ gap: 7 }}>
                <Field
                  label={FIELD_LABEL.vehicle_brand}
                  value={form.vehicle_brand}
                  onChange={set("vehicle_brand")}
                  placeholder="Honda"
                  maxLength={MAX_LENGTH.vehicle_brand}
                  error={fieldErrors.vehicle_brand}
                />
                <Suggestions
                  items={brands}
                  value={form.vehicle_brand}
                  onPick={(next) => {
                    set("vehicle_brand")(next);
                    // A model from the old make is not a model of the new one.
                    if (next.toLowerCase() !== form.vehicle_brand.trim().toLowerCase()) {
                      set("vehicle_model")("");
                    }
                  }}
                />
              </View>
            ) : null}

            {wants("vehicle_model") ? (
              <View style={{ gap: 7 }}>
                <Field
                  label={FIELD_LABEL.vehicle_model}
                  value={form.vehicle_model}
                  onChange={set("vehicle_model")}
                  placeholder="CG 125"
                  maxLength={MAX_LENGTH.vehicle_model}
                  error={fieldErrors.vehicle_model}
                />
                <Suggestions items={models} value={form.vehicle_model} onPick={set("vehicle_model")} />
              </View>
            ) : null}

            {wants("bike_name") ? (
              <Field
                label={FIELD_LABEL.bike_name}
                value={form.bike_name}
                onChange={set("bike_name")}
                placeholder="Phoenix roadster"
                maxLength={MAX_LENGTH.bike_name}
                error={fieldErrors.bike_name}
              />
            ) : null}

            {wants("vehicle_colour") ? (
              options?.colours.length ? (
                <View style={{ gap: 7 }}>
                  <FieldLabel>{FIELD_LABEL.vehicle_colour}</FieldLabel>
                  <ColourRow
                    colours={options.colours}
                    value={form.vehicle_colour}
                    onPick={set("vehicle_colour")}
                  />
                  {fieldErrors.vehicle_colour ? (
                    <Body style={{ fontSize: t.fontSize.small, color: t.bad }}>
                      {fieldErrors.vehicle_colour}
                    </Body>
                  ) : null}
                </View>
              ) : (
                /* No palette served — a typed colour, never a palette this app
                   invented beside the one the platform keeps. */
                <Field
                  label={FIELD_LABEL.vehicle_colour}
                  value={form.vehicle_colour}
                  onChange={set("vehicle_colour")}
                  placeholder="Blue"
                  maxLength={MAX_LENGTH.vehicle_colour}
                  error={fieldErrors.vehicle_colour}
                />
              )
            ) : null}

            {wants("year_of_make") ? (
              years.length ? (
                <View style={{ gap: 7 }}>
                  <FieldLabel>{FIELD_LABEL.year_of_make}</FieldLabel>
                  <YearRow years={years} value={form.year_of_make} onPick={set("year_of_make")} />
                  {fieldErrors.year_of_make ? (
                    <Body style={{ fontSize: t.fontSize.small, color: t.bad }}>
                      {fieldErrors.year_of_make}
                    </Body>
                  ) : null}
                  <Body style={{ fontSize: t.fontSize.small }}>
                    Tap it again to leave the year off.
                  </Body>
                </View>
              ) : (
                <Field
                  label={FIELD_LABEL.year_of_make}
                  value={form.year_of_make}
                  onChange={(next) => set("year_of_make")(next.replace(/\D/g, ""))}
                  placeholder="2019"
                  keyboardType="number-pad"
                  maxLength={MAX_LENGTH.year_of_make}
                  error={fieldErrors.year_of_make}
                  note="Leave it clear if you would rather not say."
                />
              )
            ) : null}

            {options?.note ? (
              <Body style={{ fontSize: t.fontSize.small }}>{options.note}</Body>
            ) : null}
          </Panel>

          {/* ---------------------------------------------------------- save */}
          <Animated.View
            style={{
              gap: 9,
              opacity: lift.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
              transform: [
                { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
              ],
            }}
          >
            <Row gap={7} style={{ justifyContent: "center" }}>
              <Ionicons
                name={dirty ? "ellipse" : "checkmark-circle"}
                size={13}
                color={dirty ? t.warn : t.ok}
              />
              <Body style={{ fontSize: t.fontSize.small }}>
                {dirty
                  ? `${changed.length} ${changed.length === 1 ? "change" : "changes"} not saved yet`
                  : "Everything here matches your record"}
              </Body>
            </Row>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !dirty || busy, busy }}
              disabled={!dirty || busy}
              onPress={() => void submit()}
              style={({ pressed }) => ({
                minHeight: 52,
                borderRadius: t.radius.sheet,
                backgroundColor: !dirty ? t.surfaceSunken : pressed ? t.brand.blueMid : t.brand.blue,
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "row",
                gap: 9,
                ...(dirty ? t.shadow.button : null),
              })}
            >
              <Ionicons
                name={busy ? "sync" : "save-outline"}
                size={17}
                color={dirty ? t.brand.onBrand : t.faint}
              />
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratExtraBold,
                  fontSize: t.fontSize.bodyLg,
                  letterSpacing: 0.2,
                  color: dirty ? t.brand.onBrand : t.faint,
                }}
              >
                {busy ? "Saving…" : "Save these details"}
              </Text>
            </Pressable>
          </Animated.View>
        </Animated.View>
      </ScrollView>
    </View>
  );
}
