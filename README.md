# Shorts Factory

English-only frontend, interface only. All logic lives in the backend repo
`ahsanpng/ytstudio-indol`; this site calls same-origin `/api` (proxied).

## Three tabs

- **Make Videos** — **Full Auto by default**: one box at the top (account
  link + videos per day + upload time, prefilled 1/day 7 PM) and one huge
  **Start Full Auto** button. The backend loads and saves every video,
  queues all oldest-first with schedule slots, makes each new video
  (Muse extension default, or AI API), copyright tests it, and uploads
  at its slot time. New videos on the account add automatically
  (watch toggle per account). Live summary per account: total, done,
  in queue, next upload, Pause/Resume Full Auto. Manual tick-select is a
  collapsed optional section below ("Choose videos myself (optional)").
- **My Queue** — plain status per video (Waiting for Muse, Making video,
  Copyright test passed/held, Scheduled for…, Uploaded + YouTube link),
  progress bar, Pause/Resume, Refresh.
- **Setup** — checklist: 1 Connect YouTube (Google steps + copyable
  redirect URI when not ready), 2 Who makes the videos (extension token
  or AI API provider/key), 3 Defaults, 4 Keys (write-only).

Light theme, big text, custom controls only (no native dropdowns/
checkboxes/date/time pickers), sticky header, mobile bottom nav.
Work survives tab switches and reloads (keep-alive pages + saved
selection/form state, hash routing `#make #queue #setup`).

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
