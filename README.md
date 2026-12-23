# ✈️ Aero Academy

A kid-friendly aviation and learning hub, published with GitHub Pages.

Live site: https://definitelyandrew.github.io/aviation-kids-hub/

## iPad home screen app

Aero Academy is also a web app (PWA). You can put it on the iPad home screen and open it like a normal app, without the Safari bars.

**Add it to the iPad home screen:**

1. Open https://definitelyandrew.github.io/aviation-kids-hub/ in **Safari** on the iPad.
2. Tap the **Share** button (square with an up arrow).
3. Tap **Add to Home Screen**, then tap **Add**.

**How the app works on the iPad:**

- It opens in its own full screen with the plane app icon.
- It works without the Safari address bar and toolbar.
- The page is saved on the iPad, so the app shell and the lists open even when the internet is slow or off. Videos, quiz AI questions and school portals still need the internet.
- The time rules and the time counting work the same way. Time counts only while the Aero Academy app is on screen. When you switch to another app, the timer pauses.
- It uses the same address and the same browser storage as the Safari site, so the time count and stats are shared with Safari.
- Files: `manifest.webmanifest`, `sw.js` (service worker that saves the app shell), `icons/` (app icons).

## What is inside

- **Videos** — every video and playlist from the channels, opened as embeds, grouped and sorted by genre. Each genre lists its channel playlists, hand-picked videos and every channel video. Each list shows 12 cards first; tap **Show more** to see the rest. When a playlist plays, a side list shows every video in the playlist; tap any video in the list to play it.
- **Channels** — recommended aviation, airport, documentary, animal, science, maths, art, story and English channels, sorted by genre. Each channel page lists every playlist and every video on that channel, newest first.
- **New uploads** — a GitHub Action checks the channels every 3 hours. It reads every video and every playlist from each channel's YouTube page. New videos are added to `data/videos.json` and new playlists to `data/channel-playlists.json`. The site shows them automatically.
- **School & Games** — KooBits, myON, eZhishi, SLS, Spotify, Roblox, YouTube Kids, YouTube, Chess.com and ChessKid cards. Tapping a card opens the page in a new tab (or in the app on the iPad).
- **Apps with screen limits** — Roblox, YouTube Kids, YouTube, Chess.com and ChessKid open in a new tab and follow the screen limits: their time counts toward the same daily limit, is added to the stats, and stops at the 10-minute break, the time-up lock and downtime. When the time is up, the page that Aero Academy opened closes and Aero Academy locks. The timer stops when you come back to Aero Academy. The school pages and Spotify pause the timer instead, so their time does not count.
- **Time rules** (all times use Singapore time):
  - **Downtime**: the site is closed from 11:00 pm to 8:00 am. A downtime page shows the full time dashboard.
  - **Break**: after 1 hour of counted use, everything blocks for 10 minutes. It opens again by itself. The break does not count as use.
  - **Time up (1 h 30 m counted)**: the site locks and asks for the parent password. A wrong password keeps it locked. After the correct password, the parent picks 30 minutes, 1 hour, rest of the day, or a custom number of minutes. The total used today is shown.
- **Portals**: KooBits, myON, eZhishi, SLS and Spotify open in a new tab. The Aero Academy timer shows "Timer paused" while that tab is open and starts again when you come back to Aero Academy. Time in the new tab is not counted in the limit and is not added to the stats. Rest breaks, the time-up lock and downtime apply to Aero Academy itself; time in other tabs or apps is not tracked. Roblox, YouTube Kids, YouTube, Chess.com and ChessKid are different: their time counts and has the same limits (see **Apps with screen limits** above).
- **Quiz**: interactive multiple-choice quiz on the First World War, the Second World War and aeroplanes, with topics (Mixed, First World War, Second World War, Aeroplanes) and five difficulty levels (Super easy, Easy, Medium, Hard, Super hard). All levels are made for children aged 6 to 10: Super easy is for age 6, Super hard is a challenge for age 10. Each round has 5 questions. Every correct answer adds **2 minutes** to today's time limit. New questions come from **Groq AI** (`openai/gpt-oss-20b`) every time a round starts, at the chosen difficulty. To turn on AI questions, paste a free Groq API key (from https://console.groq.com/keys) into `js/quiz-key.js` and push it. Then every device uses the key. Without a key, or when Groq is busy, questions come from a built-in bank of 27 questions, chosen near the chosen difficulty. The chosen difficulty is remembered in this browser.
- **Stats**: today's used time, time left before the lock, all activity, and comparisons with yesterday, last week (7-day daily average) and last month (30-day daily average). Breakdowns are sorted by category, by website and by channel.

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | Page shell, top bar, manifest and service worker links |
| `manifest.webmanifest` | Web app manifest for the iPad home screen app |
| `sw.js` | Service worker: saves the app shell for offline use |
| `icons/` | App icons (180, 192, 512 px) |
| `css/style.css` | Styles |
| `js/data.js` | Genres, portals, quiz settings, Top 5 list, activity questions |
| `js/stats.js` | Stats dashboard (today, comparisons, breakdowns) |
| `js/guard.js` | Downtime, 10-minute break, password lock and time counting |
| `js/app.js` | Views, routing, video player, portals |
| `js/quiz.js` | Quiz: Groq questions, difficulty levels, built-in bank, +2 minute reward |
| `js/quiz-key.js` | Groq API key for all devices (paste it between the quotes) |
| `data/channels.json` | Channels with genre, handle and YouTube channel ID |
| `data/curated.json` | Hand-picked videos and playlists |
| `data/videos.json` | Every video from every channel (auto-updated, newest first per channel) |
| `data/channel-playlists.json` | Every playlist of every channel (auto-updated) |
| `data/playlists.json` | Every video in each playlist, for the playlist side list |
| `scripts/update-videos.mjs` | Reads every video and every playlist from the channels' YouTube pages |
| `scripts/update-playlists.mjs` | Reads the videos in each playlist and saves `data/playlists.json` |
| `.github/workflows/update-videos.yml` | Runs the script every 3 hours and commits new videos |

## Notes

- Time and stats are stored in the browser (`localStorage`) on each device. They are not shared between devices or browsers.
- The parent password is checked in the browser against a hash, so it is not written in plain text in the files.
- To add or change channels, edit `data/channels.json` (genre, name, handle, points). The updater fills in a missing `channelId` from the handle.
- To check for new videos by hand: GitHub → Actions → **Update YouTube videos** → Run workflow.
 - To turn on AI quiz questions: open `js/quiz-key.js`, paste a free Groq API key from https://console.groq.com/keys between the quotes, then commit and push.
- **Warning:** this repo is public. Anyone can read a key that is in `js/quiz-key.js`. If the key leaks, delete it at console.groq.com and make a new one.
