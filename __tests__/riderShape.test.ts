/**
 * The shape layer is what stands between a thin payload and a blank screen, so
 * it is the one thing in this repo that must not regress.
 *
 * These assert the behaviour the web frontend lacked: a success envelope whose
 * `data` is missing nested keys must still yield something a screen can
 * dereference, without inventing values.
 */
import {
  asCount,
  asDict,
  asFlag,
  asList,
  asMoney,
  asText,
  withLists,
} from "@/lib/riderShape";

describe("riderShape", () => {
  describe("asDict", () => {
    it("turns anything that is not a plain object into an empty object", () => {
      expect(asDict(undefined)).toEqual({});
      expect(asDict(null)).toEqual({});
      expect(asDict("nope")).toEqual({});
      expect(asDict(42)).toEqual({});
      // An array is not a dict — this is the case that produced `undefined.map`.
      expect(asDict([1, 2])).toEqual({});
    });

    it("passes a plain object through untouched", () => {
      const input = { a: 1, nested: { b: 2 } };
      expect(asDict(input)).toBe(input);
    });
  });

  describe("asList", () => {
    it("returns an empty array for every non-array", () => {
      expect(asList(undefined)).toEqual([]);
      expect(asList(null)).toEqual([]);
      expect(asList({ results: [] })).toEqual([]);
      expect(asList("abc")).toEqual([]);
    });

    it("never invents entries", () => {
      expect(asList([])).toEqual([]);
      expect(asList([1, 2, 3])).toEqual([1, 2, 3]);
    });
  });

  describe("asText", () => {
    it("stringifies finite numbers and falls back otherwise", () => {
      expect(asText("hello")).toBe("hello");
      expect(asText(12)).toBe("12");
      expect(asText(undefined)).toBe("");
      expect(asText(null, "fallback")).toBe("fallback");
      expect(asText(NaN)).toBe("");
      expect(asText(Infinity)).toBe("");
    });
  });

  describe("asCount", () => {
    it("parses numeric strings, because DRF serializes decimals as strings", () => {
      expect(asCount("7")).toBe(7);
      expect(asCount(7)).toBe(7);
      expect(asCount("")).toBe(0);
      expect(asCount("abc")).toBe(0);
      expect(asCount(undefined, 5)).toBe(5);
    });
  });

  describe("asFlag", () => {
    it("treats only a real boolean as a value, so undefined is never true", () => {
      expect(asFlag(true)).toBe(true);
      expect(asFlag(false)).toBe(false);
      // The important one: a missing permission flag must not read as granted.
      expect(asFlag(undefined)).toBe(false);
      expect(asFlag("true")).toBe(false);
      expect(asFlag(1)).toBe(false);
    });

    it("honours an explicit fallback for fields that default on", () => {
      expect(asFlag(undefined, true)).toBe(true);
    });
  });

  describe("asMoney", () => {
    it("always yields a string, because GH₵ arithmetic is decimal", () => {
      expect(asMoney("14.50")).toBe("14.50");
      expect(asMoney(14.5)).toBe("14.50");
      expect(asMoney(undefined)).toBe("0.00");
      expect(asMoney(null)).toBe("0.00");
      expect(asMoney("")).toBe("0.00");
    });
  });

  describe("withLists", () => {
    it("fills only the named keys and leaves the rest alone", () => {
      const filled = withLists<{ a: number; rows: unknown[]; items: unknown[] }>(
        { a: 1, rows: [{ id: "x" }] },
        ["rows", "items"],
      );
      expect(filled.a).toBe(1);
      expect(filled.rows).toEqual([{ id: "x" }]);
      expect(filled.items).toEqual([]);
    });

    it("survives a payload that is not an object at all", () => {
      const filled = withLists<{ rows: unknown[] }>(undefined, ["rows"]);
      expect(filled.rows).toEqual([]);
    });

    it("replaces a non-array sitting in a list slot", () => {
      const filled = withLists<{ rows: unknown[] }>({ rows: "oops" }, ["rows"]);
      expect(filled.rows).toEqual([]);
    });
  });
});
