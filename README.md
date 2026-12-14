# Shorts Factory

English-only MERN creator operating system for a faceless History + Science
Facts Shorts channel. Normal user login (no admin panel): every user gets
their own workspace, videos, channel connection, settings, and secrets.

## What it does

- **Today:** next best action, mission checklist, coverage, countdown, blockers
- **Idea Lab:** searchable idea bank, transparent scores, template variations
- **Script Room:** hook/script editing, duration and scene estimates, two sources
- **Board:** drag-and-drop production stages with readiness checklists
- **Publish:** bulk CSV/JSON/file import, phone preview, metadata quality,
  bulk approve, schedule preview, auto-schedule, metadata export
- **Calendar:** 14-day schedule, fill empty slots, reschedule
- **Insights:** honest local numbers only; no fake YouTube analytics
- **Setup:** guided wizard, write-only secrets, Connect YouTube, private test
- **Control:** schedule, publishing, production, automation, account settings

Bulk flow: add many videos → preview exact schedule → approve → cron posts
due approved videos automatically when channel, test, and storage are ready.

## Beginner setup

1. Deploy to Vercel (settings below).
2. In Vercel env vars, set only the bootstrap pair first:
   `MONGODB_URI` and `TOKEN_ENCRYPTION_KEY`, then redeploy.
3. Open the app, create your account, and open **Setup**.
4. Follow the highlighted step: Google Cloud → copy redirect URI →
   save Client ID/Secret in Secrets → Connect YouTube → choose channel.
5. Add a Vercel Blob token in Secrets, or use accessible HTTPS file URLs.
6. Approve one private video and run the private test upload.
7. Bulk add videos, preview the schedule, approve, and let cron post.

Redirect URI example: `https://YOUR_DOMAIN/api/youtube/callback`

Google steps: create a Cloud project, enable **YouTube Data API v3**, create
an **OAuth client ID (Web application)**, add the redirect URI above, and add
your Google account as a test user if the OAuth app is unverified. Google may
require app verification before public users can connect.

## Vercel settings

- Root Directory: `./`
- Framework Preset: Other
- Install Command: `npm install`
- Build Command: `npm run build`
- Output Directory: `client/dist`

Env vars: `MONGODB_URI`, `TOKEN_ENCRYPTION_KEY`, `APP_URL`,
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (optional
when `APP_URL` is set), `BLOB_READ_WRITE_TOKEN`, `CRON_SECRET`.
After bootstrap, Google/storage/cron secrets can be managed in Setup instead.

Cron: `vercel.json` calls `/api/cron/auto-check` daily at 13:00 UTC
(18:00 Asia/Karachi, one hour before the default 19:00 slot). Vercel Hobby
cron is limited (daily); hourly posting needs a Pro plan or an external
scheduler sending `Authorization: Bearer CRON_SECRET`.

## Safety and secrets

- Passwords are scrypt-hashed. Sessions are httpOnly cookies with hashed
  server-side tokens. No admin role exists.
- Secrets are write-only in the UI, AES-256-GCM encrypted in MongoDB, masked
  after saving, and never returned, logged, or exported.
- Bootstrap limit: the first MongoDB URI and encryption key must come from
  Vercel env. Without them, data/secrets are temporary demo data. A MongoDB
  URI saved in the UI still needs the same value in Vercel env + redeploy to
  become the live database.
- Uploads stay gated: approved exact video + connected channel + private
  test passed + durable file (Blob or HTTPS URL). Uncertain results become
  `needs_check` and are never blind-retried.
- Scheduled videos start private with `publishAt`. Defaults: Education,
  English, made-for-kids No, AI disclosure Yes — all editable in Control.

## Run locally

```bash
npm install
cp .env.example .env
npm run dev
```

Frontend `http://localhost:5173`, API `http://localhost:5000`.
Without `MONGODB_URI`, per-user memory tenants are used for local review.

## Test and build

```bash
npm test
npm run build
```

## Maintenance

- Check Setup readiness and the audit log weekly.
- Rotate secrets in Setup; encryption-key changes re-encrypt the YouTube
  refresh token or block with a clear error.
- Inspect `failed` / `needs_check` items in Publish before retrying.
- Keep the deployed URL private or use Vercel Deployment Protection as an
  extra layer; app login still protects every workspace.
