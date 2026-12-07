# My Day

A personal daily planner that lives in **your own Google account**. A phone app and a live desktop
wallpaper show the same day, stay in sync within a second or two, and let you tick things off,
reshuffle the day when plans change, and keep a log of what you actually finished.

> Status: early and growing. New features arrive every Monday (see [docs/ROADMAP.md](docs/ROADMAP.md)).

## What it does

- **Daily schedule** from templates you create (weekday, weekend, exam week...). The app starts empty.
- **Tick to complete.** Every finished item, Google Task and reminder is written to a `Daily Log` sheet with tags.
- **Reshuffle today.** Change an item's time, swap two items (today or every day), skip one or add one.
  The app asks how to handle the neighbouring item, so the day always adds up.
- **To-dos and reminders** through Google Tasks and Google Calendar, with tags.
- **Live wallpaper** (Windows, Lively): real-time sky, calendar, today's plan with ticks, news and AI tips.
  Tick items right on the wallpaper. **✎ Edit** opens the app (installed on your desktop or in a browser).
- **Desktop app.** On a wide screen the same app becomes a three-panel dashboard (calendar, My day, news and tips)
  with Settings and To-dos in a side drawer. Install it from Chrome or Edge (address bar, **Install**).
- **Instant sync** between phone and desktop through a private [ntfy.sh](https://ntfy.sh) channel.
- **News and tips** from RSS feeds and AI topics you choose.
- **Backup and restore** your settings as a CSV file (opens in Excel or Google Sheets).
- **Works offline** on the phone; changes sync when you are back online.

## Architecture in one picture

```
 Phone app (PWA) ──┐                          ┌── Google Sheet  (schedule, tags, done-log)
                   ├──►  Google Apps Script ──┼── Google Calendar
 Desktop wallpaper ┘     (your private API)   ├── Google Tasks
        ▲                                     └── RSS + AI (news, tips)
        └──── instant "something changed" pings (ntfy.sh) ────┘
```

No servers to run and nothing to pay for. Plain HTML, CSS and JavaScript with no build step.

## Quick start

1. Read [docs/SETUP.md](docs/SETUP.md) (about 20 minutes).
2. `python3 scripts/build.py` creates ready-to-use packages in `dist/`.
3. Create your first schedule in the phone app.

## Documentation

| File | Contents |
|---|---|
| [docs/SETUP.md](docs/SETUP.md) | Step-by-step installation and troubleshooting |
| [docs/CODE_GUIDE.md](docs/CODE_GUIDE.md) | How the code works, function by function |
| [docs/SYNC.md](docs/SYNC.md) | How instant sync and polling work |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Weekly plan and ideas |
| [CHANGELOG.md](CHANGELOG.md) | What changed each Monday |

## Privacy

Your data stays in your Google account. The script address contains a secret key: keep it private
(it is read from `wallpaper/config.js`, which is git-ignored, and typed into the phone app once).
The only third-party service used for syncing is ntfy.sh, and it only ever sees a random channel name
and a short "changed" signal, never your schedule.

## Contributing

Issues and pull requests are welcome. Please keep the project dependency-free and read
[docs/CODE_GUIDE.md](docs/CODE_GUIDE.md) first. Never commit a real script address or API key.

## License

MIT. See [LICENSE](LICENSE).
