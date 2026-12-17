# Shorts Factory — Muse Generator (Chrome extension)

Muse generates the new AI videos. This extension connects Muse to the
Shorts Factory backend: it lists generation jobs (reference video + SEO +
script package), and sends the generated video back. The backend then runs
the copyright gate and schedules/posts automatically.

## Install (load unpacked)

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose this `extension` folder.
4. Open Shorts Factory → **Setup** → **Muse extension** → **Create token**.
5. Click the extension icon, paste the backend URL
   (`https://ytstudiopng.vercel.app`) and the token, then **Save + connect**.

## Use

1. In Shorts Factory, add a reference video (Create) or fetch an account
   and create a schedule plan (Accounts).
2. Open the extension. Waiting jobs appear with the reference video link,
   thumbnail, and script package.
3. Click **Claim**, then **Copy prompt** and give it to Muse.
4. When Muse returns the new video, choose the file (or paste its URL)
   and click **Send generated video**.
5. The backend checks copyright, schedules, and posts at the planned time.

The token is shown once in Setup, stored hashed in the backend, and can be
revoked any time from Setup.
