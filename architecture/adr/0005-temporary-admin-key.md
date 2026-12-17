# 5. Temporary admin key until sign-in

Status: accepted, to be replaced in Phase 3

Admin routes need the `x-admin-key` header to equal `ADMIN_API_KEY` (constant-time compare). This is enough for a
single trusted operator during development. Phase 3 replaces it with Firebase Auth staff accounts and roles.
