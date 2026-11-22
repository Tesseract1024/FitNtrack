# Login changes (21 Nov 2026): update the app to match

The backend no longer uses invitation links. Bring the Flutter app in line with this.
`BUILD_PROMPT.md` (sections "Hard constraints", "Coach features" and "Client features")
already describes the target behaviour in full.

## Removed from the backend
- `GET /auth/invite`, `POST /auth/invite/accept` (now 404)
- `POST /admin/clients/:id/resend-invite` (now 404)
- `sendEmail` in `POST /admin/clients` (now rejected as an unknown field)

So in the app: delete the accept-invite screen, its route and the deep-link handling
(`lib/features/auth/accept_invite_screen.dart`, `lib/core/utils/invite_links.dart`, the
invite parts of `auth_remote.dart`, `router.dart` and `app.dart`).

## New or changed
| Call | Body | Returns |
|---|---|---|
| `POST /admin/clients` | `{ email, fullName, username, phone?, timezone?, profile? }` | client + `login: { username, password }` (password is `<username>)(713)(`) + `restored` |
| `POST /admin/clients/:id/reset-password` | `{}` or `{ username }` for a client with no login yet | `{ username, password }` |
| `POST /auth/login` | `{ identifier, password }`: identifier may be a username, an email or a mobile number | `{ tokens, user }` |
| `GET /auth/password/suggestion` | none | `{ password }` |
| `POST /me/account/delete` | `{ password }` (clients only) | `null`; account removed like the coach's Remove, history kept |
| `PATCH /auth/username` | `{ type: "EMAIL" }`, `{ type: "PHONE" }` or `{ type: "CUSTOM", username }` | session user |

`user` (login response and `GET /auth/me`) and client records now also carry
`usernameType` (`CUSTOM` / `EMAIL` / `PHONE`) and `usingDefaultPassword` (boolean).
Status `INVITED` now means "no login yet" (legacy clients only).

Password rule for a new password: at least 8 characters with upper case, lower case and
a number. Username rule for a custom username: 3-30 characters of letters, numbers, dot,
underscore or hyphen, starting with a letter or number and containing a letter.
