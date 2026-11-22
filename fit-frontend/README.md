# Fit N Track: admin website

The coach's console. It talks to `../fit-backend` and serves **the admin only**. Clients use the Flutter app.

Next.js 16 (App Router), TypeScript, Tailwind CSS 4, TanStack Query. One typeface, Archivo, set narrow for titles.
Status colours follow competition weight plates: green is on track, yellow is due, red needs attention, blue is the action colour.

## Run it

```bash
cd fit-frontend
npm install
cp .env.example .env.local      # API_URL=http://localhost:4000/api/v1
npm run dev                     # http://localhost:3000
```

Start the backend first (`npm run start:dev` in `fit-backend`). Sign in with the admin account from the backend seed
(`ADMIN_USERNAME` / `ADMIN_INITIAL_PASSWORD` in `fit-backend/.env`).

Checks: `npm run typecheck` and `npm run build`.

## What is here

| Area | Screens |
|---|---|
| Today | Roster with status plates, who has gone quiet, live activity feed |
| Clients | List and search, invite (copy link or send on WhatsApp), profile, suspend, reactivate, reset password, remove, coach notes |
| Client detail | Overview, training (plan and logged sets), check-ins, progress (weight chart, metrics, daily logs, measurements, photos), notes, profile |
| Programs | Template library, builder (days, exercises, sets, reps, kg, RPE, rest, tempo, supersets), assign, **who is on which version, diff preview, push, overwrite of tailored plans** |
| Exercises | Library with YouTube links and a live thumbnail preview, archive and restore |
| Check-ins | Review queue with replies, all submissions, form builder, who gets which form |
| Account | Change password |
| `/accept-invite` | Public page where a client picks a username and password. The backend's invite links point here (`APP_WEB_URL`) |

## How sign-in works

Tokens never reach the browser's JavaScript. The browser calls this site's own `/api/bff/*`, and a Next.js route handler
adds the bearer token from httpOnly cookies and forwards the call to the API.

* The access token is refreshed on the server. Concurrent requests share **one** refresh call, because the API revokes
  the whole session if a rotated refresh token is presented twice.
* Logout always names the refresh token, so it ends this browser's session and nothing else.
* Changing the password signs every session out (the API does that), so the page signs you out and asks you to sign in again.
* Client accounts are refused at sign-in: this site is for the coach.
* CORS is not involved, because the browser only talks to its own origin.

## Layout

```
src/app/(app)/            signed-in pages and the shell
src/app/api/              login, logout and the /bff proxy
src/proxy.ts              redirects signed-out visitors to /login
src/components/           ui kit, charts, program and form editors
src/lib/                  api client, types, formatting, session cookies
```

## Not built yet

* **View as client** (impersonation). The API supports it, but this site has no client screens to show, so the coach reads every
  client's data through the client detail tabs instead. It belongs in the Flutter app.
* Dark theme, and drag-to-reorder in the builders (up and down buttons are used).
* Generated API types. `src/lib/types.ts` is written by hand from the backend DTOs; regenerate from `/docs-json` if the API changes a lot.
