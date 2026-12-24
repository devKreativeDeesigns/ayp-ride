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
import { Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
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
  type Tone,
} from "@/components/kit";
import { AppBarScreen, type AppBarTile } from "@/components/AppBar";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery, useInvalidate } from "@/lib/useApi";
import {
  fetchRiderDocuments,
  uploadRiderDocument,
  type DocumentKind,
  type DocumentSide,
  type RiderDocument,
} from "@/lib/riderProfileApi";
import { PhotoTile, useDocumentCapture } from "@/components/DocumentCapture";

/**
 * Three states, and they are the server's own flags, not a status string:
 * nothing on file, a photo waiting for a human, or a human has ticked it.
 */
function documentState(row: RiderDocument): { label: string; tone: Tone } {
  if (!row.has_file) return { label: "NOT UPLOADED", tone: "idle" };
  // A Ghana Card with only its front is half a document. Saying "waiting for
  // check" over it is how a rider sits at "waiting on approval" for a week
  // believing they sent everything.
  if (row.two_sided && !row.complete) return { label: "ONE SIDE MISSING", tone: "warn" };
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
    refreshing,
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

  // Every side wanted is on file. **Not** "support has ticked it": a rider
  // has done their part once the photographs are in, and a screen that keeps
  // asking until a human has looked is a screen that cannot be finished.
  const incomplete = ordered.filter((d) => d.required && !d.complete);

  const { capture, notify, sheet } = useDocumentCapture();

  const upload = useCallback(
    async (row: RiderDocument, side: DocumentSide, label: string) => {
      const key = `${row.kind}:${side}`;

      // The printed number is wanted **with the front picture** —
      // `RiderDocumentUploadSerializer` refuses the pair without it. Asked
      // for before the camera rather than after, so the rider is not made to
      // take a photograph that cannot land. The back is waived: by then the
      // number is already on the row.
      const reference = references[row.kind]?.trim() || row.reference_number;
      if (row.wants_reference && side === "front" && !reference) {
        // The served label is the sheet's heading and is not spliced into a
        // sentence: "Card number, as printed" reads as a heading and does not
        // read as the middle of one.
        notify({
          tone: "info",
          badge: "One more thing",
          title: row.reference_label || "Reference number",
          body: "Type it in the field below first. The number goes up with the photograph, so the approver can compare the two.",
        });
        return;
      }

      const shot = await capture(label);
      if (!shot) return;

      setBusyKey(key);
      const result = await uploadRiderDocument(api, {
        kind: row.kind,
        side,
        uri: shot.uri,
        mimeType: shot.mimeType,
        fileName: shot.fileName,
        referenceNumber: reference || undefined,
      });
      setBusyKey("");

      if (result.ok === false) {
        // The backend's own wording, never this screen's paraphrase of it.
        notify({
          tone: "bad",
          badge: "Not sent",
          title: "That photograph did not go",
          body: result.message,
        });
        return;
      }

      // Re-read both the list and the profile: an upload can flip
      // `can_receive_offers`, which the home screen reads off the profile.
      reload();
      invalidate(qk.profile);
      await reloadProfile();
    },
    [api, capture, notify, references, reload, invalidate, reloadProfile],
  );

  if (!riderId) {
    return (
      <AppBarScreen title="Your documents" onBack={() => router.back()}>
        <Loading label="Loading your account" />
      </AppBarScreen>
    );
  }
  if (board === null) {
    return (
      <AppBarScreen title="Your documents" onBack={() => router.back()}>
        <Loading label="Loading your documents" />
      </AppBarScreen>
    );
  }

  /*
   * The bar, and the same three counted facts the auth plate's chip row used
   * to carry.
   *
   * This screen is reached from two places — the end of `apply`, and the
   * profile — and it wore the **auth deck's** plate, which made it a different
   * screen depending on how the rider got there. It is the app bar now, like
   * every other screen; the chips became the bar's own glass tiles, which is
   * the same shape and the same three facts.
   *
   * They are still **counted, not described**: how many photographs are in,
   * how many documents are left, who the rider is. And still photographs, not
   * kinds — the server counts both sides of a card, so a rider told "1 left"
   * who then finds two empty boxes has been counted at.
   *
   * **`photos_label` is rendered whole or not at all.** It used to be chopped
   * to fit — `.replace(" photographs", "")` — which is editing a served
   * sentence, and the fallback behind it was worse: it counted *documents*
   * under a caption that says photographs, so a rider with a two-sided Ghana
   * Card was shown a figure that contradicted its own label, invented here. A
   * tile with nothing honest to put in it is dropped, the way the Jobs lanes
   * and the profile bar already drop theirs.
   */
  const left = ordered.filter((d) => d.required && !d.complete).length;
  const tiles: AppBarTile[] = [];
  if (board.photos_label) tiles.push({ value: board.photos_label, label: "PHOTOS" });
  if (left > 0) {
    tiles.push({ value: String(left), label: left === 1 ? "DOC LEFT" : "DOCS LEFT" });
  }
  if (profile?.reference) tiles.push({ value: profile.reference, label: "RIDER ID" });

  return (
    <>
      <AppBarScreen
        title="Your documents"
        subtitle="Good light, all four corners in frame."
        onBack={() => router.back()}
        tiles={tiles}
        refreshing={refreshing}
        onRefresh={reload}
      >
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
          const state = documentState(row);

          return (
            <Card key={row.kind}>
              <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <View style={{ flexShrink: 1, gap: 3 }}>
                  <CardTitle>{row.label || row.kind}</CardTitle>
                  {/* Sentence case, 11/15, muted — the same hint style section
                      3 of the rider-information form uses. It was uppercased
                      here and nowhere else, so the two screens that show the
                      very same served sentence showed it two different ways. */}
                  {row.hint ? (
                    <Text
                      style={{
                        fontFamily: t.fontFamily.montserrat,
                        fontSize: 11,
                        lineHeight: 15,
                        color: t.muted,
                      }}
                    >
                      {row.hint}
                    </Text>
                  ) : null}
                  {row.required ? (
                    <MetaLabel color={t.muted}>REQUIRED FOR YOUR VEHICLE</MetaLabel>
                  ) : (
                    <MetaLabel>OPTIONAL</MetaLabel>
                  )}
                </View>
                <Pill label={state.label} tone={state.tone} />
              </Row>

              {/* One tile per photograph. A two-sided kind draws two, so the
                  back is a box the rider can see is empty rather than a second
                  tap on the same button that silently replaced the front. */}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <PhotoTile
                  label={row.two_sided ? row.front_label || "Front" : "The photograph"}
                  hint={row.two_sided ? row.front_hint : ""}
                  required={row.required}
                  uploadedUrl={row.file_url}
                  busy={busyKey === `${row.kind}:front`}
                  onPick={() =>
                    void upload(row, "front", `${row.label} · ${row.front_label || "photo"}`)
                  }
                />
                {row.two_sided ? (
                  <PhotoTile
                    label={row.back_label || "Back"}
                    hint={row.back_hint}
                    required={row.required}
                    uploadedUrl={row.file_back_url}
                    busy={busyKey === `${row.kind}:back`}
                    onPick={() => void upload(row, "back", `${row.label} · ${row.back_label}`)}
                  />
                ) : (
                  <View style={{ flex: 1 }} />
                )}
              </View>

              {/* Served: the sentence naming the side still wanted. */}
              {row.side_note ? <MetaLabel color={t.warn}>{row.side_note}</MetaLabel> : null}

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
                    // Nothing moves focus off this field but the rider.
                    blurOnSubmit={false}
                    submitBehavior="submit"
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

            </Card>
          );
        })}

        {incomplete.length === 0 && ordered.length > 0 ? (
          <PrimaryButton
            label="Done — back to home"
            onPress={() => router.replace("/(rider)/home")}
          />
        ) : (
          // The count is in the tiles overhead; this is the one thing they do
          // not say — that the rider can stop here and we will come to them.
          <MetaLabel color={t.muted}>WE CHECK THESE BY HAND, USUALLY WITHIN A DAY</MetaLabel>
        )}
      </AppBarScreen>

      {/* The chooser and every notice this flow raises. Owned by this screen,
          not mounted globally: a modal that outlives the screen that asked
          for it is a modal that reappears on the next one. */}
      {sheet}
    </>
  );
}
