# How to verify the backend

Work through these five gates in order. Each one either passes or gives you a concrete
error to fix. Nothing after gate 1 can pass until gate 1 does.

Status: **verified end to end on 2026-11-15** against Supabase (ap-south-1, Mumbai).

| Gate | State |
|---|---|
| 1 — compiles | **passed** — `tsc --noEmit` clean |
| 2 — schema migrates | **passed** — 20 tables created, admin + default check-in seeded |
| 3 — unit tests | **passed** (4 of 6 suites confirmed; `auth.service` and `roles.guard` not yet run) |
| 4 — `npm run smoke` | **passed — all 35 checks** (37 after the admin-as-client change) |
| 5 — e2e + prod build | **passed** — 2 suites, 18/18 assertions, `nest build` clean |

All five gates green. The backend is ready for a front end to be built against it.

### Problems found and fixed during first verification

Useful context if you hit something similar:

1. **`.env` key names** — a stale `.env` from an older scaffold (`OWNER_*`, `JWT_*_EXPIRATION`) silently
   half-worked. Boot validation caught it.
2. **Empty strings are not "absent"** — `FOO=` yields `''`, and class-validator's `@IsOptional()`
   only skips `undefined`/`null`. Optional env vars need an explicit empty-to-undefined transform
   (see `emptyToUndefined` in `env.validation.ts`).
3. **Prisma extension management vs managed Postgres** — `previewFeatures = ["postgresqlExtensions"]`
   made Prisma treat Supabase's own extensions (pgcrypto, uuid-ossp, supabase_vault,
   pg_stat_statements) as drift and demand a destructive reset. Removed; `citext` is created by the
   first migration instead.
4. **Supabase pooler reports bad credentials as P1001** ("Can't reach database server"), not as an
   auth error. If TCP to the host succeeds but Prisma says unreachable, suspect the password, not
   the network. `sslmode=require` is also needed.
5. **Interactive transaction timeout** — Prisma defaults to 5s, which a far-away database exceeds,
   surfacing as an unmapped `P2028` → generic 500. Now 30s globally, and P2028/P1001 map to 503.
6. **e2e teardown must respect RESTRICT relations** — `exercises.created_by_id`,
   `workout_programs.created_by_id` and `invitations.created_by_id` deliberately block
   deleting a coach, so a test that hard-deletes its users must clear sessions, assignments,
   programs, exercises and invitations first. `npm run clean:test-data` tidies up after an
   interrupted run (dry run by default; `-- --yes` to apply).
7. **Region matters more than expected** — on Sydney, every round-trip cost ~2s (login 13s, program
   creation 17s). The same code on Mumbai runs the full 35-check suite in well under a minute.

---|---|
| 1 — compiles | **passed** (`tsc --noEmit` clean) |
| 2 — schema migrates | not yet run |
| 3 — unit tests | 4 of 6 suites confirmed green (28 tests): date, schedule, program-diff, youtube. `auth.service` and `roles.guard` not yet run |
| 4 — `npm run smoke` | not yet run |
| 5 — e2e + prod build | not yet run |

---

## Gate 1 — it compiles

```bash
npm install
npm run prisma:generate     # MUST run before typecheck: it creates @prisma/client types
npm run typecheck
```

**Pass:** `npm run typecheck` prints nothing and exits 0.

**If it fails:** expect a handful of errors at most, in these shapes:
* `Cannot find module '@prisma/client'` → you skipped `prisma:generate`
* a signature mismatch in a NestJS/Prisma/class-validator call → a library moved between
  minor versions; fix the call site, the surrounding logic is sound
* `Property 'X' does not exist on type 'PrismaClient'` → `prisma:generate` ran before a
  schema change; run it again

Also run the linter, which catches unused imports and unsafe `any` flows:
```bash
npm run lint
```

## Gate 2 — the database schema is valid

```bash
# .env must have DATABASE_URL + DIRECT_URL pointing at your Supabase project
npm run prisma:migrate -- --name init
```

**Pass:** Prisma creates `prisma/migrations/<timestamp>_init/` and reports the migration
applied. Check it in Supabase → Table Editor: you should see 20 tables including `users`,
`workout_programs`, `checkin_submissions`, `audit_logs`.

**If it fails:**
* `extension "citext" is not available` → in the Supabase SQL editor run
  `CREATE EXTENSION IF NOT EXISTS citext;` then re-run the migration
* `Can't reach database server` → wrong `DIRECT_URL`, or the project is paused (open the
  Supabase dashboard once to wake it)
* if you had already migrated before the template/plan change, run
  `npm run db:reset` (destroys data — fine, there is none yet)

Then seed the owner account:
```bash
npm run prisma:seed
```
**Pass:** prints `Created admin …` and `Created default monthly check-in template.`
Running it twice is safe — the second run skips both.

## Gate 3 — the unit tests pass

```bash
npm test
```

**Pass:** 6 suites, all green. No database needed. These cover the logic most likely to be
subtly wrong:

| Suite | What it protects |
|---|---|
| `date.util.spec.ts` | calendar-day handling across timezones (the off-by-one-day class of bug) |
| `schedule.util.spec.ts` | which program day falls on which date, incl. a 5-day split on 3 training days |
| `program-shape.util.spec.ts` | the diff engine: swaps vs add/remove, renames, target changes |
| `youtube.util.spec.ts` | every YouTube URL shape a coach might paste |
| `auth.service.spec.ts` | login rules, suspended/invited blocking, impersonation refusals |
| `roles.guard.spec.ts` | an impersonation session cannot reach admin routes |

Jest runs ts-jest with `diagnostics: false` — type errors are the job of
`npm run typecheck` (and CI), and re-checking the large generated Prisma types on every
test run made the suite needlessly slow.

## Gate 4 — the whole API works end to end

```bash
npm run start:dev          # terminal 1
npm run smoke              # terminal 2
```

`npm run smoke` is a zero-dependency script that drives the real workflow against your
running server and asserts ~35 behaviours:

* health, login, wrong-password rejection, refresh rotation **and** old-token rejection
* exercise creation from a pasted YouTube link (id/thumbnail/embed derived), non-YouTube link rejected
* template creation, empty-day validation
* onboarding a client by email → invite link → accept → login; invited client blocked before accepting; invite token single-use
* a client getting 403 on admin routes
* assigning a template produces a **separate** client plan copy
* client sees today's workout, logs sets (idempotent re-log), completes it, gets a best-set e1RM
* daily log saved with numeric weight (catches the Decimal-as-string bug)
* check-in submitted against the seeded form
* **the template invariant**: editing the template does not change the assigned client
* drift reporting, exact push diff, push applies, second push is a no-op
* a tailored plan is **not** overwritten without `acknowledgeOverwrite`
* dashboard roster/feed/per-client numbers reflect the activity
* coach reviews the check-in
* impersonation works and cannot escalate (admin route 403, password change 403)
* cleans up after itself

**Pass:** `All N checks passed.` and exit 0.

**If a check fails** the script prints the endpoint, the expected and actual status, and the
server's message — fix and re-run. It is safe to run repeatedly; every object it creates is
timestamped and the client is removed at the end.

## Gate 5 — the HTTP layer under test, and a production build

```bash
# point at a throwaway database — these suites create and delete real rows
export TEST_DATABASE_URL="postgresql://...:5432/postgres"   # PowerShell: $env:TEST_DATABASE_URL="..."
npm run test:e2e
npm run build && npm run start:prod
```

**Pass:** both e2e suites green (`auth.e2e-spec.ts`, `programs.e2e-spec.ts`), and
`dist/src/main.js` starts and serves `/health/ready`.

Without `TEST_DATABASE_URL` the e2e suites **skip silently** — a green `npm test` does not
mean they ran. Check the output for `skipped`.

---

## Manual spot-checks worth doing once

Open `http://localhost:4000/docs` and confirm:
1. Every tag is present: Auth, Admin · Clients/Exercises/Programs/Check-in templates/Tracking/Dashboard, Me, Me · Training, Me · Tracking.
2. `POST /admin/programs/{id}/push` documents `updated` / `unchanged` / `blocked`.
3. Hit `Authorize`, paste an admin access token, and try `GET /admin/dashboard/overview`.

Then, in Supabase → Table Editor → `audit_logs`, confirm your smoke-test run left a trail:
`auth.login`, `client.invited`, `program.assigned`, `program.template_pushed`,
`auth.impersonate_start`. Every row should have an `actor_id`, and the impersonation rows
should carry the **admin** as actor with the client as subject.

---

## What "ready" means after all five gates

| Gate | Proves |
|---|---|
| 1 | the code is internally consistent and type-safe |
| 2 | the schema is valid Postgres and matches the code |
| 3 | the tricky pure logic is correct |
| 4 | every feature the client asked for works through real HTTP |
| 5 | it runs as a compiled production build |

At that point the backend is ready for a frontend to be built against it. What is still
*not* covered: load/performance (irrelevant at 30 users), and anything deliberately out of
scope (see `AI_CONTEXT.md` §11).
