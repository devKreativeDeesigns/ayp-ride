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
user (`user.rider_profile`) — **not** the role. `UserRole.RIDER` does exist
(`accounts/0034`), and the notification channels now read it (§6d), but it
grants nothing on its own: every rider endpoint still resolves the `Rider` row
and refuses a user without one. A role check is not a substitute.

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

`tokens` is `null` **only** on that last row — an unknown number, which has no
rider to sign in as. Any row the platform knows gets a pair.

There used to be a fifth outcome, "rider row with no login", which answered
`tokens: null` and a `note` reading *"Your rider record has no login yet.
Contact support."* It was not an edge case: **nothing on the platform ever set
`Rider.user`**. Not `rider_create_service`, not `approve_rider`, not the admin
screens. Every rider on the platform hit it, and the app could not get past its
own sign-in screen. `rider_auth_service.ensure_rider_user(rider)` now makes the
account on the spot, and three things about it are decisions rather than
details:

- It is a **dedicated account**, `rider-{reference}@riders.askyourpharmgh.com`
  with role `rider` and `set_unusable_password()`, never an existing customer
  user who happens to share the number. A rider OTP must not mint a session on
  somebody's shopping history. `phone_number` is left blank on it so it cannot
  collide with `unique_user_phone_number_when_set`.
- It is made **on application, not on approval**. `apply` tells the rider to
  upload documents next, and that endpoint is `IsAuthenticated` — withholding
  the token until support approves them makes the instruction impossible to
  follow.
- It is **idempotent**: signing in twice does not make a second account.

So `apply` → 201 carries `tokens` too. The app's apply screen reads them and
goes to the document queue; a `null` there is what used to strand a new rider
on a form that would refuse to be submitted again.

### `access` — the one object the app branches on

```jsonc
{
  "state": "unknown | approved | waiting | suspended | rejected",
  "label": "Waiting on approval",
  "can_ride": false,
  "can_apply": false,
  "note": "Support still has to check 2 of your documents.",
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
- `rating_label` — the star rating, **pre-formatted** (see below)

### `rating_label` — render the string, do not compute it

`"4.2"`, or **`"—"` when nobody has rated them**. Added so the profile header
can be drawn from one payload: the screen used to reach into `performance/`
and pull the metric whose `key === "rating"`, which meant a much heavier
request for one string and a blank rating whenever that payload failed for
reasons nothing to do with the profile.

It is the mean of the rider's `DeliveryRating.stars` rows — **the same source
and the same formatting board 16 uses** — so `rating_label` and the
performance board's `rating` metric are the same string by construction. A
test pins that equality.

**It is not `rider.rating`.** That column is also served, under its own name,
and the two can disagree: `job_service` folds each new star into the stored
average incrementally (which drifts, and cannot undo a re-rate at all) while
`customer_views` recomputes it from the rows. Draw the header from
`rating_label`; `rating` is the stored column and is the older number.

Nothing is invented. There is no `"5.0"` for a rider with no ratings, no
`"New"` standing in for a number, and an exact half does not round in the
rider's favour (`:.1f` is half-to-even, so 4.25 is `"4.2"`). An unrated rider
gets the dash, which is the honest outcome.

```jsonc
"offer_eligibility": {
  "can_receive_offers": false,
  "reason_code": "offline",          // status_pending | offline | ok
  "reason": "You are offline. Go on shift to start getting offers.",
  "blocking_documents": [],
  "expiring_soon": [{ "kind": "insurance", "label": "Motorcycle insurance",
                      "expires_on": "2026-12-20", "days_left": 6 }]
}
```

This mirrors `rank_candidates`, which offers to **approved, online** riders
only. Documents are not a dispatch gate today; approval is. Telling a rider
their documents are blocking them, when the real block is approval, sends them
to re-shoot photographs that are already on file.

### `dispatch_scope` is read-only — but availability is not

`{ dispatch_scope, dispatch_scope_label, dispatch_scope_locked: true, dispatch_scope_note }`.

Derived from `Rider.pool`, and still **not rider-settable**. That is a pricing
decision as much as a dispatch one: the pool a rider sits in decides which
`platform_fee_percent_*` their deliveries are charged at (§7.0a), so a rider who
could flip it could move themselves off the branch rate and the pharmacy they
ride for would find out from its invoice.

**What *is* theirs, since `delivery/0018`, is which of the two sources they are
taking work from today.** `Rider.pool` is *membership*; `accepts_pool_offers`
and `accepts_branch_offers` are *availability*, and those are two switches the
rider owns — see "The two source switches" below. "I am on the Osu roster" and
"I want Osu's bags this afternoon" are not the same statement, and until those
fields existed a rider could only make the first one, by ringing support.

§6.1 of the requirements doc describes a rider widening their own *pool*. That
is still not built and should not be: the switches answer the need behind it
without moving anybody's fee rate.

**Three settings, three owners.** The roster is support's. The two switches and
the distance are the rider's. Read the next two sections before concluding the
app has nothing to offer a rider here.

### The pickup radius is the rider's own, and it is built

| Method | Path | Body / returns |
|---|---|---|
| GET | `me/radius/` | the payload below |
| PATCH | `me/radius/` | `{ "max_pickup_km": <decimal 1–20, or null> }` → the same payload plus `saved_note` |

`Rider.max_pickup_km` (`delivery/models.py`, shipped in migration
`delivery/0013`), with the property alias `pickup_radius_km`, the serializer
`RiderPickupRadiusSerializer`, and `presenters.rider_pickup_radius_payload`.
The same block is nested in the profile as `rider.pickup_radius`, so a screen
that already has the profile needs no second call.

```jsonc
{
  "km": 8.0,                 // the number to draw — the rider's own, or the platform's
  "is_set": false,           // false ⇒ `km` is the platform's, not a rider choice
  "min_km": 1,
  "max_km": 20,
  "step_km": 0.5,
  "platform_km": 6.0,
  "platform_label": "The platform offers at 6 km",
  "tone": "BALANCED",        // VERY TIGHT · NARROW · BALANCED · WIDE · VERY WIDE
  "tone_note": "Most riders sit here. A steady flow without long runs in.",
  // Switches since `delivery/0018`, not lamps. Same rows as `me/sources/`.
  "sources": [
    { "code": "platform", "label": "Platform pool", "on": true,  "can_toggle": true,  "note": "…" },
    { "code": "pharmacy", "label": "Osu Pharmacy",  "on": false, "can_toggle": false, "note": "…" }
  ],
  "note": "A request from further out than this is never sent to you. It is not declined on your behalf — you simply never see it.",
  "locked_note": "Support decides which roster you are on. What you take, and how far you ride for it, is yours."
}
```

**It is a hard filter, not a weight.** `dispatch_service.rank_candidates`
and `board_service.claimable_for` both `continue` past a job further out than
`max_pickup_km`: it is never offered and never appears on the open board. So
the served `note` is literally true, and the app must render it rather than
implying a declined offer.

**Both numbers are shown on purpose.** A rider who sets 3 km while dispatch
offers at 6 km has halved their own work, and `platform_label` beside `km` is
the only honest way to tell them. The platform's radius is a **ceiling**: a
rider narrows their range, never widens it past what dispatch is already
offering, because the bags outside it are not being offered to anybody.

**An absent key and an explicit `null` are different things.**
`max_pickup_km` is `required=False, allow_null=True`, and the view checks
membership, not truthiness:

| Body | Result |
|---|---|
| `{ "max_pickup_km": 4 }` | sets 4 km |
| `{ "max_pickup_km": null }` | **clears it** — follow the platform again, `is_set: false` |
| `{}` (key absent) | **400** `{ "max_pickup_km": "Send the distance, or null to follow the platform." }` |
| `{ "max_pickup_km": 45 }` | 400 — outside 1–20 |

`null` is a real value here. Without it a rider who once set 4 km could never
go back to following the platform, so an app that omits the key to mean "clear
it" gets a 400 and an app that sends `0` gets a validation error.

**AYP RIDE no longer sends `null`.** The endpoint still accepts it and
`is_set: false` is still served, but the rider app's *Follow the platform
instead* link is gone. It made the single most consequential number on the home
sheet ambiguous — a rider reading "6.0 km" could not tell whether that was their
own answer or the dispatcher's, the figure moved under them whenever dispatch
was retuned, and a rider who had deliberately narrowed to 3 km could undo it
with one tap and no confirmation. The `platform_km` marker on the slider track
already carries the comparison, which is the part a rider needs. In practice
`is_set` is now false only before a rider's first save.

### The two source switches

| Method | Path | Body / returns |
|---|---|---|
| GET | `me/sources/` | `{ sources[], locked_note, saved_note: "" }` |
| PATCH | `me/sources/` | `{ "accepts_pool_offers"?: bool, "accepts_branch_offers"?: bool }` → the same payload with `saved_note` |

`Rider.accepts_pool_offers` and `Rider.accepts_branch_offers`
(`delivery/0018`), the serializer `RiderOfferSourcesSerializer`, the presenter
`presenters.rider_offer_sources` and the view `RiderOfferSourcesView`. Both
default to **True**, and the migration adds no data step because that default is
exactly the work every existing rider already had.

```jsonc
{
  "sources": [
    {
      "code": "platform",
      "label": "Platform pool",
      "on": true,
      "can_toggle": true,
      "note": "AskyourpharmGH's own deliveries, and any pharmacy in your region."
    },
    {
      "code": "pharmacy",
      "label": "Osu Pharmacy",          // or "Your pharmacy" with no roster
      "on": false,
      "can_toggle": false,              // false ⇒ no roster; nothing behind the switch
      "note": "You are not on a pharmacy's roster, so there is no counter sending you bags. Support adds you to one."
    }
  ],
  "locked_note": "Support decides which roster you are on. What you take, and how far you ride for it, is yours.",
  "saved_note": "Taking work from Platform pool and Osu Pharmacy."   // "" on a GET
}
```

**They are hard filters, exactly like the radius.** `rank_candidates` and
`claimable_for` both `continue` past a job whose source the rider has switched
off — on the chain *and* on the open board. A bag they have switched off is not
sent and declined; it is not sent. A request a rider has to turn down is still a
request that woke them up and still a decline on their record.

**`can_toggle` is served, never inferred.** A rider on the platform pool has no
counter, so there is nothing for the second switch to turn on. The row is still
served, with `note` saying why, because a row that vanishes is a feature a rider
cannot see to ask about. The app draws it dimmed with a `NO ROSTER` chip.

**Both off is a 400, with a sentence to render.**

| Body | Result |
|---|---|
| `{ "accepts_pool_offers": false }` | sets it; the other key is left alone |
| `{}` | **400** — an empty body answering 200 is a switch that does not move |
| last source off | **400** "Keep at least one source on, or no delivery can reach you. Go offline instead if you are stopping for the day." |
| `{ "pool": "platform" }` | ignored — `Rider.pool` is not settable here, ever |

A rider with no source on is online, eligible, paid up and will never ring,
which from the saddle is indistinguishable from a phone that has stopped
working. The app must **not** pre-empt this by disabling the last live switch:
then the rider presses something dead with no explanation. Send the PATCH, show
the served refusal.

**One key per tap.** The app sends the row the rider touched and the backend
fills the other from what it holds. Restating both makes every tap a write of a
value the screen read some seconds ago, which is how a stale screen quietly
undoes the other switch.

**A claim is not re-checked against these switches**, deliberately — unlike a
`BranchRiderBlock`, which is somebody else's decision and is re-checked inside
`claim()`. The switches are the rider's own answer about what is *sent* to them;
a rider arriving with a job id in hand is reaching for that bag on purpose.

### `photo_url`

There is no photo field on a rider — the driver's photograph is one of the
documents, so `photo_url` is that row's signed URL.

### Changing the vehicle **class** is its own endpoint

| Method | Path | Body |
|---|---|---|
| PATCH | `me/vehicle/` | details only — plate, brand, model, colour, bike name, year. **Ignores `vehicle_type`** |
| POST | `me/vehicle/class/` | `{ vehicle_type, vehicle_plate?, vehicle_brand?, vehicle_model?, vehicle_colour?, bike_name?, year_of_make? }` |

The split is the safety argument, not tidiness. `vehicle_type` decides
`required_document_kinds()` — a car owes a roadworthy, a bicycle owes no
insurance — so a class accepted alongside a colour change would leave a rider
**approved against papers their new class does not require**. `me/vehicle/`
therefore goes on silently ignoring a `vehicle_type` in its body, exactly as it
did before this endpoint existed; nothing about that path changed.

The new vehicle's details ride along in the same request. The plate and model
on the record describe a vehicle the rider no longer has, and leaving them
there would have the customer's tracking card name the wrong car at the door.
`vehicle_plate` is **required for `motorcycle` and `car`, not for `bicycle`** —
the same rule, in the same words, as the apply form
(`"A motorcycle or car needs its plate number."`). Read the per-class split
from `vehicle-options/`'s `required_fields`, never from a second copy of it
in the app.

Four things happen together, and they only make sense together:

```jsonc
{
  "profile":   { /* the whole rider_app_profile, same object as me/ returns */ },
  "documents": { /* the whole checklist, same object as GET documents/ returns */ },
  "vehicle_type": "car",
  "vehicle_type_label": "Car",
  "previous_vehicle_type": "motorcycle",
  "previous_vehicle_type_label": "Motorcycle",
  "status": "pending",
  "status_label": "Waiting on approval",
  "unverified_kinds": ["insurance", "licence", "roadworthy", "vehicle_photo"],
  "newly_required_kinds": ["roadworthy"],
  "note": "You now ride a car. Your vehicle papers need uploading again for the new class, and the platform has to approve them before you can take jobs."
}
```

`message` is `"Vehicle class changed."`. Refusals are DRF-native —
`{ "detail": … }` for a state, `{ "vehicle_plate": … }` for a field:

| Case | Served |
|---|---|
| A bag in hand | `"Finish the delivery you are carrying before you change your vehicle."` — the same sentence going off shift uses |
| Already that class | `"You already ride a motorcycle."` |
| Plate missing on an engine class | `{ "vehicle_plate": "A motorcycle or car needs its plate number." }` |

**`status` goes back to `pending`, and that is the point.** Documents are not
a dispatch gate today — approval is (see `offer_eligibility` above) — so
leaving the rider `approved` through a class change would let them take car
jobs on motorcycle cover, with the gap visible only on a checklist the
dispatcher never reads. `approved_at` and `approved_by` are cleared with it:
they referred to a vehicle the rider no longer has. The transition is logged
on the rider's own `RiderAdminAction` trail under kind `vehicle_class`
(`delivery/0017`), which is what the office reads to answer "why did this
approved rider go back to pending?".

**The profile comes back inline because `me/` would 403 after this call.**
`/v1/rider/me/` refuses anyone not approved, by design — it is the work card.
So the app must not re-read `me/` on success; it has the profile already, and
thereafter reads standing from `auth/status/`, exactly as it does on any other
403.

**Verification: un-verified, never deleted.** `vehicle_photo`, `insurance`,
`roadworthy` **and `licence`** lose `is_verified` and **keep their files**.
The licence is in that set because the DVLA writes a licence per class — a
Ghana motorcycle licence does not cover a car — and
`required_document_kinds()` already treats it as class-bound by dropping it for
a bicycle; a verified motorcycle licence left ticked after a switch to a car is
the platform asserting it has seen a car licence it never saw. `ghana_card` and
`profile_photo` keep their verification: identity is the same person and the
same card whatever they ride, and re-checking them would only make a rider
re-photograph an unchanged document.

**Rows the new class no longer needs are kept, not deleted.** They simply stop
being asked for. A rider who switches back should not re-upload a licence, and
deleting a rider's own uploads on a self-service tap is the one step here that
cannot be undone.

**No blank `RiderDocument` rows are created** for the newly required kinds, and
the app must not expect any. `presenters.rider_document_rows` builds the
checklist from `document_kinds_for(rider.vehicle_type)` at read time, so the
new class's papers appear as `required: true, has_file: false` the moment
`vehicle_type` changes. A row with no file would be state that the counting
properties (`documents_on_file`, `documents_complete`) and the admin sheet
never expect.

---

## 3. Documents

| Method | Path | Notes |
|---|---|---|
| GET | `documents/` | `{ documents, complete, missing, awaiting_back, photos_required, photos_on_file, photos_label, note }` |
| POST | `documents/` | multipart: `kind`, `file`, `side?`, `file_back?`, `reference_number?`, `detail?`, `expires_at?` |
| GET | `vehicle-options/?vehicle_type=` | the catalogue |

**Not** `/v1/delivery/riders/<id>/documents/` — that is the pharmacy hub's
endpoint, for a pharmacist uploading on behalf of their own rider. A rider
calling it is 403ed, because a rider is not staff of the pharmacy they ride for.

One row per *kind this rider's vehicle needs*, uploaded or not: a list of what
exists cannot show what is missing, and "what is missing" is the only question
an applicant has. Fields: `kind, label, hint, required, detail,
reference_number, reference_label, wants_reference, verified, has_file,
filename, file_url, uploaded_at, expires_at, expiring_soon`, and — for the
two-sided kinds — `two_sided, front_label, back_label, front_hint, back_hint,
has_back, file_back_url, complete, missing_side, side_note`.

### A document is one row and up to two files

`ghana_card` and `licence` are **two-sided**: one `RiderDocument` row holds a
front in `file` and a back in `file_back`. `side` on the upload says which one
the attached `file` is; it defaults to `"front"`, and a `side` the kind does
not have is a 400 rather than a silent overwrite. The row is not `complete`
until both are in, and `complete` — not `verified` — is what the checklist
gates on: asking a rider to wait for a human before the screen will let them
leave is a screen that cannot be finished.

`missing_side` and `side_note` are served, so "Still wanted: the back." is the
backend's wording and not the client's guess. `photos_label` counts files, not
rows: a motorcycle rider owes **eight photographs across six documents**.

Two kinds are **vehicle-aware**, named for the class the rider picked at
sign-up: `vehicle_photo` ("Photo with your car", "Photo with your
motorcycle"…) and `insurance` ("Car insurance", "Motorcycle insurance"…).
Both fall back to a generic — "Photo with your vehicle", "Vehicle insurance"
— where no class is in hand, such as an admin screen listing every kind.
Never the model's own choice label there: "Photo with the bike" is wrong for
most of the fleet. A rider who chose Car and is then asked for "motor
insurance" has to stop and work out whether that means them.

Kinds, verbatim: `ghana_card`, `licence` (**not** `drivers_licence`),
`insurance`, `vehicle_photo`, `roadworthy`, `profile_photo`.

Three rules:

1. **The number printed on the card goes up with the photograph**, for the
   two kinds that carry one: **`ghana_card` and `licence`, and no others**
   (`wants_reference` says so). An approver compares the two, so a mismatch is
   the signal; typed in one place and photographed in another, there would be
   nothing reconciling them. The serializer **refuses the front without it**
   — `{"reference_number": "Type the card number, as printed."}` — so a
   client that treats the field as optional buys a 400 per picture. Only with
   the front: the back on its own is a second picture of a card whose number
   is already on the row.

   `insurance` and `roadworthy` were in that set and are deliberately out of
   it. Both are a certificate photographed whole, so the number an approver
   wants is already in the picture they are looking at; asking a rider to
   transcribe a policy number off a windscreen sticker added two fields that
   *blocked* the upload and earned nothing. They are photographs and nothing
   else.
2. **Re-uploading clears the tick.** An approver verified the image they saw.
3. `file_url` is a short-lived signed URL. Identity documents are never cached
   on the device (`cachePolicy="none"`).

`vehicle-options/` serves the brand → model tree, the year span, the colour
swatches, `required_fields` / `optional_fields` per class, and — for the
`vehicle_type` in the query — the `documents` that class owes. A car owes a
roadworthy and a bicycle owes no insurance, so the matrix is not a fixed four
and never belongs in the client. Each `documents` entry carries `kind, label,
hint, two_sided, front_label, back_label, front_hint, back_hint,
reference_label, wants_reference, required`, which is enough for an apply form
to draw the capture tiles before the rider has an account.

### The file part is a `Blob`

A note for every client on this endpoint, because it fails in the most
misleading way possible. React Native's old `{ uri, name, type }` file object
is **rejected by the runtime's `fetch`** on Expo SDK 54+: it throws
`Unsupported FormDataPart implementation` before a request is made, which a
client that catches throws reports as "no connection" — on full bars, with
the server never having heard of the upload. Append an
`expo-file-system` `File` (which implements `Blob`) with an explicit filename
instead. Covered by `__tests__/documentUpload.test.ts`.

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

### `shifts/` — the shape the table only named

`{ "shifts": [...] }`, newest first, **capped at 60 rows** with no pagination:
there is no `count`, no `next`, and asking for page 2 gets the same 60. A
rider who wants their fourth month back has to be told the app does not have
it, not shown an empty list.

```jsonc
{
  "id": "…",
  "started_at": "2026-12-23T06:12:04+00:00",
  "ended_at": null,              // null ⇒ still open; see `is_open`
  "is_open": true,
  "minutes": 318,                // for an open shift, counted to *now*
  "duration_label": "5h 18m",
  "drops": 7,                    // DELIVERED inside this shift's window
  "net_ghs": "184.40",           // strings — GH₵ arithmetic is decimal
  "tips_ghs": "12.00"
}
```

Two traps in that payload:

- **`minutes` and `duration_label` on the open shift grow between reads.**
  They are computed against `timezone.now()`, so a refetch moves them. Do not
  diff them to detect a change.
- **`drops`, `net_ghs` and `tips_ghs` are counted by `delivered_at` falling
  inside the window**, not by which shift the job was accepted on. A bag
  accepted at the end of one shift and delivered in the next counts to the
  second. `net_ghs` here is the sum of `rider_net_ghs` and excludes tips,
  which is why `tips_ghs` is its own field — adding them is the app's job, and
  §6's rule about never computing a fee does not extend to adding two served
  totals for display.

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
customer waiting with nobody carrying it. Support decides whether to reassign.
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

It raises the request support sees when building the next batch. It does not
send money, and the app says so: *"Asking puts you on the next payout batch. It
does not send money by itself — support runs the batch."* Pretending otherwise
inside a tap would be a promise the platform cannot keep.

**`amount_ghs` is optional and omitting it still means "all of it"**, which is
what every caller before board 17 did. A rider who needs GH₵ 100 today and
would rather leave the rest accruing can now ask for part of it. Asking for more
than is payable is **refused with the figure in the message**, never silently
clamped: a rider who asked for GH₵ 300 and was paid GH₵ 180 without being told
reads that as being short-paid. The response carries `requested_ghs`,
`payable_ghs` and `remaining_ghs` so the app never does the subtraction itself.

### `confirm-received/`'s id is a **delivery job**, despite the path

The route is `payouts/<uuid:pk>/confirm-received/` and the view resolves that
`pk` as `DeliveryJob.objects.get(pk=pk, rider=rider)`. It is **not** a payout
id, a batch id or a `RiderPayout` row, whatever the `payouts/` prefix suggests.

The value to send is the **`id` on the earnings row** —
`presenters.rider_earning_row` serves `"id": str(job.id)`, and
`earnings.held.rows[]` serves the same value as `job_id`. Those agree with the
route today. Anything else — a payout-request id, a conduct `report_id` — makes
the lookup 404, which is indistinguishable from "that delivery is not yours".

Show the control only where `can_confirm_received` is true on the row: before
somebody claims to have paid, there is nothing to confirm or dispute, and the
endpoint 400s with `"Nobody has been paid for this delivery yet."`

### `confirm-received/` is the other half of §8.3

`received: false` is the point of it. The pharmacy's "Mark rider paid" is
otherwise the only record there is, and a rider who was never paid has nowhere
to say so. A dispute raises a **critical** incident support sees; it does
**not** reverse the pharmacy's record, because the platform was not in the room
and cannot know which of them is right. The response says that, and the app
must not imply a refund. Before anybody has claimed to pay (`accrued`), there
is nothing to confirm and the endpoint 400s.

### `payout-accounts/`

Saving **clears `is_verified`**: support verified the numbers they were shown,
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

## 6c. Conduct reports — what a pharmacy said, and the rider's answer

| Method | Path | Returns |
|---|---|---|
| GET | `conduct-reports/` | `{ reports, held_count, held_ghs, note }` — last 20, newest first |
| POST | `conduct-reports/{id}/respond/` | `{ response }` → the one refreshed card |

`reports[]` is `presenters.conduct_report_card(report, audience="rider")` —
**the same function the pharmacy and the admin read**, differing only in what
each may do next. That is deliberate: a report that reads differently to the
rider and to the admin is how two people end up arguing about different
sentences.

```jsonc
{
  "id": "…", "reference": "RCR-…",
  "status": "open", "status_label": "Open", "is_live": true,
  "kind": "late", "kind_label": "Late to the door",
  "job": { "id": "…", "reference": "DLV-…", "delivered_at": "…",
           "delivered_label": "14:22", "drop_area": "Osu" },
  "rider": { "id": "…", "reference": "RD-…", "name": "…", "initials": "YC",
             "rating": "4.8", "total_drops": 212 },
  "money": {
    "held_ghs": "28.40",          // string
    "is_held": true,
    "hold_expires_at": "…",
    "days_left": 4,
    "expires_label": "…",
    "hold_days": 7
  },
  "sides": [ /* both accounts, in the order they were given */ ],
  "decision": { "note": "", "decided_at": null, "decided": false },
  "can_answer": true,             // rider audience only
  "note": "This is the pharmacy's account, not a finding. Nothing is decided until support has heard you.",
  "balance_note": "A hold is on one delivery, never your balance. Everything else you have earned pays out as usual."
}
```

Three rules the screen has to respect:

- **The pharmacy's words are shown in full.** A rider told only that "a
  payment is held", without what was said about them, cannot answer — and an
  unanswerable accusation is the thing this whole mechanism exists to avoid.
- **A hold is on one delivery, never the balance.** `held_ghs` is that job's
  `rider_net_ghs`. Everything else pays out on the usual cycle, and
  `balance_note` says so in served words.
- **Answering does not lift the hold**, and the served success message says so:
  `"Sent. Support reads both accounts before deciding."` A screen that implies
  otherwise sets the rider up to be surprised twice.

`respond/` 400s with `{ "detail": … }` on a report that is no longer live.
`{id}` is scoped to the signed-in rider, so another rider's report is a 404,
not a 403.

---

## 6d. Notifications — the shared endpoints, not a rider set

There is **no `/v1/rider/notifications/`**. Rider alerts are served by the
platform-wide notification endpoints, mounted at `/api/v1/notifications/`:

| Method | Path |
|---|---|
| GET | `` (the list) — `{ count, next, previous, results }`, `?archived=1`, `?page_size=` (max 100) |
| GET | `unread-count/` — `{ count }` |
| POST | `{pk}/read/` — the row, plus a recomputed `unread_count` |
| POST | `read-all/` — `{ updated }` |
| POST | `{pk}/archive/` — archives **and** marks read |
| POST | `devices/register/`, `devices/unregister/` — the FCM token |

`{pk}` is an **integer**, not a UUID: `Notification` uses an auto primary key,
unlike almost everything in `delivery/`.

Every one of these is scoped to `request.user` with **no role check at all** —
a rider is served their own rows for the same reason a customer is, because
the queryset is filtered by user and nothing else. So the rider app needs no
rider-specific endpoint and should not wait for one.

**`unread-count/` and the list do not agree, and this is a real bug to code
around.** The list filters `is_archived=False`; `unread-count/` does not filter
`is_archived` at all. An archived-but-unread row therefore counts toward the
badge while being absent from every list the app can draw, so the badge shows
a number the rider cannot clear by reading anything. `{pk}/read/`'s own
`unread_count` *does* exclude archived rows, so the two disagree in the same
session. Prefer the count returned by `{pk}/read/`, or recount from the list,
and treat `unread-count/` as an upper bound. (`read-all/` likewise marks
archived rows read, which is the one thing that clears the discrepancy.)

Notification kinds a rider receives, all now in `Notification.TYPE_CHOICES`
(`notifications/0020`): `delivery_offer`, `delivery_update`,
`delivery_payment`, `delivery_conduct_report`, `rider_ops`. Each carries the
same string in `data.type`, so the app can route on `data.type` without
parsing the title.

**Push to riders was silently dead until now.** `should_send_push()` returned
true only for customers and staff, so any rider notification that did not pass
`send_push=True` by hand wrote an in-app row and sent **nothing** to the
device — both conduct-report call sites, and every rider ops action whose
`via_push` was false. `UserRole.RIDER` is now in the push set
(`notifications/channel_delivery.py`). Riders are deliberately **not** in the
SMS set: `ensure_rider_user()` leaves `User.phone_number` blank on purpose so
the rider login cannot collide with the customer who owns that number, and the
real number lives on the `Rider` row. Which number a rider is texted on is a
decision nobody has taken, so no SMS is attempted and
`RiderAdminAction.sms_accepted` now records that truthfully rather than
echoing the admin's intent.

---

## 7. What is still not built

| # | Thing | State |
|---|---|---|
| 1 | Rider-settable `dispatch_scope` (§6.1) | no model field; served read-only, because the pool decides the fee rate. **Two settings next to it are the rider's and are built**: the pickup *radius* and the two *source switches* — §2 |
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
| The rider-settable pickup radius was undocumented here, and §2 read as though nothing about dispatch reach was theirs to set | built since `delivery/0013` and specified in §2 — a hard filter in `rank_candidates` and `claimable_for` |
| Push notifications never reached a rider | `UserRole.RIDER` added to the push set. §6d |
| Five rider notification kinds were absent from `Notification.TYPE_CHOICES` | added in `notifications/0020`. §6d |
| `RiderAdminAction.sms_accepted` recorded an SMS that was never sent | records the outcome, not the intent. §6d |
| Changing the vehicle class had no flow — `me/vehicle/` refused `vehicle_type` and nothing else accepted it | `POST me/vehicle/class/`, with the document set re-derived and the rider back to `pending`. §2 |


**Live-SMS gotcha:** FlashSMS currently answers
`Sender ID "AYP" is on hold because it was used for OTP messages without an OTP URL`.
`FLASHSMS_SENDER_ID_OTP` appears unset, so sign-in codes fall back to the
general sender, which is on hold. **Rider sign-in codes will not deliver until
an OTP URL is added under that sender ID in the FlashSMS dashboard.** The
endpoint reports this honestly as `sms_sent: false`; no amount of app work
clears it.
