# AYP RIDE — rider app & delivery management

**Status: awaiting backend.** Everything below is specified, not implemented. The
admin and pharmacy screens in this repo are built against it; the rider app
(`ayp-ride`, a separate repo) must implement the same contract. Where this doc
and the Claude Design boards disagree, this doc wins — it carries decisions the
boards could not express.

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

Admin-configured, one rate card, applied to both the customer charge and the
rider payout.

```
GET   /v1/admin/pricing/delivery/
PATCH /v1/admin/pricing/delivery/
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
PATCH /v1/rider/availability/               → body { is_online, dispatch_scope }
```

---

## 11. What this repo still has to build

| # | Screen / change | State |
|---|---|---|
| 1 | Document upload, all three add-rider forms | not built — no file input exists |
| 2 | Vehicle field matrix (§5) | not built — only type + plate today |
| 3 | `dispatch_scope` on the rider record and detail panel | not built |
| 4 | Rider payment states + "Mark rider paid" (`H2`/`H3`) | not built |
| 5 | Completed-deliveries confirmation board (§8.2 step 2) | not built |
| 6 | Platform fee + per-km rate card (§7) | not built |
| 7 | Document expiry warnings and the offer block | not built |
| 8 | Pharm tech / MCA capability gating (§3) | needs backend first |
| 9 | Pharmacy staff shifts (§3.1) | not built |
| 10 | A2 Riders parity fixes (8-column table, pinned CTA, pool-coloured chip) | partially built |
| 11 | Monitoring · Demand heat map · Exports on the admin rail | **done** |
| 12 | Empty-payload crash hardening (`src/lib/deliveryShape.ts`) | **done** |

## 12. Open questions for the backend

1. Who stores the documents — Cloudinary, S3, Django media? Signed-URL TTL?
2. Is `platform_fee_percent` applied to gross *including surge*? Tips are
   settled (§7.2); surge is not. The frontend shows whatever is served, but the
   two must not drift.
3. Does confirming a branch delivery (§8.2) create a row in the existing
   pharmacy settlement batch, or a separate rider-delivery settlement?
4. Can one rider serve two pharmacies? The model implies one `pharmacy_id`; the
   pool makes multi-pharmacy plausible.
5. Is `rider` promoted out of `CUSTOMER_ROLES` into its own role group, and does
   a rider's JWT work against this repo's origin at all? (It should not need to.)
