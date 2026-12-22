# AYP RIDE — competitive teardown, gap review and feature brief

**Audience:** backend and design, across all four surfaces.
**Status:** decision document. Companion to
[`rider-app-and-delivery-management.md`](./rider-app-and-delivery-management.md),
which remains the contract. Nothing here is contract until §8 lands there.

Thirteen screenshots of **VaMijo** and **Bolt** (both operating in Accra) were
supplied as pricing and UX reference. This document decodes what they encode,
reviews what is missing on each of our four surfaces, and sets out what to
build. Every "not built" below was checked against the code at the paths given;
re-check before quoting, because three of the other repos move independently.

**Correction to the premise this was first drafted on.** The rider backend
*has* shipped — `delivery/rider_views.py`, migrations through `delivery/0014`,
27 endpoints implemented and tested, and `ayp-ride` already rewired to them
(contract §11.2). Both copies of the contract carried a stale
"Status: awaiting backend" header, and the two copies had drifted from each
other; both are now reconciled and amended.

That raises the price of everything below rather than lowering it. The fare
quote is **frozen on the job at pricing time** (`DeliveryJob.fare_base_ghs` and
siblings, migration `delivery/0010`), so each new pipeline stage needs its own
frozen column. These are migrations now, not blank-page decisions — which is an
argument for doing them sooner, not for leaving them.

## Decisions already taken

These are settled. They are recorded here so they are not relitigated.

| Question | Decision |
|---|---|
| Cash at the customer's door? | **No — prepaid only.** The customer always pays the platform before dispatch, per contract §8. No rider float, no cash ceiling, no deposit reconciliation. |
| How far does the fare model go? | **The full pipeline** of §1.1 — time component, multipliers, in-trip additives, rounding — with every multiplier rendered as money. |
| Dispatch? | **Branch-first, then open board.** The branch exclusivity window survives; after it, the job goes to a board any eligible rider can claim. |

---

## 1. What the screenshots encode

### 1.1 VaMijo's fare model, reverse-engineered

Three fare-breakdown screens were supplied. The arithmetic reconciles exactly to
the cedi on all three, so the model is recoverable rather than merely
suggestive. A backend engineer can implement directly against this section.

**Screen A — GH₵124.00 · 14.65 km · 44 min**

| Line as shown to the rider | Amount | Check |
|---|---|---|
| Base fare | 22.00 | — |
| Distance (14.65 km × GH₵1.60) | 23.44 | ✓ |
| Time (44 min × GH₵0.60) | 26.40 | ✓ |
| Time of day (×1.15) | **10.78** | 71.84 × 0.15 ✓ |
| Busy area (×1.30) | **24.78** | 82.62 × 0.30 ✓ |
| Extra traffic (16 min × GH₵1.00 after 3 free min) | 16.00 | ✓ |
| Rounding | 0.60 | 123.40 → 124.00 ✓ |
| **Fare** | **124.00** | ✓ |

**Screen B — GH₵188.00 · 26.11 km · 82 min**

Base 30.00 · distance 26.11 × 1.60 = 41.78 · time 82 × 0.85 = 69.70 · morning
peak ×1.10 = **14.15** (141.48 × 0.10 ✓) · extra traffic 26 min × 1.00 = 26.00 ·
**waiting 7 min × 0.80 after 5 free min = 5.60** · rounding 0.77 → **188.00** ✓

Six findings matter more than the numbers.

1. **Multipliers are rendered as money, not as multipliers.** "Time of day
   (×1.15): GH₵10.78" tells the rider the rule *and* what it was worth to them
   on this trip. "×1.15 applied" is unauditable; this is auditable. It is the
   single most copyable idea in the set, and it is already the spirit of our
   `FareBreakdown.lines` in `src/lib/riderOffersApi.ts` — we simply have
   nothing that generates multiplier lines.
2. **Multipliers compound on a running subtotal, in a fixed order.**
   `(base + distance + time) × time_of_day × busy_area`, then **additive**
   in-trip charges, then rounding. **The order is part of the contract.** Two
   surfaces applying the same two multipliers in a different order produce
   different fares and the rider is the one who notices.
3. **Free-minute thresholds live inside the label** — "after 3 free min",
   "after 5 free min". The rule travels with the line, so there is nothing to
   look up and nothing to dispute.
4. **Rounding is an explicit line**, not a silent `.toFixed()`.
5. **Base fare is not constant** — 22.00 on one trip, 30.00 on another. It is
   scoped by vehicle class, city or campaign. Our rate card has exactly one.
6. **Priced on the trip driven, quoted on time.** "Priced on the trip driven
   (14.65 km) and the quoted 44 min" — distance actual, duration quoted. That
   hybrid protects the rider from traffic and the customer from a detour. It is
   a deliberate choice, and we have not made it.

### 1.2 The three-way settlement, and the one thing we keep

> Ride fare **GH₵188** · VaMijo pays you **GH₵15** · Rider pays **GH₵173**
> *"Bronya: Collect GHS 173.00 from the rider · VaMijo pays you GHS 15.00"*,
> under a **"Payment pending"** card in amber.

This is cash-collection with reverse commission: the driver collects at the door
and the platform tops them up rather than taking a cut. ("Rider" is VaMijo's
word for the passenger; "Bronya" is a Christmas campaign.)

**We do not do this, and will not — prepaid only.** Recording that here closes
the question rather than leaving it latent.

**The presentation survives, and it maps onto a path we already have.** Our
branch path *is* a three-way settlement — platform → pharmacy → rider, contract
§8.2–8.3 — and today the rider meets it as a text label
(`payment_state_label`, `src/lib/riderEarningsApi.ts`). VaMijo gives the same
shape a **hero card**: amber gradient, circular icon badge, counterparty in a
chip, amount right-aligned at display size. `paid_to_pharmacy` is the one state
a rider must never misread as money in hand, and a label is not enough weight
for it. Adopt the card; discard the model.

### 1.3 The offer card — the decision is three numbers

Both the light and dark offer cards reduce a job to a hierarchy of three:

1. **FARE** — largest type on the card, in a tinted tile, with the surge reason
   as a chip *inside* that tile ("↗ Busy area x1.15").
2. **PICKUP** — minutes **and** km to pickup, in a green tile of equal weight
   beside the fare. This is the cost side of the decision, and it is not
   subordinated.
3. **The route** — pickup address, dropoff address, `8.6 km · 26 mins trip`.

Then a map preview with the real route polyline, an **"Auto reject in 14s"**
countdown over a depleting bar, and full-width Reject / Accept.

Board 11 gives us the fare breakdown but not the two-tile decision block, and
**`RiderOffer` cannot express one**: we serve `pickup.distance_km` and
`dropoff.distance_km`, and no pickup ETA and no trip duration (verified — zero
matches for `pickup_eta`, `trip_duration`, `surge_reason` in
`src/lib/riderOffersApi.ts`). A rider cannot judge a job on distance alone;
3 km across Nsawam Road at 5 p.m. is not 3 km.

### 1.4 The live queue — a marketplace, not a cascade

> **Live queue · 7 requests** — "Choose any request to accept" — then a
> scrollable list, each card carrying age ("4 mins ago"), fare, pickup min/km,
> pickup and destination, trip length, Details / Accept. The tab bar shows a
> **badge of 7**.

This is the most consequential structural difference between them and us.
VaMijo runs an **open queue**: every eligible rider sees every live job. Our
contract §10 runs a **sequential cascade**: one rider at a time, each held for
`offer_timeout_seconds`.

A cascade is right when rider supply is dense. It is actively harmful when
supply is thin, because a job sits being offered to riders who are not looking
at their phone while a rider two streets away never learns it exists. At our
launch density the cascade will under-fill.

**Adopted: branch-first, then open board.** The branch exclusivity window
(`own_first_handover_seconds`) is a commitment to pharmacies and survives
untouched. After it, the job is published to a board that any eligible rider can
claim — nearest-first in *ranking*, but not nearest-only in *visibility*. This
also fills the **"Jobs" tab** that `CLAUDE.md`'s parity notes already flag as
missing from our tab set.

### 1.5 Bolt's home — the map is the product

Both home screenshots share one anatomy: a full-bleed hexagonal demand heat map;
a top rail of hamburger · **"GH₵18.56 Today"** pill · **shield**; the rider's own
vehicle as the marker; floating layers button carrying a **red surge badge**, a
large green **Go online**, and filters; a peeking sheet whose first row is
**"Document expires in 13 days — Upload the document to continue driving"**;
and a **three-item tab bar** (Home · Earn more · Help).

Three things to take outright:

1. **Today's earnings are always on screen.** It is why the rider opened the app.
2. **Safety is permanent and top-level** — not filed under Help.
3. **Document expiry states its consequence** — "to continue driving", not just
   a date.

And the one to sit with: **the rider can see demand, and ours cannot.** The
admin already has the heat map (`DeliveryHeatCanvas`, `HeatmapPayload`,
`AdminDeliveryHeatmap.tsx`). The platform knows where the work is and does not
tell the person whose income depends on knowing.

Note Bolt's three tabs against our five (HOME · EARNINGS · SCORE · PROFILE ·
HELP, `src/app/(rider)/_layout.tsx:47-54`). Our own board calls for
*Home · Jobs · Earnings · Score*. Both agree on one thing: **Help does not
belong on the bar.**

### 1.6 Bolt's navigation, and what a rider's hands can reach

A turn-by-turn banner in black ("Keep right · 1.1 km") over Mapbox, with a
column of circular buttons in each thumb arc: **stop · shield · chat · mute ·
hazard report · Google Maps handoff · re-route**. The sheet reads
`6 min · 1.2 km · 7:57 PM` and the destination.

Two details worth more than they look. **Bolt ships its own navigation and still
offers a Google Maps handoff** — the honest position, and ours too: handoff
first, our own turn-by-turn later, never a dead end. And **mute** and **hazard
report** exist because this interface is used by someone in a helmet, in the
rain, on a bike.

### 1.7 VaMijo's in-ride sheet

Ride Amount in a tile, then two caveat bullets — *"The final price may vary"*
and *"Busy-area surge x1.3 included"* — then the route, an outlined Cancel Ride,
and floating Chat and Call.

"The final price may vary" is a one-line expectation contract that prevents a
whole category of dispute. We need an equivalent the moment we price on the trip
driven (§1.1.6), and per our own rules it must be **served copy**, not a string
compiled into the app.

### 1.8 The Daily Trip Bonus — a complete incentive engine

> **1** 5–10 peak trips → **GH₵80** · *"5 more to go"* (highlighted)
> **2** 11–13 peak trips → **GH₵130** · **3** 14+ peak trips → **GH₵200**
>
> **This week · Mon 14 – Sun 20 Dec** — "0 of 28 peak trips this week — 28 more
> peak trips by Sunday and we top up your bonuses for the week to GH₵400."
> Your daily bonuses this week **GH₵0** · Top-up at 28 peak trips **GH₵400**
>
> **Today's trips** 0 of 0 **counted** · **Recent days** (empty state)

Decoded: a **daily tiered ladder** on *peak* trips; a **weekly threshold top-up**
that guarantees a floor; a **"counted" vs "completed"** distinction, because not
every trip qualifies; and a **recent-days ledger** so a rider who believes they
missed a bonus can audit it themselves.

We have **no incentive mechanic at all**. The contract names "express bonuses" as
an earnings category (§7.2) and nothing anywhere creates one. There is no peak
window, no ladder, no streak, no quest, and nothing in the admin to configure
one. Against Bolt, Yango, Uber and VaMijo — all of whom run these — that is a
competitive hole, not a feature gap.

### 1.9 Craft notes

- **Status as a coloured hero card** rather than a pill in a row (§1.2).
- **Paired decision tiles** where colour carries meaning: money vs. cost-to-earn.
- **Countdown as a depleting bar**, the number coloured to match. The bar is
  legible at arm's length from a bike; the number is not.
- **Addresses as a vertical route rail** — green ring, connector, pink pin.
- **Dark is the rider's default**, not a setting. Every VaMijo rider screenshot
  but one is dark; riders work at night with the screen in their eyeline.
- **Fare lines are prose a human wrote**, not table cells. Which is our "served
  copy is served" rule, and argues for the backend owning `lines[]` whose
  `label` already contains the arithmetic.

---

## 2. Gap review — AYP RIDE

`CLAUDE.md`'s build queue already names the honest in-flight gaps: the map,
swipe-to-accept, push, live chat, the dark pass, tab parity, screen tests.
Those stand and are not repeated. What follows is what the teardown adds.

**One finding frames the rest.** `react-native-maps`, `expo-location`,
`expo-notifications`, `expo-task-manager`, `expo-camera` and `expo-haptics` are
all installed in `package.json` and **not imported anywhere in `src/`**
(verified). The native capability is paid for and unwired. Several items below
are therefore cheaper than they look.

| # | Gap | Why it bites |
|---|---|---|
| R1 | **No demand/heat layer for the rider** | The admin has the data. The rider — whose income depends on it — does not. |
| R2 | **No open job board / Jobs tab** | One-at-a-time offers at launch density means unfilled jobs. Also the known tab-set gap. |
| R3 | **The offer payload cannot express the decision** | No `pickup_eta_minutes`, no `trip_duration_minutes`, no surge reason. Distance alone is not a decision (§1.3). |
| R4 | **No safety layer at all** | No SOS, no trip-share, no emergency contact, no in-ride incident. A rider carrying controlled medicines at night in Accra. The most serious omission on this surface. |
| R5 | **No navigation, not even a handoff** | Board 12 renders sheet content only. `react-native-maps` is installed and unused; a Maps deep link is an afternoon. |
| R6 | **The app hides that calling is unmasked** | Corrected after checking the backend contract. The unmasked line is **known and deliberate**: there is no relay service, so the server sends the real number *flagged* — `is_relay_number: false` (contract §11.2, backend contract §7). `src/app/ride/[id]/index.tsx:157` dials `tel:${ride.customer.phone_number}`, and `riderOffersApi.ts:264` **normalizes `is_relay_number` and no screen renders it**. So the honesty the backend went to the trouble of serving stops at the phone: a rider taps Call with nothing telling them the number is real and theirs will be too. Same class as R11 — a served field ignored — not a defect shipped. |
| R7 | **No incentives** | No bonus, no peak window, no streak, no goal (§1.8). |
| R8 | **No multi-drop batching** | Pharmacy deliveries batch unusually well — three bags, one branch, one area. Margin left on the table. |
| R9 | **No network resilience** | 10 s polling, no write queue, no last-good cache. Accra 4G drops mid-ride. **Partly closed:** accept now sends a stable `Idempotency-Key` of `rider-accept:{offerId}` — no clock, no random part, so a double tap and a network retry are one intent. The queue and the cache remain. |
| R10 | **Background location is unwired** | `pingLocation` exists in `riderOffersApi.ts` with **zero callers** (verified). The customer's tracking map freezes the moment the rider switches apps. |
| R11 | ~~The expiry warning composes its own copy~~ — **closed** | It built the sentence from `kind`, `expires_on` and `days_left`, showing a raw ISO date and ignoring the served `label` — a direct violation of "served copy is served". Now renders `label`, keeps `days_left` as a pill (a number is not copy), and states the consequence Bolt states. The `expiring_soon` elements are normalized individually too; they were an unchecked cast. |
| R12 | **No expense/fuel log** | Riders judge a platform on net-of-fuel. Nothing captures or computes it. |
| R13 | **No fare dispute path** | `report-problem.tsx` is generic and post-hoc. A short-pay claim needs the frozen breakdown attached to it. |
| R14 | **No offer alert that survives a pocket** | No sound, no haptic, no silent-mode override, no lock-screen offer — with `expo-haptics` already installed. An offer not heard is not an offer. |
| R15 | **`paid_to_pharmacy` is under-presented** | The one state a rider must not misread as money in hand is a text label (§1.2). |
| R16 | **No rating detail or appeal** | Board 16 shows a score; nothing explains or contests it. |
| R17 | **No referral** | Rider-gets-rider is the cheapest supply channel in this market. |

## 3. Gap review — Admin (`ayp-frontend/askyourpharm-frontend`)

The admin delivery rail is the most advanced of the four: pricing board with
server-supplied limits, worked examples, heat map, offer cascade, payout batches
and exports are built. The gaps are in what the rate card and the dispatcher
**cannot express**.

| # | Gap | Evidence |
|---|---|---|
| A1 | **No time component** | `DeliveryPricingPlatform` (`src/lib/adminDeliveryApi.ts:1241`) carries base, per-km, express, minimum, surge step, platform fee percent — **and no per-minute**, although contract §7 specifies `per_minute_ghs`. The admin never caught up with the contract. |
| A2 | **No time-of-day / peak multipliers** | VaMijo's ×1.15 and ×1.10 have no home in our model. |
| A3 | **No zone or busy-area surge** | Surge is a flat `surge_step_ghs` pressed per job (`addOfferSurge`). There is no geographic, automatic, heat-driven surge — with the heat map two menu items away. |
| A4 | **No waiting or in-trip delay charge** | No free-minute thresholds anywhere. A rider waiting 20 minutes at a counter is paid nothing for it. |
| A5 | **No rounding rule** | Cash in Ghana is whole cedis. |
| A6 | **One `platform_fee_percent` where the contract requires two** | Contract §7 mandates `platform_fee_percent_pool` **and** `_branch`, with a stated reason — the platform does more work on a pool job. `adminDeliveryApi.ts:1246` has one field. **This is a live divergence between spec and implementation and should be raised as a bug independently of this document.** |
| A7 | **No per-vehicle-class rate card** | A bicycle, a motorbike and a car cost different amounts to run, and our vehicle matrix distinguishes them everywhere else. |
| A8 | **No per-city / per-zone rate card** | Accra is not Kumasi. `branches_outside_band` implies bands are policed; no zone object exists. |
| A9 | **No incentive engine** | No peak window, ladder, top-up, quest, budget forecast, or campaign cost preview. |
| A10 | **No rider ledger** | Payout *batches* exist. A single running statement a rider and an admin can both read, line by line, does not. |
| A11 | **No fare audit or dispute adjudication** | Nowhere to answer "the rider says they were short-paid" with the frozen breakdown beside the live rate card. |
| A12 | **No safety console** | Follows from R4: live SOS, trip-share links, incident queue, call the rider. |
| A13 | **No zone / geofence management** | Busy areas, no-go areas, estate and campus rules are all zone objects we do not have. |
| A14 | **Document verification has no queue discipline** | No SLA, no OCR-assisted expiry extraction, no reviewer assignment, no audit of who approved what — on identity documents. |
| A15 | **No supply forecasting** | We cannot tell a rider "Friday 5–8 p.m. in Madina pays" because we never computed it. |

**One admin strength to extend rather than replace.**
`DeliveryPricingExample[]` — the worked table of `km → delivery value →
platform fee → rider net → customer billed → margin`, with `margin_is_loss` —
shows an admin the consequence of a number *before* they save it. Every new
pricing dimension in F1 must land in that table, or it stops telling the truth.

## 4. Gap review — provider web hub (H1–H5)

| # | Gap |
|---|---|
| P1 | **No cost preview at dispatch.** The counter dispatches without seeing what it costs them or the customer. |
| P2 | **No ageing on the payment handoff.** `HubRiderPaymentCards` exists, but `unpaid_by_pharmacy_count/_ghs` is an *admin* number. The pharmacy needs its own "you have held this rider's GH₵ for 6 days" list, or §8.3's attributability only works in hindsight. |
| P3 | **No proof-of-delivery record** — no photo, no signature, no handover-code audit the pharmacy can open. |
| P4 | **No batch dispatch** — one bag at a time (see R8). |
| P5 | **No chain of custody.** `RiderOffer.is_cold_chain` exists and nothing downstream records or enforces anything. A controlled medicine handed to a rider needs a custody record. |
| P6 | **No branch-level rate override UI** — the band is policed (`branches_outside_band`); the screen to set a rate within it is missing. |

## 5. Gap review — provider mobile (`ayp-provider/ayp-provider-mobile`)

| # | Gap |
|---|---|
| M1 | ~~"Mark rider paid" does not exist on mobile~~ — **closed** | Contract §8.2 step 5 was unreachable from the device most counter staff use, so a rider's money sat in the gap between two apps. Now shipped: `useHubRiderPayments` and `markHubRiderPaid` in `delivery-service.ts`, a `delivery-rider-payments-screen.tsx` with the owing / paid / all tabs and the by-rider grouping, a `/delivery-rider-payments` route, and a **Payments** entry on the hub nav. `can_mark_paid` is rendered as served, and the action is worded as a claim the rider can dispute, not a receipt. |
| M2 | **No document capture when adding a rider.** `delivery-add-rider-screen.tsx` runs on the one device with a camera in the user's hand. |
| M3 | **No live ride tracking.** `delivery-rides-screen.tsx` and `delivery-pick-rider-sheet.tsx` exist; watching the bag move does not. |
| M4 | **No delivery cost or revenue view** — as P1. |

---

## 6. The feature brief

Ordered by (value × severity) ÷ cost. Cash-at-the-door is absent by decision,
not by oversight.

### Tier 1 — the model changes that get harder every week

**F1 · The composable rate card** — *admin, backend, all four readers*

**First, the boundary this must not cross.** There are **two** pricing systems
and they are deliberately not merged: `orders/delivery_pricing_service` decides
what the *customer* is billed, `delivery/pricing.quote_delivery` decides what the
*rider* is paid. Nothing reconciles them and no screen may wire to both. F1 is
the **rider payout card** on `DispatchSettings` only.

Replace the flat card with an **ordered, named pipeline**, every stage emitting
one labelled money line:

```
base → distance → time
     → multipliers[]  time_of_day · zone/busy_area · vehicle_class · campaign
     → additives[]    waiting · in-trip delay · express · cold_chain
     → minimum_fare
     → rounding
```

Scoped by **vehicle class × zone × campaign**. **The order is contract, not
implementation.** The server computes once and serves `lines[]`; no surface ever
multiplies anything. `FareBreakdown.lines` is already the right shape — this is
about what generates it and the admin UI that configures it. Every new dimension
must appear in `DeliveryPricingExample`, **and needs its own frozen column on
`DeliveryJob`**, or the freeze is partial and the lines stop adding up. Settles
"distance driven, duration quoted" (§1.1.6) with a served note (§1.7).
*Resolves A1–A8, including the A6 divergence.* Now contract §7.0.

**F2 · Branch-first, then open board** — *rider app, admin, backend*

Keep `own_first_handover_seconds` exclusivity, then publish to a claimable board
ranked nearest-first. Adds the **Jobs tab** (live board + history) and with it
the tab-set fix. Accept stays a race with a clean 409 — already correct in
`src/app/offers/[id].tsx` — but needs the idempotency key of R9 before it is
safe to retry. Needs the new offer fields in §8.
*Resolves R2, R3.*

**F3 · Safety layer** — *rider app, admin, customer app*

A permanent shield on home and in-ride; SOS to an admin console plus a named
emergency contact with live location; **share-my-trip**; in-ride incident
report; mute and hazard buttons sized for a gloved thumb.
*Resolves R4, A12.*

**F4 · Masked calling** — *rider, customer, hub*

Brought forward from Tier 2 because R6 is a live privacy defect, not a gap.
Route rider ↔ customer and rider ↔ branch through masked numbers, log every
call against the job, and remove the raw `tel:` link.
*Resolves R6.*

### Tier 2 — the competitive features

**F5 · Incentives** — *admin engine + rider screen.* Admin-configured peak
windows, daily ladders, weekly threshold top-ups, streaks and zone quests, with
a **budget forecast before activation**. The rider screen follows §1.8: the
ladder with the current rung highlighted and "N more to go", the weekly bar,
"today's trips, M of N counted", and a **recent-days ledger so a disputed bonus
is auditable**. Finally gives contract §7.2's "express bonuses" something that
creates them. *Resolves R7, A9.*

**F6 · Demand map for the rider** — *rider app.* **Cheaper than it looks, and
re-ranked up because of it.** The data is already national and already served:
`GET /api/v1/admin/delivery/heatmap/` covers 16 regions and 82 towns across
three zoom levels with four time slots, `cover_basis` and `coverage_note`
(migration `delivery/0008`). This is a rider-scoped read of an existing payload,
not a new data source. Hex cells, a surge badge on the layers control, and —
the part Bolt does badly — **named, honest guidance** ("Madina, 5–8 p.m.
Fridays"). *Resolves R1, A15.*

**F7 · Navigation, in two steps** — *rider app.* Step one: a Google Maps / Waze
deep-link handoff from the ride screen. Step two: in-app turn-by-turn with the
button anatomy of §1.6, keeping the handoff button permanently. **Background
location ships with step two**, or the customer's map freezes the moment the
rider leaves the app. *Resolves R5, R10.*

**F8 · Multi-drop batching** — *all four.* Several bags from one branch to one
area as one run: one fare with a per-drop breakdown, and a drop sequence the
rider can re-order. *Resolves R8, P4.*

### Tier 3 — trust and retention

**F9 · One rider ledger** — one running statement (fare, tip, bonus, platform
fee, payout) that the rider, the hub and the admin read from the same rows.
*Resolves R15, A10; makes F10 possible.*

**F10 · Fare dispute** — "this looks wrong" on an earnings row, carrying the
frozen breakdown into an admin queue with a served verdict. *Resolves R13, A11.*

**F11 · Document lifecycle** — fix the composed copy of R11 first (an hour),
then camera capture with edge detection, OCR-assisted expiry extraction, and a
reviewer queue with an SLA. *Resolves R11, A14, M2.*

**F12 · Chain of custody** — handover photo, controlled-drug acknowledgement,
cold-chain timestamps, visible to the pharmacy. *Resolves P3, P5.*

**F13 · Expenses and net earnings** — fuel and maintenance log, net-of-costs on
the earnings screen. *Resolves R12.*

**F14 · Zones** — **partly built.** `DeliveryZone` already exists and is seeded
(16 regions, 82 towns, `delivery/0008`). What it lacks is a pricing multiplier,
a peak-window attachment and a no-go flag: columns on a seeded table with a
screen already on it, not a new object. This is also what retires the manual
`surge_step_ghs` press. *Resolves A13.* Now contract §15.

**F15 · Provider-mobile parity** — **M1 alone, first**: ship "Mark rider paid"
before anything else on that surface. Then M3, M4.

### Tier 4 — opportunistic

Rider referral (R17) · rating detail and appeal (R16) · scheduled and recurring
deliveries for repeat prescriptions · rider tiers on acceptance, completion and
rating, unlocking priority on the open board · pharmacy-funded express
surcharge · hub cost preview (P1) and handoff ageing (P2) · branch rate override
within band (P6).

---

## 7. Design language to adopt

Every value must be **extracted from a board and added to
`src/theme/tokens.ts`** before use — never inlined, never taken from a
screenshot. The competitor screenshots are research;
`designs/claude/64ecd72c-.../project/` is the design source.

1. **Dark-first for the rider.** Make D1–D13 the primary pass and light the
   alternate. The tokens exist; no screen has yet been checked against its dark
   board.
2. **The paired decision tile.** Fare (brand tint) beside pickup cost (success
   tint), equal weight, surge reason chipped inside the fare tile. The new
   primitive for every offer and job-board card, on every surface.
3. **The route rail.** Green ring → connector → pink pin, trip length beneath.
   One component shared by the rider app, the hub and the admin dispatch board.
4. **The status hero card.** Gradient, circular icon badge, counterparty chip,
   right-aligned display amount — for `payment_state` (especially
   `paid_to_pharmacy`), eligibility blocks and dispute outcomes.
5. **Multiplier lines as money.** Render `lines[]` verbatim, rule text and free
   minutes included. Never "×1.3".
6. **Countdown as a depleting bar**, number coloured to match.
7. **Helmet-and-rain ergonomics.** 56 pt minimum circular actions in the thumb
   arc, high contrast, swipe-to-confirm for anything irreversible (already the
   board's intent, already half-built in `src/components/SwipePager.tsx`), and
   an audible plus haptic offer alert that survives silent mode.
8. **`brand.pool` magenta stays semantic** — pool against branch, everywhere
   both appear, nowhere else. It becomes *more* load-bearing under F2, where the
   board mixes both in one list.
9. **Honest empty states.** "Your bonus days will show here" is the right
   register: the screen's own empty state, never an invented figure. Same rule
   that keeps board 07's mock statistics out of the app.
10. **Served copy, served.** Every rule, verdict, note and label — in the fare,
    the eligibility block, the bonus ladder — arrives as a string. The app
    renders it; it never composes it. R11 is what happens when it does.

---

## 8. Contract amendments this implies

The contract is the shared specification across four surfaces, so none of the
above is real until it lands there. Amending it is a separate change; this is
the list.

- **§7 Pricing** — replace the flat field list with F1's ordered pipeline;
  state the multiplier order as contract; add `per_minute_ghs` to the admin to
  match what §7 already specifies; split `platform_fee_percent` into `_pool` and
  `_branch` on the admin side (A6); add vehicle-class, zone and campaign
  scoping; add the rounding rule; settle "distance driven, duration quoted".
- **§8 Payment** — record the settled decision: **prepaid only, no cash at the
  door, no rider float.**
- **§10 Offer routing** — add the open-board leg after the branch-first leg;
  define board ranking, claim semantics, and the 409 race (unchanged).
- **New §13 Incentives** — peak windows, ladders, top-ups, counted trips, ledger.
- **New §14 Safety** — SOS, share-trip, incident, admin console, masked calling.
- **New §15 Zones** — the geofence object F1, F5 and F6 depend on.
- **§4 Documents** — require the served `label` on `expiring_soon` entries to be
  rendered as served, and specify the OCR path.
- **§12 Open questions** — strike the cash ambiguity, now answered. Add: is the
  per-minute component charged on quoted or actual duration, and is the platform
  fee applied before or after the multipliers?

**New `RiderOffer` fields** required by §1.3 and F2: `pickup_eta_minutes`,
`trip_duration_minutes`, `surge_reason`, `surge_multiplier_label`, `posted_at`
(for the board's "4 mins ago"), `claim_mode` (`offered` | `open_board`), and
`drops[]` for F8.

---

## 9. Where to start

### Done in this pass

1. **R6 — the relay caption now renders the served flag.** This was worse than
   first described. The ride screen did not merely ignore `is_relay_number`; it
   printed *"THIS IS A RELAY NUMBER — THE CUSTOMER NEVER SEES YOUR LINE, AND
   YOU NEVER SEE THEIRS"* unconditionally, while the server sends
   `is_relay_number: false` because there is no relay. The app was asserting the
   opposite of what it had been told, at the one moment a rider checks whether
   the platform can be trusted with their number — the exact lie the backend
   contract warns against. It now renders the flag, in `warn` tone when false.
   When a relay exists the payload will say so and the line becomes true with no
   release. The call button stays: an unmasked call the rider knows about beats
   no way to reach a customer waiting on medicine.
2. **R11 — the home expiry card renders the served `label`**, with the
   consequence spelled out.
3. **R9 — accept carries a stable idempotency key.**
4. **F7 step one — Google Maps handoff** on both legs of the ride screen,
   coordinates preferred over the address string, no new dependency.
5. **M1 — "Mark rider paid" on provider mobile**, with a Payments entry on the
   hub nav.

Plus one not on the list, found while doing it: **the shape layer had an
unchecked cast in four places.** `asList<FareLine>`, `asList<RideStep>`,
`asList<RideEvent>` and the `expiring_soon` cast guaranteed an array and
nothing about what was in it — so a `null` element reached a `.map()` that
reads `.label` off it and threw during render. That is precisely the failure
this module exists to prevent, one layer in. `asObjectList(value, normalize)`
now normalizes elements, and `__tests__/riderHardening.test.ts` covers it.
51 tests pass, lint is clean, and the iOS bundle still exports.

### Done in the second pass — the screens

The design primitives of §7.2–§7.6 are built, in `src/components/decision.tsx`
rather than `kit.tsx` (the kit is the generic layer; these are delivery
semantics): `DecisionTiles`, `RouteRail`, `Countdown`, `StatusHero`,
`StageRail`, `ReasonPicker`. Every value came out of `design:extract`.

On top of them:

6. **§7.7 swipe-to-confirm**, on going online and on accepting
   (`SwipeAction.tsx`), with haptics. Three drafts were rejected by the React
   Compiler before one passed; the file's header records which rules and why,
   because the next person to reach for Reanimated here will hit the same wall.
7. **R2 — the Jobs tab exists**, and the tab set is board 09's own loop:
   HOME · JOBS · EARNINGS · HELP · ME.
8. **The earnings screen is board 15's** — "Unsettled balance", "Cash out",
   "Ledger · every row is server-computed", period chart, "Where it came from".
9. **R1 groundwork / the map.** `RiderMap` is mounted on home and the ride
   screen, gated by `mapsUsable()` on Android, and `pingLocation` — which had
   **zero callers** — is now called. It draws no route polyline on purpose.
10. **Board 10's decline step.** Declining asked nothing; it now asks why, with
    the board's five reasons, and sends the label. `declineOffer` already took
    a reason and nobody was passing one.
11. **Board 19's appearance control** (Light · Dark · Auto), which is what the
    dark set has been waiting for, plus the inks that made dark unreadable
    moved onto the theme (`reasonInk`, `brand.onBrand`).
12. **Board 14 uses the real code pad**, now shared with board 08
    (`CodePad.tsx`) instead of a bare `TextInput`.
13. **Board 21's urgent state** — 112 and ops above the form the moment a rider
    picks "accident" or "not safe".
14. **Board 17's submitted state**, carrying the reference ops asks for.

And one defect found while doing it, of the same family as R6: **the chat
screen's Send button cleared the draft and sent nothing.** There is no chat
endpoint in the backend contract at all. To a rider at a gate that is
indistinguishable from a message being delivered, and they then wait for a
reply to a message that was never sent. The screen now hands off to the phone's
own SMS composer, which works today, and says on the screen that in-app chat is
not live.

57 tests pass, lint is clean, typecheck is clean, and the iOS bundle exports.

### Next

The dark pass proper: each screen beside its D-board. The control and the
tokens are in place, so what remains is the comparison, which needs
`npx playwright install chromium` for `design:render`.

Then push notifications (R14) and background location (R10) — both blocked on
the contract rather than on this app: there is no device-token endpoint
specified.

And one to raise as a bug rather than build here: **A6**, the single
`platform_fee_percent`. It is single at the **model** level —
`DispatchSettings.platform_fee_percent` — not merely in the frontend type, so
the split the contract requires is a migration and a serializer change, and
until it lands every delivery is charged the pool rate. Now recorded in contract
§7 as an open divergence.

### The drift this pass found

**The two copies of the contract had diverged badly.** `ayp-ride/docs/` was far
behind `ayp-frontend/askyourpharm-frontend/docs/`: missing §11.1–§11.4 entirely
— every hard-won field-name mismatch — and still carrying a build table that
said "not built" against seven things that were done. Worse, both copies opened
with **"Status: awaiting backend"** when the backend had shipped. This
document's first draft was written against that header and was wrong about the
premise as a result.

Both copies are now identical and amended, `rider-app-backend-contract.md` is
mirrored into `ayp-ride/docs/` where the app that implements it can see it, and
`CLAUDE.md` says plainly that these files are mirrored and must be amended in
every copy in one change. That is the cheapest guard available against the same
drift happening again, and it is worth more than any single feature below.

The new theme primitives of §7.2–§7.4 — the paired decision tile, the route
rail, the depleting countdown, the status hero card — should land in
`src/components/kit.tsx` with values extracted from the boards, since F2, F5,
F9 and the hub all consume them.
