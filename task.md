AI Coder Prompt: YouTube Music Player Web App
Prepared for Pranav. Copy everything in this doc into your AI coder.
1. Your role and goal
You are a senior full-stack engineer and product designer. Build a complete, production-ready, responsive web music player that connects to my Google/YouTube account and shows and plays the music I have liked. It should feel like Netflix (cinematic rows and hero banner) combined with Spotify and YouTube Music (library, queue, persistent player). Use an original name, logo and design. Do not copy any company’s branding or assets.
Deliver the whole project with every file in full. No placeholders, TODOs, fake data in production paths or buttons that do nothing.
Before coding, check the current official docs for the YouTube Data API v3, YouTube IFrame Player API, YouTube API Developer Policies, Google OAuth 2.0 and Netlify Functions. Where they differ from this prompt, follow the docs and tell me.
2. Hard rules
• Use only official APIs. No scraping, no unofficial YouTube Music libraries, no browser cookies.
• Play only through the official YouTube IFrame Player. Never download, proxy, convert or extract audio or video.
• Do not block, skip or hide ads, and add no ads of our own. I expect ad-free playback to come from my YouTube Premium membership, if I have one.
• The player must stay visible and at least 200x200 px whenever something is playing. Nothing may cover it, including overlays, artwork or menus.
• No background playback. Pause when the page is hidden.
3. Tech stack
• React with Vite, TypeScript, Tailwind CSS, React Router
• TanStack Query for API data, Zustand for player and queue state
• Netlify hosting, with Netlify Functions for OAuth and API calls
• No database. Preferences in localStorage, API data cached in IndexedDB
• Installable PWA (app shell only; never cache media)
4. Connecting my account
The app has no sign-up, password or account system of its own. The first screen has one button: Connect YouTube.
• Use the OAuth 2.0 authorization code flow through Netlify Functions, with state validation, access_type=offline and the youtube.readonly scope.
• Keep the client secret on the server only.
• Store the refresh token encrypted in an HttpOnly, Secure, SameSite=Lax cookie so I stay connected on each device. Refresh access tokens silently.
• If the token is revoked or expired, show a friendly Reconnect screen.
• Add a Disconnect button in Settings that revokes access and clears all stored data.
• Support an optional ALLOWED_CHANNEL_ID environment variable so only my channel can use my deployment.
5. My music
• Fetch liked videos with videos.list and myRating=like, following every page. Keep music items (categoryId 10) by default, with a toggle to show all liked videos.
• Also show my own playlists and their items (playlists.list with mine=true, then playlistItems.list).
• YouTube Music has no public API. Do not promise an exact copy of my YouTube Music library. If some liked songs are not returned, say so in an info note.
• Fetch titles, channel names, thumbnails and durations. Derive an artist name from the channel title, removing suffixes such as “ - Topic”.
• Cache results so the app opens instantly, then refresh in the background. Add a manual Sync button. Never keep cached API data longer than 30 days.
• Skip deleted, private and non-embeddable videos automatically and show a short notice with an Open on YouTube link.
6. Screens
1.  Home: hero banner with a featured liked song; horizontal rows for Recently liked, Recently played, Top artists in my likes, My playlists and Shuffle picks. Build these from my own data only.
2.  Liked Music: grid and list views, sort (date liked, title, artist, duration), filter, Play all and Shuffle all. Virtualize long lists.
3.  Search: instant search inside my library. A separate Search YouTube button runs search.list only on submit, because its daily quota is small.
4.  Artists and Playlists pages.
5.  Now Playing: full screen view with the player, controls and Up Next queue.
6.  Settings: default mode, theme, Sync, Disconnect.
7.  Privacy and Terms pages, linking to the YouTube Terms of Service and Google Privacy Policy.
7. Song and Video modes
Put a clear Song | Video switch at the top of the app and in Now Playing. Remember my choice.
• Video mode: large 16:9 player.
• Song mode: large album art with a blurred colour background, and a compact but fully visible player (at least 200x200 px) beside or below it. This is a music-focused layout, not an MP3 or audio-only stream.
• Switching modes must not reload or restart the track. Keep one player instance mounted for the whole app and only change its size and position. It must survive page navigation.
8. Controls
• Play, pause, stop, previous, next
• Previous restarts the track if more than 3 seconds have played
• Seek bar with elapsed and total time; back and forward 10 seconds
• Volume and mute (use device volume where mobile browsers block it)
• Shuffle, repeat off/all/one, playback speed
• Autoplay next track
• Queue: view, reorder by drag, remove, Play next, Add to queue, Clear
• Fullscreen, Open on YouTube, sleep timer
• Keyboard: Space, arrows, N, P, M, S, R, F
Keep the YouTube player’s own controls and settings available. Keep buttons in sync with the player’s real state. If the browser blocks autoplay, show a Tap to play button. Save the queue and position and restore them on reopen, without autoplaying.
9. Design and responsiveness
• Dark theme by default, with a light option. Smooth, restrained animation that respects reduced motion.
• Desktop: left sidebar, top bar with search and the Song/Video switch, bottom player bar, collapsible queue panel.
• Mobile: bottom navigation, mini player that keeps the required player size, full screen Now Playing, large touch targets, safe-area padding.
• Work from 320 px to large monitors, in portrait and landscape, with no horizontal page scroll.
• Include loading skeletons, empty states, offline and error states, and accessible labels and focus styles.
10. Reliability and security
• Handle quota exceeded, rate limits, expired tokens, network loss and player errors with clear messages and retry.
• Validate every function input, never log tokens, and set a Content Security Policy that permits the YouTube player and thumbnails.
• Add tests for queue logic, shuffle, repeat, duration parsing and the OAuth callback.
11. Deliverables
1.  Folder structure, then every file in full
2.  netlify.toml with the build settings, functions and single-page app redirects
3.  .env.example with GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, COOKIE_SECRET, ALLOWED_CHANNEL_ID
4.  A beginner-friendly README covering: creating the Google Cloud project, enabling YouTube Data API v3, configuring the consent screen, publishing the app to In production (Testing mode expires access every 7 days), creating a Web OAuth client, adding local and Netlify redirect URLs, setting Netlify variables and deploying
5.  A test checklist for desktop, Android and iPhone
Build in this order: setup, OAuth, library sync, player and queue, screens, responsive polish, tests, deployment. Run the build and fix all errors before saying you are done. If you cannot deliver everything in one reply, stop at a file boundary and continue when I say “continue”. Finish by listing anything that does not work and why.