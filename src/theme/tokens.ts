/**
 * AYP RIDE design tokens.
 *
 * Every value here was read out of the Claude Design boards under
 * `designs/claude/64ecd72c-1ab7-4b87-adfe-d5fae7b197f1/project/` with
 * `npm run design:extract -- <board>`. Nothing is eyeballed or invented. When a
 * board changes, re-extract and update this file rather than nudging a hex by
 * hand — the boards are the source of truth, and the whole point of mirroring
 * them locally is that the implementation can be checked against them.
 *
 * Light values: Main.dc.html (09 · Home). Dark values: MainDark.dc.html (D1).
 * The design ships a complete dark set (D1–D13), which is why the app is
 * `userInterfaceStyle: "automatic"` — dark is a first-class theme, not a tint.
 */

export const palette = {
  light: {
    /** Page canvas behind cards. */
    canvas: "#F4F6FA",
    /** Cards, sheets, the map overlay chrome. */
    surface: "#FFFFFF",
    surfaceSunken: "#F0F2F6",
    /** Primary text. */
    ink: "#0A1222",
    /** Secondary text, meta lines. */
    muted: "#5C6676",
    /** Tertiary text, disabled labels. */
    faint: "#8A93A1",
    /** Hairline between rows. */
    divider: "#F0F2F6",
    /** Card and input borders. */
    border: "#D9DEE6",
    /**
     * The card border on every phone board.
     *
     * Counted across all 37 boards: **84 uses of `#E8EAEE`** against **8 of
     * `#E8EDF3`**, the value this token used to carry. `#E8EAEE` is on sixteen
     * boards; `#E8EDF3` is on three, and on two of those it is a minority next
     * to `#E8EAEE` on the same board.
     *
     * An earlier version of this note claimed `#E8EDF3` was "on no board".
     * That was wrong — it is on board 09, which is the board the home screen
     * was rebuilt from. The change still stands on the count; the reason given
     * for it did not.
     */
    borderSoft: "#E8EAEE",
    /**
     * The tab bar's top rule and an app bar's bottom rule. A third, lighter
     * border value, and genuinely distinct from `borderSoft` — the boards use
     * it only where a bar meets the canvas.
     */
    hair: "#E2E6EC",
  },
  dark: {
    canvas: "#121B2B",
    surface: "#1A2437",
    surfaceSunken: "#16202F",
    /** Raised chips and pressed rows on dark. */
    raised: "#22304A",
    ink: "#EAF0F8",
    muted: "#8D9BB5",
    faint: "#6F7F99",
    divider: "#22304A",
    border: "#2A3850",
    borderSoft: "#22304A",
    hair: "#22304A",
  },
} as const;

/**
 * Brand and signal colours. Brand blue and the pool purple are identical in
 * both themes — they are the identity. Only the *tints* shift.
 */
export const brand = {
  /** AYP RIDE blue. Primary actions, the online state, the route line. */
  blue: "#0087F8",
  /**
   * Text and icons **on** a brand fill. White in both themes, because the fill
   * is the same blue in both — a surface colour here would read as dark ink on
   * dark blue the moment the rider switches to dark.
   */
  onBrand: "#FFFFFF",
  /** Gradient partner for blue (135deg, blue → deep). */
  blueDeep: "#1C3FFD",
  /**
   * The app bar, and every blue hero: board 10's own three-stop gradient,
   * **dark end first**.
   *
   * The direction is not decoration. A two-stop `blue → blueDeep` bar puts the
   * light end under the title, where `onBrandMuted` measures 2.9:1 and even
   * pure white only reaches 3.6:1 — below the 4.5:1 floor for the 11px meta
   * lines these bars all carry. Reverse these stops and every blue bar in the
   * app quietly fails contrast again.
   *
   * **The bar must not show the whole ramp, and that is the other half of it.**
   * Running the navy first fixes the *title*, and for a while this note
   * claimed 5.7–7.1:1 "across the four bars" on the strength of it. That was
   * true of the title and false of everything under it. Where the ramp
   * reaches its third stop the fill is `#0087F8`, and there:
   *
   * | over `#0087F8`        | white  | `onBrandMuted` |
   * |-----------------------|--------|----------------|
   * | the bare gradient     | 3.61:1 | 2.89:1         |
   * | a white-glass tile    | 2.96:1 | 2.37:1         |
   *
   * So every 9px caps label in `BarTiles`, every glass chip and every second
   * line that ran long was failing — on twelve screens, because this is the
   * shared bar. `AppBar` therefore draws the gradient with its end point
   * **past the bottom of the bar** (`y2` 1.8, same direction), so the
   * brightest the fill ever gets on screen is 67% along the ramp. Measured at
   * that worst point: white **5.93:1**, `onBrandMuted` **4.75:1**. Shortening
   * `y2` back towards 1 puts the cyan edge back on screen and takes the small
   * type under the floor with it.
   */
  appBar: ["#0A2E8F", "#1C3FFD", "#0087F8"] as const,
  /** Where the middle stop sits. */
  appBarMidStop: 0.58,
  /**
   * Meta text on a brand fill — the second line under an app bar's title.
   * Not `muted`: that is ink for a white card and vanishes on blue.
   */
  onBrandMuted: "#D6E8FF",
  /**
   * Controls that sit **on** a brand fill: a back button, a "mark all read",
   * the track of a segmented control, a stat tile in the bar. White at low
   * **Dark at low alpha, not white.** These read as glass either way, but the
   * ink on them is white, and a white veil lightens the fill underneath: on
   * the gradient's bright end a white-glass tile took white type from 3.61:1
   * down to **2.96:1**, so the tile was actively making its own label harder
   * to read than the bare bar would have. Darkening instead takes it up — at
   * the gradient's worst visible point white measures **7.52:1** on `glass`
   * and **8.61:1** on `glassRaised`, and the navy end reaches 13:1.
   *
   * One consequence worth keeping: `glassRaised` is the *pressed* state, and
   * being darker than `glass` it now reads as the control being pushed in
   * rather than lit up — which is what pressing something is.
   *
   * `glassLine` stays white. A pale hairline on a dark fill is the high
   * contrast edge; inverting it too would erase the border.
   */
  glass: "rgba(8,16,32,0.18)",
  glassRaised: "rgba(8,16,32,0.28)",
  glassLine: "rgba(255,255,255,0.30)",
  blueDeeper: "#0A2E8F",
  blueMid: "#1E70EB",
  /**
   * Blue ink for a 10px label on a pale blue tint — the `info` tone.
   *
   * `brand.blue` on `#E8F4FE` measures **3.23:1**, so the chip that is meant
   * to be the calmest thing on a card was the hardest to read on it. This is
   * **5.03:1** on the same tint. The signal palette still has no info *pair*,
   * which is why this lives with the brand blues it is darkened from.
   */
  blueInk: "#0067C4",
  /**
   * Its dark-theme partner, for the same label on `#10243A`: **7.08:1**, where
   * `blueInk` would be dark ink on a dark tint. Same convention as
   * `cyanSoftDark` and `poolSoftDark`.
   */
  blueSoftDark: "#56B5FF",
  /** Cyan accent — speed, express. */
  cyan: "#00AFF0",
  cyanSoft: "#8FE0FF",
  cyanSoftDark: "#5BC8FF",
  cyanPale: "#6DD3F2",
  /**
   * Platform-pool magenta. This is a *semantic* colour, not decoration: it
   * distinguishes a platform-pool job from a pharmacy-branch job everywhere
   * both can appear. Do not reuse it for anything else.
   */
  pool: "#DE55FA",
  poolInk: "#9A1FB8",
  poolSoftDark: "#EFA2FF",
} as const;

/**
 * Signal colours, counted across the 21 light rider boards so the common value
 * wins rather than the first one noticed:
 *
 *   ok    #0E8A47 (44 uses) on #E6F7EE (21)
 *   warn  #B06F00 (24 uses) on #FFF4E0 (15) — and #8A5A00 (19) also appears,
 *         so both ambers are in the design. #B06F00 is the primary; #8A5A00 is
 *         kept as `warnDeep` for the places that use it rather than silently
 *         flattening the two.
 *   bad   #B01226 (52 uses) on #FFECEE, with #FFCDD4 as its border
 *
 * Dark values come from the D-series boards.
 *
 * **`*Deep` is the ink for a 10px caps label on that colour's own tint.** The
 * primaries are drawn by the boards at larger sizes; set in a `Pill` or a
 * `MetaLabel` they measure, on their own tints:
 *
 *   ok   #0E8A47 on #E6F7EE → **3.98:1**
 *   warn #B06F00 on #FFF4E0 → **3.76:1**
 *   info #0087F8 on #E8F4FE → **3.23:1**
 *
 * all under the 4.5:1 floor that a 10px label is held to. The deep partners
 * measure 5.72, 5.44 and 5.03 on the same tints. `warnDeep` was already here
 * because the design itself draws both ambers; `okDeep` is derived the same
 * way — the primary darkened until it clears the floor, not a new hue.
 */
export const signal = {
  light: {
    ok: "#0E8A47",
    okDeep: "#0A6E39",
    okTint: "#E6F7EE",
    warn: "#B06F00",
    warnDeep: "#8A5A00",
    warnTint: "#FFF4E0",
    bad: "#B01226",
    badTint: "#FFECEE",
    badBorder: "#FFCDD4",
  },
  dark: {
    // On #102B22 the primary already measures 7.65:1, so the dark theme needs
    // no darker partner — the name is kept so a screen can ask for the deep
    // ink in either theme without branching.
    ok: "#2FD27E",
    okDeep: "#2FD27E",
    okTint: "#102B22",
    warn: "#F0B03C",
    warnDeep: "#C98A1E",
    warnTint: "#2A2110",
    bad: "#FF6B7A",
    badTint: "#2E1518",
    badBorder: "#5A2630",
  },
} as const;

/**
 * The ride's stage rail, board 09's `steps` loop.
 *
 * Three states and two text colours, taken from the board's own logic block:
 * a done step is brand blue, the step in progress is amber, the rest are grey.
 * The amber is **not** `signal.warn` — nothing is wrong with a step in
 * progress, and borrowing the warning colour for it would teach a rider to
 * read amber as a problem on every other screen.
 */
export const stage = {
  light: {
    done: "#0087F8",
    current: "#FFB020",
    todo: "#E4E8EF",
    labelOn: "#343D4C",
    labelOff: "#A8B0BC",
  },
  dark: {
    done: "#0087F8",
    current: "#FFB020",
    todo: "#22304A",
    labelOn: "#EAF0F8",
    labelOff: "#6F7F99",
  },
} as const;

/**
 * Categories that appear as money on more than one board, so the colour means
 * the same thing wherever a rider sees it.
 *
 * `tip` is the pool magenta's ink — board 15 draws a tip row in it, and a tip
 * is the one line with no platform fee on it (contract §7.2). `express` is the
 * payout teal of board 09's quick-actions grid.
 */
export const category = {
  light: {
    delivery: "#0087F8",
    deliveryTint: "#E8F4FE",
    tip: "#9A1FB8",
    tipTint: "#FBE9FE",
    express: "#046E96",
    expressTint: "#E3F3FA",
    payout: "#0E8A47",
    payoutTint: "#E6F7EE",
    /** The selected pill in board 15's period switcher. */
    selected: "#ECEFF3",
  },
  dark: {
    delivery: "#0087F8",
    deliveryTint: "#102234",
    tip: "#EFA2FF",
    tipTint: "#2A1030",
    express: "#5BC8FF",
    expressTint: "#0E2430",
    payout: "#2FD27E",
    payoutTint: "#102B22",
    selected: "#22304A",
  },
} as const;

/**
 * Category inks for a list of reasons — boards 10 (decline), 20 (help topics)
 * and 21 (report a problem) all tint each row so the list is scannable by
 * colour before it is read.
 *
 * These are **theme-dependent**, which is why they are tokens and not literals
 * in the screens: the D-series boards re-tint every one of them for dark
 * (`#0067C4` → `#5BC8FF`, `#8A5A00` → `#FFB84D`, and so on). Hard-coding the
 * light values, as these screens did, made six rows unreadable the moment a
 * rider switched to dark.
 *
 * The danger ink is deliberately **not** here: the dark report-problem board
 * keeps `#B01226` on a `#2E1518` field, which is barely legible and reads as an
 * oversight in that board rather than a decision. Danger comes from `bad`,
 * which the D-series lifts to `#FF6B7A` for exactly this reason.
 */
export const reasonInk = {
  light: {
    info: "#0067C4",
    teal: "#046E96",
    amber: "#8A5A00",
    magenta: "#9A1FB8",
    slate: "#343D4C",
  },
  dark: {
    info: "#5BC8FF",
    teal: "#00AFF0",
    amber: "#FFB84D",
    magenta: "#EFA2FF",
    slate: "#9FB0C8",
  },
} as const;

/** Font sizes present in the boards, in descending frequency of use. */
export const fontSize = {
  xs: 9,
  caption: 10,
  small: 11,
  body: 12,
  bodyLg: 13,
  label: 14,
  /** A figure in an app bar's glass tile. */
  labelLg: 16,
  title: 15,
  titleLg: 17,
  heading: 18,
  headingLg: 19,
  /** An app bar's title on a screen that also carries a back button. */
  headingXl: 20,
  /** A figure in an app bar's stat tile. */
  displaySm: 21,
  /** An app bar's title on a root tab screen (Jobs, Me). */
  displayMd: 24,
  display: 26,
  displayLg: 30,
} as const;

/**
 * Four weights across the phone boards — 500 shows up on the Earnings board
 * only. Resist adding a fifth: 700 is the default body weight here, not 400,
 * because this design has no light text anywhere.
 */
export const fontWeight = {
  medium: "500",
  semibold: "600",
  bold: "700",
  extrabold: "800",
} as const;

export const fontFamily = {
  /** Everything. 14 of 15 font declarations on the home board. */
  montserrat: "Montserrat_700Bold",
  montserratSemiBold: "Montserrat_600SemiBold",
  montserratExtraBold: "Montserrat_800ExtraBold",
  /** One label only — kept so that label matches the board exactly. */
  publicSans: "PublicSans_700Bold",
} as const;

/** Corner radii used in the boards. */
export const radius = {
  xs: 2,
  sm: 6,
  md: 8,
  /** A status chip. Board 19 draws five of them at this radius. */
  chip: 9,
  lg: 10,
  xl: 11,
  /** An icon tile, and the 36x36 chrome buttons in an app bar. */
  tile: 12,
  pill: 13,
  card: 14,
  cardLg: 15,
  sheet: 16,
  sheetLg: 17,
  panel: 18,
  /** The route and verification cards on boards 10 and 19. */
  cardXl: 19,
  panelLg: 20,
  /** A photo slot, and an app bar's inner glass card. */
  panelXl: 22,
  /** A gradient hero's own corner. */
  hero: 26,
  /** The phone frame itself, and the splash capsule. */
  frame: 28,
} as const;

export const spacing = { xs: 3, sm: 5, md: 6, lg: 7, xl: 9, "2xl": 10, "3xl": 11, "4xl": 12, "5xl": 13 } as const;

/**
 * Shadows, as read from the boards. React Native needs these split per
 * platform; `elevation` is tuned to match the blur visually on Android.
 */
export const shadow = {
  /** Cards and floating chips: 0 3px 12px rgba(10,18,34,0.1). */
  card: {
    shadowColor: "#0A1222",
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  /** The swipe sheet: 0 -8px 28px rgba(10,18,34,0.14) — shadow points UP. */
  sheet: {
    shadowColor: "#0A1222",
    shadowOpacity: 0.14,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: -8 },
    elevation: 16,
  },
  /** Primary button: 0 6px 20px rgba(10,18,34,0.3). */
  button: {
    shadowColor: "#0A1222",
    shadowOpacity: 0.3,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
} as const;

export type ThemeMode = "light" | "dark";

export function themeFor(mode: ThemeMode) {
  return {
    mode,
    ...palette[mode],
    ...signal[mode],
    stage: stage[mode],
    category: category[mode],
    reasonInk: reasonInk[mode],
    brand,
    fontSize,
    fontWeight,
    fontFamily,
    radius,
    spacing,
    shadow,
  };
}

export type Theme = ReturnType<typeof themeFor>;
