/**
 * Predicates on served money strings.
 *
 * **Money stays a string** — GH₵ arithmetic is decimal and a float will
 * eventually be a cedi out. Nothing here converts money for display, adds it,
 * or rounds it; these only answer "is there any" and "is there none", which is
 * a question about whether to draw a row at all.
 *
 * They exist because nine places were written as `x !== "0.00"`, each gating a
 * chip or a line on **one exact spelling**. A backend that serves `"0"`,
 * `"0.0"`, `"0.00 "` or `"-0.00"` — all of which are the same amount, and all
 * of which a DRF `DecimalField` can produce under a different
 * `decimal_places` — would have drawn "TIP GH₵ 0.00" on every delivery that
 * carried no tip. The nine would not have stayed in step with each other
 * either.
 *
 * `Number()` here is a comparison, never a figure. The string itself is what
 * reaches the screen.
 */

/** Is this a real amount, rather than nothing? Anything unparseable is nothing. */
export function hasMoney(value: string | null | undefined): boolean {
  if (!value) return false;
  const amount = Number(value.trim());
  return Number.isFinite(amount) && amount !== 0;
}

/** Is this exactly nothing? Not the inverse of `hasMoney` — a blank is neither. */
export function isZeroMoney(value: string | null | undefined): boolean {
  if (value === null || value === undefined) return false;
  const text = value.trim();
  // `Number("")` is 0, which would make a blank read as an amount of zero —
  // and those are different statements. See the note above.
  if (text === "") return false;
  const amount = Number(text);
  return Number.isFinite(amount) && amount === 0;
}
