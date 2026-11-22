# Data model

Source of truth: `prisma/schema.prisma`. Table names are snake_case; ids are UUIDs.

```
users ──1:1── client_profiles
  │
  ├─< invitations            (one-time tokens, hashed)
  ├─< refresh_tokens         (rotating sessions; actor_id set when admin impersonates)
  ├─< password_reset_tokens
  ├─< coach_notes            (private to admin)
  ├─< audit_logs             (actor / subject)
  │
  ├─< program_assignments >── workout_programs ──< program_days ──< day_exercises >── exercises
  │                                 │  kind = TEMPLATE | CLIENT_PLAN
  │                                 └──self──> source_template_id (a plan points at the
  │                                             template it was snapshotted from)
  │         │                                             │
  │         └───────────< workout_sessions >──────────────┘  (program_day_id, SET NULL on delete)
  │                            └─< set_logs >── exercises
  │
  ├─< checkin_template_assignments >── checkin_templates ──< checkin_questions
  ├─< checkin_submissions ──< checkin_answers >───────────────────┘
  │
  ├─< daily_logs             (unique per client+date)
  ├─< body_measurements      (unique per client+date)
  └─< progress_photos        (storage_path in private bucket)
```

## Key decisions

* **`admins` and `clients` views.** Read-only views over `users` (migration
  `20261122010000_admin_client_views`) so Supabase lists coaches and clients separately.
  They hide `password_hash`, use `security_invoker`, are not readable by the `anon` /
  `authenticated` API roles, and skip removed accounts. When a column is added to `users`,
  recreate the views to show it.
* **One `users` table for both roles.** `role` + `status` drive behaviour; `client_profiles`
  holds coaching-specific fields. Simpler auth, one audit trail, trivial impersonation.
* **The admin creates the login.** A new client is `ACTIVE` with a username and the
  argon2id hash of `<username>)(713)(`; `using_default_password` is true until they change it.
  `username_type` (CUSTOM / EMAIL / PHONE) records what the username is; EMAIL and PHONE
  keep `username` equal to the email / the last 10 digits of the mobile number.
  `INVITED` remains only for legacy rows from the old invitation links (no login yet);
  the `invitations` table is kept for history and no longer written.
* **Refresh tokens are persisted (hashed) and rotated.** Each login starts a *family*;
  presenting an already-rotated token revokes the whole family (stolen-token defence).
  Impersonation sessions carry `actor_id` so the admin can refresh while viewing as a
  client but the session still expires within `JWT_IMPERSONATION_TTL`.
* **Programs are templates or client-specific** (`client_id` null vs set). Assignment
  references the program directly; editing a template changes it for everyone assigned,
  duplicating makes an independent copy. Scheduling is computed, not materialised:
  `(start_date, training_weekdays, days[])` → which day is due on any date.
* **Sessions reference program days with `ON DELETE SET NULL`** so coaches can restructure
  programs without losing logged history; every set already stores its `exercise_id`.
* **Check-in questions are soft-versioned.** Editing a form deactivates removed questions
  instead of deleting them, so historic answers keep their labels.
* **Daily log is a fixed table, check-ins are dynamic.** The dashboard needs stable
  columns (weight, steps, sleep…) to compare clients; coaches still get custom forms.
* **Money/weight/length use `Decimal`** columns; the response interceptor converts them to
  JSON numbers so apps never see decimal strings.
* **Soft delete only where history matters** (users, exercises, programs). Everything
  owned by a client cascades on hard delete of the user row, which never happens through
  the API — "remove client" is a soft delete.
* **`citext` for email/username** gives DB-level case-insensitive uniqueness.

## Enums
`Role` ADMIN|CLIENT · `UserStatus` INVITED|ACTIVE|SUSPENDED · `MuscleGroup` ·
`ProgramKind` TEMPLATE|CLIENT_PLAN · `AssignmentStatus` ACTIVE|COMPLETED|CANCELLED ·
`SessionStatus` IN_PROGRESS|COMPLETED|SKIPPED · `CheckinFrequency` DAILY|WEEKLY ·
`QuestionType` NUMBER|TEXT|SCALE|BOOLEAN|SINGLE_CHOICE|PHOTO · `PhotoPose` FRONT|SIDE|BACK|OTHER · `Gender`
