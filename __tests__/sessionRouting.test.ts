/**
 * Where a rider is sent, and — just as important — when they are left alone.
 *
 * Three routing bugs have shipped from this one decision, each of them only
 * reachable by holding a phone:
 *
 *  - the splash dead end: a restored session sat on `index.tsx` for ever,
 *    because `segments` is `[]` there and the signed-in branch moved only
 *    riders who were `inAuth`;
 *  - the pending rider bounced into the onboarding deck on every cold start;
 *  - **Sign out doing nothing on the application-status screen**, which is in
 *    the `(auth)` group but is a signed-in screen. The session was cleared
 *    and the rider was left looking at it.
 *
 * `nextRoute` is pure, so all three are now one assertion each.
 */
import { nextRoute } from "../src/app/_layout";

describe("session routing", () => {
  it("does not move anyone while the session is still loading", () => {
    expect(nextRoute("loading", undefined, [])).toBeNull();
    expect(nextRoute("loading", "approved", ["(rider)", "home"])).toBeNull();
  });

  describe("signed out", () => {
    it("sends a signed-out rider on a rider screen back to the intro", () => {
      expect(nextRoute("signed_out", undefined, ["(rider)", "home"])).toBe(
        "/(onboarding)/splash",
      );
      expect(nextRoute("signed_out", undefined, ["documents"])).toBe("/(onboarding)/splash");
    });

    it("leaves them alone inside the intro, which navigates itself", () => {
      expect(nextRoute("signed_out", undefined, ["(onboarding)", "welcome"])).toBeNull();
      expect(nextRoute("signed_out", undefined, ["(auth)", "sign-in"])).toBeNull();
      expect(nextRoute("signed_out", undefined, ["(auth)", "apply"])).toBeNull();
      expect(nextRoute("signed_out", undefined, ["(auth)", "verify"])).toBeNull();
    });

    it("moves them off application-status — Sign out lives there", () => {
      // The regression: `(auth)` made this look like the intro, so signing
      // out cleared the session and moved nobody. The rider pressed the
      // button, the screen did not change, and the button looked dead.
      expect(nextRoute("signed_out", undefined, ["(auth)", "application-status"])).toBe(
        "/(onboarding)/splash",
      );
    });

    it("moves them off the brand splash too", () => {
      expect(nextRoute("signed_out", undefined, [])).toBe("/(onboarding)/splash");
    });
  });

  describe("signed in and waiting on an admin", () => {
    it("holds a pending rider on their application", () => {
      expect(nextRoute("signed_in", "pending", ["(rider)", "home"])).toBe(
        "/(auth)/application-status",
      );
      expect(nextRoute("signed_in", "pending", [])).toBe("/(auth)/application-status");
    });

    it("lets them reach the documents screen, which is how they get approved", () => {
      expect(nextRoute("signed_in", "pending", ["documents"])).toBeNull();
      expect(nextRoute("signed_in", "pending", ["(auth)", "application-status"])).toBeNull();
    });

    it("treats a rejected rider the same — they may read the reason", () => {
      expect(nextRoute("signed_in", "rejected", ["(rider)", "earnings"])).toBe(
        "/(auth)/application-status",
      );
    });
  });

  describe("signed in and approved", () => {
    it("moves an approved rider off the splash", () => {
      expect(nextRoute("signed_in", "approved", [])).toBe("/(rider)/home");
    });

    it("moves them out of the intro", () => {
      expect(nextRoute("signed_in", "approved", ["(onboarding)", "welcome"])).toBe(
        "/(rider)/home",
      );
      expect(nextRoute("signed_in", "approved", ["(auth)", "sign-in"])).toBe("/(rider)/home");
    });

    it("leaves them wherever they are working", () => {
      expect(nextRoute("signed_in", "approved", ["(rider)", "home"])).toBeNull();
      expect(nextRoute("signed_in", "approved", ["ride", "[id]", "handover"])).toBeNull();
      expect(nextRoute("signed_in", "approved", ["documents"])).toBeNull();
    });

    it("lets a suspended rider see why, rather than holding them in the intro", () => {
      expect(nextRoute("signed_in", "suspended", ["(rider)", "profile"])).toBeNull();
      expect(nextRoute("signed_in", "suspended", [])).toBe("/(rider)/home");
    });
  });
});
