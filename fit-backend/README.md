# Fit N Track — Backend

Coaching platform backend. Two front ends share this one API: a **website for the admin
only**, and a **Flutter app used by clients and by the admin**.
Inspired by Kahunas: the coach onboards clients, builds workout programs with YouTube
demo videos, assigns them, and tracks every client's check-ins, daily activity and
progress from one dashboard. No nutrition features by design.

| | |
|---|---|
| Runtime | Node 22, TypeScript 5, NestJS 11 |
| Database | Supabase Postgres (free tier) via Prisma 6 |
| Files | Supabase Storage (private bucket, signed URLs) |
| Auth | Own JWT (argon2id passwords, rotating refresh tokens, admin "login as client") |
| Email | Optional SMTP (only used for the forgot-password email). Client logins are created by the admin |
| Docs | Swagger UI at `/docs` (non-production) |

**Running cost: ₹0.** Supabase free tier (500 MB DB, 1 GB storage) is far more than
30 clients need. The API itself runs on any free Node host (Render free web service,
Railway trial, Fly.io, an Oracle always-free VM) — see [Deployment](#deployment).

---

## 1. Quick start

```bash
# 1. dependencies
npm install

# 2. environment
cp .env.example .env
#    - DATABASE_URL / DIRECT_URL  -> Supabase > Project Settings > Database > Connection string
#    - SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY -> Project Settings > API
#    - JWT secrets: node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
#    - ADMIN_* : the owner account that will be seeded

# 3. database
npm run prisma:generate
npm run prisma:migrate -- --name init     # creates tables in Supabase
npm run prisma:seed                       # creates the admin + default daily check-in

# 4. Supabase Storage: create a PRIVATE bucket named "progress-photos"
#    (Storage > New bucket > Public: OFF). Nothing else to configure.

# 5. run
npm run start:dev
# API:     http://localhost:4000/api/v1
# Swagger: http://localhost:4000/docs
# Health:  http://localhost:4000/health/ready
```

Sign in with `ADMIN_USERNAME` / `ADMIN_INITIAL_PASSWORD`, then change the password via
`POST /auth/password/change`.

---

## 2. How the product works

### Roles
* **ADMIN** (the coach/owner) — full access. There is exactly one admin, created by the seed.
  The admin can also use the client side of the app (`/me/**`) to log their own training,
  without a second account; their data stays out of the client roster and review queue.
* **CLIENT** — can only see and edit their own data. Nobody can self-register:
  an account exists only when the admin creates it.

### Onboarding (admin creates the login)
1. `POST /admin/clients { email, fullName, username, ... }` → the client is `ACTIVE` at once.
   Their password is **`<username>)(713)(`** (username `anil` → `anil)(713)(`). The response
   carries `login: { username, password }` for the coach to pass on.
2. The client signs in with that username and password. Changing the password is optional;
   `usingDefaultPassword` stays true until they do, so the app can remind them.
3. In Profile the client can:
   * change the password (`POST /auth/password/change`), typing their own or taking an
     optional suggestion from `GET /auth/password/suggestion`;
   * choose what they sign in with (`PATCH /auth/username`): their **email**, their
     **mobile number**, or a **custom** username. Exactly one applies; a typed username is
     refused when email or mobile is chosen.
4. Admin can suspend / reactivate / remove clients and reset a password back to
   `<username>)(713)(` (`POST /admin/clients/:id/reset-password`).
5. A client can delete their own account from the app (`POST /me/account/delete` with their
   password). It does exactly what Remove does: signed out, cannot sign in, username freed,
   **nothing erased**. To bring them back, add them again with the **same email**: the same
   account returns with all its history and a new login (`restored: true`).
6. Clients created by the old invite links (status `INVITED`) have no login; the admin
   creates one with `reset-password { username }`. Open invitation links were closed by
   the `20261121000000_username_login` migration.

**Security note.** `<username>)(713)(` can be guessed by anyone who knows the username. This
was chosen deliberately for ease of onboarding; the password change is optional. Login is
rate limited (10/min per IP) and every failed attempt is audited. To tighten this later,
force a change while `usingDefaultPassword` is true.

### Login as client (impersonation)
`POST /admin/clients/:id/impersonate` returns a short-lived token pair (1 h) whose subject
is the client and whose **actor** is the admin. The admin sees exactly what the client
sees. Safeguards: the audit log records the admin as actor, password/email changes are
blocked (`NotImpersonatingGuard`), admin routes are unreachable from that session, and the
session cannot outlive the admin's own access.

### Training
* **Exercises** — library with muscle group, equipment, cues and a YouTube link. Any
  YouTube URL shape is accepted; the API derives `youtubeVideoId`, `thumbnailUrl` and
  an `embedUrl` for the apps.
* **Programs** — a program has days (`Day 1..N`), each with ordered exercises and targets
  (sets, reps, weight, RPE, rest, tempo, superset group). A program is either a **library
  template** or **one client's plan**.
* **Template safety** — assigning a template *copies* it into a private plan for that
  client. Editing the template afterwards changes **nothing** for anyone already assigned;
  you see who has drifted (`/usage`), preview the exact diff (`/push-preview`), then push
  on purpose. A plan you have tailored for a client is never silently overwritten. This is
  the main thing Kahunas gets wrong, and it is covered end to end in
  `test/programs.e2e-spec.ts`.
* **Assignments** — give a program to a client from a start date with the weekdays they
  train (e.g. Mon/Wed/Fri). Program days cycle across those weekdays, Kahunas-style.
  `GET /me/schedule` and `GET /me/workouts/today` resolve "what do I do today".
* **Sessions** — the app starts a session, upserts sets as the client trains, then
  completes (or skips) it. History and best-set (Epley e1RM) per exercise are available.

### Tracking
* **Check-ins** — admin-defined forms (daily or weekly) with NUMBER / SCALE / BOOLEAN /
  TEXT / SINGLE_CHOICE / PHOTO questions. A *default* form applies to everyone; others
  can be assigned per client. Submissions land in the admin review queue; the coach marks
  them reviewed and can reply. Numeric questions flagged `isMetric` become charts.
* **Daily log** — fixed quick entry (weight, steps, sleep, water, energy, mood, soreness,
  active minutes) so the dashboard always has comparable daily metrics.
* **Measurements & progress photos** — body measurements over time; photos go straight
  from the app to a private Supabase bucket via signed upload URLs (the API never
  proxies file bytes), and are read back through short-lived signed URLs.

### Dashboard (admin)
* `GET /admin/dashboard/overview` — client counts, today's check-ins / logs / workouts,
  review queue size, **needs attention** (no activity for 3 days) and a roster row per
  client (program, last activity, checked-in today, workouts this week…).
* `GET /admin/dashboard/activity` — merged live feed of everything clients do.
* `GET /admin/dashboard/clients/:id` — one client: program, 30-day workout adherence,
  check-in compliance, streak, weight change, recent sessions, pinned coach notes.
* Every `/me/...` dataset has an `/admin/clients/:id/...` twin so the coach can drill
  into any individual.

Full endpoint list: [docs/API.md](docs/API.md). Data model: [docs/DATA_MODEL.md](docs/DATA_MODEL.md).
**Is it working?** Follow [docs/VERIFICATION.md](docs/VERIFICATION.md) — five gates from
`npm run typecheck` to `npm run smoke`, which asserts ~35 behaviours end to end.
Handing the code to another developer or an AI assistant? Point them at
[AI_CONTEXT.md](AI_CONTEXT.md) — a single self-contained briefing on the whole codebase.

---

## 3. Project layout

```
prisma/
  schema.prisma          # single source of truth for the database
  seed.ts                # admin account + default check-in
src/
  main.ts                # bootstrap: helmet, cors, validation, swagger
  app.module.ts          # wiring + global guards/filters/interceptors
  config/                # env validation (fail-fast) + typed AppConfigService
  common/
    auth/                # JWT payload + AuthenticatedUser types
    decorators/          # @Public @Roles @CurrentUser @RequestMetadata @ResponseMessage
    guards/              # JwtAuthGuard, RolesGuard, NotImpersonatingGuard
    filters/             # AllExceptionsFilter (HttpException + Prisma -> envelope)
    interceptors/        # response envelope + Decimal -> number
    dto/ utils/          # pagination, date ranges, youtube, tokens, dates
  infrastructure/
    prisma/  mail/  storage/  audit/
  modules/
    health/   auth/   clients/   exercises/   programs/
    workouts/ checkins/ tracking/ dashboard/
test/                    # e2e (needs TEST_DATABASE_URL; skipped otherwise)
```

Conventions
* Every response is `{ success, message, data, meta? }`; errors are
  `{ success:false, statusCode, error, message, details?, path, timestamp, requestId }`.
* Calendar days travel as `YYYY-MM-DD`; timestamps as ISO-8601 UTC. All "today" logic uses
  the user's `timezone` (default `Asia/Kolkata`).
* Admin endpoints live under `/admin/**`, client endpoints under `/me/**`. Guards are
  global (`JwtAuthGuard` → `RolesGuard`); `@Public()` opts out.
* Services own business rules; controllers only translate HTTP. Cross-module access goes
  through exported services, never through another module's Prisma queries.
* Anything security-relevant is written to `audit_logs` with the *real* actor.

---

## 4. Scripts

| Command | What |
|---|---|
| `npm run start:dev` | watch mode |
| `npm run build` / `npm run start:prod` | compile / run `dist` |
| `npm run lint` / `npm run typecheck` / `npm run format` | quality gates (also run in CI) |
| `npm run smoke` | drives the whole workflow against a running server (see docs/VERIFICATION.md) |
| `npm test` | unit tests (no DB needed) |
| `npm run test:e2e` | e2e against `TEST_DATABASE_URL` |
| `npm run prisma:migrate -- --name <name>` | create + apply a migration (dev) |
| `npm run prisma:deploy` | apply migrations (production) |
| `npm run prisma:studio` | browse data |

---

## 5. Deployment

1. Create a Supabase project (free). Run `npm run prisma:deploy` and `npm run prisma:seed`
   once against it (from your machine is fine).
2. Create the private `progress-photos` bucket.
3. Deploy the API to a free Node host with the `.env` values as environment variables,
   `NODE_ENV=production`, `CORS_ORIGINS` set to your web app origin(s), and start command
   `npm run start:prod` after `npm run build`. Health check path: `/health/ready`.
4. Optional, still free: Gmail SMTP with an app password (`SMTP_HOST=smtp.gmail.com`,
   `SMTP_PORT=465`, `SMTP_SECURE=true`) or Brevo's free tier, if you'd rather have
   invitations emailed automatically.

Free hosts sleep when idle; the first request after a pause can take ~30 s. For a
30-client coaching app that is usually acceptable; if not, the cheapest always-on option
is a small VPS (~₹300–400/month) running `node dist/src/main` under pm2.

---

## 6. Frontend recommendation (not built yet)

* **Website (admin only)**: Next.js (App Router) + TypeScript + Tailwind + shadcn/ui, with
  TanStack Query. Calls `/admin/**`. Deploys free on Vercel. Remember to add its origin to
  `CORS_ORIGINS`.
* **Mobile (Flutter)**: used by clients (`/me/**`) and by the admin (`/admin/**`). Use
  `dio` + `riverpod`, store tokens in `flutter_secure_storage`, call `/auth/refresh` on 401.
  Pick the navigation tree from `role` in `GET /auth/me`. CORS does not apply.
* Generate client types from Swagger: `GET /docs-json` → `openapi-typescript` (web) /
  `openapi_generator` (Flutter).
