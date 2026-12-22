/**
 * The code pad's one piece of logic, shared by board 08 (sign-in) and board 14
 * (doorstep handover).
 *
 * It is tested because the two screens used to each own a copy, and a rider
 * keying a handover code at a gate is the worst place to discover that ⌫ means
 * something different here than it did at sign-in. The screens themselves are
 * not covered yet — `applyKey` is the part that can be.
 */
import { applyKey, CODE_SLOTS } from "@/components/CodePad";

describe("applyKey", () => {
  it("appends a digit", () => {
    expect(applyKey("", "4")).toBe("4");
    expect(applyKey("41", "2")).toBe("412");
  });

  it("stops at the slot count rather than growing a string nobody can see", () => {
    const full = "123456";
    expect(full).toHaveLength(CODE_SLOTS);
    expect(applyKey(full, "7")).toBe(full);
  });

  it("respects a shorter pad when one is passed", () => {
    expect(applyKey("1234", "5", 4)).toBe("1234");
  });

  it("clears on C and deletes one on backspace", () => {
    expect(applyKey("1234", "C")).toBe("");
    expect(applyKey("1234", "⌫")).toBe("123");
  });

  it("deletes nothing from an empty code instead of throwing", () => {
    expect(applyKey("", "⌫")).toBe("");
    expect(applyKey("", "C")).toBe("");
  });

  /**
   * The pad only draws digits, C and ⌫ — but it takes a string, and a caller
   * passing anything else must not corrupt a code a rider is halfway through.
   */
  it("ignores anything that is not a single digit", () => {
    expect(applyKey("12", "a")).toBe("12");
    expect(applyKey("12", "")).toBe("12");
    expect(applyKey("12", "34")).toBe("12");
    expect(applyKey("12", " ")).toBe("12");
  });
});
