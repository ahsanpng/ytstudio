# System Overview

## Product

Shorts Factory is a creator operating system, not a generic admin dashboard:
mission control, idea scoring, script/fact-check workspace, production board,
bulk publish queue with phone preview, calendar, honest local insights,
guided setup with real YouTube OAuth, and a user-owned Control Center.

## Architecture

- MongoDB/Mongoose: users, sessions, videos, pipeline, settings, events,
  YouTube connection, encrypted app secrets — all scoped by `ownerId`.
- Express API: auth, dashboard, ideas, production, bulk import/scheduling,
  calendar, settings import/export/reset, secrets, YouTube OAuth, upload,
  auto-check, cron.
- React/Vite: warm editorial UI, bento layouts, kanban, phone preview,
  command palette (Ctrl K), mobile bottom navigation, 30-second refresh.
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
fact-check. Targets are editable in Control Center.

## Limits

- Real automation is code-ready but externally unverified until Google OAuth
  credentials, MongoDB, Blob/file storage, deployed domain, channel consent,
  and a private test upload are completed live.
- Vercel Hobby cron runs daily; hourly needs Pro or an external scheduler.
- Browser-selected files are immediate-upload only unless stored in Blob.
