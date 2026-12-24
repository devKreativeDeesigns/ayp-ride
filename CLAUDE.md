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
field; served read-only with a note — and it must stay that way, because the
pool decides which `platform_fee_percent_*` the delivery is charged at), and
**there is no call relay** — the customer's real number is served, flagged
`is_relay_number: false`.

**What the rider *does* now set is availability, not membership.** The two
source switches — platform pool and their own counter — are built
(`delivery/0018`, `GET/PATCH me/sources/`, contract §2) and live on the home
sheet. They were read-only lamps reporting `Rider.pool`, which conflated two
questions: "I am on the Osu roster" is support's answer, "I want Osu's bags this
afternoon" is the rider's, and until those fields existed a rider could only
make the first by ringing the office. `rank_candidates` and `claimable_for`
honour them as hard filters on the chain and on the board alike. **Both off is
refused by the backend**, with its own sentence: a rider with no source is
online, eligible, paid up and will never ring, which from the saddle is
indistinguishable from a broken phone. The app renders that refusal rather than
disabling the last live switch — a dead switch with no explanation is worse.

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
- **A dialogue in a rider flow is an app sheet, not `Alert.alert`.**
  `src/components/ActionSheet.tsx` is the one bottom sheet — backdrop, grab
  handle, `SheetTitle`, `SheetOption`, `SheetBadge`, `SheetPrimary`,
  `SheetDismiss` — and `useDocumentCapture()` in `DocumentCapture.tsx` returns
  `{ capture, notify, sheet }` built from it. A system alert carries none of
  the theme and cannot show the served label as its own heading, which is what
  the "type the number first" prompt needs. The sheet's badge tone `"info"` is
  **brand blue**, not a signal token: the signal palette has no info pair.

- **Every screen but the map wears `src/components/AppBar.tsx`.** The gradient
  is drawn in that one place, and **`AppBarScreen` takes bar content as
  `barContent`, never as `children`** — `children` is the scrolling body. The
  trap this closes: `AppBarProps.children` is documented as "anything else
  inside the bar", so passing a `BarCard` or a segmented control as children
  typechecks perfectly and renders it in the scroller on `canvas` instead.
  Glass over white is white — the vehicle-class card and two of the three Jobs
  lanes were drawn at **1.06:1**, invisible, and nothing failed. The prop is
  now `Omit<AppBarProps, "children">` so the ambiguous spelling will not
  compile.
- **The bar's gradient deliberately does not finish on screen.** `x2="0.72"
  y2="1.8"` is board 10's own three stops with the end point pushed past the
  bar, because the ramp's third stop `#0087F8` carries white at 3.61:1 and
  every 9px tile label failed on it. The brightest point drawn is 67% along:
  white 5.93:1, `onBrandMuted` 4.75:1. Shortening `y2` puts the cyan edge back
  and the small type under the floor with it.
- **`brand.glass` is dark, not white.** The ink on it is white, and a white
  veil lightens what is under it: a white-glass tile took white type from
  3.61:1 down to 2.96:1, so the tile was making its own label harder to read
  than the bare bar. `glassLine` stays white — a pale hairline on a dark fill
  is the contrasting edge.
- **A 10px caps label takes the `*Deep` ink, not the primary.** On their own
  tints `ok` is 3.98:1, `warn` 3.76:1, `info` 3.23:1 and `faint` 2.77:1 — four
  of `Pill`'s six tones were failing, on the component every status chip in
  the app is built from. `okDeep`, `warnDeep` and `brand.blueInk` are the
  partners; `MetaLabel` defaults to `muted`, and `faint` is for a label that
  is genuinely disabled. `bad` and `pool` always passed and are unchanged.
- **A request that rings out is said out loud**
  (`src/components/MissedOfferNotice.tsx`, mounted once in
  `(rider)/_layout.tsx`). The card used to vanish and the tone stop with
  nothing said, which from the saddle is indistinguishable from the app
  dropping the job. The sheet fires on **one** case only: an offer that left
  the list *after its own `expires_at`*. Offers also vanish when a rider goes
  off shift (the backend marks every `OFFERING` row `SKIPPED`), when support
  withdraws a job and when a session ends — the app is not told which, so
  those pass in silence rather than guessing. That rule is also what makes it
  safe against the go-off-shift race, where the list empties a poll or two
  before React hears about it. Accepting and declining call
  `markOfferAnswered`, and the offer detail claims its own offer on mount,
  because an accept at second 44 both leaves the list and passes its deadline.
- **A missed offer is not free, and the sheet says so.** Board 10's "that does
  not count as a decline" is true — `performance/` serves `offers.expired`
  apart from `offers.declined`. The tempting next clause is not: `acceptance`
  is `accepted / offered`, and `offered` counts every offer sent in 30 days,
  timed-out ones included.
- **There is no three-declines penalty, and the boards are wrong about it.**
  Boards 10 and 11 both print "three in a row only pauses offers for 10
  minutes". Nothing in the backend implements it:
  `dispatch_service.decline_offer` sets `DECLINED` on that one offer, keeps
  the reason and advances the chain — "Skip this rider for this delivery
  only". An invented penalty is worse than an invented statistic, because a
  rider who believes declining costs them ten minutes of silence takes jobs
  they should not. Same rule as board 07's "1,284 riders": keep the shape,
  carry a fact the app can stand behind.
- **Money is compared with `src/lib/money.ts`, never against `"0.00"`.** Nine
  places gated a tip chip or a fee line on one exact spelling of zero; a
  backend serving `"0"` or `"0.0"` would have drawn "TIP GH₵ 0.00" on every
  delivery with no tip. `hasMoney` and `isZeroMoney` are predicates, not
  arithmetic — the served string is still what reaches the screen — and a
  blank is **neither**, because "nobody tipped" and "we were not told" are
  different statements.
- **The offer tone is an alert, not a phone ring.** It was the classic double
  ring — a perfect fifth trilled at 18 Hz — and riders read it as exactly what
  it sounded like: a call coming in, with a green button to find. A delivery
  request is not a call. `scripts/make-ringtone.mjs` now strikes a three-note
  bell motif (A major, rising, played twice, then a breath), each note a sum
  of partials under its own exponential decay so it reads as *struck* rather
  than switched on. Rising says something has arrived; falling would say
  something has finished, which is the wrong end of the job. The script's
  header explains every constant.
- **The ring is one module-scope player, not one per screen**
  (`src/components/useOfferRingtone.ts`). Home, the Jobs tab's Live lane and
  the offer detail can all be mounted at once under the tabs, so a player each
  is three rings in a round, which sounds exactly like a fault. A screen raises
  a *voice* while it holds something ringing; the offer detail raises a *mute*
  while it is open, because the rider is already looking at the countdown and
  home cannot know the screen was pushed over it. It plays **through the silent
  switch** (`playsInSilentMode`) — a rider on a motorcycle has their phone on
  silent as a matter of course — and **mixes** rather than ducks, so radio and
  spoken directions survive. Nothing else in the app gets either treatment: a
  notification chirp that overrode the silent switch would teach riders to
  disable the ring that matters. The asset is **generated and committed**
  (`npm run assets:ringtone` → `assets/audio/offer-ring.wav`); a ringtone off
  the web carries a licence this project cannot audit.

  The foreground gate is **`AppState.currentState !== "background"`**, not
  `=== "active"`, which is what it was first written as and was wrong twice
  over. `"inactive"` is iOS's transitional state — the notification shade
  pulled down, an incoming-call banner, the app switcher — and a ring that cuts
  out whenever a rider glances at a notification reads as a fault in the app.
  And `currentState` is `undefined` until the platform has first reported,
  which includes the cold start a push would cause: refusing to ring because
  nobody has told us yet is the worst available default for an alert.
  `__tests__/offerRingtone.test.ts` caught it, and is where the voice/mute
  *transitions* are settled at all — a live offer lasts
  `offer_timeout_seconds` (45), so on a device every reading of "does it ring
  again on the way back from the offer detail" is a race with the driver
  rather than a measurement. The counting is exported as `ringControl` so
  those decisions can be made about two integers; the device proved the other
  half, that a tone actually leaves the speaker.

  `expo-audio` is listed in `app.json` with **everything off** —
  `recordAudioAndroid`, `microphonePermission`, `enableBackgroundPlayback`,
  `enableBackgroundRecording`. `app.json` is JSON and cannot say why, so: the
  app never records, and `RECORD_AUDIO` with no recorder behind it is a store
  review asking what it is for; and the ring stops in the background on
  purpose, so `UIBackgroundModes: audio` and a
  `FOREGROUND_SERVICE_MEDIA_PLAYBACK` service would claim a capability nothing
  uses. Verified with `npx expo config --type prebuild`: the permission set is
  byte-identical to before the ring landed (`RECORD_AUDIO` is already there,
  from `expo-camera`), and `UIBackgroundModes` is still absent.
- **There is no "follow the platform's radius".** The link that sent
  `max_pickup_km: null` is gone. It made the most consequential number on the
  home sheet ambiguous — a rider reading "6.0 km" could not tell whose answer it
  was, it moved under them whenever dispatch was retuned, and a rider who had
  narrowed to 3 km could undo it with one tap and no confirmation. The
  `platform_km` marker on the track carries the comparison, which is the part a
  rider needs. The endpoint still accepts `null`; this app never sends it.
- **The rider never reads the word "admin".** Every rider-facing string says
  **support** — in this app and in the backend's served copy, which is where
  most of it lives. The admin *surface* keeps its name: `admin_views.py`,
  `/v1/admin/delivery/*`, `RiderAdminAction`, the A1–A13 boards and the
  `blocked_by_admin` reason code are identifiers and routes, not words a rider
  reads, and renaming them would break three other surfaces for nothing.
- **One icon per vehicle class (`src/components/vehicleIcon.ts`), one listener
  for Reduce Motion (`src/components/useReduceMotion.ts`).** Both were
  copy-pasted per file, and the icon copies had already drifted: a motorcycle
  was a `speedometer` on `vehicle/edit` and a `bicycle-outline` on the other
  two, under comments promising they matched. Anything that moves asks the
  hook, and a reduced animation **snaps to its finished state, never its
  starting one** — the map's radar held every ring at opacity 0 while offline
  because only the accessibility branch set it to 1.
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
problems, `npm test` 139 passing, and `npx expo export --platform ios` bundles
(all routes resolve, and the ringtone WAV lands in `assets/`). On the backend,
`python manage.py test delivery` is 279 passing and `orders pharmacy
notifications` carries 20 failures (15 + 5 errors) that predate
this work and sit entirely outside `delivery/` — checked by running the
neighbours alone and comparing the tallies. The local Django on `:6543` does serve
`/api/v1/rider/auth/*`; production does not yet — it answers 404 there, which
is why `sign-in.tsx` names a 404 as a misconfigured host rather than a bad
number.

**The branch-payment control is drawn.** `can_confirm_received` and
`confirmPharmacyPayment` had been wired in `src/lib` and shown on no screen:
on the branch path the platform pays the pharmacy and the pharmacy pays the
rider in cash, so the pharmacy's own "Mark rider paid" was the only record
there was, and a rider who was never paid had nowhere to say so. The earnings
ledger now asks on any row where `can_confirm_received` is true. Two things to
keep: the route is `payouts/<uuid:pk>/confirm-received/` but the `pk` is a
**`DeliveryJob`**, not a payout — post the earning row's own `id`, which is
what `rider_earning_row` serves, since a payout-request id would 404
indistinguishably from "that delivery is not yours". And `received: false`
raises an incident an admin reads; it does **not** reverse the pharmacy's
record and **is not a refund**, because the platform was not in the room. The
served `note` says so and the screen must never imply otherwise.

**Auth now runs end to end**, walked on an Android emulator against the local
Django: apply → code → application status → (admin approves) → sign in → home,
with the map drawn and the tab bar live. Four things had to be true for that,
and each is a trap worth not re-digging:

- **Riders had no login at all.** Nothing on the platform ever set
  `Rider.user` — not `rider_create_service`, not `approve_rider` — so `verify`
  answered every rider "your rider record has no login yet" and the app could
  not get past its own sign-in screen. `rider_auth_service.ensure_rider_user()`
  makes a dedicated `rider` account on first sign-in or on application; see
  §"four outcomes" in `docs/rider-app-backend-contract.md` for why it is a new
  account and not the customer who shares the number.
- **`/v1/rider/me/` 403s for anyone not approved**, by design — it is the work
  card. A pending rider is signed in on purpose, so `RiderAuthContext`
  falls back to `/v1/rider/auth/status/` on a 403 rather than treating it as a
  dead token. Without that, a pending rider was bounced to the onboarding deck
  on every cold start.
- **The splash is in no route group.** `SessionRouter` moved a signed-in rider
  only when they were `inAuth`, and `segments` is `[]` on `src/app/index.tsx` —
  so a restored session sat on the blue splash for ever.
- **`(auth)/application-status` is a *signed-in* screen in the auth group.**
  It reads `/v1/rider/auth/status/` with the rider's own token and offers
  them Sign out — but `inAuth` was true on it, so the signed-out branch left
  them standing there. Signing out cleared the session, cleared the tokens,
  and moved nobody: the screen went on drawing the cached application with
  its own Sign out button, and a pending rider could press it all afternoon
  and conclude the button was dead. The routing decision is now the exported
  pure function **`nextRoute(phase, status, segments)`** in
  `src/app/_layout.tsx`, covered by `__tests__/sessionRouting.test.ts` —
  three bugs have come out of that one `if`, and none was catchable without
  holding a phone.
- **Signing out clears the query cache.** Queries are keyed by screen, not by
  rider, so without `queryClient.clear()` the next person to sign in on the
  same phone sees the last rider's earnings and checklist. Riders share
  phones.
- **The `rider` role did not exist** in `accounts.UserRole` (migration
  `accounts/0034`). It is not a staff role and grants nothing on the web.

**Document capture now runs end to end too**, walked on the same emulator
against the local Django: apply → `/documents` → camera → upload, with the
files on disk and the rows in `delivery_riderdocument`. Front, back and
one-sided kinds all land, `side` routes the back into `file_back` on the
*same* row, and the reference number rides up with the front. Three traps came
out of it:

- **The multipart file part must be a `Blob`, not `{ uri, name, type }`.**
  That object is what every React Native tutorial shows and what this app
  shipped. On SDK 54+ the runtime's `fetch` rejects it by *throwing*
  `Unsupported FormDataPart implementation` — before a request leaves the
  phone. `request()` catches throws, so the rider saw **"No connection" on
  full bars** and the backend never heard of the photograph. It is now an
  `expo-file-system` `File` (which implements `Blob`) appended with an
  explicit filename, guarded by `__tests__/documentUpload.test.ts`.
- **`uploadRiderDocument` returns a `Result` and never throws**, so ignoring
  its return is a silent failure by construction. `apply.tsx`'s `sendPhotos()`
  did exactly that and marched the rider to `/documents` to be told NOT
  UPLOADED with nothing saying why. It now collects the served messages and
  the caller shows them.
- **The printed number is required *with the front picture*.**
  `RiderDocumentUploadSerializer` refuses the pair without it
  (`reference_number: "Type the card number, as printed."`), so both screens
  ask for it before the camera rather than after — the photograph only lives
  in local state, and walking on would lose it. The back is waived: by then
  the number is on the row. Only **`ghana_card` and `licence`** carry one
  now: `insurance` and `roadworthy` are certificates photographed whole, so
  the number is already in the picture, and the field they used to draw only
  blocked the upload. `DOCUMENT_REFERENCE_LABELS` is the single switch — the
  serializer, the rider rows and the admin catalogue all read it.
- **`vehicle_photo` and `insurance` are named for the class the rider picked
  at sign-up**, off `Rider.vehicle_type`: "Photo with your car" / "Car
  insurance", "Photo with your motorcycle" / "Motorcycle insurance". With no
  class in hand they fall back to "Photo with your vehicle" / "Vehicle
  insurance" — never the model's own choice label, which says "Photo with
  the bike" and is wrong for most of the fleet.

The `request()` catch now logs the throw under `__DEV__`. Without that, a
`fetch` that fails before a response is indistinguishable from flight mode,
which is how the first of those traps stayed hidden for an afternoon.

Beyond auth and documents, no screen has been exercised against a real
backend.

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
- **the ring** (`src/components/useOfferRingtone.ts`), on home and the Jobs
  tab's Live lane, silenced by the offer detail screen. See the convention
  above for the voice/mute counting and the silent-switch decision; the tone
  itself is `scripts/make-ringtone.mjs`, whose header explains every frequency
  in it
- **the two source switches** on the home sheet — platform pool and the
  rider's own counter (`me/sources/`, `delivery/0018`). Replaced the read-only
  ON/OFF lamps, which were honest only while nothing could move them

Not built yet, and listed here rather than stubbed as finished:

1. **Push notifications.** The *alerts* are wired — `src/app/alerts.tsx` reads
   the shared `/v1/notifications/` endpoints, which have always served riders
   (`ensure_rider_user` gives every rider a real user and there is no role
   check), and the bell on home and profile is badged from them. What is still
   missing is the **device token**: `registerPushToken` is written and
   uncalled, so nothing arrives while the app is closed. Two backend notes that
   came out of wiring it: `unread-count/` does **not** exclude archived rows
   while the list does, so an archived-but-unread alert inflates the bell for
   ever and the rider cannot clear it — the alerts screen counts the page it
   holds and writes the honest figure back over the cached count. And riders
   were in neither `PUSH_ROLES` nor `STAFF_ROLES` in
   `notifications/channel_delivery.py`, so every rider push was silently
   dropped; they are in push now and deliberately **not** in SMS, because
   `ensure_rider_user()` leaves `User.phone_number` blank on purpose so a
   rider login cannot collide with the customer who owns that number.

   An offer the rider does not hear about is not an offer. **The in-app half of
   that is now built** — the phone rings while an offer is live and the app is
   in front (`useOfferRingtone`) — so what is missing is specifically the
   *closed-app* case. `expo-notifications` is installed and unimported;
   `devices/register/` is the endpoint, now in the contract. The ring
   deliberately stops when the app leaves the foreground: a loop playing from a
   backgrounded app is a noise with no screen attached to it, and the push is
   the right channel there.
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
   - **Pharmacies in range.** The home sheet has the room reserved for it and
     draws the served `radius.sources[]` instead, which is the thing the radius
     actually interacts with. There is **no nearby-pharmacy endpoint**; rows
     invented here would be the exact failure this file exists to prevent.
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
7. **Screen and flow tests.** `riderShape.ts`, `CodePad.applyKey`,
   `ringControl`'s voice/mute counting, the missed-request tracker and
   `nextRoute` (the session routing in `src/app/_layout.tsx`) are covered; no
   screen's *rendering* is. The web frontend's standing rule is that a feature
   is not done until its buttons are exercised in a real browser, and the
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
