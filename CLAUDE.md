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

Its status is **awaiting backend**: every endpoint in it is specified, not
implemented. Wiring a screen to an endpoint that does not exist yet is expected;
pretending the screen is finished is not.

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

- **Never compute a fee.** `FareBreakdown` is served pre-computed. The rider,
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
problems, `npm test` 42 passing, and `npx expo export --platform ios` bundles
(all routes resolve). The local Django on `:6543` does serve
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
- the auth screens rebuilt to boards 07 and 08 — the blue plate, the Ghana
  flag and fixed `+233` prefix, the sign-in / apply tabs, the six-slot code
  card with the board's own keypad, and a **phone-or-email channel switch**

Not built yet, and listed here rather than stubbed as finished:

1. **The map.** Board 09 and 12 draw a live map with a route line and a
   draggable sheet. Home and the ride screen currently render the sheet content
   only. Needs `react-native-maps` + `expo-location`, and background location
   while on a ride.
2. **Swipe-to-accept / swipe-to-go-online.** The boards use a swipe, not a tap.
   Needs haptics on top of what is now wired: `GestureHandlerRootView` wraps
   the app in `src/app/_layout.tsx` (a `GestureDetector` under an unwrapped
   tree silently never fires on Android), and `src/components/SwipePager.tsx`
   is the deck gesture the splash and onboarding already use.
3. **Push notifications.** An offer the rider does not hear about is not an
   offer. Needs `expo-notifications` registration and the backend's token
   endpoint.
4. **Live chat (board 13).** Renders quick-replies and can compose; Firestore
   realtime, typing and read receipts are not wired.
5. **Dark theme pass.** Tokens exist for all of D1–D13; the screens read them
   through `useTheme`, but no screen has been checked against its dark board.
6. **Known parity gaps, found by rendering the boards.** These are real
   differences between what is built and what the design says — not opinions:
   - **Tab labels.** Board 15's bar reads *Home · Jobs · Earnings · Score*.
     This app has *Home · Earnings · Score · Profile · Help*. Board 09's loop
     carries five tabs, so the count is right and the set is not: **"Jobs" is a
     screen that does not exist here** (offer and delivery history), and Help
     probably belongs inside Profile rather than on the bar.
   - **Earnings screen (board 15).** The board leads with an *Unsettled
     balance* card and a **"Cash out"** button, then a period chart, then a
     "Where it came from" donut splitting *delivery fees · tips · express
     bonuses*, then the latest rows. This app leads with range tabs and stat
     tiles. The board's wording ("Unsettled balance", "Cash out", "Ledger ·
     every row is server-computed") should win over the wording here.
   - **Express bonuses** are a distinct earnings category in the design and are
     not modelled anywhere in this app yet.
   - **Home sheet (board 09).** Below the swipe control sits a four-item quick
     actions grid that this app does not render, and the top bar carries a
     status pill plus a help button.
7. **Screen and flow tests.** `src/lib/riderShape.ts` is covered; no screen is.
   The web frontend's standing rule is that a feature is not done until its
   buttons are exercised in a real browser, and the equivalent here is Maestro
   on a simulator. Nothing in `src/app/` has been tapped by a test.
8. **`npm run design:render`** needs Chromium: `npx playwright install chromium`.
   `design:extract` needs nothing and works out of the box.
