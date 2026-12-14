# YT Studio

English-only MERN stack system for queueing, approving, scheduling, and
maintaining YouTube History and Science Facts Shorts.

## Stack

- MongoDB with Mongoose
- Express API
- React with Vite
- Node.js

## Features

- Dashboard with readiness and health checks
- Video queue with approval gate and duplicate protection
- Content pipeline from idea to uploaded
- Calendar and daily scheduling at 19:00 Asia/Karachi
- Guided Setup for Studio login, channel confirmation, and test upload
- Activity log, safe dry-run, auto-check, and maintenance status
- English metadata defaults: Education, private, made for kids false,
  AI/synthetic disclosure true

## Safety

Day 1 seed data is a demo draft only. It is not approved or uploaded.
The channel seed status is `login_done`, not verified, and the test upload
status is `not_done`.

Real upload stays locked until:

1. The correct channel is confirmed.
2. A private or unlisted test upload passes.
3. A real YouTube upload adapter is configured.

The API never fakes a successful YouTube upload.

Never commit `.env`, tokens, passwords, databases, videos, or `node_modules`.

## Run locally

```bash
npm install
cp .env.example .env
npm run dev
```

Frontend: `http://localhost:5173`
API: `http://localhost:5000`

If `MONGODB_URI` is empty, the server uses seeded in-memory data for local
review and tests. Set `MONGODB_URI` for persistent MongoDB storage.

## Test and build

```bash
npm test
npm run build
```

## Deploy on Vercel

The repo includes `vercel.json` and `api/index.js` for Vercel.

- Root Directory: `./`
- Framework Preset: Other
- Install Command: `npm install`
- Build Command: `npm run build`
- Output Directory: `client/dist`

Set `MONGODB_URI` in Vercel Environment Variables for persistent data.
Without it, the API uses seeded in-memory demo data that can reset.
Do not add a YouTube token until the upload adapter and channel verification
are ready.

## Structure

```text
client/   React + Vite interface
server/   Express API, Mongoose models, validation, tests
docs/     System overview
```
