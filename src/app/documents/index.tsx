/**
 * Document capture.
 *
 * **There is no design board for this screen.** The boards cover the rider's
 * working day; they never cover getting verified, and the web frontend has no
 * file upload in delivery at all (documents there are a checkbox an operator
 * ticks). So this screen is designed from the contract, not traced from a
 * board, and it is the gate between "signed up" and "earning".
 *
 Three rules it must hold:
 *
 * 1. **One row per document kind, uploaded or not.** The server returns the
 *    whole checklist, because a list of what exists cannot show what is
 *    missing — and "what is missing" is the only question an applicant has.
 * 2. **The required set depends on the vehicle.** A bicycle rider owes no
 *    insurance; a car rider owes a roadworthy. The server says which —
 *    `required` on each row — so adding a vehicle class never touches this file.
 * 3. **The number printed on the card goes up with the photograph.** An
 *    approver compares the two, so a mismatch is the signal. `wants_reference`
 *    says which kinds ask for it.
 *
 * Contract: `docs/rider-app-and-delivery-management.md` §4.
 */
import { useCallback, useMemo, useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  Loading,
  MetaLabel,
  Pill,
  PrimaryButton,
  Row,
  Screen,
  ScreenHeader,
  type Tone,
} from "@/components/kit";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery, useInvalidate } from "@/lib/useApi";
import {
  DOCUMENT_MAX_BYTES,
  fetchRiderDocuments,
  uploadRiderDocument,
  type DocumentKind,
  type RiderDocument,
} from "@/lib/riderProfileApi";

/**
 * Three states, and they are the server's own flags, not a status string:
 * nothing on file, a photo waiting for a human, or a human has ticked it.
 */
function documentState(row: RiderDocument): { label: string; tone: Tone } {
  if (!row.has_file) return { label: "NOT UPLOADED", tone: "idle" };
  if (row.verified) return { label: "CHECKED", tone: "ok" };
  return { label: "WAITING FOR CHECK", tone: "info" };
}

/** A stable order, so the list does not reshuffle as statuses change. */
const KIND_ORDER: DocumentKind[] = [
  "ghana_card",
  "licence",
  "roadworthy",
  "insurance",
  "vehicle_photo",
  "profile_photo",
];

export default function DocumentsScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api, profile, reloadProfile } = useRiderAuth();

  const [busyKey, setBusyKey] = useState<string>("");
  const [references, setReferences] = useState<Record<string, string>>({});

  const riderId = profile?.id ?? "";
  const invalidate = useInvalidate();

  const {
    data: board,
    error,
    reload,
  } = useApiQuery(qk.documents(riderId), fetchRiderDocuments, {
    enabled: Boolean(riderId),
  });

  const ordered = useMemo(() => {
    if (!board) return [];
    return [...board.documents].sort(
      (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
    );
  }, [board]);

  // Not yet ticked by a human — a photograph nobody has looked at is not a
  // finished document, so an uploaded-but-unchecked row still counts here.
  const outstanding = ordered.filter((d) => d.required && !d.verified);

  const pick = useCallback(
    async (row: RiderDocument) => {
      const key = row.kind;

      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Camera needed",
          "AYP RIDE needs your camera to photograph this document. You can turn it on in Settings.",
        );
        return;
      }

      const shot = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.8,
        // A document must be legible, so no aggressive downscale.
        allowsEditing: false,
        exif: false,
      });
      if (shot.canceled || !shot.assets?.[0]) return;

      const asset = shot.assets[0];
      if (asset.fileSize && asset.fileSize > DOCUMENT_MAX_BYTES) {
        Alert.alert("Too large", "That photo is over 10 MB. Try again in better light so the file is smaller.");
        return;
      }

      setBusyKey(key);
      const result = await uploadRiderDocument(api, {
        kind: row.kind,
        uri: asset.uri,
        mimeType: asset.mimeType ?? "image/jpeg",
        fileName: asset.fileName ?? `${row.kind}.jpg`,
        referenceNumber: references[row.kind]?.trim() || row.reference_number || undefined,
      });
      setBusyKey("");

      if (result.ok === false) {
        Alert.alert("Upload failed", result.message);
        return;
      }

      // Re-read both the list and the profile: an upload can flip
      // `can_receive_offers`, which the home screen reads off the profile.
      reload();
      invalidate(qk.profile);
      await reloadProfile();
    },
    [api, references, reload, invalidate, reloadProfile],
  );

  if (!riderId) return <Screen><Loading label="Loading your account" /></Screen>;
  if (board === null) return <Screen><Loading label="Loading your documents" /></Screen>;

  return (
    <Screen>
      <ScreenHeader
        title="Your documents"
        subtitle={
          profile?.vehicle.vehicle_type === "bicycle"
            ? "You ride a bicycle, so no licence, insurance or roadworthy is needed. A photo of yourself is all we ask."
            : "Photograph each one in good light, with all four corners in frame. We check them by hand, usually within a day."
        }
      />

      {error ? <ErrorCard message={error} onRetry={reload} /> : null}

      {profile?.offer_eligibility.can_receive_offers === false &&
      profile.offer_eligibility.reason ? (
        <Card style={{ borderColor: t.warn, backgroundColor: t.warnTint }}>
          <CardTitle>Why you are not getting offers</CardTitle>
          <Body style={{ color: t.ink }}>{profile.offer_eligibility.reason}</Body>
        </Card>
      ) : null}

      {ordered.length === 0 ? (
        <Card>
          <CardTitle>Nothing to upload</CardTitle>
          <Body>
            Your vehicle type needs no documents. If that looks wrong, check your vehicle on your
            profile.
          </Body>
        </Card>
      ) : null}

      {ordered.map((row) => {
        const key = row.kind;
        const busy = busyKey === key;
        const state = documentState(row);

        return (
          <Card key={key}>
            <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <View style={{ flexShrink: 1, gap: 3 }}>
                <CardTitle>{row.label || row.kind}</CardTitle>
                {row.hint ? <MetaLabel>{row.hint.toUpperCase()}</MetaLabel> : null}
                {row.required ? (
                  <MetaLabel color={t.muted}>REQUIRED FOR YOUR VEHICLE</MetaLabel>
                ) : (
                  <MetaLabel>OPTIONAL</MetaLabel>
                )}
              </View>
              <Pill label={state.label} tone={state.tone} />
            </Row>

            {row.file_url ? (
              <Image
                source={{ uri: row.file_url }}
                style={{
                  width: "100%",
                  height: 150,
                  borderRadius: t.radius.card,
                  backgroundColor: t.surfaceSunken,
                }}
                contentFit="cover"
                // Identity documents: the URL is short-lived and must not be
                // written to a durable cache on the device.
                cachePolicy="none"
              />
            ) : null}

            {/* The number printed on the card, sent with the picture so an
                approver can compare the two. */}
            {row.wants_reference ? (
              <>
                <MetaLabel>{(row.reference_label || "REFERENCE NUMBER").toUpperCase()}</MetaLabel>
                <TextInput
                  value={references[row.kind] ?? row.reference_number}
                  onChangeText={(v) => setReferences((prev) => ({ ...prev, [row.kind]: v }))}
                  placeholder={row.reference_label || "As printed on the card"}
                  placeholderTextColor={t.faint}
                  autoCapitalize="characters"
                  accessibilityLabel={row.reference_label || "Reference number"}
                  style={{
                    minHeight: 44,
                    borderRadius: t.radius.card,
                    borderWidth: 1.5,
                    borderColor: t.border,
                    paddingHorizontal: 12,
                    fontFamily: t.fontFamily.montserrat,
                    fontSize: t.fontSize.body,
                    color: t.ink,
                    backgroundColor: t.surface,
                  }}
                />
              </>
            ) : null}

            {row.expiring_soon ? (
              <MetaLabel color={t.warn}>
                {row.expires_at ? `EXPIRES ${row.expires_at.slice(0, 10)}` : "EXPIRING SOON"}
              </MetaLabel>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Upload ${row.label}`}
              onPress={() => void pick(row)}
              disabled={busy}
              style={({ pressed }) => ({
                minHeight: 44,
                borderRadius: t.radius.card,
                borderWidth: 1.5,
                borderStyle: row.has_file ? "solid" : "dashed",
                borderColor: t.border,
                alignItems: "center",
                justifyContent: "center",
                opacity: busy ? 0.6 : pressed ? 0.85 : 1,
              })}
            >
              <Text
                style={{
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: t.fontSize.body,
                  color: t.brand.blue,
                }}
              >
                {busy ? "Uploading…" : row.has_file ? "Replace this photo" : "Take a photo"}
              </Text>
            </Pressable>
          </Card>
        );
      })}

      {outstanding.length === 0 && ordered.length > 0 ? (
        <PrimaryButton label="Done — back to home" onPress={() => router.replace("/(rider)/home")} />
      ) : (
        <Card style={{ gap: 6 }}>
          <MetaLabel>
            {`${outstanding.length} STILL TO UPLOAD`}
          </MetaLabel>
          <Body>
            You can start work as soon as these are approved. We will send you a notification
            either way.
          </Body>
        </Card>
      )}
    </Screen>
  );
}
