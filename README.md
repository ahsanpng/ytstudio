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

## Page map

- **Dashboard:** Studio-style channel summary, latest video, alerts, activity, next step, Watch Accounts and Automation status. Local data only; no fake views or revenue.
- **Content:** Studio-style video management with Videos, Shorts, Drafts, Scheduled, Uploaded, Failed/Needs check, and Creating tabs; search/filter/sort, bulk actions, bulk import, calendar, and a video editor with Details, Copyright, Fact check, Schedule, and Analytics/Activity tabs.
- **Watch Accounts:** add TikTok/YouTube/Instagram/Facebook accounts, paste one post link, see found posts, and open AI videos. Other creators are topic inspiration only; the system creates a new original video and does not copy content.
- **Copyright:** low-risk, needs-review, blocked, and claims-after-upload summary; searchable check table; findings/fixes, rerun, licence/attribution/disclosure records, provider status, and acknowledged override. Local checks are not Content ID clearance.
- **Automation:** full check → fetch → AI create → copyright/fact check → approve → schedule → upload chain with status, toggles, next run, blockers, and activity.
- **Analytics:** honest local workspace analytics only until real YouTube analytics data is connected.
- **Setup:** channel connect, database, AI, video maker/render, storage/timer, private test, and secrets grouped by purpose.
- **Settings:** channel/upload defaults, AI creation, copyright safety, automation, and account.
- **More tools:** optional Idea finder, Script editor, Production board, local numbers, and Activity. Starter ideas are pre-loaded topics, not live trends or fetched account posts; template variations are labelled “Template, not AI”.

## Activity-flow map

1. **Onboarding:** signup → Setup checklist → Watch another account or paste post → Create → Review → Schedule.
2. **Watch account:** choose platform → enter handle/link/ID → save → first check → Found posts → create/auto-create.
3. **Paste post:** paste URL → fetch topic/details → confirm topic → AI creates original package → copyright/fact check → Review.
4. **Bulk import:** paste/upload → validate → preview row errors → confirm import → preview schedule → confirm schedule.
5. **AI creation:** waiting → analyzing topic → writing script → scenes/visuals → voice/captions → making MP4 → ready/blocked with fix.
6. **Copyright/facts:** run → score/findings → fix each issue → rerun → pass/manual review/blocked.
7. **Review:** preview → edit → checks → approve/reject → schedule.
8. **Upload:** ready → scheduled → uploading → uploaded/failed/needs check. Uncertain uploads are not blind-retried.
9. **Setup:** each step shows why, status, action, success tick, and next step.
10. **Settings/secrets:** change → validate → save → confirmation → Activity log. Secrets stay masked; test/replace/delete are explicit.
11. **Recovery:** missing setup, platform authorization limits, AI/render failure, high copyright risk, and uncertain upload each show what happened, what is safe, the exact fix, and where to click.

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
- Device backup safety net: while signed in, the workspace (settings, videos,
  ideas, watched accounts/posts, AI jobs, copyright reports, activity) is
  backed up to this browser's local storage, keyed by account email. If the
  demo server resets and login reports the account missing, signing in with
  the same email/password recreates the account and restores the workspace.
  Settings also offers backup download, restore from file, and clear device
  backup. Backups never include passwords, secrets, API keys, session data, or
  YouTube tokens, and restore resets channel verification/test status. This
  protects same-browser use only; MongoDB is still required for permanent,
  multi-device storage and real automation.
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

## Source Watcher + AI Video Factory

The Watcher is designed for **third-party source accounts as topic discovery
and inspiration only**:

- Extract the topic/facts only.
- Create a new angle, original script, new visuals, voice, music, captions,
  thumbnail, and metadata.
- Never download, reuse, or closely recreate source footage, images, music,
  script, thumbnail, or distinctive presentation.
- Fact-check from independent reliable sources.
- Pass the copyright similarity gate before approval/upload.
- Add attribution where appropriate. Attribution is not a licence.

Add TikTok, YouTube, Instagram, or Facebook sources with handle, account ID,
profile URL, interval, filters, max posts, auto-create, and auto-approve
(default off). Manual single/bulk post URL import works for all four
platforms and is the fallback when account monitoring needs authorization.
Only official API/RSS/oEmbed routes are used; there is no scraping or
access-control bypass.

### Platform setup and limits

- **YouTube:** a channel ID (`UC...`) can use the public RSS feed fallback.
  Handle resolution, duration, and statistics need `YOUTUBE_API_KEY` from a
  Google Cloud project with YouTube Data API v3 enabled.
- **Instagram/Facebook:** Meta Graph API checks Instagram professional
  accounts and Facebook Pages you manage/authorize with `META_ACCESS_TOKEN`
  (plus `META_APP_ID`/`META_APP_SECRET` for oEmbed where allowed). Public
  third-party accounts cannot be monitored without authorization/API access;
  use manual URL import.
- **TikTok:** Display API/Login Kit checks an authorized account with
  `TIKTOK_ACCESS_TOKEN` (client key/secret are stored for setup). Third-party
  account monitoring needs TikTok Research API approval; use manual URL
  import/oEmbed where allowed.
- Fetched posts are normalized and deduplicated per user by platform +
  external ID/URL. Check-now, check-all, filters, max posts, pause, interval,
  error recording, and exponential backoff are supported. Cron checks due
  sources and polls rendering jobs.

### AI, render, and upload flow

Choose **template, OpenAI, Gemini, or custom OpenAI-compatible** in Control,
set the model/base URL/temperature/max tokens, and save `AI_API_KEY` in Setup
Secrets. Without a key/provider, a clearly labelled local template draft is
generated; it is never called AI-generated. Packages include hook, 50-80 word
script, 10-12 scenes (each <=3s), visual prompts, <=5-word overlay text,
title/description/tags, pinned comment, thumbnail text, caption SRT,
fact-check queries, safety notes, attribution, transformation rules, and the
copyright report.

Rendering needs an external worker because Vercel serverless is not a
long-running ffmpeg/AI video renderer. Save `RENDER_WORKER_URL` and
`RENDER_WORKER_SECRET` in Setup. Contract:

```http
POST {RENDER_WORKER_URL}/jobs
Authorization: Bearer <RENDER_WORKER_SECRET>
{ "jobId": "...", "ownerId": "...", "callbackUrl": "https://.../api/render/callback",
  "package": { "script": "...", "scenes": [], "captionSrt": "...", "metadata": {} } }

GET {RENDER_WORKER_URL}/jobs/{externalJobId}
-> { "status": "rendering|rendered|failed|needs_check", "fileUrl": "https://.../short.mp4",
     "assetLicences": { "visuals": "...", "music": "...", "voice": "...", "fonts": "..." } }

POST /api/render/callback
Authorization: Bearer <RENDER_WORKER_SECRET>
{ "ownerId": "...", "jobId": "...", "fileUrl": "https://.../short.mp4",
  "assetLicences": { "music": "...", "voice": "...", "fonts": "..." } }
```

Without a worker, jobs stop honestly at `render_queued`; attach a rendered
HTTPS MP4 URL manually. Rendered jobs create a Content draft with
attribution and AI-disclosure defaults. Auto-approve (default off) requires
rendered file + fact-check sources + low copyright risk. Cron uploads only
when YouTube is connected, the private test passed, a durable file exists,
and copyright gates pass. Uncertain uploads become `needs_check`.

## Copyright Check

The checker runs after AI/template package generation, again before
approval/scheduling/upload, and manually from AI job detail or Publish
Control. It reports a 0-100 risk score, Low/Medium/High/Blocked level,
itemized findings, exact fixes, checked time, checker version, and stored
history per job/video.

Checks include n-gram/Jaccard similarity and longest copied phrase against
source caption/description/transcript, repeated phrases, source media
URL/hash reuse, visuals/music/voice/font licence notes, attribution,
AI/synthetic disclosure, reused/template risk, trademark/logo/person-likeness
review fields, original-angle confirmation, and independent fact-check.

Settings gates: maximum allowed risk (default 69), auto-approve maximum
(default 29), manual review for medium/high, licence-note, attribution, and
disclosure requirements. High/blocked risk cannot auto-approve or auto-upload.
Manual override above the limit requires explicit acknowledgement and is
recorded in the activity log.

Optional external provider: save `COPYRIGHT_PROVIDER_URL` and
`COPYRIGHT_PROVIDER_API_KEY` in Setup Secrets. The app sends:

```http
POST {COPYRIGHT_PROVIDER_URL}
Authorization: Bearer <COPYRIGHT_PROVIDER_API_KEY>
{ "version": 1, "subject": {}, "candidate": {}, "source": {}, "assets": {}, "localReport": {} }

-> { "id": "...", "score": 0, "level": "low|medium|high|blocked",
     "findings": [{ "code": "...", "severity": "medium", "points": 10,
                    "title": "...", "detail": "...", "fix": "..." }] }
```

If no provider is configured, local checks still run and the UI says the
external fingerprint/Content ID check is not configured. After upload, claim
status starts as `not_checked`; update it from YouTube Studio/API in Publish
Control. **The checker reduces risk but cannot guarantee no claim, Content ID
match, strike, or rights-holder action.** Never reuse source footage, music,
script, images, or thumbnail without a licence.
