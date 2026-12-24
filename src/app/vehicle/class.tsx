/**
 * Change my vehicle class.
 *
 * The sibling of `vehicle/edit.tsx`, and deliberately a different screen.
 * Editing a plate is a field edit; changing a class is a policy event — the
 * class decides which documents the rider owes, so the backend re-derives the
 * checklist, un-verifies the three vehicle-bound documents, and puts the rider
 * back to **pending** until support looks at it. Documents are not a dispatch
 * gate on this platform; approval is. That is why the status moves, and it is
 * why this screen spells out the cost **before** the rider commits rather than
 * reporting it afterwards.
 *
 * Everything this screen knows about a class comes from the served catalogue:
 * the labels, which fields are required, and which documents are owed. The
 * vehicle matrix lives on the backend and nothing here hardcodes a rule from
 * it — a bicycle has no plate, a car owes a roadworthy, and both of those are
 * answers the server gives.
 */
import { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { AppBarScreen, BarCard } from "@/components/AppBar";
import { vehicleIcon } from "@/components/vehicleIcon";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  Loading,
  MetaLabel,
  Pill,
  PrimaryButton,
} from "@/components/kit";
import {
  SheetBadge,
  SheetDismiss,
  SheetPrimary,
  SheetShell,
  SheetTitle,
} from "@/components/ActionSheet";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery, useInvalidate } from "@/lib/useApi";
import {
  fetchVehicleOptions,
  type VehicleOption,
  type VehicleOptions,
  type VehicleType,
} from "@/lib/riderProfileApi";
import { changeVehicleClass, type VehicleClassChange } from "@/lib/riderVehicleClassApi";

/** The icon for a class. Purely presentational — the label is always served. */

/** The fields this screen can draw. Which of them appear is the server's call. */
const FIELD_LABEL: Record<string, string> = {
  vehicle_plate: "Number plate",
  vehicle_brand: "Make",
  vehicle_model: "Model",
  vehicle_colour: "Colour",
  bike_name: "What you call it",
  year_of_make: "Year",
};

export default function ChangeVehicleClassScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api, profile, applyProfile } = useRiderAuth();
  const invalidate = useInvalidate();

  const current = profile?.vehicle.vehicle_type;
  /**
   * `null` means "the rider has not picked yet", which reads as the class they
   * already ride. Deriving it this way rather than seeding state from the
   * profile in an effect keeps the React Compiler's `set-state-in-effect` rule
   * satisfied and means the screen is correct on its very first render.
   */
  const [picked, setPicked] = useState<VehicleType | null>(null);
  const selected: VehicleType = picked ?? current ?? "motorcycle";
  const changed = Boolean(current) && selected !== current;

  const [form, setForm] = useState<Record<string, string>>({});
  const set = (key: string) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  /**
   * The backend's own sentence about what just happened, held so it can be
   * read before this screen goes away. Navigating straight to the documents
   * checklist would throw it away, and it is the one piece of copy that tells
   * the rider their standing changed — exactly the thing "served copy is
   * served" exists to protect.
   */
  const [done, setDone] = useState<{ note: string; label: string } | null>(null);

  /**
   * The catalogue is keyed on the class because `documents` differs by class.
   * `keepPrevious` so that picking a different class does not unmount the form
   * the rider is typing in — see the note on that option in `useApi.ts`.
   */
  const catalogue = useApiQuery<VehicleOptions>(
    [...qk.vehicleOptions, "class", selected],
    (f) => fetchVehicleOptions(f, selected),
    { keepPrevious: true },
  );
  const options = catalogue.data;

  const active: VehicleOption | undefined = useMemo(
    () => options?.vehicle_types.find((v) => v.code === selected),
    [options, selected],
  );

  const requiredFields = active?.required_fields ?? [];
  const optionalFields = active?.optional_fields ?? [];
  const fields = [...requiredFields, ...optionalFields];
  const missingRequired = requiredFields.filter((key) => !(form[key] ?? "").trim());

  if (!profile) {
    return (
      <AppBarScreen title="Change my vehicle class" onBack={() => router.back()}>
        <Loading label="Reading your record" />
      </AppBarScreen>
    );
  }

  const submit = async () => {
    setSaving(true);
    setError("");

    const body: VehicleClassChange = { vehicle_type: selected };
    fields.forEach((key) => {
      const value = (form[key] ?? "").trim();
      if (!value) return;
      if (key === "year_of_make") {
        const year = Number(value);
        // Let the server reject an impossible year with its own wording; only
        // keep this from sending NaN, which is not a number the API can read.
        if (Number.isFinite(year)) body.year_of_make = year;
        return;
      }
      (body as Record<string, unknown>)[key] = value;
    });

    const result = await changeVehicleClass(api, body);
    setSaving(false);

    if (result.ok === false) {
      setError(result.message);
      return;
    }

    /*
      **Do not re-read `GET me/` here.** The rider is `pending` the instant
      this returns, and `me/` 403s anyone who is not approved — it is the work
      card, not the record. `reloadProfile()` would survive that (the context
      falls back to `auth/status/`) but it spends two requests to arrive at a
      thinner object than the one this response already carries.

      The endpoint serves the whole refreshed profile inline for exactly this
      reason, so it is handed straight to the session.
    */
    applyProfile(result.data.profile);
    invalidate(qk.profile);
    invalidate(qk.documents(profile.id));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setDone({ note: result.data.note, label: result.data.vehicle_type_label });
  };

  return (
    <AppBarScreen
      title="Change my vehicle class"
      subtitle="What you ride decides which jobs ring your phone and which papers we need from you."
      onBack={() => router.back()}
      refreshing={catalogue.refreshing}
      onRefresh={catalogue.reload}
      // Inside the bar, not in the body. `BarCard` is a glass fill: it only
      // reads as a card against the gradient. Passed as `children` it landed
      // in the scroller on `canvas`, where white on near-white measured
      // 1.06:1 and this whole card was invisible.
      barContent={
        <BarCard>
          <View
            style={{
              width: 42,
              height: 42,
              borderRadius: t.radius.card,
              backgroundColor: t.brand.glassRaised,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={vehicleIcon(profile.vehicle.vehicle_type)}
              size={22}
              color={t.brand.onBrand}
            />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.title,
                color: t.brand.onBrand,
              }}
            >
              {profile.vehicle.vehicle_type_label || profile.vehicle.vehicle_type}
            </Text>
            {profile.vehicle.summary_label ? (
              <Text
                style={{
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: t.fontSize.small,
                  color: t.brand.onBrandMuted,
                  marginTop: 2,
                }}
                numberOfLines={1}
              >
                {profile.vehicle.summary_label}
              </Text>
            ) : null}
          </View>
          <Text
            style={{
              fontFamily: t.fontFamily.montserrat,
              fontSize: t.fontSize.xs,
              letterSpacing: 0.3,
              color: t.brand.onBrand,
              backgroundColor: t.brand.glassRaised,
              paddingVertical: 5,
              paddingHorizontal: 9,
              borderRadius: t.radius.chip,
              overflow: "hidden",
            }}
          >
            NOW
          </Text>
        </BarCard>
      }
    >
      {error ? <ErrorCard message={error} onRetry={() => setError("")} /> : null}
      {catalogue.error && !options ? (
        <ErrorCard message={catalogue.error} onRetry={catalogue.reload} />
      ) : null}

      <Card>
        <CardTitle>Pick what you ride now</CardTitle>
        <View style={{ gap: 10, marginTop: 11 }}>
          {(options?.vehicle_types ?? []).map((option) => {
            const on = option.code === selected;
            const isCurrent = option.code === current;
            return (
              <Pressable
                key={option.code}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={option.label}
                onPress={() => {
                  if (option.code === selected) return;
                  setPicked(option.code);
                  // The fields a class wants differ, and a plate typed for a
                  // motorcycle is not the plate of the car being switched to.
                  setForm({});
                  setError("");
                  void Haptics.selectionAsync();
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 13,
                  padding: 14,
                  borderRadius: t.radius.sheetLg,
                  borderWidth: 2,
                  borderColor: on ? t.brand.blue : t.borderSoft,
                  backgroundColor: on ? t.category.deliveryTint : t.surface,
                }}
              >
                <View
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: t.radius.cardLg,
                    backgroundColor: on ? t.surface : t.surfaceSunken,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons
                    name={vehicleIcon(option.code)}
                    size={23}
                    color={on ? t.brand.blue : t.muted}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <Text
                    style={{
                      fontFamily: t.fontFamily.montserratExtraBold,
                      fontSize: t.fontSize.label,
                      color: t.ink,
                    }}
                  >
                    {option.label}
                  </Text>
                  {isCurrent ? <MetaLabel>WHAT YOU RIDE TODAY</MetaLabel> : null}
                </View>
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    borderWidth: 2,
                    borderColor: on ? t.brand.blue : t.border,
                    backgroundColor: on ? t.brand.blue : "transparent",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {on ? <Ionicons name="checkmark" size={13} color={t.brand.onBrand} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {changed ? (
        <>
          <Card style={{ backgroundColor: t.warnTint, borderColor: t.warnTint }}>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Ionicons
                name="alert-circle"
                size={19}
                color={t.warnDeep}
                style={{ marginTop: 1 }}
              />
              <View style={{ flex: 1, gap: 8 }}>
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserratExtraBold,
                    fontSize: t.fontSize.bodyLg,
                    color: t.warnDeep,
                  }}
                >
                  What this costs you
                </Text>
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserrat,
                    fontSize: t.fontSize.small,
                    lineHeight: 18,
                    color: t.warnDeep,
                  }}
                >
                  Your vehicle photo, insurance and roadworthy are pictures of a vehicle you will
                  no longer be riding, so they stop counting as checked and you upload them again.
                  Your Ghana Card is not affected. You go back to waiting on approval, which means
                  no job rings your phone until support has looked at the new papers.
                </Text>
                <Text
                  style={{
                    fontFamily: t.fontFamily.montserrat,
                    fontSize: t.fontSize.small,
                    lineHeight: 18,
                    color: t.warnDeep,
                  }}
                >
                  You cannot do this while you are carrying a bag.
                </Text>
              </View>
            </View>
          </Card>

          <Card>
            <CardTitle>What a {active?.label.toLowerCase() ?? "vehicle"} owes us</CardTitle>
            <Body>
              Straight from the vehicle matrix, so this is the list support will check against.
            </Body>
            <View style={{ gap: 8, marginTop: 11 }}>
              {(options?.documents ?? []).map((doc) => (
                <View
                  key={doc.kind}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    borderRadius: t.radius.card,
                    backgroundColor: t.canvas,
                  }}
                >
                  <Ionicons name="document-text-outline" size={17} color={t.brand.blue} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{
                        fontFamily: t.fontFamily.montserrat,
                        fontSize: t.fontSize.bodyLg,
                        color: t.ink,
                      }}
                    >
                      {doc.label}
                    </Text>
                    {doc.two_sided ? <MetaLabel>FRONT AND BACK</MetaLabel> : null}
                  </View>
                  {doc.required ? <Pill label="REQUIRED" tone="info" /> : null}
                </View>
              ))}
              {(options?.documents ?? []).length === 0 && catalogue.loading ? (
                <Loading label="Reading the matrix" />
              ) : null}
            </View>
          </Card>

          <Card>
            <CardTitle>Tell us about the new one</CardTitle>
            <Body>
              Your old plate and model describe a vehicle you are leaving behind, so they are not
              carried over.
            </Body>
            <View style={{ gap: 11, marginTop: 12 }}>
              {fields.map((key) => {
                const required = requiredFields.includes(key);
                return (
                  <View key={key} style={{ gap: 6 }}>
                    <MetaLabel>
                      {(FIELD_LABEL[key] ?? key).toUpperCase()}
                      {required ? "" : " · OPTIONAL"}
                    </MetaLabel>
                    <TextInput
                      value={form[key] ?? ""}
                      onChangeText={(value) =>
                        // The server upper-cases the plate anyway; doing it as
                        // the rider types means what they see is what is saved.
                        set(key)(key === "vehicle_plate" ? value.toUpperCase() : value)
                      }
                      accessibilityLabel={FIELD_LABEL[key] ?? key}
                      keyboardType={key === "year_of_make" ? "number-pad" : "default"}
                      autoCapitalize={key === "vehicle_plate" ? "characters" : "words"}
                      placeholder=""
                      placeholderTextColor={t.faint}
                      style={{
                        borderWidth: 1,
                        borderColor: t.borderSoft,
                        backgroundColor: t.surface,
                        borderRadius: t.radius.card,
                        paddingVertical: 12,
                        paddingHorizontal: 13,
                        fontFamily: t.fontFamily.montserrat,
                        fontSize: t.fontSize.bodyLg,
                        color: t.ink,
                      }}
                    />
                  </View>
                );
              })}
            </View>
          </Card>

          <PrimaryButton
            label={saving ? "Changing…" : `Change to ${active?.label ?? "this vehicle"}`}
            disabled={saving || missingRequired.length > 0}
            onPress={() => setConfirming(true)}
          />
          {missingRequired.length > 0 ? (
            <Body>
              Still wanted: {missingRequired.map((key) => FIELD_LABEL[key] ?? key).join(", ")}.
            </Body>
          ) : null}
        </>
      ) : (
        <Body>
          This is the class you already ride. Pick a different one to see what changing would cost
          you.
        </Body>
      )}

      {/* Read first, then move. Their standing changed, so the documents
          checklist is where they now need to be — not back on a map that will
          not ring. The sheet cannot be dismissed into limbo: both ways out go
          to the same place. */}
      <SheetShell visible={done !== null} onClose={() => router.replace("/documents")}>
        {(close) => (
          <>
            <SheetTitle
              title={`You ride a ${done?.label.toLowerCase() ?? "new vehicle"} now`}
              note={done?.note}
            />
            <SheetBadge label="WAITING ON APPROVAL" tone="warn" />
            <SheetPrimary
              label="Upload my papers"
              onPress={() => close(() => router.replace("/documents"))}
            />
          </>
        )}
      </SheetShell>

      <SheetShell visible={confirming} onClose={() => setConfirming(false)}>
        {(close) => (
          <>
            <SheetTitle
              title={`Change to ${active?.label ?? "this vehicle"}?`}
              note="Your vehicle papers stop counting as checked and you go back to waiting on approval. No job will ring your phone until support has looked at them."
            />
            <SheetBadge label="YOU WILL STOP GETTING OFFERS" tone="warn" />
            <SheetPrimary
              label={`Yes, I ride a ${active?.label.toLowerCase() ?? "different vehicle"} now`}
              onPress={() => close(() => void submit())}
            />
            <SheetDismiss label="Keep my current vehicle" onPress={() => close()} />
          </>
        )}
      </SheetShell>
    </AppBarScreen>
  );
}
