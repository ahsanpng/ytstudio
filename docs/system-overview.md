# System Overview

## Product

Shorts Factory is a creator operating system, not a generic admin dashboard:
mission control, idea scoring, script/fact-check workspace, production board,
bulk publish queue with phone preview, calendar, honest local insights,
guided setup with real YouTube OAuth, and a user-owned Settings.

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

## Interface rules

- Compact creator-studio density: small login card, slim collapsible navigation,
  small cards, no Help Center, and no top-bar search.
- Every control is custom-built (`client/src/controls.jsx`): dropdowns,
  checkboxes/toggles, number steppers, range sliders, date/time pickers, file
  picker, accordions, scrollbars, and confirm/prompt dialogs. No browser-native
  dropdowns, arrows, range bars, checkboxes, or date/time pickers are shown.
- Toasts auto-close (4s success, 7s errors) with a visible countdown timeline
  and pause on hover/focus.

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
12. **Device backup:** the signed-in workspace is snapshotted to browser local storage (keyed by email, no passwords/secrets/tokens). In demo mode, if a server reset makes login report the account missing, signing in with the same email/password recreates the account and auto-restores the snapshot; Settings can download, restore from file, or clear the device backup. Same-browser protection only — MongoDB remains required for permanent multi-device storage.

## Architecture

- MongoDB/Mongoose: users, sessions, videos, pipeline, settings, events,
  YouTube connection, encrypted app secrets — all scoped by `ownerId`.
- Express API: auth, dashboard, ideas, production, bulk import/scheduling,
  calendar, settings import/export/reset, secrets, YouTube OAuth, upload,
  auto-check, cron.
- React/Vite: warm editorial UI, bento layouts, kanban, phone preview,
  mobile bottom navigation, 30-second refresh.
- Vercel: static client + `api/index.js` serverless API + daily cron.

## Auth and isolation

Normal signup/login/logout, scrypt password hashing, httpOnly session cookie
plus bearer token for API clients, hashed session tokens, CSRF header check
for cookie mutations. No admin role. Every query is owner-scoped; OAuth state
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
requires durable files: Vercel Blob or accessible HTTPS URLs.

## Production spec

1080×1920, 30fps, 20-30s, 10-12 scenes, each scene ≤3s, no repeated visual,
hook in the first second, word-by-word captions, about -14 LUFS, two-source
fact-check. Targets are editable in Settings.

## Limits

- Real automation is code-ready but externally unverified until Google OAuth
  credentials, MongoDB, Blob/file storage, deployed domain, channel consent,
  and a private test upload are completed live.
- Vercel Hobby cron runs daily; hourly needs Pro or an external scheduler.
- Browser-selected files are immediate-upload only unless stored in Blob.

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

Copyright reports are stored on AI jobs and videos with history, licence
assets, override audit, and YouTube claim status. Local similarity/media/
licence/attribution/disclosure/template/trademark/likeness checks run after
generation and before approval/scheduling/upload. Optional
`COPYRIGHT_PROVIDER_URL`/`COPYRIGHT_PROVIDER_API_KEY` webhook adds external
fingerprint/Content ID-like results. Defaults block high/blocked auto-approve
and auto-upload; manual override needs explicit acknowledgement. This is a
risk reducer, not clearance: Content ID and rights-holder claims can still
occur, and uploaded videos start with claim status `not_checked`.
