# 3. One store interface: memory, file, Firestore

Status: accepted

Tests use memory, local development a JSON file (no setup), staging and production Firestore. All share the `Store`
interface in `backend/src/store/types.ts`, including atomic idempotency claims and transactional updates. Firestore
rules deny all client access; only the backend's admin SDK uses it.
