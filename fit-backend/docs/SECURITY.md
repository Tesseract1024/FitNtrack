# Security notes

* **Passwords**: argon2id (19 MiB, t=2). Minimum 8 chars with upper/lower/digit. Hash
  verification runs even for unknown identifiers so login timing does not leak accounts.
* **Tokens**: access JWT (15 min) and refresh JWT (30 d) signed with *different* secrets and
  tagged with `type`, so one can never be accepted as the other. Refresh tokens are stored
  hashed, rotated on use, and reuse revokes the family. Logout revokes one or all.
* **Authorization**: global `JwtAuthGuard` (loads the user on every request so
  suspend/delete is immediate) → `RolesGuard`. Admin routes are `/admin/**`, client routes
  `/me/**` and always scope queries by the authenticated user id (no IDOR).
* **Impersonation**: token carries `act=<adminId>`; audit entries use the admin as actor;
  `NotImpersonatingGuard` blocks password and username changes; the session's role is CLIENT so it
  cannot reach `/admin/**`; it dies if the admin is suspended/deleted; TTL 1 h.
* **Rate limiting**: 120 req/min per IP globally; 10/min on login, refresh and password
  reset; 5/min on forgot-password.
* **Onboarding (accepted risk)**: the admin creates each client with a username and the
  default password `<username>)(713)(`, which is guessable by anyone who knows the username.
  Changing it is optional by the owner's decision. Mitigations: login rate limit, generic
  failure message, audit of every failed login, `usingDefaultPassword` flag so the app can
  remind the client, admin reset signs the client out everywhere. Public invite endpoints
  were removed, so there is no unauthenticated account-activation surface.
* **Usernames**: one per account (DB unique). Custom usernames must contain a letter and
  cannot contain `@`, so they never collide with email or mobile-number usernames; mobile
  usernames store the last 10 digits. Removed accounts release their username.
* **Transport/headers**: helmet, strict CORS allow-list (`CORS_ORIGINS`), `trust proxy`,
  body validation with `whitelist` + `forbidNonWhitelisted` (unknown fields are rejected).
* **Photo ownership** (`src/common/utils/photo-path.util.ts`): a storage path from a client is
  accepted only if it is exactly `<authenticated client id>/<progress|checkin>/<uuid>.<jpg|png|webp|heic>`
  (id from the JWT). Applied when confirming a progress photo, when submitting a check-in PHOTO
  answer (check-in folder only), and again before any signed read URL is issued for progress
  photos or check-in answers, so a foreign or malformed path is never signed. Regression tests:
  `checkins.photo-ownership.spec.ts`, `tracking.photo-ownership.spec.ts`, `photo-path.util.spec.ts`.
* **Files**: bucket is private; the API never receives file bytes. Uploads use signed
  upload URLs scoped to a path the API chose (`<clientId>/...`); reads use 1-hour signed
  URLs. Confirm step verifies the object exists and the path belongs to the caller.
  Per-client photo cap (60) and 5 MB limit keep the free tier comfortable.
* **Secrets**: validated at boot (32+ char JWT secrets); `.env` is git-ignored; request
  logs redact auth headers and password/token fields.
* **Audit**: `audit_logs` records logins, failed logins, refresh reuse, impersonation,
  client creation, username changes, suspensions, password resets, program/exercise/check-in changes with IP + UA.
* **Errors**: a single filter maps everything to the envelope; stack traces and Prisma
  internals never reach clients; 5xx are logged with the request id.
