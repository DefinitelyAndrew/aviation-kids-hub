# ✈️ Aero Academy

A kid-friendly aviation and learning hub, published with GitHub Pages.

Live site: https://definitelyandrew.github.io/aviation-kids-hub/

## What is inside

- **Videos** — YouTube videos and playlists, opened as embeds, grouped and sorted by genre. When a playlist plays, a side list shows every video in the playlist; tap any video in the list to play it.
- **Channels** — recommended aviation, airport, documentary, animal, science, maths, art, story and English channels, sorted by genre. Each channel page has its own videos.
- **New uploads** — a GitHub Action checks the channels' YouTube feeds every 3 hours. New videos are added to `data/videos.json` and appear on the site automatically as embeds.
- **School & Music** — KooBits, myON, eZhishi, SLS and Spotify pages. Tapping a card opens the page in a new tab. The timer on Aero Academy pauses while the new tab is in front, so that time does not count.
- **Time rules** (all times use Singapore time):
  - **Downtime**: the site is closed from 11:00 pm to 8:00 am. A downtime page shows the full time dashboard.
  - **Break**: after 1 hour of counted use, everything blocks for 10 minutes. It opens again by itself. The break does not count as use.
  - **Time up (1 h 30 m counted)**: the site locks and asks for the parent password. A wrong password keeps it locked. After the correct password, the parent picks 30 minutes, 1 hour, rest of the day, or a custom number of minutes. The total used today is shown.
- **Portals**: KooBits, myON, eZhishi, SLS and Spotify open in a new tab. The Aero Academy timer shows "Timer paused" while that tab is open and starts again when you come back to Aero Academy. Time in the new tab is not counted in the limit and is not added to the stats. Rest breaks, the time-up lock and downtime apply to Aero Academy itself; time in other tabs or apps is not tracked.
- **Quiz**: interactive multiple-choice quiz on the First World War, the Second World War and aeroplanes, with topics (Mixed, First World War, Second World War, Aeroplanes) and five difficulty levels (Super easy, Easy, Medium, Hard, Super hard). All levels are made for children aged 6 to 10: Super easy is for age 6, Super hard is a challenge for age 10. Each round has 5 questions. Every correct answer adds **2 minutes** to today's time limit. New questions come from **Groq AI** (`openai/gpt-oss-20b`) every time a round starts, at the chosen difficulty. To turn on AI questions, paste a free Groq API key (from https://console.groq.com/keys) into `js/quiz-key.js` and push it. Then every device uses the key without pasting. A parent can also save a key in **AI settings** on the Quiz page; that key is kept in this browser (`localStorage`) only. Without a key, or when Groq is busy, questions come from a built-in bank of 27 questions, chosen near the chosen difficulty. The chosen difficulty is remembered in this browser.
- **Stats**: today's used time, time left before the lock, all activity, and comparisons with yesterday, last week (7-day daily average) and last month (30-day daily average). Breakdowns are sorted by category, by website and by channel.

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | Page shell and top bar |
| `css/style.css` | Styles |
| `js/data.js` | Genres, portals, quiz settings, Top 5 list, activity questions |
| `js/stats.js` | Stats dashboard (today, comparisons, breakdowns) |
| `js/guard.js` | Downtime, 10-minute break, password lock and time counting |
| `js/app.js` | Views, routing, video player, portals |
| `js/quiz.js` | Quiz: Groq questions, difficulty levels, built-in bank, +2 minute reward |
| `js/quiz-key.js` | Groq API key for all devices (paste it between the quotes) |
| `data/channels.json` | Channels with genre, handle and YouTube channel ID |
| `data/curated.json` | Hand-picked videos and playlists |
| `data/videos.json` | Auto-updated newest uploads from the channels |
| `data/playlists.json` | Every video in each playlist, for the playlist side list |
| `scripts/update-videos.mjs` | Finds new uploads using YouTube RSS feeds |
| `scripts/update-playlists.mjs` | Reads the videos in each playlist and saves `data/playlists.json` |
| `.github/workflows/update-videos.yml` | Runs the script every 3 hours and commits new videos |

## Notes

- Time and stats are stored in the browser (`localStorage`) on each device. They are not shared between devices or browsers.
- The parent password is checked in the browser against a hash, so it is not written in plain text in the files.
- To add or change channels, edit `data/channels.json` (genre, name, handle, points). The updater fills in a missing `channelId` from the handle.
- To check for new videos by hand: GitHub → Actions → **Update YouTube videos** → Run workflow.
- To turn on AI quiz questions on every device: open `js/quiz-key.js`, paste a free Groq API key from https://console.groq.com/keys between the quotes, then commit and push. You can also open the Quiz page, press **⚙️ AI settings**, and paste the key there (this browser only).
- **Warning:** this repo is public. Anyone can read a key that is in `js/quiz-key.js`. If the key leaks, delete it at console.groq.com and make a new one.
