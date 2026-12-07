# Code guide

A complete tour of the code, written so you can learn from it and change it. Read
[SETUP.md](SETUP.md) first to get it running, then [SYNC.md](SYNC.md) for the sync design.

## 1. The big picture

```
my-day/
├─ app/                 The phone app (PWA). One HTML file, no build step, no framework.
│  ├─ index.html        HTML + CSS + JavaScript (about 850 lines)
│  ├─ sw.js             Service worker: makes the app work offline
│  ├─ manifest.webmanifest   Name, icons and colours for "Add to Home screen"
│  └─ icons/
├─ wallpaper/           The desktop wallpaper (Lively). Also one HTML file.
│  ├─ index.html        Sky animation, calendar, "My day" panel, news; ticks only, Edit opens the app
│  ├─ config.example.js Where you put your script address (copy to config.js)
│  ├─ fonts/            Local fonts so it works offline
│  └─ ubuntu/           Optional: renders the page to a picture on Ubuntu
├─ google/Code.gs       The backend: Google Apps Script. Your private API.
├─ scripts/build.py     Packs everything into dist/ zips
└─ docs/                You are here
```

Design choices, and why:

| Choice | Reason |
|---|---|
| Plain HTML/JS, no framework, no bundler | Nothing to install. You can open the file and read it. |
| Google Sheet as the database | Free, visible, editable by hand, easy to back up, your own data. |
| Apps Script as the API | Free hosting, already authorised to your Calendar, Tasks and Sheets. |
| One shared model for phone and wallpaper | The wallpaper only *draws* and *ticks*. Anything bigger opens the real app in a window, so there is one copy of the logic. |
| Offline-first on the phone | Everything is cached in `localStorage`; writes queue up when offline. |

## 2. Data model

### 2.1 The config object (saved in the Sheet)

```js
{
  v: 2,
  profile:   { name, goalBy, goalText, promise },
  tags:      [{ id, name, emoji, color }],           // 'todo' and 'rem' are always present
  schedules: [{ id, name, days:[0..6], from, to,      // days: 0 = Sunday. from/to: 'yyyy-mm-dd' or ''
                blocks:[{ s:'07:30', e:'08:30', t:'Title', d:'Details', tag:'health' }] }],
  keydates:  [{ date, to, label, style }],            // style: key | prep | rev | mock | mark
  feeds:     [{ id, name, tag, url, on }],            // RSS / Atom sources
  topics:    [{ tag, label, on }]                     // AI tip topics
}
```

**Which schedule applies to a day?** `scheduleFor(d)` in the app (and `applyConfig` in the wallpaper)
keeps schedules whose `days` include that weekday and whose `from..to` range contains the date, then
takes the one with the **shortest range** (`span()`), so a specific schedule beats a general one.
An empty `to` means "forever".

### 2.2 The Google Sheet "My Day data"

| Tab | Columns | Written by |
|---|---|---|
| Profile | key, value | `saveConfig` |
| Tags | id, name, emoji, color | `saveConfig` |
| Schedules | id, name, days, from, to | `saveConfig` |
| Blocks | schedule id, start, end, title, details, tag id | `saveConfig` |
| KeyDates | date, to, label, style | `saveConfig` |
| Feeds | name, tag, rss url, on | `saveConfig` |
| Topics | tag, topic, on | `saveConfig` |
| Day | date, JSON of that day's changed plan | `saveDay` / `resetDay` (old rows pruned after 45 days) |
| Daily Log | date, done at, type, item, planned, tag, id | `logDone`, `syncTasks` |

`ensureSheets()` creates any missing tab, so an older sheet upgrades itself.

### 2.3 Today's override ("changed plan")

Your saved schedule is a **template**. When you change something *today* (edit a time, swap,
skip, add a to-do), the app copies today's blocks, edits the copy and stores it as an **override**
for that date: `DAYOV['2026-12-07'] = { blocks:[...] }`. It is saved to the `Day` tab. Tomorrow has
no override, so it falls back to the template. "Go back to normal" simply deletes the override.

### 2.4 Block ids

Every block has an id so a tick follows the activity even if it moves.

- Template blocks: `start|title`, for example `07:30|Morning routine`.
- Blocks inserted today: `x` plus a random string.
- When two blocks are swapped, the **id travels with the activity**, not with the time slot.
- A block may carry `todo: <Google Task id>`. Ticking the block then also completes the task.

### 2.5 Browser storage keys (phone app)

`cfg` (the config), `dayov` (today's override), `done` (ticks), `logs` (today's done-log),
`q` (offline write queue), `rem` / `todo` / `gev` (cached reminders, to-dos, calendar events),
`news` / `dd` / `aitips` (cached feed), `sheetUrl`, `topic` (sync channel), and `scriptUrl`
(your private address). All access goes through the small `ls(key[, value])` helper, which never
throws if storage is blocked.

## 3. The backend: `google/Code.gs`

### 3.1 Entry points

Apps Script calls `doGet(e)` for GET and `doPost(e)` for POST. Both first check
`e.parameter.key === KEY` and return nothing for strangers.

**GET `?type=...`**

| type | Returns | Function |
|---|---|---|
| *(none)* with `start`,`end` | Calendar events in that range | `CalendarApp` |
| `config` | The whole saved config (or `{empty:true}` if never saved), plus `links` that open the Sheet on the right tab (`sheetLinks`) | `readConfig` |
| `day&date=` | Today's override, done ids, done-log, and a version `rev` | `dayInfo` |
| `reminders` / `todos` | Reminders (Calendar) / to-dos (Tasks) with tag and done flag | `listReminders` / `listTodos` |
| `news` | Merged RSS headlines, cached 30 min | `news` |
| `tips` | AI tips for today, cached all day | `tips` |
| `dailydev` | daily.dev feed (needs a token) or DEV Community fallback | `dailydev` |
| `topic` | The private sync channel name | `ntfyTopic` |

**POST body `{type: ...}`**

`saveConfig`, `saveDay`, `resetDay`, `logDone`, `addReminder`, `deleteReminder`, `doneReminder`,
`addTodo`, `toggleTodo`, `deleteTodo`.

### 3.2 Safe concurrent writes

`doPost` takes `LockService.getScriptLock()` before touching anything. Two devices saving at the
same moment cannot interleave their writes. After each successful write `W(result)` changes the
version string used by the cheap check (see SYNC.md).

### 3.3 Sheet helpers

`book()` finds or creates the spreadsheet (its id is kept in the script property `SHEET_ID`).
`rows(ss, name)` reads a tab as arrays and skips the header; `writeRows(ss, name, data)` replaces
the content. `saveConfig` rewrites every config tab in one go, then clears the news cache so new
feeds apply at once.

### 3.4 The done-log

`logSet({date, type, id, title, planned, tag, done})` appends a row to `Daily Log` or removes it
(un-ticking). Rows for schedule blocks are matched by `date + id`; tasks and reminders by `id`.
`syncTasks(ss, date)` runs inside `dayInfo` and adds tasks you completed in Google Tasks today
(unless they were already logged, or belong to a ticked block).

### 3.5 Tags on to-dos and reminders

Google Tasks and Calendar have no "tag" field, so the tag is stored in the notes / description as
`[tag:xxx]`. `splitTag()` separates it from the human text when reading. Reminders also carry the
marker `#myday` so the app only lists its own events.

### 3.6 News and tips

`news()` fetches every active feed with `UrlFetchApp`, parses RSS or Atom with a small XML reader
(`parse`), merges and caches the result in `CacheService`. `tips()` builds one prompt for all enabled
topics, asks Gemini or Claude (`askAI`, up to 3 tries because AI services sometimes answer 503),
validates the JSON (`parseTips`), stores the result in script properties and reuses it all day.
If the topic list changes (`TIPS_SIG`), a fresh set is generated.

## 4. The phone app: `app/index.html`

Everything is in one file, in this order. Use your editor's search on the section banners
(`/* ===== name ===== */`).

| Section | What lives there |
|---|---|
| helpers | `$` (getElementById), `esc` (HTML-escape), `ls`, time helpers (`mins`, `fmt`, `key`), `post()`, `toast()` |
| default settings | `buildDefault()` returns the empty starting config |
| settings state | `CFG` (live config), `SAVED` (last saved copy), `DIRTY`, `ensureCfg`, `setDirty` |
| plan | `scheduleFor`, `plan`, `dayPlan`, `P1` (normalise a block to minutes) |
| sky | `sky(now)` colours the header from a table of times, `K` |
| today | `drawHeader`, `drawToday` (schedule / to-dos / done panes), `drawTodoPane`, `drawDonePane` |
| calendar | `drawCal`, `loadG` |
| reminders & to-dos | `drawRem`, `loadRem`, `editReminder`, `editTodo` |
| feed | `drawFeed`, `loadNews`, `loadDD`, `loadTips` |
| settings | `drawSettings` draws a **menu**: a home list of categories (`SPAGE='home'`), each opening its own page with a back button (`SPAGE='sched'`, `'tags'`, `'kd'`, `'news'`, `'tips'`, `'sheets'`, `'app'`). Rows use `data-a` actions handled by one click listener. Sheet shortcuts use `sheetLink(kind)` (`schedule`, `log`, `all`) from the `links` the script returns. One editor per thing: `editFeed`, `editTopic`, `editProfile`, `editSchedule`, `editBlock`, `editTag`, `editKeyDate`, `editConn`; `saveConfig`, `loadConfig` |
| bottom sheets | `openSheet`, `closeSheet`, `confirmBox`, `ask` (a question with big buttons; closing it returns `null`) |
| changing today | `workList`, `commitToday`, `resolveOverlap`, `closeGap`, `fillBefore`, `blockMenu`, `editToday`, `skipToday`, `swapPick`, `swapDo`, `addToday`, `resetToday` |
| ticking & log | `tickBlock`, `toggleTodoItem`, `toggleRemItem`, `logLocal`, `send`, `flushQ` |
| backup | `cfgToCSV`, `parseCSV`, `csvToCfg`, `exportCSV`, `importCSV`: settings as one CSV file (see 4.7) |
| sync | `ensureTopic`, `ping`, `startSync`, `stopSync`, `reloadAll`, `loadDay` |
| loop | `go` (tab router), `renderAll`, `loadAll`, `tick` (every 30 s), intervals, `visibilitychange` |

### 4.1 Rendering

There is no framework. `renderAll()` calls each `draw...()` function, and each one rebuilds its part
of the page with template strings and `innerHTML`. Clicks use **event delegation**: one listener on a
container reads `data-*` attributes from `e.target.closest(...)`. That is why re-rendering never loses
handlers. **Always pass user text through `esc()`** before putting it in a template.

### 4.2 Editing the schedule (templates)

The editors change `CFG` and call `setDirty(true)`, which saves a local copy, shows the **Save** bar,
and re-renders. **Save** calls `saveConfig()` which POSTs the whole `CFG`. **Undo** restores `SAVED`.

### 4.3 Changing today

All "today" operations follow one pattern:

1. `const list = workList()` clones today's blocks (the override, or the template).
2. Mutate the clone (`b.e = ...`, swap fields, splice, push).
3. If times now collide, ask the user how to resolve it (below).
4. `commitToday(list)` sorts, stores `DAYOV[today]`, saves to the Sheet (`saveDay`), re-renders.

**Resolving collisions** (all are `async` and loop until the day is consistent):

- `resolveOverlap(list, X)`: block X grew into its neighbour. Options: *Split* the difference,
  *Shorten* the neighbour, *Push later*, *Skip* the neighbour, *Keep both*.
- `closeGap(list, from)`: time was freed. Options: *Start the next item earlier*, *Move it earlier*,
  *Keep the gap*.
- `fillBefore(list, X, newS)`: X now starts later. Options: *Extend the previous item*, *Keep the gap*.

**Swapping** (`swapDo`) exchanges `id, t, d, tag, todo` between two blocks (the *times* stay). It asks
*Only today* or *Every day from now*. "Every day" edits the template blocks in `CFG` and saves the
config.

### 4.4 Ticking and the offline queue

`tickBlock(id)` updates `DONEMAP` and the local log immediately (optimistic UI), then
`send({type:'logDone', ...})`. `send()` tries to POST; on a network error it pushes the body onto `Q`
(persisted in `localStorage`) and shows "will sync when you are online". `flushQ()` replays the queue in
order before every `loadDay()`.

### 4.5 Instant sync on the phone

See [SYNC.md](SYNC.md). In short: `startSync()` opens an `EventSource`, `post()` calls `ping()` after
every successful write, and `loadDay()` sends `&rev=` so unchanged days cost almost nothing.

### 4.7 Backup and restore (CSV)

**Settings → Backup & restore** downloads all settings as one CSV and imports one back.

- One file, one table, 18 fixed columns: `type,id,name,days,from,to,start,end,title,details,tag,emoji,color,date,style,url,on,value`.
- Each row is one item, told apart by `type`: `meta`, `profile`, `tag`, `schedule`, `block` (its `id` is the schedule id), `keydate`, `feed`, `topic`.
- `cfgToCSV(CFG)` writes it (UTF-8 with a byte-order mark so Excel shows emoji, quotes and line breaks correctly). `parseCSV` is a small RFC-4180 reader (quoted fields, doubled quotes, CRLF). `csvToCfg` validates every row (times as `HH:MM`, dates as `yyyy-mm-dd`, feed links start with `http`) and returns the config plus a list of skipped line numbers.
- Import never writes to Google directly. It replaces `CFG` and calls `setDirty(true)`, so you review the result and press **Save** (or **Undo**).
- To-dos, reminders and the done-log are not included: they live in Google Tasks, Google Calendar and the `Daily Log` tab.

### 4.6 Offline and install

`sw.js` caches the app shell on install and serves it cache-first, so the app opens without internet.
**When you change `index.html`, bump the `CACHE` name in `sw.js`** (for example `myday-v6`) or phones
keep the old copy. `manifest.webmanifest` makes it installable.

## 5. The wallpaper: `wallpaper/index.html`

The wallpaper is a **read-mostly view**. It has its own small renderer and no editing logic.

| Part | Functions |
|---|---|
| Layout | `fit()` scales a fixed 2560x1400 stage to your screen, leaving room for the taskbar (`TASKBAR`) |
| Sky | `sky(now)`, `buildSky()`: gradient, sun, moon, stars and clouds follow real time (`SUNRISE`, `SUNSET`) |
| Calendar | `loadG`, `drawCal`, `drawDay` |
| My day | `todayPlan`, `drawPlan` (rows, now-card, timeline), `tickRow`, `loadDay` |
| Right panel | `drawNews`, `loadNews`, `loadDD`, `loadTips`: three auto-rotating tabs |
| Config | `loadConfig`, `applyConfig` (replaces `plan()` with your saved schedules) |
| Edit button | `#gear` is a link to `APP_URL#today` (set in `config.js`) |
| Sync | `startSync`, `ping` (same protocol as the app) |

Ticking from the wallpaper POSTs `logDone` itself. Everything else (swap, edit time, to-dos,
settings) happens in the app. The wallpaper only opens it.

### Desktop mode of the app
`app/index.html` has one layout switch: a tiny script in `<head>` adds `class="desk"` to `<html>` when the window is
1000 px or wider (and a `matchMedia` listener flips it on resize). All desktop CSS lives in the block
`desktop dashboard` and is prefixed `html.desk`, so the phone layout is untouched. In desk mode:
- `#v-cal`, `#v-today` and `#v-feed` are always visible as three glass panels; `#v-rem` and `#v-set` become a right-hand drawer.
- `go(view)` still decides what is `.on`; it also toggles `html.drawer`, which shows the dimmed `#dscrim` behind the drawer.
- `sky()` also writes the current gradient to the CSS variable `--skybg`, which paints the whole window.
- The manifest has `"id"`, `launch_handler: focus-existing` and `handle_links` so the installed app is reused.

Preview any moment of the day by adding `?t=2026-12-03T18:10` to the wallpaper address.

## 6. Security notes

- The script address with `?key=` is a bearer secret. Do not commit it (`config.js` is git-ignored).
- The Web app is deployed as *Anyone*, but every call without the key returns an empty answer.
- `esc()` protects against HTML injection from feed text, event titles and your own notes.
- The ntfy channel carries no data (see SYNC.md).
- Keep `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` only in **Script properties**, never in code.

## 7. How to change things

| I want to... | Edit |
|---|---|
| Add a setting to the config | `buildDefault`, `ensureCfg`, an `edit...` function, `saveConfig`/`readConfig` in `Code.gs`, and a new column in `SHEETS` |
| Add a new API call | A branch in `doGet`/`doPost` in `Code.gs`, then `fetch(api('type=...'))` in the app |
| Change colours / fonts | CSS variables at the top of `<style>` in each HTML file |
| Add a tab to the phone app | A `<section class="view" id="v-xyz">`, a button in `.tabbar`, add `'xyz'` to `VIEWS`, and a `drawXyz()` called from `renderAll()` |
| Test a change without Google | Open `app/index.html` in a browser with no address set: it runs from local storage |

## 8. Testing tips

- Open the browser dev tools console: errors from `fetch` show there.
- `localStorage.clear()` resets the phone app to first-run.
- Apps Script: **Executions** (left menu) shows every call and its error.
- Test `Code.gs` logic offline by mocking `SpreadsheetApp`, `CacheService`, `PropertiesService` and
  `LockService` in a Node script, then calling `doGet`/`doPost` with fake events.
