# 1. Separate frontend and backend in one repository

Status: accepted

The single HTML file mixed UI, pricing and Duffel calls. We split it into `frontend/` (React + Vite + TSX) and
`backend/` (Node + Express + TypeScript) as npm workspaces. They run as two processes (`npm run dev` starts both with
concurrently) and deploy separately. In development Vite forwards `/api` to the backend, so there is no CORS setup;
in production nginx does the same on one domain.
