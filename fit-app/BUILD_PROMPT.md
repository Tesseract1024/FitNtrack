# Build the Fit N Track mobile app (Flutter, Android + iOS)

You are building the mobile app for **Fit N Track**, a single-coach fitness coaching platform (Kahunas-style). Project root: `C:\Al-am\FitNtrack\Fit N Track`. Put the Flutter app in the `fit-app` folder. Before writing code, read `fit-backend` (controllers, DTOs, Prisma schema, docs) and `fit-frontend/src/lib/types.ts` and `fit-frontend/src/components` (the admin website, which already consumes `/admin/**`) so every request and field name matches the real API. Do not invent endpoints.

## Hard constraints
- NO nutrition, meal tracking or calorie counting, anywhere.
- NO public registration and NO invite links. The coach adds each client with a username; the starting password is always `<username>)(713)(` (username `anil` → password `anil)(713)(`). The client signs in with those and may change them later from Profile.
- NO payments, Stripe or in-app purchases.
- Running cost must stay at 0 rupees: no paid SDKs or services. Free packages only. Push notifications are optional and must not require a paid service.
- Android and iOS from one codebase. Dart null safety, Flutter stable.

## Who uses the app
One app, two roles:
1. **Client** — trains and checks in.
2. **Coach (admin)** — can do everything from the phone, including everything a client can do.

### The key feature: one-tap "Switch to client view"
- The coach can switch into any client's view with one tap, from the client's page and from a quick switcher (search/list of clients) reachable from anywhere in the admin UI.
- Use the backend's impersonation support (the access token carries an `act` claim). Read how it is implemented in `fit-backend` first and use that flow exactly. Do not fake it on the client side.
- While acting as a client, the coach sees the real client experience and can do what the client can do: log workouts, submit daily check-ins, log weight/measurements, upload progress photos, and so on, on the client's behalf.
- Show an unmistakable but elegant banner or pill while impersonating ("Acting as Hunar" with an Exit button). Exiting returns to the coach's own view in one tap, restoring the previous screen and the coach's own session. Writes made while impersonating must be clearly the coach acting as the client.
- Handle the impersonation token's lifetime and refresh correctly (the backend notes say refresh behaviour under impersonation needs care; read it and test it). Never leave the coach stuck in a client session.
- Check the backend's "dual role on /me/**" design: the same `/me/**` endpoints serve both roles. Use that, don't duplicate screens.

## Coach features (match what `/admin/**` offers)
- Today dashboard: figures (trained today, checked in, waiting for review, workouts in 7 days), a "Needs you" list (check-ins to review, clients quiet for 3+ days, clients without a program, clients without a login yet), the client roster with status colour, last active, 7-day adherence, and a recent activity feed.
- Clients: list with status filters (all/active/no login yet/suspended), search by name, email or username.
- Add a client: name, email, **username** (required; prefill from the first name, lower-case, editable), phone, goal, starting weight. `POST /admin/clients` returns the client plus `login: { username, password }`; show both large and clear with "Copy login details" and "Share on WhatsApp". The backend returns 409 for a taken username, email or phone number; show the message next to the form.
- Reset password: `POST /admin/clients/:id/reset-password` with `{}` puts the password back to `<username>)(713)(`, signs the client out everywhere and returns `{ username, password }`. For a legacy client with status INVITED (no login yet), send `{ "username": "..." }` to create their login ("Set up login").
- Show "Signs in as <username>" and a "Default password" badge when `usingDefaultPassword` is true. Suspend, reactivate, remove.
- Client detail: overview figures, training tab (assigned program, logged sessions), check-ins tab (review submissions, add feedback), progress tab (weight chart, daily logs, measurements, photos), coach notes, profile.
- Exercises library: create/edit/archive/restore, YouTube video link (show the thumbnail, open the demo).
- Programs: templates and client plans. Remember the invariant: assigning a template gives the client their own snapshot copy; editing a template never changes existing client plans; pushing a template change to clients shows a diff preview and needs explicit acknowledgement before overwriting. Day editor with exercises, sets, reps, weight, RPE, rest, tempo, notes, superset group, rest days.
- Check-in forms: build forms (questions, types, frequency), assign to clients or everyone, review submissions.
- Account/settings, sign out.

## Client features (`/me/**`)
- Sign in with ONE field labelled "Username, email or mobile number" plus password (`POST /auth/login` with `identifier`). Mobile numbers may be typed with +91, spaces or a leading 0; the backend matches the last 10 digits. There is no invite or accept-invite screen.
- While `usingDefaultPassword` is true (from `/auth/me` and the login response), show a gentle, dismissible reminder on Today ("You're using the starting password. Change it in Profile.") with a button to Profile. Changing is optional; never block the app.
- Profile → Change password: current password, new password, confirm. A "Suggest a strong password" button is optional to use: it calls `GET /auth/password/suggestion` (returns `{ password }`), fills both fields and shows the password with a copy button and a show/hide toggle; the client can still type their own instead. The new password must be at least 8 characters with upper case, lower case and a number; show this rule live as they type. `POST /auth/password/change` signs out other devices; afterwards `usingDefaultPassword` is false.
- Profile → Username: three options, exactly one selected (segmented control or radio group):
  1. **Email**: shows their email, read-only. The custom username field is hidden and disabled.
  2. **Mobile number**: shows their mobile number, read-only. Disabled with a hint "Add your mobile number first" if the profile has none. The custom field is hidden and disabled.
  3. **Custom**: enables a text field (3-30 characters: letters, numbers, dot, underscore, hyphen; must include a letter; lower-cased).
  Save with `PATCH /auth/username` and body `{ "type": "EMAIL" }`, `{ "type": "PHONE" }` or `{ "type": "CUSTOM", "username": "..." }`. Never send `username` with EMAIL or PHONE (the backend rejects it). Show the 409 message when the name is taken. After saving, show "You now sign in with …". If the mobile number is the username, changing the number in Profile changes the username too, and the number cannot be removed until another option is chosen; explain that in the UI.
- Profile → Delete my account (clients only; never shown to the coach's own account). Place it at the bottom of Profile, quiet red text, not a big button. It opens a sheet that explains in plain words: "Your account will be closed and you will be signed out. Your coach keeps your training history and can restore your account if you change your mind." The client confirms by typing their password and pressing a red "Delete my account" button. Call `POST /me/account/delete` with `{ password }`. On 400 show "Password is incorrect" under the field. On success clear the stored tokens, go to the sign-in screen and show "Your account has been deleted."
- Changing the password or username and deleting the account are blocked while the coach is viewing as the client (403); hide those controls in that mode and say why.
- Sign in, stay signed in securely, sign out.
- Today: today's workout from the assigned plan, today's check-in, streak and a weekly view.
- Workout logging: smooth set-by-set logging (weight, reps, RPE), a rest timer, exercise demo video, previous-session numbers shown for reference, finish/skip a workout.
- Daily check-in forms with the coach's questions; daily log (weight, steps, sleep, energy, mood, soreness).
- Progress: weight chart, measurements, progress photos (camera/gallery upload).
- Profile and password change.

## Architecture
- Folder structure by feature (`features/auth`, `features/coach/...`, `features/client/...`, `core/api`, `core/theme`, `core/widgets`).
- State management: Riverpod (with codegen only if it helps). Navigation: go_router with role-aware route guards. HTTP: dio with interceptors. Models: freezed + json_serializable or hand-written, matching the API envelope.
- API base URL from a config (`--dart-define=API_URL=...`). Default for development: `http://10.0.2.2:4000/api/v1` on the Android emulator, `http://localhost:4000/api/v1` on the iOS simulator, and a LAN IP for real phones. Document this.
- Response envelope is `{ success, message, data, meta? }`. Paginated endpoints put the array in `data` and paging in `meta`. DATE columns arrive as `YYYY-MM-DDT00:00:00.000Z`; treat them as calendar dates and never shift them by time zone.
- Auth: access token (15 min) + refresh token (30 days, rotating, reuse detection). Store tokens in `flutter_secure_storage`. Use ONE single-flight refresh (concurrent 401s must wait on the same refresh call). On refresh failure, sign out cleanly. Reusing an old refresh token revokes the whole family, so never fire two refreshes.
- Offline-friendly where it matters: cache the current plan and today's workout; queue workout-set writes while offline and sync when back online, without duplicates.
- Friendly error handling: plain-language messages, retry buttons, skeleton loaders, no raw exceptions shown.

## Design and experience (this is the priority)
The app must feel premium, fast and calm. Target 60/120 fps with no jank.

**Visual language**
- Do NOT make it look generic or AI-generated: no default Material blue, no purple gradients, no stock-card grids, no ALL-CAPS eyebrow labels over every heading.
- Palette (light first, full dark mode too):
  - Ink navy `#17233B` for text and primary surfaces
  - Paper `#F3F4F1` for backgrounds, white `#FFFFFF` for cards
  - Action blue `#2B50C4` for primary buttons
  - Status colours used consistently everywhere: green `#2C7A4D` on track, amber `#D9A514` due, red `#C0352B` needs attention
  - One warm accent for celebration moments (streaks, finished workout), e.g. coral `#E8603C`, used sparingly
  - Dark mode: deep navy `#0E1626` background, `#16213A` surfaces, lifted tints of the same status colours; check contrast (WCAG AA).
- Type: one strong variable family (Archivo, or a comparable one, bundled as an asset, no network fonts) with a condensed weight for headings and a clean weight for body. Clear type scale, big readable numbers for workout logging.
- Shape: 12–16 px radii on cards, 10 px on controls, consistent spacing scale (4/8/12/16/24).
- Signature element: the "plate" motif from the website (the small coloured vertical bars that encode status). Reuse it for status, adherence and the app logo, so the app and website feel like one product.

**Motion and feel**
- One orchestrated moment per screen at most. Meaningful transitions only: shared-element hero for exercise demos, a smooth set-completed check with light haptics, an animated streak ring, a satisfying "workout complete" screen.
- Gesture-friendly: swipe between days, pull to refresh, bottom sheets for actions, large touch targets (min 48 px), thumb-reachable primary actions, safe-area aware.
- Haptic feedback on set completion and key confirmations; respect "reduce motion" settings.
- Skeleton loaders, optimistic updates, instant navigation, image caching.
- Coach UI optimised for one-handed use: bottom navigation (Today, Clients, Programs, More) and a persistent, obvious "View as client" action. Client UI: bottom navigation (Today, Workouts, Progress, Profile).
- Responsive for small phones and tablets; accessibility: semantic labels, dynamic text size, screen-reader support.

## Quality bar
- `flutter analyze` clean; unit tests for the token/refresh logic, the impersonation enter/exit flow and the models; widget tests for the main screens; at least one integration test that signs in, logs a workout and checks in.
- Build runs on both an Android emulator and the iOS simulator. Give exact commands to run the backend and the app, and the Android/iOS permissions needed (camera, photo library, internet, cleartext HTTP for local dev only).
- App name "Fit N Track", bundle id `com.fitntrack.app` (ask me if I want a different one). Provide launcher icon and splash derived from the plate logo.

## How to work
1. Read the backend and website first. Report back a short summary of the API surface you will use and any mismatch you find, before coding.
2. Propose the design plan (palette tokens, type scale, a screen map and the impersonation flow diagram in text) and wait for my OK on the design.
3. Build in this order: core (theme, API client, auth + refresh, secure storage, routing) → client app (sign in, today, workout logging, check-in, progress) → coach app (dashboard, clients, programs, exercises, forms, check-in review) → the one-tap switch-to-client flow → polish (motion, haptics, dark mode, offline) → tests.
4. Test against my running backend on `localhost:4000` and tell me honestly what you could and could not verify. Do not claim a screen works unless you ran it.
5. Keep a short README in `fit-app` with setup, run and build steps, and known limitations.
