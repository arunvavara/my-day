# Setup guide

This takes about 20 minutes the first time. You need a Google account, a Windows PC with
[Lively Wallpaper](https://www.rocksdanister.com/lively/) (or Ubuntu), and a phone.

What you are building:

```
 Phone app (PWA) ──┐                          ┌── Google Sheet  (your schedule, tags, done-log)
                   ├──►  Google Apps Script ──┼── Google Calendar (events, reminders)
 Desktop wallpaper ┘     (your private API)   ├── Google Tasks    (to-dos)
        ▲                                     └── RSS + AI (news, tips)
        └──── instant "something changed" pings through ntfy.sh ────┘
```

Everything lives in **your own** Google account. There is no server run by anyone else.

---

## 1. Create the Google backend (Apps Script)

1. Open <https://script.google.com> → **New project**. Name it `My Day`.
2. Delete the sample code and paste the whole of `google/Code.gs`.
3. Choose your secret key. Left menu → **Project Settings** (gear) → **Script properties** →
   **Add script property**: name `KEY`, value a long random word, letters and digits only
   (example: `k8Fq2mXr7TzP4vLc9WnA`). Save.
   Using a property means you can paste newer versions of `Code.gs` later without losing your key.
4. Same page: set **Time zone** to yours (the day boundary and the "today" logic use it).
5. Left menu → **Services** (＋) → add **Google Tasks API**. Keep the identifier `Tasks`.
6. **Deploy → New deployment** → type **Web app** →
   *Execute as:* **Me**, *Who has access:* **Anyone** → **Deploy**.
   Allow the permissions it asks for (Calendar, Sheets, Tasks, external requests). They are all for
   your own account.
7. Copy the **Web app URL**. Your full address is the URL plus `?key=` and your key:

   ```
   https://script.google.com/macros/s/XXXXXXXX/exec?key=k8Fq2mXr7TzP4vLc9WnA
   ```

   Treat this address like a password. Anyone who has it can read your schedule.

> **Updating later:** paste the new code, then **Deploy → Manage deployments → ✏️ Edit →
> Version: New version → Deploy**. Never choose "New deployment" again: it creates a new address.

The first request creates a Google Sheet called **My Day data** in your Drive. Its tabs:
`Profile`, `Tags`, `Schedules`, `Blocks`, `KeyDates`, `Feeds`, `Topics`, `Day`, `Daily Log`.
You can edit them by hand if you like, but the app is the normal way.
The app's **Settings** home has shortcuts that open the schedule sheet and the daily progress sheet directly, and a *Sheet links* page where you can copy the addresses.

## 2. Put the phone app online (GitHub Pages)

The phone app is plain static files, so any static host works. GitHub Pages is free:

1. Put this project in a GitHub repository (or only the files from `dist/MyDayApp.zip`).
2. Repository → **Settings → Pages** → Source: *Deploy from a branch* → `main` / root → Save.
3. After a minute your app is at `https://<your-user>.github.io/<repo>/app/`
   (if you uploaded only the zip contents to the repo root, it is `https://<your-user>.github.io/<repo>/`).
4. Open it on your phone → menu → **Add to Home screen** (Chrome: *Install app*; iPhone Safari:
   *Share → Add to Home Screen*).
5. On first open it asks for your Google script address. Paste the full address from step 1.7.
   The address is stored only on that phone.

## 3. Create your first schedule

The app starts empty on purpose. Open **Settings → + New schedule**:

- *Name* (for example "Weekdays"), the *days* it applies to, and an optional *from / to* date range.
- Add blocks: start, end, title, details, tag.
- If two schedules cover the same day, the one with the **shorter date range** wins. That lets you
  make a "Exam week" schedule that overrides your normal one.

Tap **Save** (bar at the bottom). Your plan is written to the Google Sheet.

Also worth doing: **Settings → Profile & goal** (name, goal, daily promise).

## 4. Desktop wallpaper (Windows, Lively)

1. Install **Lively Wallpaper** from the Microsoft Store.
2. Run `python3 scripts/build.py`, unzip `dist/MyDayWallpaper.zip` somewhere permanent
   (for example `Documents\MyDayWallpaper`).
3. In that folder copy `config.example.js` to `config.js`. Fill in `SCRIPT_URL` (your full script address)
   and `APP_URL` (where your app is hosted, for example `https://YOUR-NAME.github.io/my-day/app/`).
4. Lively → **＋ → Browse** → choose `index.html` → click it to apply.
5. Lively → **Settings → Wallpaper → Wallpaper input = Mouse**, so you can tick items and
   click **✎ Edit** (it opens the app). Clicks work while the desktop is visible (Win + D).
6. Optional: Lively → Settings → Performance → pause when an app is fullscreen.

`config.js` is excluded from git (see `.gitignore`) so your key is never published.

### Install the app on your desktop
Open your `APP_URL` in Chrome or Edge, then click the **Install** icon in the address bar (or menu → *Install My Day*).
On a wide window the app shows the three-panel dashboard: calendar, My day, news and tips. **To-do** and **Settings**
open as a side drawer. Once installed, the wallpaper's **✎ Edit** opens the same app. If it opens in a browser tab
instead, open the installed app once and, in Chrome, turn on *Open in app* for the address (menu → the app's settings).

**Ubuntu:** `bash ubuntu/install.sh`. It renders the page to a picture every 10 minutes. It is not
clickable, so edit from the phone.

## 5. Optional extras

| Feature | What to do |
|---|---|
| **AI tips** (3 per topic per day) | Script properties: `GEMINI_API_KEY` (free, from <https://aistudio.google.com/apikey>) *or* `ANTHROPIC_API_KEY`. Topics are edited in **Settings → Tip topics**. |
| **daily.dev feed** | Script property `DAILY_DEV_TOKEN` (daily.dev → Settings → API access). Without it the tab shows DEV Community posts. |
| **News sources** | **Settings → News sources**: any RSS or Atom link, with a tag, on/off. |
| **Calendar events** | Add Google Calendar events as usual. They appear on the calendar. Reminders you create in the app are tagged `#myday`. |
| **Instant sync** | Automatic. See [SYNC.md](SYNC.md). |

## 6. Everyday use

- **Tick** the circle on an item to mark it done. Done items appear in **Done** and in the
  `Daily Log` tab of the sheet. Google Tasks you complete are logged too.
- **⋯ menu** on an item: change time or details (today only), swap with another item (today only
  or every day), add something after it, skip it today.
- When you change an item's time, the app asks what to do with its neighbour (start earlier, move
  earlier, push later, shorten, keep both). Only **today** is changed; your normal schedule stays.
- **To-dos** (Google Tasks) and **reminders** (Google Calendar) have tags and can be pinned
  into today with **📌 Put in my day**.

## Backup and restore

**Settings → Backup & restore → Download settings (CSV)** saves your profile, schedules, tags, key dates,
news sources and tip topics in one file. It opens in Excel or Google Sheets. **Import settings from CSV**
loads such a file; review it and tap **Save**. Handy for moving to a new Google account, sharing a template
schedule, or restoring after a mistake.

## Troubleshooting

| Problem | Fix |
|---|---|
| App says *Wrong key* or shows nothing | The key in the address differs from the `KEY` script property. Re-copy the address. |
| Changes in `Code.gs` have no effect | You must deploy a **New version** of the existing deployment (step 1 note). |
| To-dos fail with a "Tasks is not defined" error | Add the **Google Tasks API** service (step 1.5). |
| Wallpaper shows "No schedule yet" | Create a schedule in the phone app and press **Save**. Wait up to a minute, or restart the wallpaper. |
| Wallpaper is not clickable | Lively → Settings → Wallpaper input = **Mouse**. |
| Old version still showing on the phone | Close and reopen the app twice (the service worker updates in the background). |
| Two devices disagree for a few seconds | Normal. The instant ping is best-effort. A safety refresh runs every few minutes. |
