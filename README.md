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


## What is new in v3
- **Schedule tab** has three parts: Schedule, To-dos, Done. Tap the round tick on any item to mark it done.
- **⋯ menu on each item**: change time or details (only today), swap with another item (only today / every day), add something after it, skip it today.
- When you change an item's time, the app asks what to do with the next item (start earlier, move earlier, push later, shorten, keep both).
- **To-dos and reminders** carry tags and can be put into today's plan with "📌 Put in my day".
- **Done** list and the Google Sheet tab "Daily Log" record everything you finish: schedule items, Google Tasks and reminders, with tags.
- **Settings** now has News sources (RSS), Tip topics, To-dos and reminders, and a link to the Daily Log sheet.

## Update steps
1. Apps Script: paste the new calendar-feed.gs, Deploy > Manage deployments > pencil (Edit) > Version: New version > Deploy. Never choose "New deployment". The new tabs (Feeds, Topics, Day, Daily Log) are created automatically.
2. GitHub: upload the files in this folder to the my-day repository (replace the old ones).
3. Phone: open the app once online, then close and reopen it so the new version loads.
