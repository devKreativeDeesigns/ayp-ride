# The aesthetic bar

The checklist agent B3 walks, and the brief agent D1/D2 design against when
there is no design source. A screen passes or it goes back.

## Honesty

Checked first, because a screen that fails here cannot be saved by anything
below it.

- Every figure on screen reads a served field. No number is computed in the app
  that the backend computes too.
- Every piece of copy a backend can serve is served and rendered verbatim.
- A thin payload renders the screen's own empty state. It never renders a
  confident zero.
- Nothing is drawn for a feature that is not wired. A control that does nothing
  is worse than no control: it teaches the user the app is lying.
- A statistic with no source behind it is cut, not invented, even when the
  design board draws one.

## Structure

- One thing is obviously the most important element on the screen. Find it by
  squinting: if three things compete, none wins.
- Vertical rhythm comes from one spacing scale, not from numbers chosen per
  element.
- Content is grouped by meaning, and each group is separated by space rather
  than by a line. Reach for a divider only when space has already failed.
- Touch targets ≥ 44 px. Thumb-reachable actions sit in the lower third.
- The screen works at the smallest supported width with the largest font setting
  the platform allows.

## Colour

- A palette has a ground, one or two accents, and the signal set. Not five
  accents.
- Semantic colour stays semantic. A colour that means a specific thing in this
  product is never reused as decoration anywhere.
- Colour is never the only thing carrying a distinction: it pairs with
  lightness, shape, position or a label.
- Text contrast ≥ 4.5:1, and the small grey label at 11 px is the one that
  usually fails. Check it specifically.
- Tints are derived from their accent, not picked beside it.
- Dark is a full theme, checked screen by screen, not an inverted canvas. Every
  ink that was hardcoded light is a token before dark is claimed to work.

## Type

- Two families at most: one for figures and headings, one for text.
- One type scale, used. A size that appears once is a mistake or a decision —
  decide which.
- Numbers that are compared sit in the same size, weight and alignment, and use
  tabular figures so the columns do not dance as they update.
- Letter-spacing is tightened on large display numbers and opened on small caps
  labels. Nowhere else.

## Depth and surface

- One elevation language. A sheet, a card and a floating control each have one
  shadow, and the same one every time they appear.
- Radii come from a scale, and nested radii shrink inward — an inner corner is
  never rounder than the corner containing it.
- A shadow is tinted with the ink colour at low alpha, never pure black.

## Motion

- Every state change is animated or deliberately not. There is no third case.
- Entrances are fast (150–250 ms) and exits faster. Gestures track the finger at
  1:1 and settle with a spring.
- Motion explains where something came from and where it went. Decorative motion
  that explains nothing is removed.
- Anything live — a radar, a pulse, a countdown — is tied to real state. A
  pulsing ring that pulses when nothing is happening is decoration pretending to
  be information.
- Everything above ends at its finished position under Reduce Motion, and
  nothing starts hidden waiting for an animation to reveal it.

## Feel

- Press states exist on everything pressable, and are visible within one frame.
- Haptics on commitment (confirmed, accepted, completed), never on navigation.
- Loading has a shape: a skeleton of the layout that is coming, not a spinner on
  an empty page.
- Empty states say what will fill them and what the person can do now.
- Errors say what happened, what is safe, and what to do next — in the backend's
  own words where the backend has them.

## The squint test

Stand the built screen beside its design source at the same size and look at
both without reading. If the eye lands in a different place on each, the
implementation is wrong even when every value matches.
