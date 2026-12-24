# AYP RIDE — rider app & delivery management

**Status: built, and amended.** This header used to read "awaiting backend".
It was stale: `delivery/rider_views.py` exists, the 27 rider endpoints are
implemented and tested, and `ayp-ride` has been rewired to them (§11.2). The
endpoint spec as built is
[`rider-app-backend-contract.md`](./rider-app-backend-contract.md), which is
mirrored into `ayp-ride/docs/` — **this file and that one are shared across
repos and must be amended in every copy at once**, or the surfaces drift.

Sections 13–15 and the amendments marked **(amended)** come from
[`competitive-teardown-and-feature-brief.md`](./competitive-teardown-and-feature-brief.md),
a teardown of VaMijo and Bolt in Accra. They are **specified, not built**, and
are marked as such where they appear.

Where this doc and the Claude Design boards disagree, this doc wins — it carries
decisions the boards could not express.

Design source: artifact `64ecd72c-1ab7-4b87-adfe-d5fae7b197f1`, "AYP delivery —
rider, HUB, customer & admin prototype", mirrored at
`designs/claude/64ecd72c-1ab7-4b87-adfe-d5fae7b197f1/project/` (58 boards: 14
admin at 1440×900, 43 phone at 390×844, 1 brand board).

---

## 1. Three surfaces, two repos

| Surface | Lives in | Audience |
|---|---|---|
| Admin delivery (A1–A13) | this repo, `/admin/delivery/*` | platform staff |
| Pharmacy delivery hub (H1–H5) | this repo, `/pharmacy/delivery/*` | pharmacy owner & staff |
| Rider app | **`ayp-ride`** (separate repo) | riders |

`rider` is already a declared role in `src/context/AuthContext.tsx`, but it is
grouped into `CUSTOMER_ROLES` and there are **no `/rider` routes in this repo** —
by design. The rider app is not a portal here. `ayp-ride` owns every rider-facing
screen: signup, document capture, availability, offers, navigation, handover,
earnings and payout requests.

What this repo owes `ayp-ride`: the same field names, the same state machines,
and the same fee arithmetic. What `ayp-ride` owes this repo: nothing — it is a
pure consumer of the same API.

---

## 2. Who may create a rider, and who approves

Three creation paths. They collect **identical fields** (§4, §5); they differ
only in whether the result needs approval.

| Created by | Needs admin approval? | Initial status |
|---|---|---|
| Admin (platform staff) | **No** — trusted at source | `approved` |
| Pharmacy staff | **Yes** | `pending` |
| Rider, self-signup in `ayp-ride` | **Yes** | `pending` |

Inside a pharmacy, four roles may fill the add-rider form: `pharmacy_owner`,
superintendent pharmacist, **pharm tech** and **MCA**.

> **Backend permission change required.** `pharm_tech` and `mca` are chat-only
> roles in this codebase today — gated out of everything but consultations (see
> `docs/` and `PharmacistStaffRoleGating`). Granting them rider-create widens
> those roles. The frontend cannot grant it: without a matching backend
> permission the POST 403s. Their widened scope is **orders and riders only** —
> they must stay barred from consultations, promotions and staff invitations
> (§3).

### 2.1 Auto-approval does not skip the document gate

An admin-created rider is `approved` immediately: they can sign in to `ayp-ride`
and appear on the roster. They are still **blocked from receiving offers** until
the documents their vehicle class requires are on file and unexpired (§4.3). A
bicycle rider requires no documents and so goes live at once; a motorbike or car
rider does not, however they were created.

This separation matters: `status` is about the person, `can_receive_offers` is
about their paperwork. Keep them as two fields. A single conflated flag is why
an admin-added car rider would otherwise take jobs with no insurance.

---

## 3. Pharmacy staff role scope (settled)

| Capability | Owner | Supt. pharmacist | Pharm tech | MCA |
|---|---|---|---|---|
| Orders — non-prescription categories | ✅ | ✅ | ✅ | ✅ |
| Orders — prescription medications | ✅ | ✅ | ❌ | ❌ |
| Consultations | ✅ | ✅ | ❌ | ❌ |
| Promotions | ✅ | ✅ | ❌ | ❌ |
| Invite / add pharmacy staff | ✅ | ✅ | ❌ | ❌ |
| Add a rider | ✅ | ✅ | ✅ | ✅ |
| Own shift — start / end | ✅ | ✅ | ✅ | ✅ |
| Own profile & photo upload | ✅ | ✅ | ✅ | ✅ |
| Staff access key | ✅ | ✅ | ✅ | ✅ |

A rider is **not** pharmacy staff: adding one is not "adding staff", which is why
techs and MCAs may do the former and not the latter.

`GET /v1/auth/me/` must carry `staff_role`, `staff_access_code` and a
`capabilities` object so the frontend gates on served permissions rather than
re-deriving them from the role string.

### 3.1 Shifts — new

```
GET    /v1/pharmacy/staff/shifts/me/      → current open shift or null
POST   /v1/pharmacy/staff/shifts/         → { started_at } begins a shift
PATCH  /v1/pharmacy/staff/shifts/{id}/    → { ended_at } ends it
GET    /v1/pharmacy/staff/shifts/         → own history (paginated)
```

A staff member may only read and write **their own** shifts. An owner or
superintendent may read the branch's.

---

## 4. Documents

### 4.1 Kinds

| Code | Label | Slots | Expires |
|---|---|---|---|
| `ghana_card` | Ghana Card | **two: `front`, `back`** | yes |
| `drivers_licence` | Driver's licence | front, back | yes |
| `roadworthy` | Roadworthy certificate | one | yes |
| `insurance` | Insurance certificate | one | yes |
| `number_plate` | Number plate photo | one | no |
| `profile_photo` | Rider photo | one | no |

Ghana Card front and back are **separate uploads**, not one document with two
pages — each gets its own slot, its own status and its own rejection reason, so
an admin can reject a blurry back without voiding the front.

### 4.2 Real file upload — not currently built

There is **no file upload anywhere in delivery today**: `grep -r 'type="file"\|FormData'`
across the delivery modules returns nothing. Documents are a checkbox per kind
plus an optional `reference_number` — an operator ticking "seen it". That is not
a document on file.

```
POST   /v1/delivery/riders/{riderId}/documents/        multipart/form-data
       fields: kind, slot ("front"|"back"|"single"), file, expires_on, reference_number
       → { id, kind, slot, status: "submitted", file_url, uploaded_at }

GET    /v1/delivery/riders/{riderId}/documents/        → one row per kind+slot
DELETE /v1/delivery/riders/{riderId}/documents/{id}/   → replace a rejected upload
POST   /v1/admin/delivery/riders/{riderId}/documents/{id}/verify/
       body: { verdict: "approved"|"rejected", reason? }
```

Constraints the UI enforces and the backend must too: `image/jpeg`, `image/png`,
`application/pdf`; 10 MB a file. Use `authorizedPostFormData` from
`AuthContext` — not a bare `fetch`, which skips the bearer token and the 401
refresh.

`file_url` must be a short-lived signed URL. These are identity documents; a
permanent public URL on a Ghana Card is a data-protection incident.

### 4.3 Expiry and the offer block

Every expiring document carries `expires_on` (date, required for
`drivers_licence`, `roadworthy`, `insurance`, `ghana_card`).

- **30 days out** — the rider row shows a warning chip; `ayp-ride` nags the rider.
- **On expiry** — `can_receive_offers` goes false for that vehicle class. The
  rider is **not suspended**: their account stays live, their earnings stay
  visible, and re-uploading a valid document restores offers immediately with no
  admin action.

**(amended) The served strings are the ones to render.** Each entry of
`expiring_soon` carries its own `label`, and `reason` is a finished sentence.
A surface that rebuilds either from `kind`, `expires_on` and `days_left` shows
the rider a raw enum and an ISO date, and — worse — wording that can drift from
what the backend acted on. Render `label` and `reason`; compose neither.

Served per rider so the UI never computes it:

```json
"offer_eligibility": {
  "can_receive_offers": false,
  "reason_code": "document_expired",
  "reason": "Insurance expired on 2026-11-30. Upload a current certificate to start receiving offers again.",
  "blocking_documents": ["insurance"],
  "expiring_soon": [{ "kind": "roadworthy", "expires_on": "2027-01-04", "days_left": 23 }]
}
```

---

## 5. Vehicle field matrix

`vehicle_type` ∈ `bicycle` | `motorbike` | `car`. Required fields differ, so the
form is a matrix, not one field set.

| Field | bicycle | motorbike | car |
|---|---|---|---|
| `vehicle_colour` | **required** | required | required |
| `bike_name` (make/model as written on the frame) | **required** | — | — |
| `vehicle_brand` | — | required | required |
| `vehicle_model` | — | required | required |
| `year_of_make` | — | required | required |
| `vehicle_plate` | — | required | required |
| `drivers_licence` | — | required | required |
| `roadworthy` | — | required | required |
| `insurance` | — | required | required |
| `number_plate` photo | — | required | required |

A bicycle rider gives **the name of the bike and its colour** and nothing more —
no plate, no licence, no insurance, no roadworthy. The whole document gate is
skipped for them, which is why they go live on creation.

Today's model has only `vehicle_type` and `vehicle_plate`. Every other row above
is new.

**Frontend status: built.** Both add-rider forms — `src/pages/AdminDeliveryAddRider.tsx`
(A13) and `src/pages/PharmacyDeliveryAddRider.tsx` (H5) — render this matrix and
send it. The matrix itself lives in `src/lib/riderVehicle.ts`, which also holds
the colour suggestions and the "Red Honda CG 125 (2019) · GR 4821-24" sentence
the forms read back and the riders board shows. Both forms:

- render exactly the fields of the picked class, driven by `required_fields`
  from the server when it sends them and by the fallback matrix when it does not;
- block the save until every required field of that class is filled, and reject
  a `year_of_make` that is not four digits between 1960 and next year;
- take the vehicle class's **code from the server** (`motorbike`), not a
  hardcoded `motorcycle`;
- POST `bike_name`, `vehicle_brand`, `vehicle_model`, `year_of_make`,
  `vehicle_colour` alongside `vehicle_type` and `vehicle_plate`, omitting blanks.

So the backend needs to: accept those five keys on `POST /v1/admin/delivery/riders/`
and on the hub's add-rider endpoint; return them on `RiderRow`/`RiderDetail`
together with a joined `vehicle_description`; and serve `required_fields` per
class (and optionally `colours`) on the create-options read. Proven by
`tests/e2e/admin-delivery-rider-vehicle.spec.ts`.

Options come from the server, not a hardcoded list:

```
GET /v1/delivery/vehicle-options/
→ { "vehicle_types": [ { "code": "motorbike", "label": "Motorbike",
      "required_fields": ["vehicle_brand","vehicle_model","year_of_make","vehicle_colour","vehicle_plate"],
      "required_documents": ["ghana_card","drivers_licence","roadworthy","insurance","number_plate"] } ],
    "colours": [...], "brands": { "motorbike": [...], "car": [...] } }
```

Driving the form off `required_fields` / `required_documents` means adding a
vehicle class is a backend change alone.

---

## 6. Dispatch scope — where a rider's work comes from

`dispatch_scope` ∈:

| Code | Meaning |
|---|---|
| `platform` | Platform pool only — any pharmacy's delivery, routed by the dispatcher |
| `branch` | Their own pharmacy's branch only |
| `both` | Either; branch offers take precedence (see `own_first_handover_seconds`) |

The rider sets this in `ayp-ride`; admin and pharmacy can see it; admin can
override it.

**(amended, built — `delivery/0018`) Not as written. `dispatch_scope` is
derived from `Rider.pool` and is read-only to the rider**, because the pool
decides which `platform_fee_percent_*` the delivery is charged at (§7.0a): a
rider who could flip it could move themselves off the branch rate and the
pharmacy would find out from its invoice.

What is the rider's, and is built, is **two switches** —
`Rider.accepts_pool_offers` and `Rider.accepts_branch_offers`, served and set at
`GET/PATCH /v1/rider/me/sources/`. They decide which of the two sources the
rider is taking work from right now, and `rank_candidates` and `claimable_for`
honour them as hard filters on the chain and on the open board alike: a bag
whose source is switched off is **not sent**, not sent and declined.

Membership and availability are different questions with different owners. "I am
on the Osu roster" is support's answer; "I want Osu's bags this afternoon" is the
rider's. §6.1 below asked for the first; the switches give the rider the second,
which is what the need behind it actually was.

Turning **both off is refused** with a served sentence — a rider with no source
is online, eligible, paid up and will never ring, which from the saddle is
indistinguishable from a broken phone. Going offline is the control for
stopping.

### 6.1 Widening the pool needs no pharmacy consent

A pharmacy-owned rider may switch to `both` or `platform` **without the
pharmacy's approval.** The reason is financial, not political: money never moves
between a pharmacy and a rider without the platform in the middle (§8), so a
pharmacy cannot be left out of pocket by a rider who takes a pool job.

The pharmacy is **notified**, not asked. `H3` shows the scope on each rider row
so an owner is never surprised, and `own_first_handover_seconds` guarantees their
own branch gets first refusal before an offer cascades to the pool.

---

## 7. Pricing — what a delivery costs, set by the admin

**(amended) There are two rate cards, deliberately not merged.** This section
used to say "one rate card, applied to both the customer charge and the rider
payout". That is wrong, and wiring a screen as though it were true is how a
pharmacy and a rider end up reading different arithmetic for one delivery:

| System | Fed by | Decides | Edited at |
|---|---|---|---|
| `orders/delivery_pricing_service.quote_delivery` | `pricing.GlobalPricingConfig` | what the **customer** is billed | `/api/v1/admin/pricing/delivery/` |
| `delivery/pricing.quote_delivery` | `BranchDeliverySettings` + `DispatchSettings` | what the **rider** is paid | `/api/v1/admin/delivery/pricing/` |

Nothing reconciles them. **Do not wire one screen to both.** Everything in §7
below is the second one — the rider's payout card, on `DispatchSettings`,
POST restricted to Super Admin.

```
GET   /api/v1/admin/delivery/pricing/
POST  /api/v1/admin/delivery/pricing/      ← Super Admin only
```

| Field | Meaning |
|---|---|
| `base_fare_ghs` | The flag-fall, charged on every delivery |
| `per_km_ghs` | **Base price per km** |
| `per_minute_ghs` | Time component |
| `express_surcharge_ghs` | Express option |
| `minimum_fare_ghs` | Floor |
| `platform_fee_percent_pool` | Platform's cut of a **pool** delivery |
| `platform_fee_percent_branch` | Platform's cut of a **branch** delivery |
| `surge_step_ghs` | What "raise the fee" adds, per press |

Pool and branch carry **separate percentages** — the platform does more work on a
pool delivery (it dispatches it and it carries the rider relationship), so the
two are not forced to be equal. Set them the same to start.

> **Built** (`delivery/0016`). `DispatchSettings` now carries
> `platform_fee_percent_pool` and `platform_fee_percent_branch`; the old
> `platform_fee_percent` **is still served and still writable**, because
> `DeliveryPricingPlatform` in the web frontend's `src/lib/adminDeliveryApi.ts`
> reads that name in four places. It mirrors the pool rate (`save()` holds the
> two together), and writing it sets both — so an admin web that has not moved
> to the split still changes something a rider is actually paid, rather than a
> number on its own screen. Move it to the two names when convenient; nothing
> breaks either way.
>
> The migration **carries the existing rate into both** rather than letting the
> field defaults apply. Without that step an installation running at 15% would
> have silently started charging 20% the moment the migration ran.

#### 7.0a Which rate applies, and when it is decided

The two percentages are not a margin lever. The platform **finds** a pool
rider, pays them, carries the rider relationship and carries the risk if they
do not turn up; on a branch delivery the pharmacy's own rider is already
theirs, and the platform routes the job and settles through the pharmacy. A
single percentage forces one of those to be mispriced, and it was always the
branch that was overcharged.

- **`platform_fee_percent_branch` may not exceed `platform_fee_percent_pool`.**
  Enforced in `DeliveryPricingUpdateSerializer`, with both figures in the
  refusal. If branch sat above pool, a pharmacy's rider would be the one person
  on the platform paid less for the same bag than the stranger beside them — on
  the delivery the platform does *less* work for.
- **A job is quoted at the pool rate**, because when it is created nobody has
  accepted it. `fee_basis` is served **empty**, not `"platform"`, and the
  rider's card says the rate settles when a rider takes the job.
- **Each offer is quoted at its own rider's rate.** `JobOffer.fee_ghs` is
  per-offer, so a branch rider and a pool rider in the same chain for the same
  bag each see their own net. **The figure on the card is the figure paid** —
  the reprice at accept confirms it rather than changing it. A net that moves
  after the tap is how a rider stops believing the card, even when it moves in
  their favour.
- **`DeliveryJob.platform_fee_percent_applied` freezes the rate on the
  delivery**, for the same reason the rest of the rate card is frozen: an admin
  who moves the pool rate must not change what last week's delivery appears to
  have been worth. It is also the only record of *which* rate applied, which is
  the first thing anyone adjudicating a short-pay claim needs.
- **The customer's bill never moves.** The fee comes out of the rider's side of
  the same total, so repricing the split changes `platform_fee_ghs` and
  `rider_net_ghs` and nothing the customer is charged.

The breakdown of §7.1 now carries the fee **as a line inside `lines[]`** —
`"Platform fee · 20.00%"`, value `"-2.80"`, `negative: true` — so the rows a
rider adds up reach the net printed beneath them. It had been a key beside the
list, which meant they did not. `fee_basis_label` says which rate applied and
why, in served copy.

#### 7.0b Surge reaches the phone that is ringing

`add_surge_and_reoffer` repriced `QUEUED` offers only, so the rider whose phone
was in their hand kept the old figure while every rider behind them in the
chain saw the raised one. **Fixed**: `OFFERING` is repriced too, one row at a
time so each rider's own rate applies (a bulk `UPDATE` would pay every pharmacy
rider at the platform rate). Two deliberate details:

- **The countdown is not restarted.** The rider has been looking at the card
  for some seconds, the bag is late, and resetting the timer to reward them
  with more money ends with a rider accepting a job they had decided to let go.
- **Surge is never "busy area".** On this platform an admin pressed "add a
  surge and offer it again" because nobody had taken the bag. `surge_reason`
  says exactly that, and `surge_label` carries the same fact at chip length for
  the badge inside the fare tile. Both are served so neither can drift into
  implying a multiplier this platform does not have.

### 7.0 The rate card is a pipeline — (amended, specified, not built)

The card today is five flat numbers: `base_fee_ghs`, `per_km_fee_ghs`,
`express_fee_ghs`, `minimum_fare_ghs` and `platform_fee_percent`, plus
`surge_step_ghs` as a manual press. It cannot express a time component, a peak
hour, a busy area, a wait at the counter, or rounding — all of which the
competing apps in Accra price on, and all of which a rider already expects to
see.

Replace it with an **ordered pipeline**, each stage emitting one labelled money
line into the `lines[]` of §7.1:

```
base
  → distance        (km × per_km)
  → time            (minutes × per_minute)        ← per_minute_ghs, specified in
                                                    the table above and never built
  → multipliers[]   time_of_day · zone · vehicle_class · campaign
  → additives[]     waiting · in-trip delay · express · cold_chain
  → minimum_fare
  → rounding
```

Four rules, each of which is contract and not implementation detail:

1. **The order above is fixed.** Multipliers compound on the running subtotal,
   additives land after them, rounding is last. Two surfaces applying the same
   two multipliers in a different order produce different fares, and the rider
   is the one who notices.
2. **A multiplier is rendered as money, never as a multiplier.** The line reads
   `Busy area (×1.30) · GH₵24.78`, not `×1.30 applied`. The rider sees the rule
   *and* what it was worth to them on this delivery; the second is what makes it
   checkable. Same for free-minute thresholds — `Waiting (7 min × GH₵0.80 after
   5 free min)` carries its own rule, so there is nothing to look up and nothing
   to dispute.
3. **Rounding is a line, not a `.toFixed()`.** Cash in Ghana is whole cedis; a
   fare that is not one is a fare that cannot be paid at a door.
4. **Priced on the distance driven and the duration quoted.** Distance actual
   protects the customer from a detour; duration quoted protects the rider from
   traffic. The ride must carry a served note saying so — the rider and the
   customer both need it before the number moves, not after.

The card is scoped by **vehicle class × zone × campaign** (§15). A bicycle, a
motorbike and a car do not cost the same to run, and Accra is not Kumasi; the
vehicle matrix (§5) already distinguishes the first everywhere else.

**What this costs beyond the model.** The quote is frozen on the job at pricing
time so the lines still reconcile after a branch moves its rates —
`DeliveryJob.fare_base_ghs` / `fare_per_km_ghs` / `fare_express_ghs` /
`fare_minimum_applied`, migration `delivery/0010`. Every new stage needs its own
frozen column, or the freeze is partial and the lines stop adding up. Every new
dimension must also reach `DeliveryPricingExample[]` on the admin board, which
shows an admin what a number does to a rider's take *before* they save it — a
worked example that ignores half the card is worse than none.

### 7.1 Every ride shows its arithmetic

```json
"fare": {
  "base_fare_ghs": "5.00",
  "distance_km": "4.3",
  "per_km_ghs": "1.80",
  "distance_ghs": "7.74",
  "duration_minutes": 18,
  "per_minute_ghs": "0.15",
  "duration_ghs": "2.70",
  "surge_ghs": "0.00",
  "express_surcharge_ghs": "0.00",
  "gross_ghs": "15.44",
  "platform_fee_percent": "18.00",
  "platform_fee_ghs": "2.78",
  "net_to_rider_ghs": "12.66",
  "breakdown_note": "GH₵5.00 base + 4.3 km × GH₵1.80 + 18 min × GH₵0.15"
}
```

This block appears on the admin delivery detail, the pharmacy ride card, the
rider's earnings row in `ayp-ride`, **and** every payout line. A rider, a
pharmacy and an admin looking at the same delivery must all see the same
numbers and be able to check the sum themselves. Served pre-computed: the
frontend must never recompute a fee, or three surfaces will disagree by a
rounding step.

### 7.2 Tips carry no platform fee

The rider keeps **100% of a tip**. The design states it outright — board 15
labels the tips slice "Tips · no fee" against "Delivery fees" and "Express
bonuses", which do carry the fee.

So `platform_fee_ghs` is computed on the delivery fee only, and a tip is added
to the rider's net *after* the fee is taken. Showing a tip inside `gross_ghs`
and then deducting a percentage of it would quietly take a cut of money a
customer gave the rider directly, which is both wrong and the kind of thing a
rider notices and does not forgive.

Board 15 also separates **express bonuses** from delivery fees as their own
earnings category, so `fare` and the earnings summary should both be able to
report the three apart.

The existing `adminDeliveryPricingApi.ts` covers the *customer's* delivery fee
(`delivery_fixed_fee_ghs`, `delivery_express_fixed_fee_ghs`, `per_km` vs
`fixed`). It has **no rider-payout or platform-commission field at all**. The
rate card above either extends it or supersedes it; it must not live in two
places.

---

## 8. Payment — three paths, and who holds the money

**The customer always pays the platform.** No customer ever pays a pharmacy or a
rider directly. Everything below is how the platform then settles.

**(amended) Prepaid only — settled, and closed.** The customer pays the platform
**before dispatch**. A rider never collects at the door, in cash or on mobile
money, for the delivery or for the medicines. It follows that this platform has
no rider float, no cash ceiling that gates offers, no deposit event and no cash
reconciliation — and should not grow one by accident.

This is written down because the competing model is visible in the market and
reads as normal: VaMijo's rider collects the fare at the door and the platform
tops them up. Adopting it here would put platform money in a rider's pocket
between the door and the deposit, and every control that makes that safe — the
float, the ceiling, the reconciliation board — is a system we have deliberately
not built. The question is closed, not open.

### 8.1 Platform pool delivery → rider paid directly

1. Rider completes the delivery.
2. Net (gross − platform fee) accrues to the rider's **payout balance**.
3. Rider requests payment in `ayp-ride`.
4. Admin's batch pays it to the rider's payout account (the existing OTP-gated
   batch flow, `A4` / `RiderPayoutOtpDialog`).
5. Line is ticked paid; rider is notified.

### 8.2 Branch delivery by the pharmacy's own rider → paid via the pharmacy

The platform does not pay this rider. It pays the **pharmacy**, and the pharmacy
pays their rider.

1. Rider completes the delivery for their own branch.
2. Admin sees it on the completed-deliveries board (the admin can see every
   completed delivery for every pharmacy) and **confirms** it.
3. On confirmation the platform pays the pharmacy: delivery fee minus the
   platform fee.
4. A **Paid** flag is set on the pharmacy's side and the pharmacy is notified.
5. The rider is notified that *their payment has been made to the pharmacy* and
   they may now request it from the pharmacy.

### 8.3 The handoff is tracked, not assumed

Step 5 is where a rider can be stranded: the platform has paid, the pharmacy has
the money, and the rider has no record. So the handoff is a tracked state, not a
verbal arrangement.

```
rider_payment_state:
  accrued  →  paid_to_pharmacy  →  paid_to_rider      (branch path)
  accrued  →  paid_to_rider                           (pool path)
```

- The pharmacy gets a **"Mark rider paid"** action per confirmed delivery
  (`H2` / `H3`), which moves `paid_to_pharmacy → paid_to_rider`.
- `ayp-ride` shows the rider both states plainly, with the pharmacy named and
  the date the platform paid them.
- The admin sees **`unpaid_by_pharmacy_count` and `unpaid_by_pharmacy_ghs` per
  pharmacy** — a number that grows is a pharmacy sitting on rider money, and it
  belongs on the admin monitoring board.

A pharmacy marking a rider paid when they have not is still possible; this makes
it visible and attributable rather than invisible.

### 8.4 Endpoints

```
GET  /v1/admin/delivery/completed/                       → awaiting-confirmation board
POST /v1/admin/delivery/completed/{jobId}/confirm/        → releases payment to the pharmacy
GET  /v1/pharmacy/delivery/rider-payments/                → what this branch owes its riders
POST /v1/pharmacy/delivery/rider-payments/{id}/mark-paid/  → body { paid_on, note? }
GET  /v1/rider/earnings/                                  → ayp-ride: ledger + states
POST /v1/rider/payouts/request/                           → ayp-ride: request payment
```

---

## 9. Rider lifecycle

```
       (admin creates)                    (pharmacy creates, or self-signup)
              │                                        │
              ▼                                        ▼
         approved ◄──────── approve ──────────────  pending
              │                                        │
              │                                      reject
              │                                        ▼
              │                                    rejected
              │
    suspend   │   reinstate
              ▼
          suspended
```

Orthogonal to `status`, and the thing that actually gates work:

```
can_receive_offers = status == "approved"
                     AND documents complete and unexpired for vehicle_type
                     AND is_online
                     AND NOT blocked at the offering branch
```

A pharmacy may **block** a rider at its own branch (`blockRiderAtBranch`, already
built). A block is branch-scoped: it never removes a rider from the platform pool
and is never visible to the rider as a platform suspension.

### The four admin actions answer a *wrapped* rider

`approve`, `reject`, `suspend` and the `DELETE` that lifts a suspension do not
answer the rider detail bare. They answer the detail **beside the action's
reference**, because the action is an auditable row in its own right:

```
POST   /v1/admin/delivery/riders/{id}/approve/   → { rider, action_reference }
POST   /v1/admin/delivery/riders/{id}/reject/    → { rider, action_reference, body }
POST   /v1/admin/delivery/riders/{id}/suspend/   → { rider, action_reference, body }
DELETE /v1/admin/delivery/riders/{id}/suspend/   → { rider, action_reference }
```

Every **other** rider endpoint — the detail GET, the document POST and PATCH,
the payout-account POST, the create POST — answers `presenters.rider_detail`
on its own, with no wrapper.

A client that cannot tell the two apart hands the wrapper to its panel, where
`rider.approval` is `undefined`. The admin web did exactly that: pressing
**Approve** threw during render on `rider.approval.documents_on_file`, React
unmounted the page, and the approver saw "This screen could not be displayed"
on a rider who had in fact just been approved — the approval had landed, only
the screen had not. Unwrap `rider` when it is present, and normalize; never
cast the envelope.

---

## 10. Offer routing

1. Branch dispatches a delivery.
2. Candidates = riders where `can_receive_offers`, within `offer_radius_km`,
   whose `dispatch_scope` admits this job's source.
3. `dispatch_scope: branch` and `both` riders of that branch are offered first,
   for `own_first_handover_seconds`.
4. Then the platform pool, nearest first, each held for
   `offer_timeout_seconds`.
5. No taker → widen to `widened_radius_km`, then add `surge_step_ghs`, then
   fall back to counter pickup.

Already built on the admin side (`A11` offer cascade, `fetchOfferCascade`,
`widenOfferRadius`, `addOfferSurge`, `advanceOfferChain`). `ayp-ride` needs the
rider half: receive, accept, decline, and an acceptance race that returns a clean
409 when another rider got there first.

```
GET  /v1/rider/offers/                      → live offers for this rider
POST /v1/rider/offers/{id}/accept/          → 200 won · 409 taken · 410 expired
POST /v1/rider/offers/{id}/decline/         → body { reason_code? }
PATCH /v1/rider/availability/               → body { is_online }
```

```
GET   /v1/rider/me/sources/                 → the two source switches
PATCH /v1/rider/me/sources/                 → body { accepts_pool_offers?, accepts_branch_offers? }
```

`dispatch_scope` is **not** settable here. There is no model field; it is
derived from the rider's pool and served read-only with a note (§11.2). The two
switches above are what the rider sets instead — see §6.

### 10.1 Branch-first, then an open board — (amended, specified, not built)

Steps 3–5 above are a **cascade**: one rider at a time, each held for
`offer_timeout_seconds`. A cascade is right where rider supply is dense. Where
it is thin — which is where this platform starts — it is actively harmful: a bag
sits being offered to riders who are not looking at their phone, while a rider
two streets away never learns the job exists.

So the cascade keeps its first leg only, and then the job is **published**:

1. **Branch-first, unchanged.** `dispatch_scope: branch` and `both` riders of
   the offering branch are offered first, for `own_first_handover_seconds`.
   This is a commitment to pharmacies (§6.1) and it does not move.
2. **Then the open board.** The job is published to every rider for whom
   `can_receive_offers` holds and whose scope admits its source. Ranked
   nearest-first; **visible to all of them, not only the nearest.** Any of them
   may claim it.
3. **Then widen, surge, counter pickup**, as today.

The board is what the rider app's missing **Jobs tab** shows, and each card
needs what a rider actually decides on — the fare, the cost of reaching the
pickup, and the length of the trip:

```jsonc
// additions to the offer payload
"pickup_eta_minutes": 9,          // not just pickup.distance_km: 3 km across
"trip_duration_minutes": 26,      //   Nsawam Road at 5 p.m. is not 3 km
"surge_reason": "busy_area",
"surge_multiplier_label": "Busy area ×1.15",
"posted_at": "2026-12-18T15:31:00Z",   // the board's "4 mins ago"
"claim_mode": "offered" | "open_board"
```

**Claiming stays the race it already is.** `POST offers/{id}/accept/` answers
200 won · 409 taken · 410 expired, and 409 is a routine outcome with its own
copy, never an error. The board widens the race rather than changing it — which
is exactly why the accept must carry an **idempotency key** before the board
ships. A retry over a dropped connection currently cannot tell "my accept never
arrived" from "another rider won", and on the board that will stop being rare.

---

## 11. What this repo still has to build

| # | Screen / change | State |
|---|---|---|
| 1 | Document upload, all three add-rider forms | **done** (rider app + hub; admin A13 uploads too) |
| 2 | Vehicle field matrix (§5) | **done** — served per class, `required_fields` / `optional_fields` |
| 3 | `dispatch_scope` on the rider record and detail panel | served **read-only**; no rider-settable field (see §11.2). The rider sets availability, not membership, at `me/sources/` (§6) |
| 4 | Rider payment states + "Mark rider paid" (`H2`/`H3`) | **done** |
| 5 | Completed-deliveries confirmation board (§8.2 step 2) | **done** |
| 6 | Platform fee + per-km rate card (§7) | **done** |
| 7 | Document expiry warnings and the offer block | **done** — `offer_eligibility.expiring_soon`; note that documents are **not** a dispatch gate today, approval is |
| 8 | Pharm tech / MCA capability gating (§3) | needs backend first |
| 9 | Pharmacy staff shifts (§3.1) | not built |
| 10 | A2 Riders parity fixes (8-column table, pinned CTA, pool-coloured chip) | partially built |
| 11 | Monitoring · Demand heat map · Exports on the admin rail | **done** |
| 12 | Empty-payload crash hardening (`src/lib/deliveryShape.ts`) | **done** |
| 13 | A7 Exports — checkbox columns, selectable pickers, live preview | **done** |
| 14 | A8 / A9 / A10 / A12 payload mismatches (below) | **done** |
| 15 | Splash 01–03, onboarding 04–06, the badge and its motion (`ayp-ride`) | **done** |
| 16 | A6 heat map across all 16 regions (seeded zones, three depths) | **done** |
| 17 | The 27 rider-app endpoints, and `ayp-ride` rewired to them | **done** (§11.2) |
| 18 | Rider boards 07–21 dark variants · hub H1–H5 | built; a board-by-board parity pass is still outstanding |
| 19 | Customer C1 track · C2 handover code · C3 rate & tip, and the three endpoints behind them | **done** (§11.3) |
| 20 | H2 parity — the late line's "Tell the customer", and the served widen radius | **done** (§11.4) |

### 11.1 The contract mismatches these screens had, and why they were invisible

Every admin delivery screen was wired to **guessed field names**, not to the
server's. A `normalize*()` parser plucks fields by name off `unknown`, so a
wrong name yields `undefined` and falls through to a default — nothing fails
loudly. Four screens therefore looked unbuilt while the backend was serving
them correctly all along:

| Screen | Read | Server actually sends | What an operator saw |
|---|---|---|---|
| A7 Exports | `code`, `note`, `columns[].code` | `value`, `meta`, `columns[].key` | Every id `undefined`, so `source === item.code` was true for **all four** sources at once (all lit) and matched **no** range or format (none lit) |
| A8 Rider actions | `message: Option[]` | `message: { title, note, warning, option_label, options, channels }` | `withLists` saw a non-array and replaced each tab with `[]` — the sheets opened with no options |
| A9 Tell the customer | `minute_steps`, `live_eta_label`, `already_told`, `gesture.code` | `facts`, `preview`, `gesture.value`, ETA on the embedded `job` | No ETA steps, no preview, empty gesture list |
| A10 Reassign | `candidate.id`, `fee_note`, `current_rider.meta` | `rider_id`, `pay_note`, `summary`/`detail`, plus `tell_options` | Candidates unselectable; no fee sentence; no "who gets told" |
| A12 Pause | `live_counts.waiting`, `consequences`, `can_pause` | `impact`, `impact_note`, `audit` | **Threw** `Cannot read properties of undefined (reading 'waiting')`; the route's error boundary swallowed the screen |

A11 Offer cascade was already correct and needed no change.

**Rule that follows:** when wiring a delivery screen, read the field names off
`delivery/presenters.py` or the view in `delivery/admin_views.py` and pin the
normalizer to them. Do not infer them from the board, from the frontend's own
type, or from what the field "should" be called.

### 11.2 The rider-app backend — built, and the app rewired to it

**This section used to say these endpoints 404ed. They no longer do.** All 27
are implemented and tested, and `ayp-ride` has been rewired from the guessed
contract it was written against to the real one. The endpoint spec is
[`rider-app-backend-contract.md`](./rider-app-backend-contract.md); the
mismatches that had to be closed were:

| App called | Server actually has |
|---|---|
| `auth/resend/` with `{ phone_number }` | `{ request_id }` |
| `auth/verify/` with `{ phone_number, code }` | `{ request_id, code }` |
| `apply/` with `phone_number`, `ghana_card_number`, `dispatch_scope`, `referral_code` | `request_id` + vehicle fields; none of those four |
| `vehicle_type: "motorbike"` | `"motorcycle"` |
| `ride/<id>/advance | handover | problem | location/` | `rides/<id>/advance | delivered | problem/`, and `ping/` (the rider's position, not a ride's) |
| `/v1/delivery/riders/<id>/documents/` | `/v1/rider/documents/` — the first is the **hub's**, and a rider is 403ed |
| `drivers_licence`, `number_plate`, document `slot` front/back | `licence`, `vehicle_photo`, one row per kind |
| `/v1/rider/shifts/` (did not exist) | now exists |
| `earnings/<id>/confirm-received/` | `payouts/<job_id>/confirm-received/` |
| `payouts/request/` with `{ amount_ghs }` | `{ note }` — there is no partial withdrawal |
| `availability/` with `{ dispatch_scope }` | silently ignored; scope is not rider-settable. The rider's own switches are `me/sources/` (§6) |
| fare `base_fare_ghs`/`per_minute_ghs`/`net_to_rider_ghs` | `lines[]` + `net_ghs`, frozen on the job at pricing time |
| `/v1/rider/me/` read at the top level | the profile is `data.rider` |

Four endpoints were added **to the server** rather than worked around in the
app, because the app's shape was the better design:

- `POST rides/<id>/advance/` — the server picks the next stage. An app holding
  its own copy of the state machine is an app one release behind every change
  to it.
- `POST rides/<id>/problem/` — board 21. Raises an incident and says
  `ride_still_yours: true`, because dropping the bag from a rider's hands would
  leave a customer waiting with nobody carrying it.
- `GET shifts/` — shift history.
- `POST payouts/<job_id>/confirm-received/` — the rider answering the
  pharmacy's claim that it paid them (§8.3). Without it the pharmacy's word is
  the only record, and a rider who was never paid has nowhere to say so.

Two things in this document are **described but not built**, and the app now
says so on the screen rather than offering a control with nothing behind it:

1. **§6.1, a rider widening their own pool — in the form written.** There is
   still no `dispatch_scope` field, and there should not be: the pool sets the
   fee rate. The need behind §6.1 **is** built, as the two source switches of
   §6 (`delivery/0018`, `me/sources/`), which is availability rather than
   membership.
2. **A masked relay number for the customer.** There is no relay service, so
   the customer's own line is sent with `is_relay_number: false`, and the
   customer is shown the rider's real number with `is_masked: false` (§11.3).
3. **The board's free "internet call".** There is no voice service. A button
   labelled *"Free, inside AYP. Neither of you sees the other's number"* that
   dialled an unmasked line would be a lie told at the exact moment somebody
   checks whether they can trust it, so C1 offers a `tel:` link instead.
4. **A rider chat.** C1's "Message instead" has nothing behind it; the slot
   shows the handover code rather than opening a dead thread.

### 11.3 The customer's three screens (C1–C3)

Mounted at `/api/v1/customer/delivery/`, namespace `delivery_customer`, served
from `delivery/customer_views.py`. Keyed by **order id**, never delivery-job id:
a customer knows their order and has never seen a `DLV-…` reference. Each view
scopes by `order__user`, so another customer's order id **404s rather than
403s** — a 403 would confirm the order exists.

| Board | Route | Endpoint |
|---|---|---|
| C1 · Track your delivery | `/delivery/:orderId` | `GET tracking/<order_id>/` |
| C2 · Handover code | `/delivery/:orderId/code` | `GET code/<order_id>/` |
| C3 · Rate & tip the rider | `/delivery/:orderId/rate` | `GET` + `POST rate/<order_id>/` |

Four decisions are baked into these payloads:

1. **The code is masked until the rider is at the door** (`handover.revealed`
   follows `status >= at_the_door`). A code visible from the moment the order is
   placed is a code that gets read out over the phone to whoever rings claiming
   to be the rider — the one thing it exists to prevent.
2. **The rating is immediate; the tip is not money.** The order is already paid,
   so a tip is a *second charge*, and nothing in this platform collects it yet.
   `DeliveryRating.tip_state` is `pending`, no rider ledger moves, and the
   served `outcomes` tell the customer plainly that it has not been charged.
   Do not restore the board's "lands in his wallet" copy.
3. **Re-rating replaces.** A customer who cools off an hour later is telling the
   truth too. The rider's score is **recomputed from the rows** (`Avg(stars)`),
   never nudged by a delta, because a delta cannot undo a re-rate. A tip already
   `paid` cannot be changed and the endpoint says so on the field.
4. **Three stars or under sets `needs_ops_review`**, and it stays set on an
   upgrade — a change from 1 to 4 is itself worth a human reading.

The fridge row on C2's checklist only appears on a cold-chain order. Asking a
customer to check the temperature of a box of paracetamol trains them to tick
without reading. Nothing on that checklist is posted back: a tick box the
customer fills in their own interest is a prompt, not evidence.

Tests: `delivery.tests_delivery_screens.CustomerDeliveryScreensTests` (12) and
`tests/e2e/customer-delivery-screens.spec.ts` (8).

### 11.4 H2's late line — "Tell the customer"

`POST /api/v1/pharmacy/delivery/rides/<pk>/tell-customer/` (GET for the
reasons, the facts and a preview). A branch sees a bag running late before
anyone else does, and the board puts the action on the late line itself.

**It carries no gesture.** The admin's A9 screen can refund the delivery fee or
credit the next order; a branch cannot, because *the customer pays the platform
for delivery, never the pharmacy* (§ "The customer always pays the platform").
Posting `gesture` to this endpoint does not honour it — the serializer has no
such field — and the GET serves a `gesture_note` that tells the pharmacist why
the button is not there rather than leaving them to wonder.

Also fixed in the same pass: the way-out panel's widen button said "Offer again
on a wider radius" while the board names the radius. `hub_ride_row` now serves
`widen_label` from `DispatchSettings.widened_radius_km`, so the button cannot
claim 10 km after someone moves the dial.

Tests: `delivery.tests_delivery_screens.HubTellCustomerTests` (5) and
`tests/e2e/pharmacy-delivery-hub-rides.spec.ts` (3).

## 12. Open questions for the backend

**Closed since this list was written.** *Does a rider ever collect at the door?*
No — prepaid only, and §8 now says so outright.

1. Who stores the documents — Cloudinary, S3, Django media? Signed-URL TTL?
2. Is `platform_fee_percent` applied to gross *including surge*? Tips are
   settled (§7.2); surge is not. The frontend shows whatever is served, but the
   two must not drift. **Under §7.0 this becomes sharper: is the fee taken
   before or after the multipliers?** The two differ by the whole surge.
3. Does confirming a branch delivery (§8.2) create a row in the existing
   pharmacy settlement batch, or a separate rider-delivery settlement?
4. Can one rider serve two pharmacies? The model implies one `pharmacy_id`; the
   pool makes multi-pharmacy plausible.
5. Is `rider` promoted out of `CUSTOMER_ROLES` into its own role group, and does
   a rider's JWT work against this repo's origin at all? (It should not need to.)
6. **(§7.0)** Is the per-minute component charged on the quoted duration or the
   actual one? The pipeline says quoted; the freeze needs to know which.
7. **(§13)** Does a bonus accrue to the same ledger as a delivery fee, and does
   it settle on the pool path even for a rider whose deliveries were branch
   jobs? A bonus is platform money either way, so the answer is probably yes —
   but it must be stated, not assumed.
8. **(§15)** Do pricing zones reuse the heat map's `DeliveryZone` rows
   (migration `delivery/0008`, 16 regions + 82 towns), or does a pricing zone
   need its own geometry? Reusing them is cheaper and keeps one vocabulary.


---

## 13. Incentives — (amended, specified, not built)

There is **no incentive mechanic on this platform**. §7.2 names "express
bonuses" as a distinct earnings category and nothing anywhere creates one. Bolt,
Yango, Uber and VaMijo all run bonus ladders in Accra; a rider choosing between
apps on a Friday evening is choosing between a bonus and no bonus.

The shape to build, taken from what those apps actually ship:

- **Peak windows.** Admin-defined periods, by day and hour, optionally by zone
  (§15). A trip is *counted* toward a bonus only if it falls in one — so
  "counted" and "completed" are different numbers and both must be served.
- **A daily ladder.** Tiers on counted trips, each with a GH₵ value:
  `5–10 → 80`, `11–13 → 130`, `14+ → 200`. The rider sees the rung they are on,
  highlighted, with how many more to go.
- **A weekly threshold top-up.** "28 counted trips by Sunday and we top your
  week's bonuses up to GH₵400" — a floor, not a multiplier, and the thing that
  keeps a rider on the platform across a bad Tuesday.
- **A bonus ledger.** Recent days, each with what counted and what paid. A rider
  who believes they missed a bonus must be able to audit it themselves, or every
  disputed bonus becomes a support ticket.

Served, never computed on the phone — the ladder's copy, the "5 more to go", the
window's name. Same rule as §7.1: the wording a rider reads must be the wording
the backend acted on.

Admin needs the other half: defining windows and ladders, and a **budget
forecast before activation**. A ladder is an open-ended commitment to pay; an
admin who cannot see its likely cost before switching it on is guessing with
the platform's money.

---

## 14. Safety — (amended, specified, not built)

A rider carries prescription medicines, sometimes controlled ones, to addresses
they do not know, at night, in Accra. This platform currently offers them
nothing: no SOS, no emergency contact, no way to share a trip, no in-ride
incident, and no console where an admin would see any of it.

- **A permanent SOS**, on home and in-ride both — top level, not inside Help.
  It raises a critical incident, notifies a named emergency contact, and carries
  the rider's live location.
- **Share my trip** — a link the rider sends to whoever they choose, showing the
  route and the ETA while it is live and expiring after.
- **In-ride incident**, distinct from §21's report-a-problem: an SOS is about
  the rider's safety, a problem is about the bag. `problem/` deliberately does
  not hand the delivery back (§11.2); an SOS must not be made to carry that
  meaning.
- **An admin safety console** — live SOS, open incidents, the trip-share links,
  and a way to reach the rider.

### 14.1 Calling is unmasked, and the app must say so

There is **no relay service**. `rides/` serves the customer's real line with
`is_relay_number: false`, and the customer is shown the rider's real number with
`is_masked: false` (§11.2). That is the honest arrangement and it is already
flagged in the payload.

**What is missing is on the phone: the app normalizes `is_relay_number` and
renders nothing.** A rider taps Call with no indication that the number is real
and that theirs will be too. Until a relay exists, every surface with a call
button must render that flag — and no button may be labelled with the board's
"Free, inside AYP. Neither of you sees the other's number", which would be a lie
told at the moment somebody checks whether they can trust it.

---

## 15. Zones — (amended, partly built)

§7.0's zone pricing, §13's zone windows and the rider demand map all need the
same object, and **most of it already exists**: migration `delivery/0008` seeds
`DeliveryZone` with 16 regions at zoom 0 and 82 towns at zoom 1 on a
Ghana-shaped grid, with slugs like `region-greater-accra` and
`greater-accra-osu`, served through `GET /api/v1/admin/delivery/heatmap/`.

What it does not yet carry: a **pricing multiplier**, a **peak-window
attachment**, and a **no-go flag**. Those are columns on a table that is already
seeded, already drilled through three zoom levels, and already has a screen.

**The demand map is the asymmetry worth closing first.** The admin can see where
the work is — `cover_basis`, `coverage_note`, the four served slots — and the
rider, whose income depends on knowing, cannot. The same payload drives both;
the rider's view needs the hex cells, a surge badge, and named guidance
("Madina, 5–8 p.m. Fridays"), not a new data source.

A zone-level multiplier is also what retires the manual `surge_step_ghs` press:
surge today is an admin pressing a button on one job, with a national heat map
two menu items away that nothing reads.
