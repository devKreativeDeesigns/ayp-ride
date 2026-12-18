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
    borderSoft: "#E8EDF3",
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
  },
} as const;

/**
 * Brand and signal colours. Brand blue and the pool purple are identical in
 * both themes — they are the identity. Only the *tints* shift.
 */
export const brand = {
  /** AYP RIDE blue. Primary actions, the online state, the route line. */
  blue: "#0087F8",
  /** Gradient partner for blue (135deg, blue → deep). */
  blueDeep: "#1C3FFD",
  blueDeeper: "#0A2E8F",
  blueMid: "#1E70EB",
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
 */
export const signal = {
  light: {
    ok: "#0E8A47",
    okTint: "#E6F7EE",
    warn: "#B06F00",
    warnDeep: "#8A5A00",
    warnTint: "#FFF4E0",
    bad: "#B01226",
    badTint: "#FFECEE",
    badBorder: "#FFCDD4",
  },
  dark: {
    ok: "#2FD27E",
    okTint: "#102B22",
    warn: "#F0B03C",
    warnDeep: "#C98A1E",
    warnTint: "#2A2110",
    bad: "#FF6B7A",
    badTint: "#2E1518",
    badBorder: "#5A2630",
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
  title: 15,
  titleLg: 17,
  heading: 18,
  headingLg: 19,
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
  lg: 10,
  xl: 11,
  pill: 13,
  card: 14,
  cardLg: 15,
  sheet: 16,
  sheetLg: 17,
  panel: 18,
  panelLg: 20,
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
