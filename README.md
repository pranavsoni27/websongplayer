# Sonora

Sonora is a responsive YouTube likes and playlists player. It reads a user's account with the official YouTube Data API v3 and plays videos only through the official YouTube IFrame Player API. It does not scrape, proxy, download, convert, or hide player ads.

## What is included

- React, Vite, TypeScript, React Router, TanStack Query, Zustand, Tailwind CSS, and Netlify Functions.
- Google OAuth authorization-code flow with HMAC-validated state and an AES-256-GCM encrypted, `HttpOnly`, `Secure`, `SameSite=Lax` refresh-token cookie.
- Liked videos, personal playlists and playlist items; library search and optional submitted YouTube search.
- A persistent YouTube player; queue add, play-next, remove, drag/button reorder and clear; shuffle/repeat; stop; seek and 10-second jumps; volume; playback speed; sleep timer; fullscreen; keyboard shortcuts; Song/Video sizing; and pause-on-hidden-page.
- A virtualized liked-video list by default (with a remembered grid/list preference) and an IndexedDB library cache that expires after 30 days.
- Queue playback advances automatically when a video ends and skips known-unplayable liked tracks where another track is available.
- Local IndexedDB metadata cache with a 30-day expiry, local player preferences, app-shell PWA caching, and no media caching.
- Dark and light themes, reduced-motion support, responsive layouts, Privacy and Terms screens.

## Run locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env` and fill in the Google OAuth values below.
3. Install packages and start Netlify's local function runtime:

   ```sh
   npm install
   npx netlify dev
   ```

   Use `http://localhost:8888` as the local app origin. The configured OAuth redirect URI must match exactly.

4. Run checks:

   ```sh
   npm test
   npm run build
   ```

`npm run dev` starts only Vite; OAuth and API features require Netlify Functions, so use `netlify dev` for a working local app.

## Google Cloud and OAuth setup

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable **YouTube Data API v3** in APIs & Services → Library.
3. Configure the OAuth consent screen. Set the application name, support email, developer contact, and links to the deployed Privacy and Terms pages. Request only `https://www.googleapis.com/auth/youtube.readonly`.
4. While developing, add your Google account as a test user. An External app left in **Testing** mode has refresh tokens that expire after seven days for scopes beyond basic identity. Publish the consent screen to **In production** before relying on long-term access. Google may require OAuth verification for the YouTube read-only scope; follow the current verification flow in the console.
5. In OAuth clients, create a **Web application** client. Add the exact callback URI as an authorized redirect URI:
   - Local: `http://localhost:8888/.netlify/functions/auth-callback`
   - Deployed: `https://YOUR-SITE.netlify.app/.netlify/functions/auth-callback`
6. Put the client ID and secret in environment variables only; never put the secret in frontend code or commit `.env`.

## Netlify deploy

1. Push this folder to your Git provider and import the project in Netlify.
2. Add these variables in Site configuration → Environment variables:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REDIRECT_URI` — exact deployed callback URL above
   - `COOKIE_SECRET` — at least 32 cryptographically random bytes; keep stable between deploys
   - `ALLOWED_CHANNEL_ID` — optional YouTube channel ID to restrict who can connect
3. Add the deployed callback URI to the Google OAuth client's authorized redirect URIs.
4. Deploy. Netlify uses `npm run build`, publishes `dist`, and deploys `netlify/functions`.
5. Open the site over HTTPS and connect your YouTube account. Disconnect and reconnect if access is revoked or the refresh token expires.

The encrypted cookie lives in the browser that completed the connection; it does not synchronize between devices. The app has no user database or server-side token store.

## Important API and policy details

- `videos.list` with `myRating=like` requires OAuth and is limited to 1,000 liked videos. The API does not provide the time a video was liked, so the app cannot promise true “recently liked” order or date-liked sorting. Liked results are not a complete YouTube Music library; the public YouTube API does not expose that library.
- Search uses the quota-costly `search.list` endpoint only after the user submits a YouTube search. Browsing likes and playlists uses the account API endpoints.
- An IFrame Player viewport must be at least 200 × 200 pixels. Sonora keeps the actual player visible at that minimum or larger, including while music is playing; it is not an audio-only or hidden player.
- YouTube's own controls, ads, availability rules, and terms remain in effect. Embedded videos that cannot be played may be skipped by YouTube or reported by the player.
- Private or non-embeddable liked videos are skipped and a notice links to the official YouTube Likes playlist.
- The refresh token is encrypted, but a cookie cannot keep a user signed in across separate devices. `Secure` cookies require HTTPS in deployment.
- Google and YouTube policies and OAuth requirements can change; review the linked official docs before public launch.

## Manual device checklist

### Desktop

- Connect, sync, reconnect after revocation, and disconnect; verify the browser cookie is `Secure`, `HttpOnly`, and `SameSite=Lax`.
- Check likes, playlists, categories, local search, and submitted YouTube search. Confirm an empty or quota-exceeded response is understandable.
- Play, pause, stop, seek/10-second jumps, previous/next, shuffle/repeat, queue add/play-next/remove/reorder/clear, volume, speed, sleep timer, fullscreen, Song/Video sizing, and keyboard controls.
- Confirm the player remains visible and at least 200 × 200 while playing, page visibility pauses playback, and ads/player controls are not covered.
- Test browser refresh, restored queue/position without autoplay, offline cached metadata, and the 30-day expiry.
- Check dark/light mode, reduced-motion, keyboard focus, Privacy/Terms links, and install prompt.

### Android

- Test current Chrome at 320 px and a typical phone width, portrait and landscape.
- Check touch targets, safe-area spacing, queue, player controls, play gesture/autoplay restrictions, pause on app switch, and PWA install.
- Verify the player remains unobstructed and at least 200 × 200 in the mini and Now Playing layouts.

### iPhone

- Test current Safari, portrait and landscape, safe-area spacing, touch controls, queue, and switching apps.
- Verify YouTube playback starts only after a user gesture, pauses when Safari is backgrounded, and the player remains visible at its minimum size.
- Test Add to Home Screen and the standalone app shell; confirm offline behavior never caches video or audio.

## Known limits

- YouTube does not provide playback as an audio-only stream; the official embedded video player stays visible by design.
- The YouTube API's likes endpoint returns at most 1,000 videos, and some liked videos may not be embeddable or available to the account.
- Playlist items are enriched through `videos.list`; items that YouTube omits are skipped, and YouTube can still reject playback later.
- YouTube does not provide when a video was liked. The app displays YouTube's returned order; its date sort is by video release date, not like date.
- OAuth testing-mode refresh tokens expire after seven days for this scope; production publishing and any required verification must be completed in Google Cloud.
- Source code alone cannot activate Google sign-in: the site owner must create OAuth credentials, configure consent, and enter secrets in Netlify. A third-party sign-in cannot safely bypass Google's required YouTube API authorization.

## Official docs checked

- [YouTube Data API `videos.list`](https://developers.google.com/youtube/v3/docs/videos/list) — OAuth required for `myRating`, with liked-video pagination capped at 1,000.
- [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference) — embedded viewport minimum is 200 × 200 pixels.
- [YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies) — official playback and user-data policy requirements.
- [Google OAuth 2.0 for web server applications](https://developers.google.com/identity/protocols/oauth2/web-server) — authorization code and offline access.
- [Netlify Functions overview](https://docs.netlify.com/build/functions/overview/) — serverless request handler deployment.
