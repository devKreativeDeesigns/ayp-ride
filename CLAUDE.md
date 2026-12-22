# CLAUDE.md

Guidance for Claude Code (claude.ai/code) working in this repository.

## What this is

**AYP RIDE** — the rider app for AskyourpharmGH deliveries. Expo SDK 58 +
React Native + TypeScript, routed with expo-router (routes live in `src/app/`).

It is **one of four surfaces** over one Django REST backend (a separate repo):

| Surface | Repo | Audience |
|---|---|---|
| Rider app | **this repo** | riders |
| Admin delivery (A1–A13) + pharmacy hub (H1–H5) | `../ayp-frontend/askyourpharm-frontend` | platform staff, pharmacies |
| Customer app | `../ayp-mobile/ayp-mobile` | customers |
| Customer / pharmacy / admin web | `../ayp-frontend/askyourpharm-frontend` | all of the above, on web |

**There is no rider portal on the web, by design.** `rider` is a declared role
in the web frontend's `AuthContext` but has no `/rider` routes there. Every
rider-facing screen belongs here.

## The contract comes first

`docs/rider-app-and-delivery-management.md` is the shared specification for
delivery across all four surfaces: document kinds, the vehicle matrix, dispatch
scope, offer routing, the fee rate card, the rider lifecycle and the three-way
payment model. **Read it before building any screen.** Where it and a design
board disagree, the contract wins — it carries decisions the boards could not
express.

It used to say "awaiting backend". **That was stale.** The rider backend is
built — `delivery/rider_views.py`, migrations through `delivery/0014`, 27
endpoints implemented and tested — and this app has been rewired to them. The
endpoint spec as built is **`docs/rider-app-backend-contract.md`**: read that
one for field names, and never guess them. A `normalize*()` plucks by name off
`unknown`, so a wrong name yields `undefined`, falls through to a default, and
renders a confident GH₵ 0.00 with nothing flagged.

**These docs are mirrored, not owned.** `rider-app-and-delivery-management.md`
and `rider-app-backend-contract.md` exist in this repo *and* in
`../ayp-frontend/askyourpharm-frontend/docs/`. They had drifted — this repo's
copy was months behind and missing §11.1–§11.4 entirely. They are identical
again. **Amend every copy in the same change**, or the surfaces drift apart
exactly where they must not.

`docs/competitive-teardown-and-feature-brief.md` is the companion: a teardown of
VaMijo and Bolt in Accra, a gap review of all four surfaces, and the feature
brief that follows. It is a **decision document, not contract**. Its §8
amendments are now folded into the contract as §7.0, §10.1 and §§13–15, each
marked *(amended, specified, not built)*. Three decisions in it are settled and
should not be relitigated: **prepaid only** (no cash at the door), the
**composable rate card** pipeline, and **branch-first-then-open-board** dispatch.

Parts of the contract are specified and not built, and the app must not pretend
otherwise. Two to know: **`dispatch_scope` is not rider-settable** (no model
field; served read-only with a note), and **there is no call relay** — the
customer's real number is served, flagged `is_relay_number: false`.

## Designs are mirrored locally — use them

`designs/claude/64ecd72c-1ab7-4b87-adfe-d5fae7b197f1/project/` holds this app's
37 design boards as plain HTML with inline styles and exact values. They render
faithfully in a headless browser with no runtime.

```bash
npm run design:extract -- designs/claude/64ecd72c-.../project/Main.dc.html
npm run design:render  -- designs/claude/64ecd72c-.../project/Main.dc.html -o /tmp/main.png
```

`design:extract` prints the frame, every font size, weight, colour, radius,
padding and shadow, plus the board's loops, conditionals and static copy.
`design:render` produces a PNG at the board's own frame so an implementation can
be put beside its source.

**Never eyeball a value.** Extract it. Everything in `src/theme/tokens.ts` came
out of these boards; if a screen needs a value that is not there, re-extract the
board and add it to the theme rather than inlining a hex — that is how an app
drifts from its design one screen at a time.

The full skill is at `.claude/skills/claude-design-implement/`.

### Board → route map

| Board | Route |
|---|---|
| 01–03 Splash | `src/app/index.tsx` |
| 04–06 Onboarding | `src/app/(onboarding)/welcome.tsx` |
| 07 Sign in / apply | `src/app/(auth)/sign-in.tsx`, `apply.tsx` |
| 08 Verify + approval | `src/app/(auth)/verify.tsx`, `application-status.tsx` |
| 09 Home · map + sheet | `src/app/(rider)/home.tsx` |
| 10 Request received · 11 Offer detail | `src/app/offers/[id].tsx` |
| 12 Live delivery | `src/app/ride/[id]/index.tsx` |
| 13 Customer chat | `src/app/ride/[id]/chat.tsx` |
| 14 Doorstep handover | `src/app/ride/[id]/handover.tsx` |
| 15 Earnings | `src/app/(rider)/earnings.tsx` |
| 16 Performance | `src/app/(rider)/performance.tsx` |
| 17 Payout request | `src/app/payouts/request.tsx` |
| 18 Payout account | `src/app/payouts/account.tsx` |
| 19 Rider profile | `src/app/(rider)/profile.tsx` |
| 20 Help & support | `src/app/(rider)/help.tsx` |
| 21 Report a problem | `src/app/report-problem.tsx` |
| D1–D13 dark variants | the same routes — dark is a theme, not a screen |
| E1–E2 Something went wrong | `src/components/kit.tsx` → `ErrorCard` |
| *(no board)* | `src/app/documents/index.tsx` — designed from the contract |

C1–C3 (track delivery, handover code, rate & tip) are **customer** boards and
belong in `ayp-mobile`. H1–H5 and A1–A13 belong in the web frontend.

## The rule that matters most: never cast a payload

`src/lib/request.ts` takes a **required** `normalize` argument. That is
deliberate.

The web frontend shipped its delivery screens casting `json.data` straight to
the response type. A success envelope merely *missing a nested key* then handed
the screen an object whose arrays were `undefined`; the screen guarded only the
top level, so the next `.map()` threw during render and React unmounted the
whole app. Every delivery screen went blank and stayed blank until a hard
reload. On a phone that is a rider who cannot work and cannot see why.

So every module in `src/lib/` passes its payload through a total normalizer
built from `src/lib/riderShape.ts`. Absent lists become `[]`, absent objects
become fully-keyed defaults, and **nothing is invented** — a thin payload
renders the screen's own empty state, which is the honest outcome.

Also: **check the real field paths against the backend serializer**, not against
the frontend type. A normalizer reading a guessed shape fails *silently* — the
field comes back `undefined` and falls through to a default with nothing
flagging it. That is not hypothetical; it shipped in the web frontend's POL
dashboard and every customer saw "NOT ELIGIBLE" for months.

## Other conventions

- **Never compute a fee.** `FareBreakdown` is served pre-computed, and its
  `lines[]` now **sums to `net_ghs`** — the platform fee is a signed row inside
  the list (`"Platform fee · 20.00%"`, value `"-2.80"`, `negative: true`), the
  way board 11 draws it. Read `negative`; never sniff the string for a hyphen.
  The rider,
  the pharmacy and the admin must see the same working for the same delivery; if
  any surface multiplies the rate card itself they will disagree by a rounding
  step, and the rider will be the one who thinks they were short-paid.
- **Money is a string**, never a float. GH₵ arithmetic is decimal.
- **Served copy is served.** Headlines, notes, verdicts, reasons and option
  labels come back in the payload so the wording a rider reads cannot drift from
  the wording the backend acted on. Render the string.
- **Tokens go in SecureStore**, never AsyncStorage — AsyncStorage is plaintext
  on disk and these tokens authorise payouts.
- **`status` and `can_receive_offers` are different things.** `status` is about
  the person (did an admin let them in); eligibility is about their paperwork. An
  admin-created rider is `approved` on creation and may still be blocked from
  offers. Never conflate them into one flag.
- **Platform-pool magenta (`brand.pool`) is semantic**, marking a pool job
  against a branch job everywhere both appear. Do not reuse it for decoration.
- **One brand mark: `src/components/brand/AypRideMark.tsx`.** Ring centred
  72,65 · r52 · tread 13 on a 10.2/8 dash · navy r40 hub · capsule at −34° ·
  three streaks. Boards 01 and 04 each draw a slightly different trace of it
  (ring re-centred at 65,65, a translucent hub, the middle streak clipped off
  the left edge of the viewBox) and shipping those traces made the splash look
  like a different logo from the onboarding header. Take the mark from that
  module — `TreadRing` and `WheelHub` are split out so the splash can rotate
  the tread and only the tread.
- **Statistics on a board are mock data.** Board 07's plate carries
  "1,284 riders · 42 pharmacies · 4.9 rating". The app has never been told any
  of that, so the chips keep the board's shape and carry facts the app can
  stand behind instead. Same rule as "never compute a fee".
- Auth is Django JWT (access + refresh). **Not** better-auth. Firebase is only
  ever a chat custom token.
- Brand name in user-facing copy is **AskyourpharmGH**; this app is **AYP RIDE**.

## Commands

```bash
npm start              # Metro on :8040
npm run ios            # or: npm run android
npm run typecheck      # tsc --noEmit
npm run lint           # expo lint
npm test               # jest
npm run ci             # typecheck + lint + test
```

## Configuration: `.env`, and which half of it this app reads

`.env` is gitignored and shared in spirit with `ayp-mobile`, so it carries
names this app does not use. `.env.example` is the authority on which is which.

The backend origin is resolved by `src/lib/apiBase.ts`, covered by
`__tests__/apiBase.test.ts`:

1. `EXPO_PUBLIC_API_BASE_URL` — wins outright, in both flavours. The tunnel
   override.
2. `EXPO_PUBLIC_API_BASE_URL_DEV` — dev bundles only, and only because that is
   the name `ayp-mobile` uses. A release never falls back to it: the branch is
   behind `__DEV__` so the development host is eliminated from the shipped
   bundle, verified against `npx expo export`.
3. `EXPO_PUBLIC_API_BASE_URL_PROD`, then `expo.extra.apiBaseUrl`, then
   `https://api.askyourpharmgh.com`.

A loopback dev URL is rewritten to `10.0.2.2` on the **Android emulator**,
where `localhost` is the emulator itself. On a physical Android device that
alias is unroutable, so loopback is left alone and `adb reverse tcp:6543
tcp:6543` carries the API over the cable; on iOS and web nothing is rewritten.
Same logic, same reasons, as `ayp-mobile`'s `src/services/config.ts`.

`app.config.ts` is the dynamic half of the app config — `app.json` stays the
static base. It exists because the Google Maps SDK keys are **native** config
and never belong in the JS bundle, so they are read without an `EXPO_PUBLIC_`
prefix and baked into `Info.plist` / `AndroidManifest.xml` at prebuild. It
publishes `extra.androidMapsConfigured`: without a key the Maps SDK aborts the
Android app at the first map view, and boards 09 and 12 should check that
before mounting one. Changing a key needs a rebuild, not a Metro restart.

On EAS the build machine has no `.env` — declare the same names as EAS
environment variables.

## Data loading: `useApiQuery`, not `useEffect`

Screens load data through `useApiQuery` in `src/lib/useApi.ts`, never
`useEffect` + `useState`. That is not a style preference: the React Compiler is
enabled (`reactCompiler: true` in `app.json`) and its `set-state-in-effect`
rule rejects fetch-on-mount with local state — correctly, because every such
screen hand-rolls loading, error, refetch and staleness, gets one of them
subtly wrong, and renders twice before the request has even left.

`useApiQuery` unwraps `Result<T>`: a failed call throws its **served** message,
so `error` is always the backend's wording. Query keys live in `qk` so an
invalidation cannot miss a screen — an uploaded document changes the profile's
`can_receive_offers`, which the home screen reads, so the upload invalidates
`qk.profile`.

Two more React Compiler rules bite in this codebase and are worth knowing
before you fight them:

- **No impure calls during render.** `Date.now()` in a render body makes the
  output depend on when React happens to re-render. The offer countdown in
  `src/app/offers/[id].tsx` reads the clock inside its interval and *derives*
  the remaining seconds from the offer's own `expires_at`, which also means a
  refetch cannot restart the countdown under the rider.
- **No reading refs during render.** `RiderAuthContext` keeps the session
  tokens in a module-scoped value rather than a ref, because `api` has to be a
  stable object (a new one each render retriggers every query) and so the token
  must be read through a closure created during render.

## Build queue

Honest state, and verified: `npm run typecheck` 0 errors, `npx expo lint` 0
problems, `npm test` 75 passing, and `npx expo export --platform ios` bundles
(all routes resolve). On the backend, `python manage.py test delivery` is 247
passing and `orders pharmacy notifications` carries 20 failures that predate
this work and sit entirely outside `delivery/` — checked by running the
neighbours alone and comparing the tallies. The local Django on `:6543` does serve
`/api/v1/rider/auth/*`; production does not yet — it answers 404 there, which
is why `sign-in.tsx` names a 404 as a misconfigured host rather than a bad
number. No screen beyond sign-in has been exercised against a real backend.

Built and wired to the contract:

- the theme, extracted from the boards (`src/theme/`) — including the signal
  palette counted across all 21 light boards, so `warn` is the design's
  `#B06F00` rather than a value carried over from the admin screens
- the HTTP layer and shape coercion (`src/lib/request.ts`, `riderShape.ts`),
  with 12 unit tests covering the shape layer — the one thing here that must
  not regress, since it is what stands between a thin payload and a blank screen
- the query layer (`src/lib/useApi.ts`)
- the API modules: auth, profile/vehicle/documents, offers/ride, earnings/payouts
- the session (`src/context/RiderAuthContext.tsx`)
- the UI kit (`src/components/kit.tsx`, `FareBreakdownCard.tsx`)
- splash, onboarding, sign-in, verify, apply (with the vehicle matrix),
  application status, home, offer detail, live ride, handover, earnings,
  performance, profile, help, payout request, payout account, report a problem,
  document capture
- the intro deck's gesture: swipe between the three splash screens and the
  three onboarding pages, with the splash meter tappable as well
- **swipe-to-confirm** (`src/components/SwipeAction.tsx`), on going online and
  on accepting a job, with haptics. It uses core `Animated` + `PanResponder`,
  not Reanimated, and keeps every mutable field behind a method — see the two
  React Compiler rules in that file's header before changing it
- **the map** (`src/components/RiderMap.tsx`) on home and the ride screen, with
  `mapsUsable()` gating Android, and `pingLocation` finally called
- **the Jobs tab** (`src/app/(rider)/jobs.tsx`), three lanes: Live (this
  rider's ringing offers), **Board** (`offers/board/`, the open board of
  contract §6b) and Done. The board is its own lane rather than folded into
  Live because a board job is **not ringing** — drawing a countdown on it
  would be the clearest possible lie about how long the rider has
- **the bonus ladder** (`src/app/bonuses.tsx`), built from the contract's §6a
  and the teardown's §1.8 — no board exists for it. Counted beside completed,
  the rung ladder, the weekly top-up bar and the award ledger
- the **appearance control** (`src/theme/AppearanceContext.tsx`): board 19's
  Light · Dark · Auto, read from SecureStore *synchronously at module scope*
  because `set-state-in-effect` is rejected and an effect would flash the wrong
  theme on every cold start
- the **shared code pad** (`src/components/CodePad.tsx`), used by board 08 and
  board 14 so the pad a rider learns at sign-in is the pad at the doorstep
- the **shared decision primitives** (`src/components/decision.tsx`):
  `DecisionTiles`, `RouteRail`, `Countdown`, `StatusHero`, `StageRail`,
  `ReasonPicker`
- the auth screens rebuilt to boards 07 and 08 — the blue plate, the Ghana
  flag and fixed `+233` prefix, the sign-in / apply tabs, the six-slot code
  card with the board's own keypad, and a **phone-or-email channel switch**

Not built yet, and listed here rather than stubbed as finished:

1. **Push notifications.** An offer the rider does not hear about is not an
   offer. `expo-notifications` is installed and unimported; it needs
   registration and the backend's token endpoint, which the contract does not
   specify yet.
2. **Background location.** The map pings while the app is in front. The moment
   a rider opens Google Maps for directions the customer's tracking map
   freezes. Needs `expo-task-manager` (installed) and a background location
   task.
3. **Live chat (board 13).** There is **no chat endpoint in the backend
   contract at all**, so there is no thread to render and nothing to post to.
   `ride/[id]/chat.tsx` therefore hands off to the phone's SMS composer and
   says so on the screen — it previously had a Send button that cleared the
   draft, which a rider cannot tell apart from a message being delivered.
4. **The route line.** `RiderMap` deliberately draws two points and no
   polyline: a straight line between them is not the road, and Directions is
   not wired. Navigation is a Google Maps hand-off from the ride screen.
5. **Dark theme pass.** The control now exists (board 19) and the inks that
   were hardcoded light are tokens (`reasonInk`, `brand.onBrand`), so a dark
   screen no longer has six unreadable rows. **No screen has still been put
   beside its D-board and compared**, which is what the pass actually is.
6. **What the boards draw that no endpoint serves.** This list used to have
   five entries. The backend pass closed four of them, so what remains is:
   - **Proof-of-delivery photo** (board 14). `rides/{id}/proof/` exists in the
     backend and nothing in this app calls it; `POST rides/{id}/delivered/`
     still takes `{ handover_code }` alone. Teardown P3 — **the one item here
     that is a wiring job, not a missing endpoint.**
   - **Incentives** are now served (`incentives/`, and inside `performance/`)
     and drawn: the streak on board 16, the ladder on `bonuses.tsx`. What is
     still board-only is **board 15's "express bonuses"** as a category — the
     engine pays a daily ladder and a weekly top-up, neither tied to express,
     so the earnings donut names that row "Bonuses" for what lands in it.
   - **Star distribution, customer tag counts and the written review** are
     served and drawn on board 16. `DeliveryRating` had carried `stars`,
     `tags` and `note` since migration 0011 — it was a presentation gap, never
     a modelling one.
   - **A partial payout amount** is served (`amount_ghs`, optional) and board
     17's field is wired. The **presets** are not: a preset computed from the
     balance would be the app doing arithmetic on money, and fixed cedi
     presets are a pricing decision nobody has taken.
   - **Board 20's answers** come from `help/topics/` and are rendered
     verbatim, so the wording a rider reads can be corrected without a store
     release. The screen matches ink and icon on the served `key` and renders
     a topic it has never heard of rather than dropping it.
7. **Screen and flow tests.** `riderShape.ts` and `CodePad.applyKey` are
   covered; no screen is. The web frontend's standing rule is that a feature is
   not done until its buttons are exercised in a real browser, and the
   equivalent here is Maestro on a simulator. Nothing in `src/app/` has been
   tapped by a test.
8. **`npm run design:render`** needs Chromium: `npx playwright install chromium`.
   `design:extract` needs nothing and works out of the box.

Both items previously listed here as "raised, not built" are **built**
(`delivery/0016`, contract §7.0a and §7.0b):

- **The platform fee is split** into `platform_fee_percent_pool` and
  `_branch`. The old `platform_fee_percent` is still served and still writable
  — the admin web reads that name in four places — as a mirror of the pool
  rate, and writing it sets both. The migration **carries the existing rate
  into both** rather than letting the field defaults apply; without that step
  an installation at 15% would have silently started charging 20%.
  `DeliveryJob.platform_fee_percent_applied` freezes the rate on the delivery.
- **Surge reaches the phone that is ringing.** `OFFERING` offers are repriced
  too, one row at a time so each rider's own rate applies. The countdown is
  deliberately *not* restarted.

Two rules that came out of it and are easy to break again:

- **`JobOffer.fee_ghs` is per-rider, not a copy of `job.rider_net_ghs`.** A
  pharmacy's own rider and a pool rider in the same chain for the same bag take
  home different amounts, so `dispatch_service.net_for_rider(job, rider)` is
  what fills that column — on the chain, on the board, and on a surge reprice.
  A bulk `UPDATE` there pays every pharmacy rider at the platform rate, which
  is the bug the surge path already had in another form.
- **The figure on the card is the figure paid.** The reprice at accept confirms
  it rather than changing it. A net that moves after the tap is how a rider
  stops believing the card, even when it moves in their favour.
