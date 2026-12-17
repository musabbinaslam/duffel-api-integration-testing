# Parwaz Travel

Flight booking portal for a Pakistani travel agency. Two separate apps in one repository:

| Folder      | What                                 | Runs on               |
| ----------- | ------------------------------------ | --------------------- |
| `backend/`  | Node 22 + Express 5 + TypeScript API | http://localhost:4000 |
| `frontend/` | React 19 + Vite 8 + TSX              | http://localhost:5173 |

The browser only talks to the backend. The backend talks to Duffel (flights) and keeps bookings in a local JSON file
(development) or Firebase Firestore (staging and production).

## Start

Needs **Node 22.12 or newer**.

```bash
npm install
cp backend/.env.example backend/.env     # then put your duffel_test_ token and an admin key in it
npm run dev                              # starts backend and frontend, each with its own coloured log prefix
```

Open http://localhost:5173. The status card at the top shows whether the backend, Duffel and the data store are reachable.

Run one side only: `npm run dev:backend` or `npm run dev:frontend` (or `npm run dev` inside either folder).

## Commands (from the root)

| Command                             | Does                                                                  |
| ----------------------------------- | --------------------------------------------------------------------- |
| `npm run dev`                       | Backend and frontend together, as two processes                       |
| `npm test`                          | All tests (backend uses a fake Duffel, no token needed)               |
| `npm run lint` / `typecheck`        | ESLint and TypeScript on both                                         |
| `npm run build`                     | `backend/dist` and `frontend/dist`                                    |
| `npm run smoke:duffel -w backend`   | Checks your real Duffel token: search, offer, seat map. Books nothing |
| `npm run test:firestore -w backend` | Store tests on the Firestore emulator (needs Java 21+)                |

## Folder map

```
architecture/adr/     why things are built the way they are
docs/                 setup, API reference, Duffel notes
backend/
  src/config/         env checking (refuses to start with bad settings)
  src/lib/            money (integer minor units), Duffel client, errors, logger
  src/store/          memory | file | firestore, one interface
  src/modules/        health, flights, pricing, bookings, settings, admin
  src/middleware/     validation, errors, admin key, rate limits
  tests/              vitest + supertest, fake Duffel server
  scripts/ tools/     seed settings, Duffel smoke test, order inspector
  deploy/             PM2, nginx, Dockerfile examples
  firebase.json, firestore.rules, firestore.indexes.json, storage.rules
frontend/
  src/api/            fetch client and endpoints
  src/features/       home, booking, manage, admin (pages)
  src/components/     layout and UI pieces
  src/lib/ styles/ types/
```

## Status

- Phase 0 (project setup) and Phase 1 (backend core): done.
- Phase 2 (React screens): the booking flow is done (`/book/:offerId` → e-ticket at `/booking/:ref`). Manage booking,
  admin and search improvements are still placeholders.
- Phase 3: staff and customer sign-in (replaces the temporary `x-admin-key`). Phase 4: payment gateway.

## prototype/

The first version: one HTML page plus a zero-dependency Node proxy (`prototype/server.js`), used to test the full
Duffel flow end to end. Kept for reference; see `prototype/README.md`. New work goes in `backend/` and `frontend/`.

Never commit `backend/.env` or `backend/firebase-service-account.json`. Both are git-ignored.
