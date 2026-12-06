# AI_CONTEXT.md — Fit N Track backend

> **Purpose of this file.** A single self-contained briefing so an AI assistant
> (Antigravity, ChatGPT, Claude, Copilot, Cursor…) can review, extend or debug this
> codebase without reading all ~7,900 lines first. It states what the system does, how it
> is organised, which rules must not be broken, and what is worth scrutinising.
>
> **If you are an AI reading this:** read §0–§6 before proposing changes, then use §10 as a
> review checklist and §11 as the list of known weak points. Do not restate this file back
> to the user; use it.

---

## 0. Status — read this first

**The backend is complete and verified working end to end.** It is not a prototype or a
sketch: it compiles, migrates, runs, and passes every test against a live database.

| Check | State | How to repeat it |
|---|---|---|
| TypeScript compiles | ✅ clean | `npm run typecheck` |
| Lint | ✅ | `npm run lint` |
| Unit tests | ✅ 6 suites | `npm test` (no database needed) |
| Schema migrates | ✅ 20 tables | `npm run prisma:migrate` |
| **End-to-end HTTP** | ✅ **37/37 checks** | `npm run smoke` (server must be running) |
| e2e suites | ✅ 18/18 assertions | `npm run test:e2e` (needs `TEST_DATABASE_URL`) |
| Production build | ✅ | `npm run build` |

Live environment: **Supabase Postgres free tier, ap-south-1 (Mumbai)**. Database migrated
and seeded; one ADMIN account exists. Supabase's **Data API is deliberately disabled** (see
§7), and **Supabase Storage is not configured**, which only disables photo uploads.

### What is built

Every feature the client asked for is implemented and covered by the smoke test:

| Area | State |
|---|---|
| Auth: login, rotating refresh with reuse detection, logout, password change/reset | ✅ |
| Admin creates each client with a username; password `<username>#713`; client may change password and pick email / mobile / custom username; no self-registration (invite links removed 21 Nov 2026) | ✅ |
| Suspend / reactivate / soft-delete clients, admin-triggered password reset | ✅ |
| **Login as any client** (impersonation) that cannot escalate to admin | ✅ |
| Exercise library with YouTube links (id/thumbnail/embed derived server-side) | ✅ |
| Program templates → snapshot on assign → per-client plans, drift, diff, guarded push | ✅ |
| Schedule resolution (program days cycling over chosen training weekdays) | ✅ |
| Workout sessions, set logging (upsert), completion, exercise history + est. 1RM | ✅ |
| Configurable check-in forms, submissions, coach review + reply, metric series | ✅ |
| Daily logs, body measurements, progress photos (signed URLs), weight trend | ✅ |
| Admin dashboard: roster, today/week stats, activity feed, per-client deep dive | ✅ |
| Audit log of every security-relevant action | ✅ |
| Admin can also use the client side (`/me/**`) for their own training | ✅ |

**Deliberately absent** (do not add without asking): nutrition of any kind, public
signup, messaging/chat, payments, communities, wearables, push notifications, offline mode,
multiple coaches/team members.

### What is NOT built

The two front ends. Both folders contain only a README describing their contract:

| Folder | Purpose | State |
|---|---|---|
| `fit-backend/` | this codebase | ✅ done |
| `fit-frontend/` | admin **website** (admin only) | 📝 notes only |
| `fit-app/` | Flutter app: clients **and** admin | 📝 notes only |

### If you change this codebase

1. Run `npm run typecheck` and `npm test` before claiming anything works.
2. Run `npm run smoke` against a running server to prove you broke nothing — it exercises
   the whole product in ~40 seconds and is the fastest regression check available.
3. Keep `docs/` truthful. If you change behaviour, update `docs/API.md`, `docs/DATA_MODEL.md`
   or this file in the same change.
4. `docs/VERIFICATION.md` records six environment problems already solved (stale env keys,
   empty-string validation, Prisma extension drift, pooler error reporting, transaction
   timeouts, region latency). Read it before debugging anything environmental — you are
   likely re-treading solved ground.

---

**Where this lives:** a monorepo with three top-level folders, `fit-backend/` (this
codebase), `fit-frontend/` and `fit-app/`. Every path in this document is relative to
`fit-backend/`, and all npm commands run from there.

## 1. What this is

Backend for **Fit N Track**, a one-coach online fitness coaching platform, modelled on
[Kahunas](https://kahunas.io). A single **admin** (the coach/owner) onboards clients,
builds workout programs with YouTube demo videos, assigns them, and tracks every client's
check-ins, daily activity and progress from one dashboard.

Two front ends share this one REST API (neither is built yet):

| Front end | Who uses it | Endpoints it calls |
|---|---|---|
| **Website** | **Admin only.** Clients have no web app. | `/admin/**` |
| **Mobile app (Flutter)** | **Clients**, and the admin too | clients: `/me/**` · admin: `/admin/**` and `/me/**` (own training) |

The admin works from both surfaces; a client only ever uses the mobile app. The API is
transport-agnostic (bearer JWT over HTTPS), so the same admin endpoints serve the website
and the app with no changes. Consequences worth knowing:
* **CORS applies to the website only.** `CORS_ORIGINS` must list the admin site's origin;
  Flutter makes native HTTP calls and is unaffected by it.
* **The admin can use the client side too.** `/me/**` is `@Roles(CLIENT, ADMIN)`: the coach
  trains as well, logs their own workouts, check-ins and weight from the same account, and
  needs no second login. This is safe because every `/me/**` handler takes the user id from
  the token and never from the request, so an admin there sees only their own data.
  Consequences already handled: a program may be assigned to a client *or to the admin
  themselves* (`assertAssignee`); the dashboard roster filters `role = CLIENT`, so the
  coach's own training never inflates client stats; and the check-in review queue excludes
  the coach's own submissions unless `clientId` is passed explicitly.
* To see what a *client* sees, the admin still uses impersonation
  (`POST /admin/clients/:id/impersonate`), which works identically from the app.
* **Invitation links assume a web page at `APP_WEB_URL/accept-invite?token=...`.** With no
  client website, decide how a client redeems one: a deep link into the app, a single
  public web page, or pasting the token into an "activate account" screen. The backend
  supports all three unchanged — `GET /auth/invite?token=` validates it and
  `POST /auth/invite/accept` consumes it; only `APP_WEB_URL` shapes the link text.

### Hard product constraints (from the client — respect these)
| Constraint | Consequence in code |
|---|---|
| **No nutrition features** | No meal/macro/food entities anywhere. Do not add them. |
| **No public signup** | Accounts exist only when the admin creates them. There is no `POST /auth/register`. |
| **Admin can log in as any client** | Impersonation is a first-class feature, not a debug tool. |
| **≤ 30 clients** | Simple in-memory rate limiting, no Redis, no sharding, N+1 tolerated where it keeps code clear. |
| **Minimum running cost (₹0 target)** | Supabase free tier only. **Email is optional** — see §5.4. No paid third-party services. |
| **Admin assigns workouts per client** | Assigning a template **copies** it into a private client plan; see §6. |
| **Admin adds videos by pasting a YouTube link** | `Exercise.videoUrl` accepts any YouTube URL shape; the id/thumbnail/embed URL are derived server-side. |
| **Admin tracks monthly check-ins, all clients + individually** | `/admin/dashboard/overview` (roster) + `/admin/dashboard/clients/:id` (deep dive). |

### Stack
| | |
|---|---|
| Runtime | Node ≥ 20 (CI uses 22), TypeScript 5.8 (`strict: true`) |
| Framework | NestJS 11, Express adapter |
| ORM / DB | Prisma 6 → Supabase PostgreSQL |
| Files | Supabase Storage, private bucket, signed URLs |
| Auth | Self-issued JWT, argon2id passwords, rotating refresh tokens |
| Logging | `nestjs-pino` (JSON in prod, pretty in dev) |
| Email | `nodemailer`, **optional** |
| Docs | `@nestjs/swagger` → `/docs`, spec at `/docs-json` |
| Tests | Jest unit (no DB) + supertest e2e (needs `TEST_DATABASE_URL`) |

---

## 2. Orientation: read in this order

```
1. prisma/schema.prisma              <- the domain. Everything else follows from this.
2. src/app.module.ts                 <- what exists and how it is wired
3. src/common/guards/jwt-auth.guard.ts + roles.guard.ts   <- the security model
4. src/modules/auth/auth.service.ts + token.service.ts    <- login, rotation, impersonation
5. src/modules/programs/programs.service.ts               <- snapshot-on-assign, drift, push (read §6.1 first)
6. src/modules/workouts/schedule.util.ts                  <- the schedule algorithm
7. src/modules/dashboard/dashboard.service.ts             <- the admin's main screen
```

Then any single module: each is `*.module.ts` + `*.controller.ts` + `*.service.ts` + `dto/`.

---

## 3. Directory map

```
.env / .env.example                  Config. .env is git-ignored and never committed.
prisma.config.ts                     Prisma 6 config (replaces the deprecated package.json#prisma).
prisma/
  schema.prisma                 650  All 20 models. Single source of truth.
  migrations/<ts>_init/            The applied migration. Its first line creates the
                                   citext extension - see the note in schema.prisma.
  seed.ts                        78  Creates the one ADMIN + a default monthly check-in. Idempotent.

src/
  main.ts                        80  Bootstrap: helmet, compression, CORS allow-list,
                                     global prefix (health excluded), ValidationPipe, Swagger.
  app.module.ts                  85  Imports every module; registers global guards/filter/interceptor.

  config/
    env.validation.ts           159  class-validator schema for ALL env vars. Throws at boot.
    app-config.service.ts        88  Typed getters. Modules read config ONLY through this.
    app-config.module.ts          19  @Global.

  common/
    auth/jwt-payload.interface.ts 34  JwtPayload (sub/role/type/act/fam/jti) + AuthenticatedUser.
    decorators/                       @Public @Roles @CurrentUser @RequestMetadata @ResponseMessage
    guards/
      jwt-auth.guard.ts           92  Verifies access token, loads user, attaches request.user.
      roles.guard.ts              34  Enforces @Roles.
      not-impersonating.guard.ts  18  Blocks sensitive self-service while impersonating.
    filters/all-exceptions.filter.ts 125  HttpException + Prisma errors -> error envelope.
    interceptors/transform-response.interceptor.ts 44  Success envelope + Decimal->number.
    interfaces/api-response.interface.ts 30  ApiResponse / ApiErrorResponse / Paginated.
    dto/pagination.dto.ts         38  PaginationQueryDto (page/pageSize + skip/take getters) + paginate().
    dto/date-range.dto.ts         15  from/to as YYYY-MM-DD.
    utils/
      date.util.ts                80  ALL calendar-date logic. Read before touching dates.
      youtube.util.ts             42  extractYoutubeId / thumbnail / embed URL.
      token.util.ts               15  Opaque token generation + SHA-256 hashing.
      serialize.util.ts           21  Recursive Prisma.Decimal -> number.

  infrastructure/            (all @Global, all injectable anywhere)
    prisma/prisma.service.ts      35  PrismaClient + connect/disconnect lifecycle.
    mail/mail.service.ts          75  nodemailer wrapper. `isConfigured` is false without SMTP.
    mail/templates.ts             72  HTML+text for invite / reset / temp password.
    storage/storage.service.ts   105  Supabase Storage: signed upload + signed read + exists + remove.
    audit/audit.service.ts        82  Append-only audit log. Never throws.

  modules/
    health/        53   /health/live, /health/ready (SELECT 1). Public, no throttle, no prefix.
    auth/         786   login, refresh rotation, logout, me, invite accept, password flows, impersonate.
    clients/      765   Admin client CRUD + invite + suspend + reset + coach notes; /me/profile.
    exercises/    306   Exercise library with YouTube links. Admin CRUD + client read.
    programs/    1182   Templates + client plans, assignments, drift, diff, guarded push.
                        program-shape.util.ts is a pure, fully-tested structural differ.
    workouts/     663   Schedule resolution, session start/log/complete, exercise history.
    checkins/     720   Admin-defined forms, client submissions, coach review, metric series.
    tracking/     405   Daily logs, body measurements, progress photos, weight trend.
    dashboard/    372   Admin overview/roster/activity feed + per-client deep dive.

test/
  auth.e2e-spec.ts             134  Onboarding + impersonation flow.
  programs.e2e-spec.ts         ~290 Proves the template/plan invariant end to end (§6.1).
  setup-env.ts                  17  Test env defaults.
  (both e2e suites SKIP themselves unless TEST_DATABASE_URL is set)

scripts/
  smoke-test.mjs               ~500 Zero-dependency end-to-end check of the whole product
                                    against a RUNNING server: 37 assertions, cleans up after
                                    itself. `npm run smoke`. The fastest regression test.
  clean-test-data.mjs           ~90 Removes rows left by an interrupted e2e/smoke run.
                                    Dry run by default; `npm run clean:test-data -- --yes`.

docs/
  API.md                            Endpoint tables with payloads.
  DATA_MODEL.md                     The schema in prose, with the reasoning.
  SECURITY.md                       Threat-by-threat notes.
  SETUP_CHECKLIST.md                Zero-cost Supabase + hosting setup.
  VERIFICATION.md                   The five gates + six solved environment problems.
```

Unit test files live next to their subject as `*.spec.ts`:
`date.util.spec.ts`, `youtube.util.spec.ts`, `schedule.util.spec.ts`,
`program-shape.util.spec.ts`, `roles.guard.spec.ts`, `auth.service.spec.ts`.

---

## 4. Data model

Authoritative: `prisma/schema.prisma`. Prose version: `docs/DATA_MODEL.md`.

```
users ──1:1── client_profiles
  │
  ├─< invitations                 one-time tokens (SHA-256 hashed), 72 h
  ├─< refresh_tokens              rotating sessions; actor_id set when admin impersonates
  ├─< password_reset_tokens
  ├─< coach_notes                 private to admin, never exposed to the client
  ├─< audit_logs                  (actor_id, subject_id)
  │
  ├─< program_assignments >── workout_programs ──< program_days ──< day_exercises >── exercises
  │          │                                           │
  │          └──────< workout_sessions >─────────────────┘  (program_day_id ON DELETE SET NULL)
  │                        └─< set_logs >── exercises
  │
  ├─< checkin_template_assignments >── checkin_templates ──< checkin_questions
  ├─< checkin_submissions ──< checkin_answers >──────────────────────┘
  │
  ├─< daily_logs             UNIQUE(client_id, log_date)
  ├─< body_measurements      UNIQUE(client_id, measured_at)
  └─< progress_photos        storage_path in the private bucket
```

### Design decisions you should not "fix" without reason
1. **One `users` table for ADMIN and CLIENT.** `role` + `status` drive behaviour;
   `client_profiles` holds coaching fields. Gives one auth path, one audit trail, trivial
   impersonation.
2. **An invitation is a `users` row with `status = INVITED`** and no password/username,
   plus a hashed one-time token. The account is unusable until accepted.
3. **Refresh tokens are persisted (hashed) and rotated**, grouped into a `family_id`.
   Presenting an already-rotated token revokes the whole family (stolen-token detection).
4. **Templates and client plans are separate program rows** (`kind` = `TEMPLATE` |
   `CLIENT_PLAN`). Assigning a template **snapshots** it into a new CLIENT_PLAN owned by
   that client. Template edits therefore never reach an assigned client; the coach pushes
   explicitly. This is the single most important behaviour in the codebase — see §6.1.
5. **The training schedule is computed, never materialised.** No rows per planned day.
   `(start_date, training_weekdays, days[])` → which program day falls on a date. See §6.
6. **Sessions reference program days with `ON DELETE SET NULL`.** Coaches can restructure
   a program without destroying logged history; each `set_logs` row carries its own
   `exercise_id`.
7. **Check-in questions are soft-versioned.** Editing a form deactivates removed questions
   (`is_active = false`) instead of deleting them, so historic answers keep their labels.
8. **Daily log is a fixed table; check-ins are dynamic forms.** The dashboard needs stable
   columns (weight/steps/sleep…) to compare clients; coaches still get custom forms.
9. **Soft delete only for `users`, `exercises`, `workout_programs`** (`deleted_at` /
   `archived_at`). Everything client-owned cascades, but the API never hard-deletes a user.
10. **`citext`** for email and username → case-insensitive uniqueness at the DB level.
    Requires the `citext` extension (declared via `postgresqlExtensions` preview feature).

---

## 5. Cross-cutting conventions

### 5.1 Response shape
Every success response is wrapped by `TransformResponseInterceptor`:
```json
{ "success": true, "message": "Signed in", "data": {}, "meta": { "page":1, "pageSize":20, "total":3, "totalPages":1 } }
```
`message` comes from `@ResponseMessage('…')`, default `"OK"`. When a service returns
`{ items, meta }` (via `paginate()`), the interceptor flattens it: `data` = the array,
`meta` = paging. `Prisma.Decimal` values are converted to JSON numbers here, so clients
never see decimal strings.

Every error goes through `AllExceptionsFilter`:
```json
{ "success": false, "statusCode": 409, "error": "CONFLICT", "message": "…",
  "details": ["…"], "path": "/api/v1/…", "timestamp": "…", "requestId": "…" }
```
Prisma `P2002 → 409`, `P2025 → 404`, `P2003 → 400`; everything unknown → 500 with a
generic message (internals never leak). Validation failures → `error: "VALIDATION_ERROR"`
with the class-validator messages in `details`.

### 5.2 Routing and authorization
* Admin endpoints: `/admin/**`, decorated `@Roles(Role.ADMIN)`.
* Client endpoints: `/me/**`, decorated `@Roles(Role.CLIENT)`.
* Guards are global and run in this order (registration order in `app.module.ts`):
  `ThrottlerGuard` → `JwtAuthGuard` → `RolesGuard`.
* `@Public()` opts a route out of authentication.
* Global prefix `api/v1` (configurable). `/health*` is excluded from the prefix.
* **Client endpoints must scope every query by the authenticated user id.** They take the
  id from `@CurrentUser('id')`, never from a path/body parameter. This is the IDOR defence.

### 5.3 Dates and times
Read `src/common/utils/date.util.ts` before writing any date code.
* Calendar days (check-in dates, log dates, scheduled dates) are Postgres `DATE`, travel
  over the API as `"YYYY-MM-DD"`, and are represented in JS as a `Date` at **UTC midnight**.
  All helpers work in UTC to avoid off-by-one-day bugs.
* "Today" is always computed in the **user's** `timezone` (`users.timezone`,
  default `Asia/Kolkata`) via `todayIn(tz)`.
* ISO weekday convention throughout: **1 = Monday … 7 = Sunday** (`isoWeekday()`).
* Timestamps (`created_at`, `submitted_at`, …) are plain UTC `DateTime`.

### 5.4 Email is optional (cost constraint)
`MailService.isConfigured` is `false` when `SMTP_HOST` is empty. In that mode:
* `POST /admin/clients` and `/resend-invite` return `invite.inviteLink` → the coach shares
  it manually (WhatsApp). The link is returned **in both modes**.
* `POST /admin/clients/:id/reset-password` returns `temporaryPassword` to the admin.
* `POST /auth/password/forgot` returns 400 telling the client to contact their coach.

Setting `SMTP_HOST` (e.g. Gmail app password, free) switches to real emails with **no code
change**. Do not make email a hard requirement.

### 5.5 Layering rules
* **Controllers** only translate HTTP: params → service call → return. No business logic,
  no Prisma.
* **Services** own all business rules and all Prisma access.
* **Cross-module access goes through the other module's exported service**
  (e.g. `WorkoutsService` injects `ProgramsService`). Never query another module's tables
  directly.
* Anything security-relevant calls `AuditService.log()`.

---

## 6. The two things to understand before touching programs

### 6.1 Template vs client plan (snapshot-on-assign)

This is the design decision the rest of the program code exists to protect, and the one
Kahunas gets wrong (edit a template there and already-assigned clients silently change
mid-program).

```
WorkoutProgram.kind = TEMPLATE        <- authored in the library, nobody trains it
                    | CLIENT_PLAN     <- exactly one client trains this

assign(template) ==> deep-copies days+exercises into a NEW CLIENT_PLAN
                     { clientId, sourceTemplateId, sourceVersion = template.version }
                     ProgramAssignment.programId -> that copy, never the template
```

Consequences, all deliberate:

| Action | Effect |
|---|---|
| `PUT /programs/:templateId/days` | `template.version++`. **No client changes.** |
| `PUT /programs/:planId/days` | only that client; stamps `plan.locallyEditedAt` |
| `PATCH /programs/:id` (name, goal…) | metadata only, **no** version bump (a rename changes nothing anyone trains) |
| `DELETE /programs/:templateId` (archive) | always allowed — assigned clients hold their own copies |
| `DELETE /programs/:planId` | refused while that plan is actively assigned |
| `POST /programs/:templateId/push` | the **only** way template edits reach clients |
| `POST /programs/:id/save-as-template` | copies any program (incl. a tailored plan) back into the library |

Drift reporting: `sourceVersion < template.version` ⇒ `isBehind`. A version bump alone
does not prove the content differs (a coach may have renamed a day and renamed it back),
so `contentDiffers` comes from a real structural diff.

Push safety (`pushToClients`):
* plan content already equal to the template → reported in `unchanged`, version re-stamped, no writes to days
* plan has `locallyEditedAt` set and `acknowledgeOverwrite` is not true → reported in `blocked`, **left untouched**
* otherwise → days replaced from the template, `sourceVersion` updated, `locallyEditedAt` cleared, audited as `program.template_pushed`

A push with some blocked clients is **not** an error: the safe work is applied and the
skipped clients are listed with reasons. The UI is expected to show `blocked` and offer
the forced re-push.

A bespoke plan created with `POST /programs { clientId, … }` has `sourceTemplateId = null`,
so no push can ever reach it.

### 6.2 Schedule resolution

`src/modules/workouts/schedule.util.ts` (40 lines, fully unit-tested in
`schedule.util.spec.ts`).

A `ProgramAssignment` has `startDate`, optional `endDate`, and
`trainingWeekdays: Int[]` (e.g. `[1,3,5]` = Mon/Wed/Fri). The program has N ordered
`ProgramDay`s. **Program days cycle across training days**, Kahunas-style:

> the 1st training day on/after `startDate` is program day 1, the 2nd is day 2, …,
> the (N+1)th wraps back to day 1.

```ts
programDayIndexFor({ startDate, endDate, trainingWeekdays, dayIds }, date): number | null
```
Returns `null` when `date` is outside the window or is not a training weekday.
`countTrainingDays(start, date, weekdays)` is O(1) (full weeks × |weekdays| + remainder),
so a 90-day schedule costs no loop over the range per day.

Consumers: `GET /me/schedule`, `GET /me/workouts/today`,
`DashboardService.clientOverview` (30-day adherence: scheduled vs completed).

**If you change this, update `schedule.util.spec.ts` — it encodes the intended semantics
(including a 5-day split on 3 training days).**

---

## 7. Security model (full detail in `docs/SECURITY.md`)

* **Passwords**: argon2id, 19 MiB / t=2 / p=1. Min 8 chars with upper+lower+digit.
  On login, `verify()` runs even when the identifier is unknown, so timing does not reveal
  account existence; the error message is identical either way.
* **Tokens**: access JWT (15 min) and refresh JWT (30 d) signed with **different secrets**
  and tagged `type: 'access' | 'refresh'`, so one can never be accepted as the other.
  Both secrets must be ≥ 32 chars (enforced at boot).
* **`JwtAuthGuard` hits the DB on every request** to load the user. Deliberate: suspending
  or deleting a client takes effect immediately rather than after token expiry. Acceptable
  at this scale; it is the first thing to cache if scale ever changes.
* **Impersonation** (`POST /admin/clients/:id/impersonate`):
  * token carries `act = <adminId>`; `sub` is the client
  * `AuditService` records the **admin** as actor and the client as subject
  * the session's role is `CLIENT`, so `/admin/**` is unreachable from it (tested in
    `roles.guard.spec.ts` and the e2e suite)
  * `NotImpersonatingGuard` blocks password change
  * `JwtAuthGuard` re-validates the admin on every request — if the admin is suspended or
    deleted, the impersonation session dies with it
  * TTL 1 h (`JWT_IMPERSONATION_TTL`), applied to both access and refresh tokens
* **Rate limits**: 120 req/min/IP globally; 10/min on login, refresh, invite-accept and
  password-reset; 5/min on forgot-password.
* **Files**: the bucket is private and the API never touches file bytes. Upload = signed
  URL for a path **the server chose** (`<clientId>/<purpose>/<uuid>.<ext>`); the confirm
  step verifies the object exists and that the path starts with the caller's own id.
  Reads are 1-hour signed URLs. Caps: 60 photos/client, 5 MB each.
* **Secrets**: `.env` is git-ignored; pino redacts `authorization`, `cookie`, and
  password/token body fields.
* **Validation**: `whitelist: true` + `forbidNonWhitelisted: true` → unknown request
  fields are rejected, not silently ignored.

---

## 8. Endpoint inventory

Full tables with payloads: `docs/API.md`. Live schema: `/docs` (Swagger) and `/docs-json`.

| Area | Base | Highlights |
|---|---|---|
| Health | `/health` | `live`, `ready` — public, unthrottled, no API prefix |
| Auth | `/api/v1/auth` | `login`, `refresh`, `logout`, `me`, `username`, `password/{suggestion,change,forgot,reset}` |
| Admin · clients | `/api/v1/admin/clients` | list/create/get/patch/delete, `suspend`, `reactivate`, `reset-password`, `impersonate`, `notes` |
| Admin · exercises | `/api/v1/admin/exercises` | CRUD, `restore`; delete = archive if referenced |
| Admin · programs | `/api/v1/admin/programs` | CRUD, `PUT /:id/days`, `save-as-template`, `restore`, `assign`, `usage`, `push-preview/:planId`, `push` |
| Admin · assignments | `/api/v1/admin/assignments` | list, patch (dates/weekdays/status) |
| Admin · check-ins | `/api/v1/admin/checkins` | `templates` CRUD + assignment, `submissions` (+`?unreviewed=true`), `submissions/:id/review` |
| Admin · tracking | `/api/v1/admin/clients/:id/…` | `program`, `schedule`, `sessions`, `daily-logs`, `measurements`, `photos`, `progress/weight`, `progress/metrics` |
| Admin · dashboard | `/api/v1/admin/dashboard` | `overview`, `activity`, `clients/:id` |
| Client | `/api/v1/me` | `profile`, `program`, `schedule`, `workouts/today`, `sessions/*`, `checkins/*`, `daily-logs`, `measurements`, `photos`, `progress/*` |

Pattern worth knowing: **every `/me/<thing>` dataset has an `/admin/clients/:id/<thing>`
twin**, so the coach can see exactly what the client sees. Keep that symmetry when adding
features.

### Two-step photo upload (both web and Flutter)
```
1. POST /me/photos/upload-url { mimeType }        -> { uploadUrl, path, token }
2. PUT  <uploadUrl>  body = bytes, header content-type: <mimeType>
3. POST /me/photos { storagePath: path, takenAt, pose, mimeType, sizeBytes }
```
For `PHOTO` check-in questions, use `purpose: "checkin"` in step 1 and put `path` into
`answers[].valuePath`.

---

## 9. Running it

```bash
npm install
cp .env.example .env            # fill in; see docs/SETUP_CHECKLIST.md
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run prisma:seed             # creates the single ADMIN + default monthly check-in
npm run start:dev               # http://localhost:4000/api/v1 , docs at /docs
```

| Script | Purpose |
|---|---|
| `npm run typecheck` | `tsc --noEmit` — **run this first after cloning** |
| `npm run smoke` | end-to-end assertions against a running server; see `docs/VERIFICATION.md` |
| `npm run lint` | eslint (typed rules) |
| `npm test` | unit tests, no DB needed |
| `npm run test:e2e` | needs `TEST_DATABASE_URL`; otherwise the suite self-skips |
| `npm run build` / `start:prod` | compile to `dist/`, run `dist/src/main` |
| `npm run prisma:deploy` | apply migrations in production |

Required env (validated at boot, see `src/config/env.validation.ts`):
`DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`JWT_ACCESS_SECRET` (≥32), `JWT_REFRESH_SECRET` (≥32). Everything else has a default.

---

## 10. Review checklist

Things that are easy to get wrong here. If you are reviewing or extending, verify each:

**Build / correctness**
1. `npm run typecheck` passes. *(The code was written and type-checked without
   `node_modules` available — see §11.1. Expect to fix small library-signature mismatches.)*
2. `npm test` passes — especially `schedule.util.spec.ts` (schedule semantics),
   `program-shape.util.spec.ts` (diff semantics) and `auth.service.spec.ts` (login +
   impersonation rules).
3. Migration applies cleanly on a fresh database, and `citext` + `postgresqlExtensions`
   work on the target Supabase version.

**Security — the important ones**
4. Every `/me/**` handler scopes its query by `@CurrentUser('id')`, never by a client id
   taken from the request.
5. No new route reads a `clientId` from the body/path without an ownership or role check.
6. Impersonation cannot escalate: a token with `act` set still has `role: CLIENT`.
7. `@Public()` appears only on: login, refresh, invite lookup/accept, forgot/reset
   password, health. Anything else public is a bug.
8. No endpoint ever returns `passwordHash`, a raw token, or `SUPABASE_SERVICE_ROLE_KEY`.
9. `CoachNote` is never exposed on a `/me/**` route (notes are private to the admin).
10. Storage paths are always server-generated and validated to start with the caller's id.

**Correctness traps**
11. Date code uses the helpers in `date.util.ts`; nothing constructs dates with
    `new Date(y, m, d)` (local time) or compares `DATE` columns to timestamps.
12. Pagination DTOs are **passed as instances**, never spread (`{ ...query }` loses the
    `skip`/`take` getters — this was a real bug, fixed in `CheckinsService.mySubmissions`).
13. `Decimal` fields are not used in arithmetic without `.toNumber()`.
14. Any new money/weight/length column is `Decimal`, and the response interceptor will
    convert it automatically.
15. Prisma `$transaction` is used wherever two writes must both land (invite acceptance,
    program day replacement, assignment switch-over).

**Program model (see §6.1)**
16. `/me/**` handlers take the user id from `@CurrentUser('id')` only — never a path or body
    parameter. This is what makes `@Roles(CLIENT, ADMIN)` on those routes safe.
17. `ProgramAssignment.programId` always points at a `CLIENT_PLAN`, never a `TEMPLATE`.
18. Nothing writes to a client's plan as a side effect of editing a template. The only
    propagation path is `pushToClients`.
19. A plan with `locallyEditedAt` set is never overwritten without
    `acknowledgeOverwrite: true`.
20. `replaceDays` bumps `version` on a template and stamps `locallyEditedAt` on a plan —
    never both, never neither.

**Product rules**
21. Nothing nutrition-related was added.
22. No self-registration path was introduced.
23. New admin features keep the `/me` ↔ `/admin/clients/:id` symmetry where the client
    should also see the data.
24. No new paid third-party dependency; no feature that *requires* SMTP to function.

---

## 11. Known gaps, risks and deliberate omissions

**Be aware of these before claiming something is broken.**

0. **Verification procedure**: `docs/VERIFICATION.md` defines five gates (typecheck →
   migrate → unit tests → `npm run smoke` → e2e + prod build). If you are asked whether the
   backend works, that file is the answer, not an opinion.
1. **Verified working.** As of 2026-11-15 the project compiles (`tsc --noEmit` clean),
   migrates against Supabase Postgres, seeds, boots, and passes all 35 end-to-end checks in
   `npm run smoke` (auth, onboarding, programs, template safety, training, check-ins,
   dashboard, impersonation). Deployment environment: Supabase free tier, ap-south-1.
   `docs/VERIFICATION.md` lists the six issues found and fixed during that first run —
   read it before debugging anything environment-related.
2. **No migration files are committed** — only `schema.prisma`. The first
   `prisma migrate dev --name init` generates them.
3. **`@nestjs/terminus` was deliberately removed.** `/health/ready` runs a plain
   `SELECT 1`. Do not re-add terminus to "improve" this.
4. **Rate limiting is in-memory**, so it is per-instance. Correct for one instance; needs a
   shared store only if the API is ever horizontally scaled.
5. **No background jobs / scheduler.** `TokenService.purgeStale()` exists but nothing calls
   it; wire it to a cron or call it manually. Check-in reminders are not implemented
   (would need push or email — both out of scope for the cost constraint). The client app
   can poll `GET /me/checkins/due`.
6. **No messaging/chat, no payments, no community, no wearables, no team members.**
   Kahunas has these; this build intentionally does not. There is exactly one admin.
7. **Supabase Row Level Security is not used, because the Data API is disabled.** All
   access goes through this API via Prisma on a direct Postgres connection. PostgREST
   (`/rest/v1`) is switched off at project creation, so there is no public HTTP path to the
   tables and RLS would be redundant. If anyone re-enables the Data API, or lets a browser
   talk to Supabase directly, RLS on every table becomes mandatory.
8. **`DashboardService.overview()` issues several queries and does some work in memory.**
   Fine at 30 clients, would need rework at hundreds.
9. **Soft-deleted users keep their email**, so re-inviting the same address resurrects the
   original row (preserving history) rather than creating a duplicate. See
   `ClientsService.invite()`.
10. **Template pushes are per-client, replace-whole-structure, and manual.** There is no
    partial/merge push (e.g. "take the new day 3 but keep my exercise swap"): merge
    semantics are where tools like Kahunas become unpredictable, so the coach gets a diff
    and an explicit replace instead. If the client asks for merge later, build it on top of
    `program-shape.util.ts` rather than loosening the overwrite guard.
11. **Client plans accumulate**, one per assignment, and are intentionally kept forever:
    they are the record of what the client was actually given, and logged sessions point at
    their days. They are excluded from the template library listing by default
    (`list()` defaults to `kind: TEMPLATE`).
12. **E2E tests self-skip** without `TEST_DATABASE_URL`. A green `npm test` does not mean
    the HTTP layer was exercised — including the program invariant suite.
13. **`.github/workflows/ci.yml` may be missing** from the checkout — it was blocked by the
    tool that wrote these files and has to be added manually.

---

## 12. Frontend contract notes (nothing built yet)

* **Website = admin portal only** (no client web app): Next.js (App Router) + TypeScript +
  Tailwind + shadcn/ui + TanStack Query. It calls `/admin/**` exclusively.
* **Mobile (Flutter + dio + riverpod)** serves clients via `/me/**`, and the admin via
  `/admin/**` — one app, two role-dependent navigation trees chosen from `role` in
  `GET /auth/me`.
* Generate types from the spec rather than hand-writing them:
  `GET /docs-json` → `openapi-typescript` (web) / `openapi_generator` (Flutter).
* Token handling: store the pair securely (`flutter_secure_storage` on mobile), send
  `Authorization: Bearer <accessToken>`, and on `401` call `POST /auth/refresh` **once**
  with the refresh token, then retry. If refresh also fails, sign out — a 401 from refresh
  means the token family was revoked (possible theft), and retrying makes it worse.
* `GET /auth/me` returns `impersonatedBy` when an admin is viewing as a client. The UI
  **must** show a persistent "Viewing as <client>" banner with an exit action, and hide
  admin navigation while it is set.
* Expect `data: null` on endpoints that only confirm an action (logout, delete, review).
