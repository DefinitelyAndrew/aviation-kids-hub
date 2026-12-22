# ✈️ Aero Academy

A kid-friendly aviation and learning hub, published with GitHub Pages.

Live site: https://definitelyandrew.github.io/aviation-kids-hub/

## What is inside

- **Videos** — YouTube videos and playlists, opened as embeds, grouped and sorted by genre.
- **Channels** — recommended aviation, airport, documentary, animal, science, maths, art, story and English channels, sorted by genre. Each channel page has its own videos.
- **New uploads** — a GitHub Action checks the channels' YouTube feeds every 3 hours. New videos are added to `data/videos.json` and appear on the site automatically as embeds.
- **School & Music** — KooBits, myON, eZhishi, SLS and Spotify pages inside the site.
- **Time rules** (all times use Singapore time):
  - **Downtime**: the site is closed from 11:00 pm to 8:00 am. A downtime page shows the full time dashboard.
  - **Break**: after 1 hour of counted use, everything blocks for 10 minutes. It opens again by itself. The break does not count as use.
  - **Time up (1 h 30 m counted)**: the site locks and asks for the parent password. A wrong password keeps it locked. After the correct password, the parent picks 30 minutes, 1 hour, rest of the day, or a custom number of minutes. The total used today is shown.
- **Portals**: only KooBits, myON, eZhishi and SLS bypass the break and the time-up lock. Their time is not counted in the limit, but it is shown in the stats. Spotify counts like normal use. Downtime closes everything, including portals.
- **Stats**: today's used time, learning-portal time, all activity, and comparisons with yesterday, last week (7-day daily average) and last month (30-day daily average). Breakdowns are sorted by category, by website and by channel.

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | Page shell and top bar |
| `css/style.css` | Styles |
| `js/data.js` | Genres, portals, Top 5 list, activity questions |
| `js/stats.js` | Stats dashboard (today, comparisons, breakdowns) |
| `js/guard.js` | Downtime, 10-minute break, password lock and time counting |
| `js/app.js` | Views, routing, video player, portals |
| `data/channels.json` | Channels with genre, handle and YouTube channel ID |
| `data/curated.json` | Hand-picked videos and playlists |
| `data/videos.json` | Auto-updated newest uploads from the channels |
| `scripts/update-videos.mjs` | Finds new uploads using YouTube RSS feeds |
| `.github/workflows/update-videos.yml` | Runs the script every 3 hours and commits new videos |

## Notes

- Time and stats are stored in the browser (`localStorage`) on each device. They are not shared between devices or browsers.
- The parent password is checked in the browser against a hash, so it is not written in plain text in the files.
- School portals may refuse to show inside another page. Each portal page has an **Open in new tab** button for that case.
- To add or change channels, edit `data/channels.json` (genre, name, handle, points). The updater fills in a missing `channelId` from the handle.
- To check for new videos by hand: GitHub → Actions → **Update YouTube videos** → Run workflow.
