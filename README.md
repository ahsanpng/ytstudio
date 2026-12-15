# Shorts Factory

English-only creator operating system for a faceless History + Science
Facts Shorts channel. **This repo is the frontend interface only** — all
business logic (auth/session, database, media storage/validation, secrets,
settings, scheduling, copyright, watcher, AI, scoring, script checks, bulk
parsing/validation, schedule math, title variations, settings defaults,
copyright testing) lives in the
backend repo `ahsanpng/ytstudio-indol`
(https://ytstudio-indol.vercel.app/). The frontend sends input to same-origin
`/api` (proxied to the backend) and displays what the backend returns.
Normal user login (no admin panel): every user gets their own workspace,
videos, channel connection, settings, and secrets.

## What it does

- **Today:** next best action, mission checklist, coverage, countdown, blockers
- **Topics:** from Watch Accounts and your own input; no starter-idea bank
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
- **Copyright:** interface for the backend Copyright Testing tool — select a
  video/AI job or paste an ad-hoc draft (title/script/source text), run/rerun
  the test, and see the backend report (risk, level, findings + fixes,
  similarity, checked-at, disclaimer), test history, and acknowledged
  override. Topic only, original video; the checker reduces risk, it is not
  clearance.
- **Automation:** full check → fetch → AI create → copyright/fact check → approve → schedule → upload chain with status, toggles, next run, blockers, and activity.
- **Analytics:** honest local workspace analytics only until real YouTube analytics data is connected.
- **Setup:** channel connect, database, AI, video maker/render, storage/timer, private test, and secrets grouped by purpose.
- **Settings:** channel/upload defaults, AI creation, copyright safety, automation, and account.
- **More tools:** Script editor, Production board, local numbers, and Activity. Topics come from Watch Accounts and your own input.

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

## Architecture (frontend/backend split)

- Frontend (interface only): this repo (`ahsanpng/ytstudio`) on
  https://ytstudiopng.vercel.app/ — React/Vite static build (`client/`).
  It only renders the interface and sends user input: no server code, no
  business logic, no auth/session handling (no stored tokens), no database
  or media control, no secrets, no env vars. `vercel.json` builds to
  `client/dist` and rewrites `/api/:path*` to
  `https://ytstudio-indol.vercel.app/api/:path*` before the SPA fallback, so
  the backend session cookie stays same-site. There is no cron in this repo.
- Backend (all logic): `ahsanpng/ytstudio-indol` on
  https://ytstudio-indol.vercel.app/ — Express/MongoDB API owning
  auth/session (HttpOnly cookie set by `POST /api/auth/login|signup`,
  checked via `GET /api/auth/me`, cleared by `POST /api/auth/logout`;
  mutations send `X-Requested-With: ytstudio`), database, media
  validation/storage (`POST /api/media/upload`,
  `POST /api/videos/:id/upload-file`), workspace backup
  (`GET /api/workspace/export`, `POST /api/workspace/import`), secrets,
  settings, scheduling, copyright, watcher (including paste-channel-link
  `POST /api/channels/load` and server-filtered `GET /api/source-posts`),
  AI, tools (`/api/tools/*`), and the daily cron. All env vars/secrets live
  on the backend Vercel project, not here.

## Beginner setup

1. Deploy the backend repo to its Vercel project, then this frontend repo to
   the ytstudiopng project (settings below).
2. In the **backend** project's Vercel env vars, set only the bootstrap pair
   first: `MONGODB_URI` and `TOKEN_ENCRYPTION_KEY`, then redeploy.
3. Open the app, create your account, and open **Setup**.
4. Follow the highlighted step: Google Cloud → copy redirect URI →
   save Client ID/Secret in Secrets → Connect YouTube → choose channel.
5. Configure backend media storage in Secrets (the backend validates and stores uploaded files), or use accessible HTTPS file URLs.
6. Approve one private video and run the private test upload.
7. Bulk add videos, preview the schedule, approve, and let cron post.

Redirect URI: `https://ytstudiopng.vercel.app/api/youtube/callback` (frontend domain; it proxies to the backend)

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

Env vars: **none in this frontend project.** `MONGODB_URI`,
`TOKEN_ENCRYPTION_KEY`, `APP_URL`, Google OAuth values,
`BLOB_READ_WRITE_TOKEN`, `CRON_SECRET`, and AI/render/copyright-provider
values all belong to the backend project (`ytstudio-indol`). After
bootstrap, Google/storage/cron secrets can be managed in Setup instead.

Cron: runs on the backend deployment only; this frontend `vercel.json` has
no cron, only the `/api` proxy rewrite and SPA fallback.

## Safety and secrets

- Passwords are scrypt-hashed on the backend. Sessions are backend-owned
  HttpOnly cookies; the frontend stores no session token and only sends
  credentials with each `/api` request. No admin role exists.
- Secrets are write-only in the UI, AES-256-GCM encrypted in MongoDB, masked
  after saving, and never returned, logged, or exported.
- Bootstrap limit: the first MongoDB URI and encryption key must come from
  Vercel env. Without them, data/secrets are temporary demo data. A MongoDB
  URI saved in the UI still needs the same value in Vercel env + redeploy to
  become the live database.
- Data is saved in the backend database. Settings → Backup downloads a
  backup file from the backend (`GET /api/workspace/export`) and restores
  one through the backend (`POST /api/workspace/import`), which validates
  it. Backups never include passwords, secrets, API keys, session data, or
  YouTube tokens. There is no browser/device backup; MongoDB on the backend
  is required for permanent, multi-device storage and real automation, and
  demo-mode limits are shown from the backend health response.
- Uploads stay gated: approved exact video + connected channel + private
  test passed + durable backend-stored file or HTTPS URL. Uncertain results become
  `needs_check` and are never blind-retried.
- Scheduled videos start private with `publishAt`. Defaults: Education,
  English, made-for-kids No, AI disclosure Yes — all editable in Control.

## Run locally

```bash
npm install
npm run dev
```

Frontend `http://localhost:5173`; Vite proxies `/api` to the backend
deployment (https://ytstudio-indol.vercel.app/). No `.env` is needed here.

## Test and build

```bash
npm test   # frontend smoke tests (interface-only invariants, no backend)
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
