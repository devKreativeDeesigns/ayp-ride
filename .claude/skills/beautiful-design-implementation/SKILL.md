---
name: beautiful-design-implementation
description: Use for EVERY design implementation request — a Claude artifact / Design canvas, a Figma file or frame, a screenshot, a board name, or a plain "redesign this screen", "make this beautiful", "add animations", "this page looks raw", "pixel perfect". Runs a four-role agent crew (designer → interface builder → backend wiring → design-match verifier) behind one mandatory gate: a prototype is shown and approved before any production code is written. Loads claude-design-implement for Claude artifacts and figma-design-to-code for Figma rather than replacing them.
---

# Beautiful design implementation

A design request is not a styling task. It is four jobs that fail in different
ways, and the usual failure is doing all four at once in one head: the screen
gets built, the values get guessed, the data gets faked, and nobody compares the
result with the source until the user does.

This skill splits those four jobs across agents, puts a **prototype gate**
between design and code, and holds the result to a written aesthetic bar.

**Two rules override everything else here.**

1. **Nothing ships before the prototype is approved.** Phase 2 ends by showing
   the user something they can look at. Then you stop and wait. "Go ahead",
   "build it", "yes" is the gate opening. Silence is not.
2. **Beautiful never means invented.** Every value comes from the design source;
   every number on screen comes from the backend. A screen that looks finished
   and shows a figure nobody served is the worst outcome available, not the
   best. See `AESTHETIC-BAR.md` § Honesty.

## Phase 0 — Name the source, before anything

Decide which of these you have. The answer picks the extraction skill:

| Source | Load first | Then |
|---|---|---|
| Claude artifact / Design canvas link, title or board name | `claude-design-implement` | mirror → extract → render |
| Figma file, frame link, or "the Figma design" | `figma:figma-design-to-code` | its own required flow |
| A screenshot only | neither | say so, and treat Phase 1 as original design work |
| No source at all ("make it beautiful") | neither | original design work; the bar in `AESTHETIC-BAR.md` is the brief |

If a project mirrors its design source locally (this repo mirrors to
`designs/claude/<slug>/project/`), check the mirror against the live source by
hash before reading it. A stale mirror is the single most expensive mistake in
this workflow: it is silent, and everything built on it is wrong in a way that
looks right.

**Never eyeball a value that is written down somewhere.** Extract it.

## Phase 1 — The design agents

Dispatch in parallel. Each returns a written result, not files.

### Agent D1 — Design researcher
Reads the design source and returns the **value sheet**: frame size, every font
family/size/weight, every colour with its count, radii, padding, gaps, shadows,
plus the board's loops, conditionals and static copy. For Figma, the equivalent
from `get_design_context`. Also returns: which of these values already exist in
the project's theme tokens, and which are new.

### Agent D2 — Interaction and motion designer
Returns the **motion sheet**: for each element that moves, what triggers it,
what property animates, over how long, with what easing, and what it looks like
with Reduce Motion on. Covers gesture surfaces (drag, swipe, pull) with their
thresholds and rubber-banding. No "add a fade" — durations and curves or it is
not a motion sheet.

### Agent D3 — Data truth auditor
For every figure, label, list and state the design draws, returns where it comes
from: which endpoint, which field, exact path. Three verdicts per item —
**served** (name the field), **derivable** (name the inputs), **not served**
(name what the backend would have to add). This is what stops a beautiful screen
from being a liar. Run it against the backend serializer, never the frontend
type: a normalizer reading a guessed field yields `undefined`, falls through to
a default, and renders a confident wrong number with nothing flagged.

## Phase 2 — The prototype gate (mandatory)

Fold D1–D3 into **one prototype the user can look at**, plus a short written
plan. The prototype shows the real layout, the real palette, the real motion —
not a description of them.

- Build it as an artifact page (phone frames side by side, working gestures and
  animations) unless the user asked for another medium.
- Mark every item D3 called **not served** directly on the prototype. The user
  decides whether to pay for the backend work or cut the feature; that is not
  your call to make quietly.
- State the deltas: where the user's instructions override the design source,
  and where the source overrides their memory of it.

Then **stop**. Show the link, list what you will build, list what needs a
backend change, and ask for the go-ahead in a question of its own.

Do not write production code in this phase. Do not "start on the easy parts".

## Phase 3 — The build agents

Only after approval. Dispatch, with the value sheet and motion sheet in hand.

### Agent B1 — Interface builder
Builds the screens. Works from the value sheet, not from the prototype's HTML —
the prototype is a picture of the answer, not the answer. Obeys the project's
own conventions over any habit: component kit, theme tokens, data-loading rule,
state rules. If a needed value is not in the theme, it adds it to the theme and
cites the board — it never inlines a hex.

### Agent B2 — Backend wiring
Takes D3's **not served** list and makes it served: model field, migration,
serializer, presenter, endpoint, tests, and the contract document amended. In a
mirrored-contract project, amends **every copy** of the contract in the same
change. Returns the exact field names B1 must read. B1 and B2 agree the field
names before either writes; a field name invented on one side is the silent
failure this whole workflow exists to prevent.

### Agent B3 — Design-match verifier
Runs last, and is the only agent allowed to say the work is done. It:

1. Renders the design source to a reference image.
2. Runs the built screen and captures it.
3. Puts them side by side and reports every difference as a number — "sheet
   radius 20 vs 26", not "close enough".
4. Walks the motion sheet and confirms each animation exists, with its duration.
5. Walks the `AESTHETIC-BAR.md` checklist.
6. Re-reads D3's audit against the built code: does each figure read the field
   B2 actually shipped?

B3 reports findings; it does not fix them. Findings go back to B1 or B2 and the
loop runs again. **Two rounds maximum before you tell the user what is still
off** — an agent loop that keeps "almost finishing" is a loop that has stopped
converging, and the user would rather know.

## Phase 4 — Hand over

Say what was built, what the verifier still flags, what needed backend work and
whether it shipped, and what was cut. Run the project's own checks (typecheck,
lint, test) and report the real result, including failures.

## Dispatching the agents

Use the `Agent` tool. Give each one: the design source paths, the project's
conventions file, its single job from above, and the instruction to return a
written sheet rather than to edit files — except B1 and B2, which do edit.

Run D1/D2/D3 in parallel. Run B1 and B2 in parallel once field names are agreed.
Run B3 alone, after both.

If the user has asked for a specific agent type, use it. Otherwise
`general-purpose` is right for D1–D3 and B3; B1 and B2 need file-writing tools.

## When this skill does not apply

A one-line style tweak the user describes precisely ("make that button green")
is not a design implementation. Do it. The gate exists for work with a design
source or a "make this beautiful" brief behind it, where showing the wrong thing
costs an hour and showing it first costs five minutes.
