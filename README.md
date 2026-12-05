# My Day

Daily plan, calendar, reminders, to-dos, AI & tech feed and tips: an installable phone app (PWA).

## Install on the phone
Open the site in Chrome → menu ⋮ → **Install app** (iPhone: Safari → Share → **Add to Home Screen**).

## Connect your Google script
Settings → **Connection** → paste your Apps Script URL with `?key=…`. It is stored only on that phone, never in this repo.

## What is saved where
| Data | Saved in |
|---|---|
| Schedules, time blocks, tags, goal, name, key dates | Google Sheet **"My Day data"** (created automatically on first connect) |
| Reminders | Google Calendar events with a popup alert (real phone notifications) |
| To-dos | Google Tasks |

The desktop live wallpaper reads the same Sheet, so edits on the phone show there too.

## Updating the app
After changing files here, bump `CACHE` in `sw.js` (e.g. `myday-v4`) so phones fetch the new version.
