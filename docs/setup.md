# Setup

## Local

1. Node 22.12+ (`node -v`). With nvm: `nvm use` reads `.nvmrc`.
2. `npm install` in the root (installs both workspaces).
3. `cp backend/.env.example backend/.env` and set:
   - `DUFFEL_ACCESS_TOKEN`: a `duffel_test_...` token from app.duffel.com → Developers → Access tokens (test mode).
   - `ADMIN_API_KEY`: 24+ random characters. Admin API calls send it as the `x-admin-key` header.
4. `npm run dev`. Backend logs are prefixed `[backend]`, Vite's `[frontend]`. Ctrl+C stops both.
5. Optional: `npm run smoke:duffel -w backend` to check the token without booking.

Bookings go to `backend/data/dev-db.json` (git-ignored). Delete it to start fresh.

## Firestore

1. Firebase console → project → Firestore → create database.
2. Project settings → Service accounts → Generate new private key → save as `backend/firebase-service-account.json`.
3. In `backend/.env`: `DATA_STORE=firestore`, `FIREBASE_PROJECT_ID=<id>`.
4. Deploy rules and indexes: `npx firebase-tools@15 deploy --only firestore --project <id>` from `backend/`.
   The rules deny all browser access: only the backend (admin SDK) reads and writes.
5. `npm run seed -w backend` writes default pricing and payment settings.

## Going live with Duffel

A `duffel_live_` token books real tickets and spends real Duffel balance. The backend refuses it unless
`ALLOW_LIVE_DUFFEL=true`. Before that: Phase 3 sign-in and Phase 4 payment gateway must be done, because until then
customer payments are recorded but not actually collected.

## Production (VPS)

`npm ci && npm run build`, then run `backend/dist/server.js` with PM2 (`backend/deploy/ecosystem.config.cjs.example`)
and serve `frontend/dist` with nginx (`backend/deploy/nginx.conf.example`), which also forwards `/api` to the backend.
