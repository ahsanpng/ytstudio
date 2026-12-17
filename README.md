# Shorts Factory (new system)

English-only frontend, interface only. All logic lives in the backend repo
`ahsanpng/ytstudio-indol`; this site calls same-origin `/api` (proxied).

## Three flows

1. **Create** — give a reference video (link or upload). The system extracts
   topic/SEO, builds a script package, Muse generates a new original video
   (Chrome extension, or an AI video provider key), copyright/fact gates run,
   then it posts now or at the scheduled time.
2. **Accounts** — paste a TikTok/YouTube/Instagram/Facebook account link.
   The backend bulk-fetches all videos (yt-dlp). Select videos or all, set
   posts per day + start date + time + timezone, and the system recreates
   each oldest-first and schedules the posts.
3. **Queue** — every job with stage, planned/scheduled time, and reason.
   Run now, pause/resume, retry held/failed.

Plus **Setup** (connect YouTube, Muse extension token, write-only keys)
and minimal **Settings**.

## Muse extension

`extension/` is a Chrome MV3 extension. Install: `chrome://extensions` →
Developer mode → Load unpacked → choose `extension/`. Create a token in
Setup, paste backend URL + token in the extension. See `extension/README.md`.

## Develop

```bash
npm install
npm test
npm run build
```
