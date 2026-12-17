# Hand-off prompt

Paste everything below the line into a new chat (for example Claude Code running on your own computer, opened in this
repository's folder). It describes the project, what is done, how to run it and what comes next.

---

You are continuing work on **Parwaz Travel**, a flight booking portal for a Pakistani travel agency, in the GitHub
repository `musabbinaslam/duffel-api-integration-testing` (default branch `main`). I have cloned it and opened you in
its folder on my own computer. Read `README.md`, `docs/` and `architecture/adr/` first, then check the project runs
before changing anything.

## What the project is

- The agency sells flights now, and later hotels, Umrah packages, visas and tours, with an agent wallet, markups,
  commission and an admin side. Flights come from **Duffel** (API v2), used in **test mode** for now.
- Two separate apps in one repository (npm workspaces):
  - `backend/`: Node 22 + Express 5 + TypeScript (ESM, NodeNext), zod 4, pino, helmet, cors, express-rate-limit,
    firebase-admin 13. Tests with vitest 5 + supertest. Dev server: `tsx watch` on http://localhost:4000.
  - `frontend/`: React 19 + Vite 8 + TSX, react-router 7, TanStack Query 5. Tests with vitest + Testing Library.
    Dev server on http://localhost:5173; Vite forwards `/api` to the backend, so there is no CORS setup locally.
- `prototype/`: the first version (one HTML page plus a zero-dependency Node proxy, `prototype/server.js`), which was
  used to test the full Duffel flow end to end. Kept for reference only. Do not build new features there.

## How to run it

Needs Node 22.12 or newer.

```bash
npm install
cp backend/.env.example backend/.env
npm run dev
```

In `backend/.env`, set `DUFFEL_ACCESS_TOKEN` (my `duffel_test_...` token) and `ADMIN_API_KEY` (24+ random characters).
I will put the token in myself: **never ask me to paste it into the chat, never print it, never commit `.env`.**

`npm run dev` starts both apps as two processes with `[backend]` / `[frontend]` log prefixes. Other commands, from the
root: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run format`. Check a real token without
booking anything: `npm run smoke:duffel -w backend`. Firestore store tests on the emulator (Java 21+):
`npm run test:firestore -w backend`.

## What is done (Phases 0 and 1)

Phase 0, project setup: workspaces, concurrently, Prettier, ESLint 9 flat configs, strict TypeScript, GitHub Actions CI
(`.github/workflows/ci.yml`: format check, lint, typecheck, test, build), `.editorconfig`, `.nvmrc`, ADRs, docs.

Phase 1, backend core (all in `backend/src`):

- `config/env.ts`: zod-checked settings. Refuses to start with a missing or wrong token, refuses a `duffel_live_` token
  unless `ALLOW_LIVE_DUFFEL=true`, needs `FIREBASE_PROJECT_ID` for Firestore, refuses a `change-me` admin key in
  production. `.env` is read with Node's `process.loadEnvFile`.
- `lib/money.ts`: money is always `{ amount: integer minor units, currency }`. Exact parsing of Duffel's decimal
  strings, markup rounded up to the cent, no floats.
- `lib/duffel.ts`: Duffel client (`get`, `getList`, `post`, 60 s timeout) and `toAppError`, which turns Duffel failures
  into stable API error codes (`SUPPLIER_UNAVAILABLE`, `SUPPLIER_BUSY`, `OFFER_UNAVAILABLE`, `PRICE_CHANGED`,
  `DETAILS_REJECTED`, `AIRLINE_ERROR`, `SUPPLIER_ERROR`) without leaking the token or internals.
- `store/`: one `Store` interface with `memory` (tests), `file` (`backend/data/dev-db.json`, local development) and
  `firestore` (staging and production). It holds bookings, settings and idempotency keys, with atomic key claims and
  transactional updates.
- `modules/flights`: place suggestions, search, offer refresh with extras, seat maps. Mappers turn Duffel objects into
  the portal's shapes (`legs`, `conditions`, `services`).
- `modules/pricing`: default markup 5%, per-airline rules, fx rates to PKR. The browser only ever gets the customer
  `price`, never the supplier cost or the markup.
- `modules/bookings`: `POST /api/bookings` needs an `Idempotency-Key` header. It re-reads the offer, checks the
  passengers and extras, prices fare + markup + seats + bags on the server, and stops with `PRICE_CHANGED` if the total
  differs from the `expectedTotal` the browser showed. Card, JazzCash and Easypaisa make an instant order paid from the
  Duffel balance at cost; bank transfer makes a hold order (no extras allowed). The same key never books twice; it is
  released if Duffel refuses. Manage: lookup by portal ref or PNR plus a passenger's last name, cancel quote then
  confirm, change quote then confirm.
- `modules/admin`: protected by the `x-admin-key` header (constant-time compare). Bookings list and detail with cost and
  markup, mark-paid (pays a held order and issues tickets, checks for a price change), sync from Duffel, get and put
  pricing and payment settings.
- `modules/health` (`GET /api/health`: Duffel reachable, store ok) and `modules/settings` (`GET /api/settings/public`).
- Middleware: validation, error handler (`{ error: { code, message, details } }`), admin key, rate limits.
- `scripts/` (seed settings, Duffel smoke test), `tools/inspect-order.ts`, `deploy/` (PM2, nginx, Dockerfile examples;
  the Dockerfile has not been tried).
- Tests: 39 backend tests against a fake Duffel HTTP server (`backend/tests/helpers/fake-duffel.ts`), so no token is
  needed, plus 3 Firestore emulator tests and 4 frontend tests. All pass.
- Frontend skeleton: layout with a test-mode strip, a system status card, a search form and an offer list (with a
  "Bookable in test mode" tag on ZZ fares), and placeholder pages for booking, manage and admin.

The full API is in `docs/api.md`. Duffel notes are in `docs/duffel.md`.

## Things to know about Duffel test mode

- Offers come in USD. Only **Duffel Airways (ZZ)** books reliably; other airlines (for example Emirates) answer
  `internal_error`, which shows as `AIRLINE_ERROR` with nothing charged.
- A child's date of birth must match the age given at search (`born_on_does_not_match`). Phone numbers must be E.164
  (`+923001234567`). Titles: mr, ms, mrs, miss, dr. Gender: m or f.
- Test bookings appear at app.duffel.com with the Test mode switch on → Flights. Each order has `metadata.portal_ref`.

## Not verified yet

- The backend has not been run against real Duffel since the rewrite: the token used earlier expired. First job: put a
  fresh test token in `backend/.env`, run `npm run smoke:duffel -w backend`, then `npm run dev`, search LHE → DXB and
  confirm the status card is all green.
- `npm audit` reports a moderate `uuid` advisory that comes in through firebase-admin; it does not affect how this code
  uses it.

## Still temporary

- Card, JazzCash and Easypaisa payments are recorded as paid but no money is collected (payment gateway is Phase 4).
- Admin uses the `x-admin-key` header until staff sign-in (Phase 3).
- The cancellation policy refunds the customer what the airline refunds; the markup is kept.

## Next: Phase 2, React screens on the existing API

1. Booking flow at `/book/:offerId`: refresh the offer, passenger forms (validate date of birth against the searched
   age), seats from the seat map and bags, a price summary from the server, payment method choice from
   `/api/settings/public`, a "Confirm your booking" step, then `POST /api/bookings` with a new `Idempotency-Key`
   generated once per attempt and reused on retry. Handle `PRICE_CHANGED` (show the new total and ask again),
   `OFFER_UNAVAILABLE` (back to search) and `AIRLINE_ERROR` ("{airline} did not confirm this booking", with a
   "Choose another flight" button and, in test mode, a note that only ZZ books). End on an e-ticket page.
2. Manage booking at `/manage`: lookup by reference and last name, show the booking, cancel (quote then confirm),
   change date (options then confirm).
3. Admin at `/admin`: enter the admin key (kept in session storage), bookings list with status filter, booking detail,
   "Transfer received" (mark-paid), sync, pricing and payment settings editors.
4. Search improvements: airport autocomplete from `/api/places`, children's ages, one-way and multi-city, sorting and
   filters (stops, airline, price), listing ZZ first in test mode.
5. Tests for each screen, and a Playwright end-to-end test of search → book → manage against the fake Duffel.

## Later phases

- Phase 3: sign-in with Firebase Auth (staff roles replace `x-admin-key`; customer and agent accounts).
- Phase 4: a real payment gateway for card, JazzCash and Easypaisa, with webhooks, before any live Duffel token.
- After that: agent wallet and commission, reports, the other products (hotels, Umrah, visas, tours), and deployment.
  Agree the order with me before starting.

## How to work

- Ask me before decisions only I can make. Keep secrets out of chat, logs and commits. Never switch to a live Duffel
  token unless I say so.
- Keep money in integer minor units and price on the server. Keep the stable error codes.
- Run `npm run format`, `npm run lint`, `npm run typecheck` and `npm test` before each commit, and push to `main` (or a
  branch if I ask for pull requests).
