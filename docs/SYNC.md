# How syncing works

Two devices (phone and wallpaper) show the same day. This page explains how they stay in step
without wasting Google's free quota. It is also a short lesson in real-time design.

## The problem

Google Apps Script answers one request at a time and then stops. It cannot hold a connection open,
so it cannot push (no WebSockets, no Server-Sent Events). The simple fix is *polling*: every device
asks "anything new?" every N seconds. That works but is slow (delay up to N seconds) and wasteful
(every question runs the script and reads the sheet).

## The design: three layers, cheapest first

```
 1. Instant ping      ntfy.sh  (Server-Sent Events)   ~1 second, no script run
 2. Cheap check       "version number" in CacheService ~50 ms,  no sheet read
 3. Full reload       real read of the Sheet           every ~30 minutes, or when the version changed
```

### Layer 1 - instant ping (ntfy.sh)

[ntfy.sh](https://ntfy.sh) is a free, open-source publish/subscribe service.

- The script creates a random private channel name once (`myday-xxxxxxxxxxxxxxxxxxxxxxxx`) and
  stores it in the script property `NTFY_TOPIC`. Apps get it from `GET ?type=topic`.
- Every app **subscribes** with the browser's built-in `EventSource`
  (`https://ntfy.sh/<channel>/sse`). That is Server-Sent Events: one long-lived HTTP response that
  the server writes to whenever something happens.
- After every successful save (`post()` in the phone app, `tickRow()` in the wallpaper) the app
  **publishes** a tiny message: `<my-id>:<what-changed>`.
- On a message from *another* device the app waits 0.7 s (to merge bursts), then reloads. Messages
  with its own id are ignored.

The message contains **no schedule data**. It only says "something changed, go and look".
The channel name is the only protection, so keep your script address private; the name is stored in
your own script properties and never written into the repository.

Because the apps publish (not the script), requests come from your own IP address, which keeps you
well inside ntfy's anonymous limits.

### Layer 2 - cheap check (version number)

If a ping is missed (phone asleep, network drop), a poll catches up:

- `getRev()` keeps a version string in `CacheService` (fast memory). `W()` replaces it on every write.
- The app sends `GET ?type=day&rev=<version it has>`. If equal, the script answers
  `{"same":true}` immediately without touching the sheet.
- Polling runs every 60 s with no live connection, every 5 min while the ping connection is open,
  never between 1 am and 7 am, and never while the phone app is in the background.

### Layer 3 - full reload

A full reload happens when the version differs, when a ping arrives, and at least every 30 minutes.
The 30-minute floor exists because some changes do not pass through the script at all
(for example completing a task inside the Google Tasks app).

## What can go wrong

| Case | Result |
|---|---|
| ntfy.sh is down or blocked | Layers 2 and 3 still work, with a delay of a few minutes. |
| Phone app in the background | The connection is closed on purpose to save battery. It catches up when you open the app. |
| Cache evicted by Google | A new version string is created; every device reloads once. Harmless. |
| Someone learns your channel name | They can send fake pings (devices reload, nothing else) and see *that* something changed. They cannot read data. They still need your script key for that. |

You can host your own ntfy server and change the two `https://ntfy.sh/` strings in
`app/index.html` and `wallpaper/index.html` if you want full control.

## Possible later upgrade: Firebase Realtime Database

Firebase offers the same idea with data included: devices subscribe to a path and receive the changed
values themselves, so there is no "ping, then fetch". It needs a Firebase project and security rules,
and the data would live in Firebase instead of your Sheet (or be mirrored to it). See
[ROADMAP.md](ROADMAP.md). The current design deliberately keeps Google Sheets as the single source of
truth, which is easy to inspect and back up.
