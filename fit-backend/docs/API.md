# API reference (summary)

Base URL: `/api/v1`. All routes need `Authorization: Bearer <accessToken>` unless marked **public**.
Interactive docs with request/response schemas: `/docs` (Swagger UI), raw spec: `/docs-json`.

Response envelope

```json
{ "success": true, "message": "OK", "data": { }, "meta": { "page": 1, "pageSize": 20, "total": 3, "totalPages": 1 } }
{ "success": false, "statusCode": 400, "error": "VALIDATION_ERROR", "message": "Validation failed", "details": ["..."], "path": "/api/v1/...", "timestamp": "...", "requestId": "..." }
```

## Health (no prefix)
| Method | Path | Notes |
|---|---|---|
| GET | `/health/live` | process up |
| GET | `/health/ready` | DB reachable |

## Auth
| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/auth/login` | public | `{ identifier (username, email or mobile number), password }` → `{ tokens, user }`. `user.usingDefaultPassword` is true while the password is still `<username>#713` |
| POST | `/auth/refresh` | public | `{ refreshToken }` → new pair; old token revoked; reuse revokes the family |
| POST | `/auth/logout` | any | `{ refreshToken? }` — omit to sign out everywhere |
| GET | `/auth/me` | any | session user incl. `impersonatedBy` |
| GET | `/auth/password/suggestion` | any | `{ password }`: a strong random password the user may use (optional); `Cache-Control: no-store` |
| PATCH | `/auth/username` | any (not impersonating) | `{ type: "EMAIL" }`, `{ type: "PHONE" }` or `{ type: "CUSTOM", username }`; `username` is refused for EMAIL/PHONE |
| POST | `/auth/password/change` | any (not impersonating) | `{ currentPassword, newPassword }` |
| POST | `/auth/password/forgot` | public | only when SMTP configured; always 200 |
| POST | `/auth/password/reset` | public | `{ token, newPassword }` |

## Admin — clients `/admin/clients`
| Method | Path | Notes |
|---|---|---|
| GET | `/` | `?search&status&page&pageSize` |
| POST | `/` | `{ email, fullName, username, phone?, timezone?, profile? }` → active client + `login: { username, password }` + `restored` (true when the email belonged to a removed or self-deleted client, whose history is back) where password is `<username>#713` |
| GET / PATCH / DELETE | `/:clientId` | details / update account+profile / soft delete |
| POST | `/:clientId/suspend` · `/reactivate` | |
| POST | `/:clientId/reset-password` | `{}` → password back to `<username>#713`, signed out everywhere, returns `{ username, password }`. For a client with no login yet send `{ username }` |
| POST | `/:clientId/impersonate` | login as client → `{ tokens, user }` (1 h) |
| GET / POST | `/:clientId/notes` | private coach notes |
| PATCH / DELETE | `/:clientId/notes/:noteId` | |

## Admin — exercises `/admin/exercises`
GET `/` (`?search&muscleGroup&includeArchived`), POST `/`, GET/PATCH/DELETE `/:id`, POST `/:id/restore`.
`videoUrl` accepts any YouTube link; response carries `youtubeVideoId`, `thumbnailUrl`, `embedUrl`.

## Admin — programs & assignments `/admin`

Templates and client plans are separate programs. **Assigning a template copies it into a
private plan for that client**, so editing a template never changes what an assigned client
is training. Propagation is explicit: inspect `usage`, preview a diff, then `push`.

| Method | Path | Notes |
|---|---|---|
| GET | `/programs` | `?search&kind&clientId&sourceTemplateId&includeArchived`. Defaults to `kind=TEMPLATE` |
| POST | `/programs` | `{ name, …, clientId?, days:[{ dayNumber, name, isRestDay?, exercises:[{ exerciseId, targetSets, targetReps, … }] }] }`. No `clientId` → library template; with `clientId` → bespoke client plan |
| GET | `/programs/:id` | detail incl. `kind`, `version`, `sourceTemplate`, `sourceVersion`, `locallyEditedAt` |
| PATCH | `/programs/:id` | name/description/goal/duration. No version bump, no effect on clients |
| PUT | `/programs/:id/days` | replace day structure. On a template: `version++`, **no client affected**. On a plan: only that client, sets `locallyEditedAt` |
| POST | `/programs/:id/save-as-template` | `{ name? }` — copy any program (incl. a tailored plan) into the library |
| DELETE | `/programs/:id` | archive. Always allowed for a template; refused for a plan with an active assignment |
| POST | `/programs/:id/restore` | |
| POST | `/programs/:id/assign` | `{ clientId, startDate, endDate?, trainingWeekdays?[1-7], planName?, notes?, replaceActive? }` → assignment whose `program` is the new copy |
| GET | `/programs/:id/usage` | `?includeCompleted` — per client: `sourceVersion`, `isBehind`, `contentDiffers`, `plan.locallyEditedAt`, `pendingChanges` |
| GET | `/programs/:id/push-preview/:planId` | full structural diff: added/removed/renamed days, added/removed/**swapped** exercises, every changed target |
| POST | `/programs/:id/push` | `{ clientIds?, acknowledgeOverwrite? }` → `{ updated[], unchanged[], blocked[] }`. Omit `clientIds` for everyone on this template. Tailored plans land in `blocked` unless `acknowledgeOverwrite: true` |
| GET | `/assignments` | `?clientId&programId&status` |
| PATCH | `/assignments/:id` | dates / weekdays / status / notes |

### Typical template-update flow
```
PUT  /admin/programs/:templateId/days        # version 1 -> 2, no client changes yet
GET  /admin/programs/:templateId/usage       # who is on v1, and what differs
GET  /admin/programs/:templateId/push-preview/:planId   # exact diff for one client
POST /admin/programs/:templateId/push { clientIds: [...] }
#  -> updated: applied | unchanged: already matched | blocked: tailored, needs acknowledgeOverwrite
```

## Admin — check-ins `/admin/checkins`
| Method | Path | Notes |
|---|---|---|
| GET / POST | `/templates` | monthly check-in forms (`frequency`: MONTHLY, `dueDayOfMonth?`); `questions[].type` ∈ NUMBER, SCALE, BOOLEAN, TEXT, SINGLE_CHOICE, PHOTO |
| GET / PATCH / DELETE | `/templates/:id` | keep question `id`s when editing to preserve history |
| GET / POST | `/templates/:id/assignments` | `{ clientIds[] }` |
| DELETE | `/templates/:id/assignments/:clientId` | |
| GET | `/submissions` | `?clientId&templateId&unreviewed=true&from&to` |
| GET | `/submissions/:id` | includes signed `photoUrls` |
| POST | `/submissions/:id/review` | `{ coachReply? }` |

## Admin — tracking `/admin`
| Method | Path |
|---|---|
| GET | `/clients/:clientId/program` · `/schedule` · `/sessions` · `/daily-logs` · `/measurements` · `/photos` · `/progress/weight` · `/progress/metrics` |
| GET | `/clients/:clientId/exercises/:exerciseId/history` |
| POST | `/clients/:clientId/measurements` |
| GET | `/sessions/:id` |

## Exercise files (workout guides)
An exercise can carry a PDF, Excel (.xlsx/.xls) or CSV file, up to 15 MB, in the private storage bucket at `library/<uuid>.<ext>`.
1. `POST /admin/exercises/file-upload-url` `{ fileName, mimeType, sizeBytes }` → `{ path, uploadUrl, name, method: 'PUT', headers }`.
2. `PUT` the file bytes to `uploadUrl` with that `content-type`.
3. `POST /admin/exercises` or `PATCH /admin/exercises/:id` with `attachment: { path, name, mimeType, sizeBytes }` (`null` on PATCH removes the file; the old file is deleted from storage).

Exercise responses carry `attachment: { name, mimeType, sizeBytes, kind: 'pdf' | 'spreadsheet' } | null`; the storage path never leaves the server.
`GET /admin/exercises/:id/file` and `GET /me/exercises/:id/file` return `{ url, name, mimeType, kind, expiresInSeconds }`: a 1-hour link (PDFs open inline, spreadsheets download with their name).
Needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; without them these endpoints answer 503.

## Admin — dashboard `/admin/dashboard`
GET `/overview`, GET `/activity?limit`, GET `/clients/:clientId`.

GET `/clients/:clientId/tracker?days=7|30|90` (default 30) powers the website's Tracker page. Days are the
client's calendar days. Returns `range`, `client` (profile facts), `program` (+ `week`, `endsInDays`), `upcoming`
(next planned sessions), `flags` (`{tone: red|yellow|green, text}`, most urgent first), `metrics` and `previous`
(same numbers for the window before), `streak {current, best}`, `days[]` (one per day: `planned`, `state`
done|extra|skipped|missed|today|rest, `session`, `log`, `checkin`), `weight` (points, start, goal, progress %),
`weekly` load, `muscleSets`, `lifts` (best set, e1RM by Epley, personal best vs everything before the window),
`body` (first vs latest measurement), `checkins`, `messages`, `photos`, `pinnedNotes`.

## Notifications `/me/notifications` (coach and client, each sees only their own)
| Method | Path | Notes |
|---|---|---|
| GET | `/` | `?limit` (default 50) → `{ items:[{ id, type, title, body, link, readAt, createdAt }], unreadCount }`, last 60 days |
| GET | `/unread-count` | `{ count }` for the bell badge |
| POST | `/:id/read` · `/read-all` | not while impersonating |

Sent automatically. Client: `program_assigned`, `program_updated` (plan edited or template pushed), `checkin_reviewed`.
Coach: `checkin_submitted`, `workout_completed`, `workout_skipped`, `client_deleted_account`.
`link`: `program`, `checkins`, `client:<id>`, `review:<submissionId>`. A failed notification never fails the action.

## Messages (coach <-> client)
One private thread per client. Clients have **no recipient or thread id** anywhere: they can only
write to the coach, in their own thread (id from the JWT). Text is UTF-8, emojis welcome, up to 2000 characters.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/me/messages?before&limit` | client | my thread, oldest first, `{ messages, hasMore }` |
| GET | `/me/messages/unread-count` | client | `{ count }` of unread coach messages |
| POST | `/me/messages` | client, not impersonating | `{ body }` → message (30/min) |
| POST | `/me/messages/read` | client, not impersonating | marks coach messages read |
| GET | `/admin/messages` | coach | every client: `{ client, lastMessage, unread }`, newest first |
| GET | `/admin/messages/unread-count` | coach | `{ count }` |
| GET | `/admin/messages/:clientId?before&limit` | coach | one thread |
| POST | `/admin/messages/:clientId` | coach | `{ body }`; client must be ACTIVE (30/min) |
| POST | `/admin/messages/:clientId/read` | coach | marks the client's messages read |

Each message: `{ id, body, createdAt, fromCoach, sender: { id, fullName }, readAt }`.

## Client — `/me`
| Method | Path | Notes |
|---|---|---|
| GET / PATCH | `/profile` | |
| POST | `/account/delete` | clients only, not while impersonating. `{ password }` → account removed like admin Remove (signed out, cannot sign in, username freed, history kept). Re-adding the same email with `POST /admin/clients` restores it (`restored: true`) |
| GET | `/program` | active assignment + full program |
| GET | `/schedule?from&to` | per-date program day + session status |
| GET | `/workouts/today?date` | day, targets, videos, last performance |
| GET / POST | `/sessions` | list (`?from&to`) / start `{ scheduledDate?, programDayId?, title? }` |
| GET / DELETE | `/sessions/:id` | |
| PUT | `/sessions/:id/sets` | `{ sets:[{ exerciseId, setNumber, reps?, weightKg?, … }] }` |
| DELETE | `/sessions/:id/sets/:exerciseId/:setNumber` | |
| POST | `/sessions/:id/complete` · `/skip` | |
| GET | `/exercises/:id` · `/exercises/:id/history` | |
| GET | `/checkins/templates` · `/checkins/due?date` | |
| POST | `/checkins` | `{ templateId, forDate?, answers:[{ questionId, valueNumber?/valueText?/valueBool?/valuePath? }], clientNotes? }` |
| GET | `/checkins` · `/checkins/:id` | |
| GET / PUT | `/daily-logs` | upsert by `logDate` |
| DELETE | `/daily-logs/:date` | |
| GET / POST | `/measurements` · DELETE `/measurements/:id` | |
| POST | `/photos/upload-url` | `{ mimeType, purpose? }` → `{ uploadUrl, path, token }`; PUT the file to `uploadUrl` |
| POST | `/photos` | confirm `{ storagePath, takenAt, pose?, mimeType, sizeBytes? }` |
| GET | `/photos` · DELETE `/photos/:id` | signed `url` per photo |
| GET | `/progress/weight` · `/progress/metrics` | |

### Photo upload from the app
```
1. POST /me/photos/upload-url { mimeType: "image/jpeg" }      -> { uploadUrl, path }
2. PUT  <uploadUrl>  (body = file bytes, header content-type: image/jpeg)
3. POST /me/photos   { storagePath: path, takenAt: "2026-11-17", pose: "FRONT", mimeType: "image/jpeg", sizeBytes }
```
For PHOTO check-in questions use `purpose: "checkin"` in step 1 and put `path` into `answers[].valuePath`.

