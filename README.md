# AYP RIDE

The rider app for **AskyourpharmGH** deliveries. Expo + React Native +
TypeScript.

A rider signs in, goes online, receives delivery offers from pharmacies near
them, carries the bag, hands it over against a code, and gets paid — with the
fee broken down in full at every step.

## Getting started

```bash
npm install
cp .env.example .env     # point it at the backend — see the comments in it
npm start                # Metro on :8040, then press i or a
```

The backend is a separate Django REST project. `.env` carries both hosts and
the app picks between them at runtime: a dev bundle takes
`EXPO_PUBLIC_API_BASE_URL_DEV`, a release takes `EXPO_PUBLIC_API_BASE_URL_PROD`,
and `EXPO_PUBLIC_API_BASE_URL` overrides both. On a physical device `localhost`
is the device itself, so use a LAN IP, a tunnel, or `adb reverse`; on the
Android emulator a loopback URL is rewritten to `10.0.2.2` for you.

Metro reads `.env` once, at start — after editing it, restart with
`npm run start:clear`. The Google Maps keys in it are native config and need a
rebuild (`npm run ios` / `npm run android`), not a Metro restart.

## Where things are

```
src/
  app/            expo-router routes — one per design board (see CLAUDE.md)
  lib/            API modules, one per domain, plus the HTTP + shape layer
  context/        the session
  components/     the shared UI kit
  theme/          design tokens, extracted from the boards
designs/claude/   the 37 design boards this app is built from
docs/             the delivery contract, shared with the other three surfaces
```

## Two things to read first

- **`docs/rider-app-and-delivery-management.md`** — the shared contract.
  Documents, the vehicle matrix, dispatch scope, offer routing, the fee rate
  card, and how a rider actually gets paid (it is not one route — it is two).
- **`CLAUDE.md`** — the conventions, the board-to-route map, and an honest build
  queue of what is not finished.

## Status

The foundation, the API layer and eighteen screens are built against the
contract. The contract itself is **awaiting backend** — every endpoint is
specified, none is implemented. The map, swipe gestures, push notifications and
live chat are still to come; `CLAUDE.md` lists them.
