/**
 * The shape layer for the endpoints built in the backend pass — incentives,
 * the open board, SOS and help.
 *
 * These exist because of a bug this pass actually produced. The earnings
 * breakdown read `delivery_fees_ghs` and `express_bonus_ghs`; the backend
 * serves `delivery_ghs` and `bonus_ghs`. Nothing failed, nothing was logged —
 * the donut simply never drew, because `has_breakdown` could never become
 * true. That is the silent-field failure CLAUDE.md warns about, caught by
 * luck rather than by a test.
 *
 * So the first thing asserted here is **the field names**, against a payload
 * copied from the serializer, not against the app's own type.
 */
import {
  normalizeIncentiveBoard,
  type IncentiveBoard,
} from "@/lib/riderIncentivesApi";

/** Shaped as `incentive_service.rider_board()` builds it. */
const SERVED = {
  program: {
    id: "3f1b",
    name: "December peak",
    headline: "Ride the evening rush",
    window_label: "Mon–Fri, 5pm–9pm",
    note: "Only trips inside the window count.",
    express_only: false,
  },
  today: {
    counted: 3,
    completed: 8,
    tier_label: "5–10 peak trips · GH₵ 80",
    earned_ghs: "0.00",
    next_label: "5–10 peak trips",
    next_bonus_ghs: "80.00",
    to_go: 2,
    to_go_label: "2 more to go",
  },
  ladder: [
    { label: "5–10 peak trips", bonus_ghs: "80.00", min_trips: 5, reached: false, current: false },
    { label: "11–13 peak trips", bonus_ghs: "130.00", min_trips: 11, reached: false, current: false },
  ],
  week: {
    label: "Mon 14 – Sun 20 Dec",
    counted: 9,
    target_trips: 28,
    topup_ghs: "400.00",
    awarded_ghs: "0.00",
    to_go: 19,
    note: "19 more peak trips by Sunday tops your bonuses up to GH₵ 400.",
  },
  streak: { current: 6, best: 11, label: "6 deliveries in a row" },
  awards: [
    {
      id: "a1",
      kind: "daily_ladder",
      kind_label: "Daily ladder",
      program: "December peak",
      tier_label: "11–13 peak trips",
      period_start: "2026-12-15",
      period_end: "2026-12-15",
      day_label: "15 Dec 2026",
      trips_counted: 12,
      amount_ghs: "130.00",
      status: "approved",
      status_label: "Approved",
      detail: "Counted on 12 peak trips.",
    },
  ],
  note: "",
};

describe("normalizeIncentiveBoard", () => {
  it("reads the names the serializer actually sends", () => {
    const board = normalizeIncentiveBoard(SERVED);
    // Each of these would be a silent zero if the name were wrong.
    expect(board.today.counted).toBe(3);
    expect(board.today.completed).toBe(8);
    expect(board.today.to_go_label).toBe("2 more to go");
    expect(board.week.topup_ghs).toBe("400.00");
    expect(board.week.target_trips).toBe(28);
    expect(board.streak.best).toBe(11);
    expect(board.ladder[0].bonus_ghs).toBe("80.00");
    expect(board.awards[0].trips_counted).toBe(12);
    expect(board.awards[0].status).toBe("approved");
  });

  it("keeps counted and completed apart", () => {
    // The one number pair a rider will dispute. Collapsing them into one
    // field would have a rider reading "8 counted" on a 3-trip bonus.
    const board = normalizeIncentiveBoard(SERVED);
    expect(board.today.counted).not.toBe(board.today.completed);
  });

  it("serves a null program as null, never as a zeroed campaign", () => {
    // A defaulted program object here is the worst outcome on this screen: it
    // draws a ladder for a campaign that does not exist, and a rider works
    // peak hours for money nobody will pay.
    const board = normalizeIncentiveBoard({ ...SERVED, program: null });
    expect(board.program).toBeNull();
  });

  it("survives a payload with nothing in it", () => {
    const board: IncentiveBoard = normalizeIncentiveBoard({});
    expect(board.program).toBeNull();
    expect(board.ladder).toEqual([]);
    expect(board.awards).toEqual([]);
    // Money defaults to a string, never 0 and never undefined.
    expect(board.today.earned_ghs).toBe("0.00");
    expect(board.week.awarded_ghs).toBe("0.00");
    expect(board.streak.current).toBe(0);
  });

  it("survives junk in the lists", () => {
    const board = normalizeIncentiveBoard({
      ...SERVED,
      ladder: [null, "nope", 7, { label: "real", bonus_ghs: "5.00" }],
      awards: [undefined, { id: "x" }],
    });
    expect(board.ladder).toHaveLength(4);
    board.ladder.forEach((rung) => {
      expect(typeof rung.label).toBe("string");
      expect(typeof rung.bonus_ghs).toBe("string");
    });
    expect(board.awards).toHaveLength(2);
    expect(board.awards[0].amount_ghs).toBe("0.00");
  });

  it("does not invent a rung when the ladder is absent", () => {
    // The honest outcome of a thin payload is the screen's empty state, not a
    // placeholder rung a rider would chase.
    const board = normalizeIncentiveBoard({ program: SERVED.program });
    expect(board.ladder).toEqual([]);
  });
});
