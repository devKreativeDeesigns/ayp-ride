# AYP RIDE — the rider app's backend contract, as built

Companion to [`rider-app-and-delivery-management.md`](./rider-app-and-delivery-management.md),
which is the *requirements* doc. This one is the endpoint spec, and every route
below is **implemented and tested** in the Django repo (`delivery/rider_views.py`,
`delivery/rider_auth_service.py`, `delivery/presenters.py`;
`delivery/tests_delivery_screens.py`, 96 passing).

Consumer: `ayp-ride` (Expo), `src/lib/riderAuthApi.ts`, `riderProfileApi.ts`,
`riderOffersApi.ts`, `riderEarningsApi.ts`. All mounted under `/api/v1/rider/`.

Envelope: 2xx is `{ status, message, data }`. **4xx/5xx are not** — there is no
DRF `EXCEPTION_HANDLER`, so errors arrive as `{ "field": ["msg"] }` or
`{ "detail": "…" }`. Success is `res.ok && json.status === "success" && json.data != null`.

Auth: Django JWT (access + refresh). The gate is a `Rider` row linked to the
user (`user.rider_profile`) — there is no separate rider role on `User`.

---

## 1. Sign-in — four endpoints, one `request_id`

`start` returns a `request_id`, and **`verify` and `resend` take that, not the
phone number**. A code belongs to one request, so a caller who knows someone's
number cannot resend against it or burn their attempts.

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `auth/start/` | none, 12/min per IP | `{ phone_number }` **or** `{ email }` — exactly one |
| POST | `auth/resend/` | none, 12/min per IP | `{ request_id }` |
| POST | `auth/verify/` | none, 12/min per IP | `{ request_id, code }` |
| POST | `auth/apply/` | none, 12/min per IP | `{ request_id, full_name, vehicle_type, … }`, plus `phone_number` when the request was verified by email |
| GET | `auth/status/` | JWT | the rider's standing, polled on launch |
| GET | `auth/vehicle-options/` | none, 12/min per IP | the vehicle matrix, open, for the apply form |

`start` → `{ request_id, phone_number (masked), email (masked), channel,
destination (masked), code_length, expires_in_seconds, resend_in_seconds,
sms_sent, resent, note }`.

Three properties the app depends on:

- **A stranger and a rider get the same answer.** The endpoint cannot be used to
  find out who rides for the platform. What a holder of a valid code may do is
  decided at `verify`.
- **`sms_sent` can be `false`.** The gateway can refuse a send; the app shows
  that rather than leaving a rider staring at an empty inbox.
- **`channel` is `sms` or `email`, and nothing downstream branches on it.**
  `verify`, `resend` and `apply` are all keyed on `request_id`.

### The email channel

Email is a **second door to the same room, not a second identity**. The code,
the expiry, the five-attempt budget and the `request_id` handle are identical;
only the carrier differs. It exists because the first door can be shut — the
FlashSMS sender for codes can be on hold, a number can be out of credit, a
rider can be on wifi with no signal.

- Matched against `Rider.email`, case-insensitively, **excluding blanks**:
  `Rider.email` defaults to `""` for the many riders who gave none, so an
  `iexact` match on an empty address would hand the first of them to anybody.
- **An address never creates a rider.** An email that nobody rides on verifies
  fine and comes back `needs_application`; `auth/apply/` then **requires**
  `phone_number`, because the platform dispatches to a number. It is normalised
  and refused if it already belongs to a rider.
- Masking: `+23324••••02` and `kw••••ah@gmail.com`. `destination` is whichever
  of the two carried the code, so a screen can render one field.

### Which sender carries a code

**`FLASHSMS_SENDER_ID_OTP` — "AYP PASS" — and never the general "AYP".**
FlashSMS puts a sender on hold the moment it sees verification codes on it
without a registered OTP URL, and the general sender also carries subscription,
credit and platform notices: a rider code on it takes all of those down too.
The live error, seen on a real run, is

> `Sender ID "AYP" is on hold because it was used for OTP messages without an
> OTP URL.`

Email codes go out on the platform's single verification-code template
(`accounts.notifications.send_otp_email`, purpose `rider_sign_in`), so a rider
cannot be shown two different-looking "your code is" emails by one platform.

Code: 6 digits, 10-minute expiry, 45-second resend cooldown, 5 attempts. The
attempt is counted **before** the comparison, so a wrong code costs an attempt
and five wrong codes kill the request, not the number.

`verify` → `{ request_id, access, rider, tokens, needs_application, note? }`,
with four outcomes the app must all handle:

| Outcome | `tokens` | `access.can_ride` | App does |
|---|---|---|---|
| approved rider | set | true | straight in |
| pending / suspended / rejected rider | set | false | **signs them in** — a rider who cannot read their own status has no way to learn why they get no offers |
| unknown number or address | `null` | false, `can_apply` true | `needs_application` → the apply form, carrying `request_id` (and, on the email channel, asking for a phone number) |
| rider row with no login | `null` | — | shows `note`; signing in with half a token pair fails later with nothing to explain it |

### `access` — the one object the app branches on

```jsonc
{
  "state": "unknown | approved | waiting | suspended | rejected",
  "label": "Waiting on approval",
  "can_ride": false,
  "can_apply": false,
  "note": "An admin still has to check 2 of your documents.",
  "missing_documents": ["insurance"],   // on `waiting`
  "until": null                          // on `suspended`
}
```

`note` is part of the contract and is always rendered. "Waiting" with no
sentence beside it is how a rider ends up phoning the office to ask whether the
app is broken. A **rejected rider may apply again** (`can_apply: true`) — a
lapsed roadworthy is a thing people go and get.

### `auth/apply/`

Deliberately shorter than the admin's A13 form: no pharmacy, no branch, no
payout account, no internal note. The applicant lands in the pool, pending.

The phone number is **not** in the body — the server reads it off the verified
request, so nobody can apply on someone else's line. Documents are **not** here
either; they go up afterwards through `POST documents/`, so a dropped upload on
a bad connection loses one photograph rather than the whole application.

`vehicle_type` is `motorcycle | bicycle | car` (**`motorcycle`**, not
`motorbike`). A motorcycle or car must carry `vehicle_plate`; a bicycle needs
nothing.

---

## 2. The rider's own record

| Method | Path | Returns |
|---|---|---|
| GET | `me/` | `{ rider, on_shift, shift_started_at, drops_today, earned_today_ghs, current_job, pending_offers }` |
| PATCH | `me/vehicle/` | the profile |
| GET | `auth/status/` | `{ access, rider, documents }` |

**The profile is `data.rider`, not `data`.** Reading the wrong level is the
exact silent failure that blanked the web delivery screens.

`rider` is `presenters.rider_app_profile` — a superset of the admin's
`rider_row`, plus the three things the app must never work out for itself:

- `access` — what it may do (same object as above)
- `offer_eligibility` — whether the dispatcher will ring it, and why not
- `documents` — the whole checklist, uploaded or not

```jsonc
"offer_eligibility": {
  "can_receive_offers": false,
  "reason_code": "offline",          // status_pending | offline | ok
  "reason": "You are offline. Go on shift to start getting offers.",
  "blocking_documents": [],
  "expiring_soon": [{ "kind": "insurance", "label": "Motor insurance",
                      "expires_on": "2026-12-20", "days_left": 6 }]
}
```

This mirrors `rank_candidates`, which offers to **approved, online** riders
only. Documents are not a dispatch gate today; approval is. Telling a rider
their documents are blocking them, when the real block is approval, sends them
to re-shoot photographs that are already on file.

### `dispatch_scope` is read-only

`{ dispatch_scope, dispatch_scope_label, dispatch_scope_locked: true, dispatch_scope_note }`.

Derived from the rider's pool. There is **no rider-settable scope** in the
backend, so the app shows the note instead of a switch. §6.1 of the
requirements doc describes a rider widening their own pool; that is not built,
and a toggle that silently did nothing would be worse than no toggle.

### `photo_url`

There is no photo field on a rider — the driver's photograph is one of the
documents, so `photo_url` is that row's signed URL.

---

## 3. Documents

| Method | Path | Notes |
|---|---|---|
| GET | `documents/` | `{ documents, complete, missing, note }` |
| POST | `documents/` | multipart: `kind`, `file`, `reference_number?`, `detail?`, `expires_at?` |
| GET | `vehicle-options/?vehicle_type=` | the catalogue |

**Not** `/v1/delivery/riders/<id>/documents/` — that is the pharmacy hub's
endpoint, for a pharmacist uploading on behalf of their own rider. A rider
calling it is 403ed, because a rider is not staff of the pharmacy they ride for.

One row per *kind this rider's vehicle needs*, uploaded or not: a list of what
exists cannot show what is missing, and "what is missing" is the only question
an applicant has. Fields: `kind, label, hint, required, detail,
reference_number, reference_label, wants_reference, verified, has_file,
filename, file_url, uploaded_at, expires_at, expiring_soon`.

Kinds, verbatim: `ghana_card`, `licence` (**not** `drivers_licence`),
`insurance`, `vehicle_photo`, `roadworthy`, `profile_photo`.

Three rules:

1. **The number printed on the card goes up with the photograph**
   (`wants_reference` says which kinds). An approver compares the two, so a
   mismatch is the signal; typed in one place and photographed in another, there
   would be nothing reconciling them.
2. **Re-uploading clears the tick.** An approver verified the image they saw.
3. `file_url` is a short-lived signed URL. Identity documents are never cached
   on the device (`cachePolicy="none"`).

`vehicle-options/` serves the brand → model tree, the year span, the colour
swatches, `required_fields` / `optional_fields` per class, and — for the
`vehicle_type` in the query — the `documents` that class owes. A car owes a
roadworthy and a bicycle owes no insurance, so the matrix is not a fixed four
and never belongs in the client.

---

## 4. The working day

| Method | Path | Body / notes |
|---|---|---|
| POST | `shift/` | `{ online, latitude?, longitude? }`. Ending is **refused** while a bag is in hand |
| GET | `shifts/` | last 60 shifts: minutes, drops **inside that shift**, net, tips |
| PATCH | `availability/` | `{ is_online, latitude?, longitude? }` |
| POST | `ping/` | `{ latitude, longitude, accuracy_m? }` — the rider's position, not a ride's |
| GET | `ride/` | `{ has_ride, ride, pending_offers }` |
| GET | `offers/` | `{ offers: [...] }` |
| POST | `offers/{id}/accept/` | 200 the ride · **409** another rider got there first |
| POST | `offers/{id}/decline/` | `{ reason? }` |
| GET | `rides/`, `rides/{id}/` | this rider's rides |
| POST | `rides/{id}/advance/` | **one tap, any stage** |
| POST | `rides/{id}/delivered/` | `{ handover_code }` |
| POST | `rides/{id}/problem/` | `{ reason_code, detail? }` |

### `availability/` is not `shift/`

A rider stepping away for ten minutes — a prayer, a meal, a queue at the pump —
needs that to read as *do not ring me*, not as a rider who did not answer.
Ending the shift would lose the day's figures. Going off offers never abandons
a bag already in hand: `{ is_online, on_shift, has_live_job, note }`, and the
note ("A delivery already in your hands is still yours to finish") is shown.

### `advance/` — the server owns the state machine

```
assigned → at_pickup → on_the_road → at_the_door → delivered
```

The app renders `advance_label` on its one button and trusts `can_advance`. It
does **not** pick between four endpoints from `status`, because an app holding
its own copy of the stage order is an app one release behind every change to
it. The handover is deliberately unreachable here: finishing needs the
customer's code, so `delivered/` keeps its own route and `advance/` at the door
400s with "Ask the customer for their code."

The ride payload (`presenters.rider_ride_card`) carries `stage`, `stage_label`,
`steps[]` (the rail), `can_advance`, `advance_label`, `needs_handover_code`,
`pickup`, `dropoff`, `customer`, `fare`, `events`.

It is **not** `job_detail`. That is the dispatcher's view, and it carries the
whole offer chain — every other rider's name included. A rider has no business
reading who else was rung for the same bag. Likewise the offer card is
`rider_offer_card`, about the *job*, not `offer_row`, which describes the rider
for the admin's chain.

`customer` is first name plus an initial, enough to ask for at a compound gate.
The number is the customer's own line and `is_relay_number: false` says so —
there is no relay service behind this, and the app must not claim one.

### `problem/` does not hand the delivery back

`ride_still_yours: true`, and it is rendered. A rider reporting a problem is
asking for help; silently dropping the bag from their hands would leave a
customer waiting with nobody carrying it. An admin decides whether to reassign.
`accident` and `unsafe` raise a **critical** incident; the rest a warning.
Reason codes: `customer_unreachable`, `wrong_address`, `bag_not_ready`,
`vehicle_trouble`, `accident`, `unsafe`, `other`.

---

## 5. The fare

`fare` is served pre-computed and is **never** recomputed on the phone: the
rider, the counter and the dispatcher all read it for the same delivery, and
three multiplications of one rate card drift by a rounding step — with the rider
the one who thinks they were short-paid.

```jsonc
{
  "lines": [{ "label": "Base fare", "value": "8.00" },
            { "label": "Distance · 4.30 km × GH₵ 1.20", "value": "5.16" },
            { "label": "Customer tip", "value": "2.00" },
            // The one signed line. `negative` is a flag, not a hyphen to sniff
            // for: a formatting change must not turn a deduction into an
            // addition on the phone.
            { "label": "Platform fee · 15.00%", "value": "-1.97", "negative": true }],
  "gross_ghs": "13.16", "platform_fee_ghs": "1.97", "surge_ghs": "0.00",
  "tip_ghs": "2.00", "net_ghs": "13.19",
  "base_ghs": "8.00", "per_km_ghs": "1.20", "distance_ghs": "5.16",
  "express_ghs": "0.00", "minimum_applied": false, "customer_fee_ghs": "13.16",
  // The rate this delivery's fee was taken at, frozen on the job, and which of
  // the two it was. `fee_basis` is "" until a rider accepts. See §7.0a of
  // `rider-app-and-delivery-management.md`.
  "platform_fee_percent": "15.00", "fee_basis": "pharmacy",
  "fee_basis_label": "15.00% — the rate for a pharmacy's own rider.",
  "breakdown_note": "…"
}
```

**`lines[]` sums to `net_ghs`.** Every row signed, added up, reaches the number
printed beneath them — that is the promise board 11 makes to a rider who checks
it on paper, and it was broken while the fee sat outside the list.

`lines` is the working, in the order a person adds it up, and the app renders it
as sent. The rate card is **frozen on the job at pricing time**
(`DeliveryJob.fare_base_ghs` / `fare_per_km_ghs` / `fare_express_ghs` /
`fare_minimum_applied`, migration `delivery/0010`), so the lines still
reconcile with the total after a branch raises its per-km rate. Re-reading the
branch's *current* rates to rebuild the sum would show a rider lines that
disagree with their own total — worse than showing no lines.

Tips carry no platform fee. `minimum_applied` means the platform's floor
replaced the computed fee.

---

## 6. Money

| Method | Path | Notes |
|---|---|---|
| GET | `earnings/` | today, this week, awaiting, the roll-up, 7 bars, 40 rows |
| GET | `performance/` | 30-day window, four metrics, offer counts, **rating breakdown, chips, latest review, incentive board** |
| GET / POST | `payout-accounts/` | saving clears the verification |
| GET | `payouts/` | owed · with_pharmacy · history |
| POST | `payouts/request/` | `{ note?, amount_ghs? }` — raises a request, **moves no money** |
| POST | `payouts/{job_id}/confirm-received/` | `{ received, note? }` |

### Two payment routes, never added together

```
pool path:    accrued → paid_to_rider          (the platform pays the rider)
branch path:  accrued → paid_to_pharmacy → paid_to_rider   (the pharmacy pays the rider)
```

`awaiting_from_pharmacy_ghs` is **never** folded into `available_ghs`. The
platform has already paid that out to a pharmacy and cannot pay it twice;
adding them would show a rider a balance the platform does not owe.

Each earnings row carries `payment_state`, `payment_state_label`,
`collect_from` (the pharmacy, while the branch path is mid-handoff),
`collect_note`, `paid_to_pharmacy_on` — **that date is the rider's evidence when
they go and ask** — and `can_confirm_received`.

A bare "Paid" is the trap: on the branch path the money is at the pharmacy, and
a rider reading "Paid" believes it is in their hand.

### `payouts/request/` is honest about what it is

It raises the request an admin sees when building the next batch. It does not
send money, and the app says so: *"Asking puts you on the next payout batch. It
does not send money by itself — an admin runs the batch."* Pretending otherwise
inside a tap would be a promise the platform cannot keep.

**`amount_ghs` is optional and omitting it still means "all of it"**, which is
what every caller before board 17 did. A rider who needs GH₵ 100 today and
would rather leave the rest accruing can now ask for part of it. Asking for more
than is payable is **refused with the figure in the message**, never silently
clamped: a rider who asked for GH₵ 300 and was paid GH₵ 180 without being told
reads that as being short-paid. The response carries `requested_ghs`,
`payable_ghs` and `remaining_ghs` so the app never does the subtraction itself.

### `confirm-received/` is the other half of §8.3

`received: false` is the point of it. The pharmacy's "Mark rider paid" is
otherwise the only record there is, and a rider who was never paid has nowhere
to say so. A dispute raises a **critical** incident an admin sees; it does
**not** reverse the pharmacy's record, because the platform was not in the room
and cannot know which of them is right. The response says that, and the app
must not imply a refund. Before anybody has claimed to pay (`accrued`), there
is nothing to confirm and the endpoint 400s.

### `payout-accounts/`

Saving **clears `is_verified`**: an admin verified the numbers they were shown,
and these are different numbers. Keeping the tick through an edit would be the
one way to point a verified rider's wages elsewhere with nobody looking. The
rider is told that *before* they edit (`change_note`), not after.

A **bank account is not paid by the batch** — the platform sends to mobile
money only (`note`). Mobile money needs a number and a network; a bank needs a
name and an account number. `networks` is served; banks are typed, because a
bank list in the client goes stale the first time two merge.

`blocked_reason` says why the next batch would pass this rider over, before
they ask.

### `performance/`

Measured, not graded. Four metrics — `deliveries`, `acceptance`, `on_time`,
`rating` — each with its **denominator** in `meta` ("12 of 14 offers"). A rider
arguing with a number has to see what it was divided by, or "92% acceptance" is
just the app's opinion. A new rider's rating is `"—"`, never `0.0`.

An offer that **rang out** is counted apart from one the rider turned down
(`offers.expired` vs `offers.declined`). Averaging the two into one
"reliability" would punish a rider for being mid-delivery when the phone rang.

---

## 6a. Incentives — the ladder, the week and the streak

| Method | Path | Notes |
|---|---|---|
| GET | `incentives/` | the campaign, today's ladder, this week, the streak, the ledger |
| GET | `help/topics/` | board 20's answers, **served** |
| POST | `sos/` | everything optional; raises a `CRITICAL` incident |

Admin side:

| Method | Path | Notes |
|---|---|---|
| GET / POST | `admin/delivery/incentives/` | campaigns, each **with its cost forecast** |
| GET / PATCH | `admin/delivery/incentives/{id}/` | one campaign and its ladder |
| GET / POST | `admin/delivery/incentive-awards/` | the ledger; `approve` / `void` |

### What makes a trip count

A delivery counts when it was delivered **inside the peak window, in local
time**, in one of the campaign's zones, and — if `express_only` — was express.
Counted and completed are served separately and both are shown: a rider who
delivered eight bags and reads "3 counted" needs to know the other five were
outside the window, not that the app lost them.

### The ladder is a lookup, not a sum

A rider on 12 trips earns the 11–13 rung, **not every rung below it**. That is
the only reading under which "4 more to go" means anything, and the other
reading pays GH₵ 410 where GH₵ 130 was promised.

### The weekly figure is a top-up *to*, not an addition

GH₵ 320 of dailies against a promised GH₵ 400 week owes **GH₵ 80**. If the
dailies already cleared the figure the top-up is nothing — that is what a floor
is. Getting this wrong pays every qualifying rider a second GH₵ 400 a week, and
it would do so silently, because every screen would still render.

### Only one campaign runs

If two rows are active the newest wins and the rest are ignored. Bonuses are
never stacked: two live ladders means a rider cannot answer "how many more?"
with one number and an admin cannot answer "what will this cost?" at all.

### Nothing here pays anybody

The nightly `delivery.incentive_accrual` task writes an award as `ACCRUED` and
stops. An admin approves it onto a batch, exactly as a delivery's net is —
and "approved" is not "paid", which the response says in as many words. The
task runs at 01:15 on **yesterday**, because a day's trips are only final once
the day is over, and it is idempotent: a re-run after a late-finishing delivery
**updates** the award rather than adding a second one or leaving the first
answer standing.

### The forecast travels with the campaign

Every campaign row carries what it would have cost over the last seven days of
real deliveries. Same principle as `DeliveryPricingExample` on the pricing
screen: an admin sees the consequence of a number before they save it. A tier
that looks generous and a tier that bankrupts the week look identical on a form.

### The streak

Consecutive deliveries with no cancelled job between them. An offer never taken
is not a break, and neither is a day off — a streak a night's sleep resets is a
punishment rather than an incentive.

## 6b. The open board — branch-first, then claimable

| Method | Path | Notes |
|---|---|---|
| GET | `offers/board/` | every bag this rider could claim, nearest counter first |
| POST | `offers/board/{job_id}/claim/` | 200 won · **409 taken** |

The cascade offers one rider at a time, which is right where rider supply is
dense and harmful where it is thin. So a branch's own riders keep their
`own_first_handover_seconds` of exclusivity — that is a commitment to pharmacies
— and when the chain runs out the bag lands on a board any eligible rider can
claim.

**Nothing is taken from the dispatcher.** A job on the board is still
`WAITING`, still carries its "offer chain ran out" event, still sits on the
admin screen. `open_board_at` is a second door to the same room, and it is
cleared the moment the bag has a rider, whichever door it came through.

Ranked nearest-first but **not nearest-only in visibility** — that is the whole
difference from a cascade. A rider sees a job 9 km away and may take it; the
ranking only decides what they read first. Their own `max_pickup_km` still
applies, a branch that blocked them still blocks them (checked on the claim as
well as the list, since a claim need not have come from the list), and **a rider
who already passed does not see it again**: the board is a second chance for
riders the chain never reached, not a second ask of the rider who said no.

A board card is deliberately the **same shape as an offer card**, with two
differences: `claim_mode: "open_board"`, and no countdown. A board job is not
ringing, so there is nothing to count down, and a timer that is not running
would be the clearest possible lie about how long a rider has.

## 7. What is still not built

| # | Thing | State |
|---|---|---|
| 1 | Rider-settable `dispatch_scope` (§6.1) | no model field; served read-only |
| 2 | Masked relay number for the customer | no relay service; the real number is sent, flagged |
| 3 | Map and turn-by-turn on board 12 | app side |
| 4 | Rider boards 07–21 dark variants | app side |
| 5 | In-app chat (board 13) | **no endpoint at all** — the app hands off to SMS and says so |
| 6 | Proof-of-delivery photo on `delivered/` | `rides/{id}/proof/` exists and takes it separately; the app does not call it |
| 7 | Per-minute, peak, zone and waiting components of the rate card (§7.0) | the pipeline is specified; the card is still base + per-km + express + minimum + rounding-free |

**Closed since the last revision**, and listed so nobody re-raises them:

| Was | Now |
|---|---|
| A surge added mid-ring never reached the live offer | `OFFERING` is repriced too, per rider so each rate applies, and the countdown is deliberately not restarted. §7.0b |
| `platform_fee_percent` was one field where §7 requires two | split in `delivery/0016`, with the old name still served and writable as a mirror of the pool rate. §7.0a |


**Live-SMS gotcha:** FlashSMS currently answers
`Sender ID "AYP" is on hold because it was used for OTP messages without an OTP URL`.
`FLASHSMS_SENDER_ID_OTP` appears unset, so sign-in codes fall back to the
general sender, which is on hold. **Rider sign-in codes will not deliver until
an OTP URL is added under that sender ID in the FlashSMS dashboard.** The
endpoint reports this honestly as `sms_sent: false`; no amount of app work
clears it.
