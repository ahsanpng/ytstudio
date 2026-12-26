# Shorts Factory (new system)

English-only frontend, interface only. All logic lives in the backend repo
`ahsanpng/ytstudio-indol`; this site calls same-origin `/api` (proxied).

## Six steps

1. **Load** — paste a TikTok/YouTube/Instagram/Facebook account link
   (Accounts) or a reference video (Create). The backend loads all videos
   itself (yt-dlp).
2. **Save** — loaded videos persist per user with thumbnail/title/views/
   likes/duration/date and a state (new/queued/done). Sort: All, Newest,
   Oldest, Most viewed, Least viewed, Most liked, Longest, Shortest.
   Search + state filter + select shown/all/none.
3. **Generate** — route selector (Create/Setup): Muse extension
   (default; job queue + token, Muse returns the video through the
   extension) or AI API (Runway/Luma/Kling/custom, write-only key).
4. **Copyright test** — every generated video is checked before schedule;
   risk score shows on the queue item, high risk is held with reason.
5. **Schedule** — posts/day, start date, times, timezone; queue shows the
   planned time per video.
6. **Upload** — backend cron/auto-check uploads to the connected YouTube
   channel at the slot time; queue shows the YouTube link or the blocker.

Pages: Create (home summary + stepper), Accounts, Queue, Setup, Settings.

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
