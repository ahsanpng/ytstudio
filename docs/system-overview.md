# System Overview

## Product

Shorts Factory is a creator operating system, not a generic admin dashboard:
mission control, script/fact-check workspace, production board,
bulk publish queue with phone preview, calendar, honest local insights,
guided setup with real YouTube OAuth, and a user-owned Settings.

## Page map

- **Dashboard:** Studio-style channel summary, latest video, alerts, activity, next step, Watch Accounts and Automation status. Local data only; no fake views or revenue.
- **Content:** Studio-style video management with Videos, Shorts, Drafts, Scheduled, Uploaded, Failed/Needs check, and Creating tabs; search/filter/sort, bulk actions, bulk import, calendar, and a video editor with Details, Copyright, Fact check, Schedule, and Analytics/Activity tabs.
- **Watch Accounts:** add TikTok/YouTube/Instagram/Facebook accounts, paste one post link, see found posts, and open AI videos. Other creators are topic inspiration only; the system creates a new original video and does not copy content.
- **Copyright:** interface for the backend Copyright Testing tool — select a
  video/AI job or paste an ad-hoc draft, run/rerun, backend report
  (risk/level/findings+fixes/similarity/checked-at/disclaimer), history,
  acknowledged override. Topic only, original video; the checker reduces
  risk, it is not clearance.
- **Automation:** full check → fetch → AI create → copyright/fact check → approve → schedule → upload chain with status, toggles, next run, blockers, and activity.
- **Analytics:** honest local workspace analytics only until real YouTube analytics data is connected.
- **Setup:** channel connect, database, AI, video maker/render, storage/timer, private test, and secrets grouped by purpose.
- **Settings:** channel/upload defaults, AI creation, copyright safety, automation, and account.
- **More tools:** Script editor, Production board, local numbers, and Activity. Topics come from Watch Accounts and the user's own input.

## Interface rules

- Compact creator-studio density: small login card, slim collapsible navigation,
  small cards, no Help Center, and no top-bar search.
- Every control is custom-built (`client/src/controls.jsx`): dropdowns,
  checkboxes/toggles, number steppers, range sliders, date/time pickers, file
  picker, accordions, scrollbars, and confirm/prompt dialogs. No browser-native
  dropdowns, arrows, range bars, checkboxes, or date/time pickers are shown.
- Toasts auto-close (4s success, 7s errors) with a visible countdown timeline
  and pause on hover/focus.
- Sticky top header and sticky table/list column headers; no page-level
  horizontal scroll.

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
12. **Paste channel link:** Dashboard and Watch Accounts accept a YouTube/TikTok/Instagram/Facebook channel/account/post link and send it to `POST /api/channels/load`; all loaded videos appear under Watch Accounts → Channel videos (thumbnail, title, platform, date, views where present) with backend search/sort/platform-source filtering (`GET /api/source-posts?sourceId=&search=&sort=&limit=&offset=`), Load more (`POST /api/sources/:id/load-more`), Refresh/check, and the backend limit note shown verbatim. Per video: Create original AI video (topic only) and Copyright test.
13. **Full Auto:** each watched account has a Full Auto toggle (`PUT /api/sources/:id/full-auto`); queue progress comes from `GET /api/sources/:id/queue` (loaded/queued/AI done/copyright checked/scheduled/posted/held/failed/needs check, total, next video, oldest-first note, backend blockers verbatim). Loaded videos show their backend state pill. No queue logic in the frontend.
14. **Backup:** data is saved in the backend database; Settings downloads via `GET /api/workspace/export` and restores via `POST /api/workspace/import` (backend-validated, no passwords/secrets/tokens). No browser/device backup.

## Architecture

- **Frontend = interface only** (this repo, `ahsanpng/ytstudio`,
  https://ytstudiopng.vercel.app/): React/Vite static client. It renders
  backend state, collects input, and displays backend verdicts. It contains
  no server code, no business logic (no auth/session handling or stored
  tokens, no database/media control or file type/size verdicts, no
  metadata/script scoring, no bulk CSV/JSON parsing or validation, no
  schedule/timezone math, no title generation, no copyright risk
  computation, no hardcoded settings defaults), no secrets, and no env
  vars. The only browser storage is the sidebar collapsed preference. Word-count and setup/next-step
  text are display-only presentation of backend-provided state.
- **Backend = all logic** (`ahsanpng/ytstudio-indol`,
  https://ytstudio-indol.vercel.app/): Express/MongoDB API — auth/session,
  database, media validation/storage (`/api/media/upload`,
  `/api/videos/:id/upload-file`), workspace export/import, dashboard,
  production, tools (`/api/tools/metadata-score`, `/api/tools/script-check`,
  `/api/tools/bulk-validate`, `/api/tools/variations`), copyright testing
  (`/api/copyright/test`, `/history`, `/override`), settings/defaults,
  scheduling, calendar, secrets, watcher (including
  `/api/channels/load`, server-filtered `/api/source-posts`, load-more),
  AI, YouTube OAuth, upload, auto-check, and the daily cron. All env vars
  live there.
- Split deployment: `vercel.json` here builds `client/dist`, rewrites
  same-origin `/api/:path*` to the backend before the SPA fallback, and
  defines no cron.

## Auth and isolation

Normal signup/login/logout are backend-owned: scrypt password hashing,
HttpOnly session cookie set on login/signup, `GET /api/auth/me` session
check, logout clears the cookie, and mutations require the
`X-Requested-With: ytstudio` header. The frontend stores no token; a
definitive backend 401 shows the login screen with the backend message,
while network/5xx failures keep the user signed in with a retry message.
No admin role. Every query is owner-scoped; OAuth state
is signed and tied to the user. Password reset by email is not configured;
change password is available after login.

## Secrets

Write-only UI, masked display, AES-256-GCM at rest, audit events with name
and time only. Environment values take precedence over saved values; source
is shown per secret. Bootstrap: `MONGODB_URI` + `TOKEN_ENCRYPTION_KEY` must
exist in Vercel env before saved secrets can persist. Encryption-key rotation
re-encrypts the refresh token or blocks safely.

## Bulk auto-scheduler

CSV/JSON/file import with per-row validation, duplicate protection, schedule
preview, posts-per-day with spacing, skip weekdays, shuffle, occupied-slot
skipping, atomic claim before upload, missed-slot rescheduling, safe-failure
retry only, and `needs_check` for uncertain results. Unattended posting
requires durable backend-stored files or accessible HTTPS URLs.

## Production spec

1080×1920, 30fps, 20-30s, 10-12 scenes, each scene ≤3s, no repeated visual,
hook in the first second, word-by-word captions, about -14 LUFS, two-source
fact-check. Targets are editable in Settings.

## Limits

- Real automation is code-ready but externally unverified until Google OAuth
  credentials, MongoDB, backend file storage, deployed domain, channel consent,
  and a private test upload are completed live.
- Vercel Hobby cron runs daily; hourly needs Pro or an external scheduler.
- Browser-selected files are sent to the backend, which validates and stores them; the frontend makes no file type/size verdict.

## Source Watcher, AI Video Factory, and Copyright Check

Per-user `SourceAccount`, `SourcePost`, and `AiJob` records support TikTok,
YouTube, Instagram, and Facebook. Third-party accounts are topic inspiration
only: topic/facts are extracted, then a new angle, original script, visuals,
voice, music, captions, thumbnail, and metadata are created. Source footage,
images, music, script, thumbnail, and distinctive presentation must never be
downloaded, reused, or closely recreated.

Official routes only: YouTube Data API/RSS, Meta Graph API for managed or
authorized Pages/IG professional accounts, TikTok Display API for authorized
accounts, oEmbed where allowed, and manual/bulk URL import. No scraping or
ToS/access-control bypass. Public third-party Instagram/Facebook monitoring
and TikTok third-party monitoring require platform authorization/Research API
approval; manual import remains available.

AI providers are user-controlled: template fallback (clearly not AI), OpenAI,
Gemini, or custom OpenAI-compatible endpoint with model/temperature/max tokens
and write-only `AI_API_KEY`. Render workers receive the production package,
poll/callback with an MP4 URL and asset-licence notes, or the job stops at
`render_queued` for manual file attach. Vercel is not treated as a renderer.

Copyright testing is a backend tool; the Copyright page is only its
interface: select a video/AI job or paste an ad-hoc draft (title, script,
description, source title/text/URL, thumbnail/media URL, attribution,
licence notes, disclosure, original-angle confirmation, fact-check status),
run/rerun `POST /api/copyright/test`, and display the returned report (risk
score, level, findings + fixes, similarity, checker version, checked-at,
provider status, disclaimer), `GET /api/copyright/history`, and the
acknowledged `POST /api/copyright/override`. Reports are stored by the
backend on AI jobs and videos with history, licence assets, override audit,
and YouTube claim status. Backend similarity/media/licence/attribution/
disclosure/template/trademark/likeness checks run after generation and
before approval/scheduling/upload. Optional
`COPYRIGHT_PROVIDER_URL`/`COPYRIGHT_PROVIDER_API_KEY` webhook adds external
fingerprint/Content ID-like results. Defaults block high/blocked auto-approve
and auto-upload; manual override needs explicit acknowledgement. This is a
risk reducer, not clearance: Content ID and rights-holder claims can still
occur, and uploaded videos start with claim status `not_checked`.
