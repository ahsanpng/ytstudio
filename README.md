# Shorts Factory

English-only frontend, interface only. All logic lives in the backend repo
`ahsanpng/ytstudio-indol`; this site calls same-origin `/api` (proxied).

## Three tabs

- **Make Videos** — one wizard page, 4 numbered steps top to bottom:
  1. Paste an account link → **Load all videos** (backend loads and saves
     every video itself), or make from one video link/file.
  2. Tick the saved videos you want (search, sort, Select all, sticky
     selected count).
  3. Choose schedule (videos per day, start date, upload time, timezone)
     and who makes the videos: **Muse makes it** (Chrome extension,
     default) or **AI API makes it** (Runway/Luma/Kling/custom key).
  4. One big **Start** button. Videos are made new, copyright tested,
     then uploaded at their scheduled times.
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
