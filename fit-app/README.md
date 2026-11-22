# Fit N Track: mobile app (Flutter, Android + iOS)

One app for both roles. After sign-in the app picks the side from the account's role.

| Role | Tabs |
|---|---|
| Client | **Today** (workout, water tracker, check-in, daily log), **Workouts**, **Progress**, **Profile** |
| Coach | **Today** (figures, Needs you, client roster, activity), **Clients**, **Check-ins** (review queue), **Library** (programs, exercises) |

The coach can open any active client with **View as client** (client page, or the eye
icon on the dashboard roster). That uses the backend's real impersonation session. A dark
pill at the top shows "Acting as <name>"; **Exit** returns to the screen the coach left.

## Run it

1. Start the backend (`fit-backend`: `npm run start:dev`).
2. In this folder:
   ```bash
   flutter pub get
   flutter run                      # Android emulator uses 10.0.2.2, iOS simulator uses localhost
   ```
3. On a real phone (same Wi-Fi as the laptop), pass the laptop's IP:
   ```bash
   flutter run --dart-define=API_URL=http://192.168.1.20:4000/api/v1
   ```
   Android allows plain `http` for development; use `https` in production.

Checks:
```bash
flutter analyze
flutter test
```

## Signing in

There are no invite links. The coach adds a client with a username; the starting password
is the username followed by `)(713)(` (username `anil` → password `anil)(713)(`). The coach
sees both after adding the client, with **Copy** and **Send on WhatsApp**.

The client signs in with their username, email or mobile number. In **Profile** they can:
- change the password (typing their own, or tapping **Suggest one**, which is optional);
- choose what they sign in with: **Email**, **Mobile number** or a **Custom** username
  (exactly one; the custom field only accepts typing when Custom is chosen);
- edit their name and mobile number;
- **Delete my account**. The account closes like the coach's Remove; the coach can restore it
  with its history by adding the same email again.

While the starting password is in use, Today shows a gentle reminder with **Not now**.

## Water tracker (client Today screen)

- A glass fills toward the daily goal; the litres are shown large, with half-litre segments
  and what is left.
- **+ 0.5 L** and **− 0.5 L** buttons. Taps show at once and are saved 0.6 s after the last
  tap (one request for several taps). If saving fails the number goes back to the last saved
  value and the card says so.
- The daily goal (1.5 to 5 L, default 3 L) is set from the **Goal** chip and kept on the phone.
- Saved in the daily log as `waterLiters`, so the coach sees it under the client's Progress.
- Works from 280 dp phones to tablets; the wave stops when the phone asks for reduced motion.

## Structure

```
lib/
  core/        api client + auth refresh, theme (palette, type), storage, shared widgets
  features/
    auth/      sign-in, session (incl. impersonation)
    client/    today, water, workouts, check-in, progress, profile
    coach/     dashboard, clients, client detail, check-in review, library
```

## Programs on the phone (coach)

Library → **New program**, or open a program and tap the pencil:
- name, goal, weeks, description;
- days (add, rename, rest day, move, duplicate, remove);
- exercises per day from your library (sets, reps, weight, rest, a note; move or remove).
  Fields set on the website that the phone doesn't edit (RPE, tempo, superset) are kept.

Saving a template creates a new version. Clients keep their own copies, so after saving
the app offers **Update plans**; plans you tailored for one client are left alone (use the
website to overwrite those). On a client's page, **Edit plan** changes only that client's plan.

## Exercise demos

YouTube demos play **inside the app** (`youtube_player_iframe`, privacy-enhanced embed).
Links on the player that would open YouTube (title, logo, "Watch on YouTube") are blocked,
so the app never hands off to the YouTube app or a browser. Turn the phone sideways for
full screen.

## Website only (for now)

Building check-in forms, and overwriting tailored client plans with a template update.
