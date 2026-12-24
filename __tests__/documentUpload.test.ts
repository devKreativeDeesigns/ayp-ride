/**
 * The multipart document upload, which is how every rider gets onto the
 * platform.
 *
 * This file exists because of one bug that cost an afternoon and would have
 * cost every rider their application: the file part was built as React
 * Native's old `{ uri, name, type }` object, which the runtime's `fetch`
 * rejects outright on SDK 54+ — it *throws* `Unsupported FormDataPart
 * implementation` before any request leaves the phone. `request()` catches
 * throws and reports "No connection", so the rider saw a network error on
 * full bars and the backend never heard of the photograph.
 *
 * The part has to be a `Blob`. `expo-file-system`'s `File` is one.
 */
jest.mock("expo-file-system", () => {
  // The real `File` *is* a `Blob` — the whole point of the fix. The double
  // here extends `Blob` for the same reason: this environment's `FormData`
  // refuses anything else, which is exactly the refusal the phone makes.
  class FakeFile extends Blob {
    uri: string;
    constructor(uri: string) {
      super([uri], { type: "image/jpeg" });
      this.uri = uri;
    }
  }
  return { File: FakeFile };
});

import { uploadRiderDocument } from "@/lib/riderProfileApi";
import type { Fetchers } from "@/lib/request";

/** A `postForm` that keeps the body instead of sending it. */
function capturingFetchers() {
  let sent: FormData | null = null;
  const fetchers = {
    postForm: (_path: string, form: FormData) => {
      sent = form;
      return Promise.resolve(
        new Response(JSON.stringify({ status: "success", message: "Sent.", data: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    },
  } as unknown as Fetchers;
  return { fetchers, form: () => sent };
}

/** FormData's own `get` is not in the RN polyfill's types; read the parts. */
function partsOf(form: FormData): [string, unknown][] {
  // @ts-expect-error — `_parts` is React Native's FormData internals, and is
  // what a test can read without a DOM.
  const parts = form._parts as [string, unknown][] | undefined;
  if (parts) return parts;
  return Array.from((form as unknown as { entries(): Iterable<[string, unknown]> }).entries());
}

describe("uploadRiderDocument", () => {
  it("sends the file as a Blob, never the legacy { uri, name, type } object", async () => {
    const { fetchers, form } = capturingFetchers();
    await uploadRiderDocument(fetchers, {
      kind: "ghana_card",
      side: "front",
      uri: "file:///cache/ImagePicker/abc.jpeg",
      mimeType: "image/jpeg",
      fileName: "ghana-card-front.jpg",
      referenceNumber: "GHA-123456789-0",
    });

    const body = form();
    expect(body).not.toBeNull();
    const file = partsOf(body!).find(([name]) => name === "file")?.[1];

    // The regression: a plain object with a `uri` key is the shape that
    // throws. `FormData.append(name, blob, filename)` re-wraps the Blob in a
    // `File` carrying that filename, which is how Django reads it as an
    // upload rather than a plain field — so the part is a Blob, and it is
    // named.
    expect(file).toBeInstanceOf(Blob);
    expect((file as { name?: string }).name).toBe("ghana-card-front.jpg");
    expect(Object.prototype.hasOwnProperty.call(file, "uri")).toBe(false);
  });

  it("names the side, so the back cannot overwrite the front", async () => {
    const { fetchers, form } = capturingFetchers();
    await uploadRiderDocument(fetchers, {
      kind: "ghana_card",
      side: "back",
      uri: "file:///cache/ImagePicker/def.jpeg",
      mimeType: "image/jpeg",
      fileName: "ghana-card-back.jpg",
    });

    const parts = partsOf(form()!);
    expect(parts).toContainEqual(["side", "back"]);
  });

  it("defaults to the front when no side is given, matching the serializer", async () => {
    const { fetchers, form } = capturingFetchers();
    await uploadRiderDocument(fetchers, {
      kind: "profile_photo",
      uri: "file:///cache/ImagePicker/ghi.jpeg",
      mimeType: "image/jpeg",
      fileName: "portrait.jpg",
    });

    expect(partsOf(form()!)).toContainEqual(["side", "front"]);
  });

  it("sends the printed number with the picture — the backend refuses the pair without it", async () => {
    const { fetchers, form } = capturingFetchers();
    await uploadRiderDocument(fetchers, {
      kind: "insurance",
      side: "front",
      uri: "file:///cache/ImagePicker/jkl.jpeg",
      mimeType: "image/jpeg",
      fileName: "insurance.jpg",
      referenceNumber: "POL-44-2026",
    });

    expect(partsOf(form()!)).toContainEqual(["reference_number", "POL-44-2026"]);
  });
});
