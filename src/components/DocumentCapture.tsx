/**
 * Photographing a document, in one place.
 *
 * Two screens ask for the same pictures and must ask for them the same way:
 * the apply form (board 07's third section, where a rider sends everything in
 * one go) and the documents screen (where they come back for whatever is
 * still missing). The rules below were getting written twice and drifting:
 *
 * - **Camera or gallery.** A roadworthy certificate is often already a photo
 *   in the rider's gallery, taken at the DVLA office; forcing the camera makes
 *   them photograph a screen. A Ghana Card is in the hand, so the camera is
 *   the first option, not the only one.
 * - **The size cap is the server's**, `DOCUMENT_MAX_BYTES`, checked here so a
 *   rider on a thin connection is told before a 10 MB upload rather than
 *   after it.
 * - **No aggressive downscale.** A document that cannot be read is a document
 *   that gets rejected, and the rider waits another day to find that out.
 *
 * There is no design board for any of this — the boards cover the working
 * day, never getting verified — so it is drawn in the auth sheet's idiom.
 */
import { useCallback, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useTheme } from "@/theme";
import { CheckIcon } from "@/components/auth/AuthChrome";
import {
  CameraIcon,
  GalleryIcon,
  SheetBadge,
  SheetDismiss,
  SheetOption,
  SheetPrimary,
  SheetShell,
  SheetTitle,
} from "@/components/ActionSheet";
import { DOCUMENT_MAX_BYTES, type DocumentKind, type DocumentSide } from "@/lib/riderProfileApi";

/** One photograph, held locally until there is an account to send it to. */
export type CapturedPhoto = {
  uri: string;
  mimeType: string;
  fileName: string;
};

/** The key a captured photo is filed under: one kind, one side. */
export function photoKey(kind: DocumentKind, side: DocumentSide): string {
  return `${kind}:${side}`;
}

/** A notice the flow needs to show: one heading, one sentence, one tone. */
type Notice = { tone: "warn" | "bad" | "ok" | "info"; badge: string; title: string; body: string };

/** What the chooser is waiting on: which document, and who to hand it back to. */
type Pending = { label: string; resolve: (photo: CapturedPhoto | null) => void };

/**
 * Ask for a photograph, from the camera or the gallery, **and** say what went
 * wrong when something does.
 *
 * Returns the asking function, a `notify` for the caller's own messages, and
 * the sheet to render. The sheet is handed back rather than mounted globally
 * so each screen owns its own: a modal that outlives the screen that asked
 * for it is a modal that reappears on the next one.
 *
 * `capture` resolves `null` when the rider backs out, which is not an error
 * and must not be reported as one. Permission denials and oversize files are
 * told to the rider here, because the caller has no better words for them.
 */
export function useDocumentCapture(): {
  capture: (label: string) => Promise<CapturedPhoto | null>;
  notify: (notice: Notice) => void;
  sheet: ReactNode;
} {
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const notify = useCallback((next: Notice) => setNotice(next), []);

  const capture = useCallback(
    (label: string) =>
      new Promise<CapturedPhoto | null>((resolve) => {
        // Storing the resolver inside an object, not bare: React reads a bare
        // function argument to a setter as an updater and would call it.
        setPending({ label, resolve });
      }),
    [],
  );

  /**
   * Runs once the rider has chosen a source. The chooser is already closing
   * by then, which is why `resolve` is carried in rather than looked up: the
   * state it came from is gone.
   */
  const take = useCallback(
    async (source: "camera" | "library", label: string, resolve: Pending["resolve"]) => {
        if (source === "camera") {
          const permission = await ImagePicker.requestCameraPermissionsAsync();
          if (!permission.granted) {
            setNotice({
              tone: "warn",
              badge: "Camera off",
              title: "AYP RIDE cannot open your camera",
              body: "Turn the camera on for AYP RIDE in Settings, or choose a photo you have already taken.",
            });
            resolve(null);
            return;
          }
        }

        const shot =
          source === "camera"
            ? await ImagePicker.launchCameraAsync({
                mediaTypes: ["images"],
                quality: 0.8,
                // A document must be legible, so no aggressive downscale and
                // no crop frame that invites cutting a corner off a card.
                allowsEditing: false,
                exif: false,
              })
            : await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ["images"],
                quality: 0.8,
                allowsEditing: false,
                exif: false,
              });

        if (shot.canceled || !shot.assets?.[0]) {
          resolve(null);
          return;
        }

        const asset = shot.assets[0];
        if (asset.fileSize && asset.fileSize > DOCUMENT_MAX_BYTES) {
          setNotice({
            tone: "warn",
            badge: "Too large",
            title: "That photograph is over 10 MB",
            body: "Take it again in better light, or pick a smaller one from your gallery.",
          });
          resolve(null);
          return;
        }

        resolve({
          uri: asset.uri,
          mimeType: asset.mimeType ?? "image/jpeg",
          fileName: asset.fileName ?? `${label.toLowerCase().replace(/\W+/g, "-")}.jpg`,
        });
    },
    [],
  );

  const sheet = (
    <>
      <SheetShell
        visible={pending !== null}
        onClose={() => setPending(null)}
      >
        {(close) => (
          <>
            <SheetTitle title={pending?.label ?? ""} note="Where is the photograph?" />
            <SheetOption
              icon={<CameraIcon />}
              label="Take a photo"
              note="Good light, all four corners in frame."
              onPress={() => {
                const open = pending;
                close(() => open && void take("camera", open.label, open.resolve));
              }}
            />
            <SheetOption
              icon={<GalleryIcon />}
              label="Choose from gallery"
              note="If you have photographed it already."
              tint="#00AFF0"
              onPress={() => {
                const open = pending;
                close(() => open && void take("library", open.label, open.resolve));
              }}
            />
            {/* Backing out resolves `null`, which the caller reads as "no
                photograph" rather than as a failure. An unresolved promise
                here would leave the tile spinning for ever. */}
            <SheetDismiss onPress={() => close(() => pending?.resolve(null))} />
          </>
        )}
      </SheetShell>

      <SheetShell visible={notice !== null} onClose={() => setNotice(null)}>
        {(close) => (
          <>
            {notice ? <SheetBadge label={notice.badge} tone={notice.tone} /> : null}
            <SheetTitle title={notice?.title ?? ""} note={notice?.body} />
            <SheetPrimary label="Got it" onPress={() => close()} />
          </>
        )}
      </SheetShell>
    </>
  );

  return { capture, notify, sheet };
}

/**
 * One capture target: a side of one document.
 *
 * Shows the picture once there is one, because a rider who has sent eight
 * photographs has no other way to tell which eight. `uploaded` marks a side
 * already on the server, so a returning rider sees what is on file rather
 * than an empty box that invites them to send it again.
 */
export function PhotoTile({
  label,
  hint,
  photo,
  uploadedUrl,
  required,
  busy,
  onPick,
  onClear,
}: {
  label: string;
  hint?: string;
  /** Captured on this screen, not yet sent. */
  photo?: CapturedPhoto | null;
  /** Already on the server — a signed, short-lived URL. */
  uploadedUrl?: string | null;
  required?: boolean;
  busy?: boolean;
  onPick: () => void;
  onClear?: () => void;
}) {
  const t = useTheme();
  const uri = photo?.uri ?? uploadedUrl ?? null;
  const filled = Boolean(uri);

  return (
    <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
      <Pressable
        onPress={onPick}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={filled ? `Replace ${label}` : `Add ${label}`}
        style={({ pressed }) => ({
          height: 104,
          borderRadius: 14,
          borderWidth: filled ? 1.5 : 1.5,
          borderStyle: filled ? "solid" : "dashed",
          borderColor: filled ? t.ok : t.borderSoft,
          backgroundColor: filled ? t.surface : t.surfaceSunken,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          opacity: busy ? 0.55 : pressed ? 0.85 : 1,
        })}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
            // Identity documents: a signed URL is short-lived and must not be
            // written to a durable cache on the device.
            cachePolicy="none"
          />
        ) : (
          <View style={{ alignItems: "center", gap: 5, paddingHorizontal: 8 }}>
            <Text style={{ fontSize: 19 }}>📷</Text>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: 11,
                color: t.muted,
              }}
            >
              {busy ? "Sending…" : "Add photo"}
            </Text>
          </View>
        )}

        {filled && !busy ? (
          <View
            style={{
              position: "absolute",
              top: 6,
              right: 6,
              width: 22,
              height: 22,
              borderRadius: 11,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: t.ok,
            }}
          >
            <CheckIcon size={12} colour="#FFFFFF" />
          </View>
        ) : null}
      </Pressable>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            minWidth: 0,
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: 11,
            color: filled ? t.ink : t.muted,
          }}
        >
          {label}
          {required ? "" : " · optional"}
        </Text>
        {photo && onClear ? (
          <Pressable onPress={onClear} hitSlop={8} accessibilityRole="button">
            <Text
              style={{
                fontFamily: t.fontFamily.montserrat,
                fontSize: 10,
                color: t.brand.blue,
              }}
            >
              Remove
            </Text>
          </Pressable>
        ) : null}
      </View>

      {hint ? (
        <Text
          style={{
            fontFamily: t.fontFamily.montserrat,
            fontSize: 10,
            lineHeight: 14,
            color: t.faint,
          }}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
