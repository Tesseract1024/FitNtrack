# Setup checklist (zero-cost path)

Everything below stays on free tiers. Total monthly cost: **₹0**.

## 1. Supabase project (free)
1. supabase.com → New project. Pick the region closest to your users (for India: `ap-south-1` Mumbai).
2. Save the database password it shows you — you need it for `DATABASE_URL`.
3. **Project Settings → Database → Connection string → URI**
   * `DATABASE_URL` = the **Transaction pooler** string (port **6543**), append `?pgbouncer=true&connection_limit=10`
   * `DIRECT_URL` = the **Session/direct** string (port **5432**)
4. **Project Settings → API**
   * `SUPABASE_URL` = Project URL
   * `SUPABASE_SERVICE_ROLE_KEY` = `service_role` key — **backend only, never ship it to the web or Flutter app**
5. **Storage → New bucket** → name `progress-photos`, **Public: OFF**. Nothing else to configure;
   the backend issues signed upload/download URLs, so no bucket policies are needed.

Free tier gives 500 MB database + 1 GB storage + 5 GB egress. For 30 clients the database
will sit in the low tens of MB; photos are capped at 60 per client × 5 MB = well inside 1 GB.

> Supabase pauses a free project after 7 days with **no** activity. Any request to your API
> counts as activity, so a live app never pauses. If it ever does, one click un-pauses it.

## 2. Local run
```bash
npm install
cp .env.example .env         # fill in the values from step 1
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"   # run twice for the two JWT secrets
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run prisma:seed
npm run start:dev
```
Open http://localhost:4000/docs and sign in with `ADMIN_USERNAME` / `ADMIN_INITIAL_PASSWORD`,
then change the password.

## 3. Hosting the API (free)
Pick one:

| Option | Cost | Notes |
|---|---|---|
| **Render** free web service | ₹0 | Easiest. Sleeps after 15 min idle; first request then takes ~30 s |
| **Fly.io** | ₹0 on the small free allowance | No sleep with 1 shared-cpu-1x machine; needs a card on file |
| **Oracle Cloud Always Free** VM | ₹0 forever | Always on, 1 GB RAM ARM VM; you manage Node + pm2 yourself |
| Small VPS (Hostinger/DigitalOcean) | ~₹300–400/mo | Only if the client wants guaranteed no cold starts |

Render settings: Build `npm ci && npm run prisma:generate && npm run build`,
Start `npm run start:prod`, Health check path `/health/ready`, and all `.env` values as
environment variables with `NODE_ENV=production`.

Run migrations once from your machine (`npm run prisma:deploy`) — no need to run them on the host.

## 4. Email: optional, and free if you want it
The backend works with **no email provider at all**:
* `POST /admin/clients` returns `invite.inviteLink` → the coach sends it over WhatsApp.
* `POST /admin/clients/:id/reset-password` returns the temporary password to the admin.
* `/auth/password/forgot` is disabled in this mode and returns a clear message telling the
  client to ask their coach.

If you later want invites emailed automatically, both of these are free:
* **Gmail with an app password** — `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`,
  `SMTP_SECURE=true`, `SMTP_USER=<your gmail>`, `SMTP_PASS=<16-char app password>`.
  Limit ~500 mails/day: far beyond 30 clients.
* **Brevo** free tier — 300 emails/day, works from a custom domain.

Set `SMTP_HOST` and the API starts emailing; leave it empty and it returns links instead.
No code change either way.

## 5. What you do NOT need to pay for
* ❌ Transactional email service (SendGrid/Mailgun) — invite links are returned to the admin
* ❌ Object storage (S3/Cloudinary) — Supabase Storage free tier
* ❌ Redis — rate limiting is in-memory, correct for a single instance
* ❌ Push notification service — not used; the client app can poll `/me/checkins/due`
* ❌ APM/monitoring — structured pino logs + `/health/ready` with a free uptime monitor
  (e.g. UptimeRobot free) is enough, and pinging it also keeps a free host awake
* ❌ Managed Postgres — Supabase is the database

## 6. If the project ever outgrows free
In rough order of what to pay for first: Supabase Pro ($25/mo, only past ~500 MB or if you
want daily backups) → an always-on API host (~₹400/mo) → email service (only past ~300/day).
At 30 clients none of these apply.
