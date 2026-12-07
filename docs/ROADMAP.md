# Roadmap

A new feature or improvement ships **every Monday**. Each release is noted in
[CHANGELOG.md](../CHANGELOG.md). The long-term goal: a calm **habit tracker and schedule app** that
uses Google for storage and reminders.

## Next few Mondays (plan, will change)

| Week | Theme | Idea |
|---|---|---|
| 1 | Habit tracker, part 1 | Habits with a daily or weekly target, streaks, one-tap check-in from the day view and the wallpaper |
| 2 | Habit tracker, part 2 | Calendar heat-map and weekly review page, habit data in its own sheet tab |
| 3 | Reminders | Gentle notifications for upcoming items on the phone |
| 4 | Insights | Planned vs done per tag, weekly summary from the `Daily Log` |
| 5 | Outlook calendar (read-only) | Show Outlook / Microsoft 365 events next to Google events, using the calendar's published ICS link |
| 6 | Outlook calendar (full) | Sign in with Microsoft (Graph API) to create and edit events |
| 7 | Themes | Light mode, accent colours, wallpaper skins |
| 8 | Backup | One-tap export and import of settings as a file |

## Ideas, not scheduled

- **Firebase Realtime Database** as an alternative store with built-in live updates (no ping, then fetch).
  Trade-off: a second place for data, security rules, and a Firebase project to set up. The Sheet stays the
  default because anyone can read and fix it by hand.
- **Other calendars:** Apple/iCloud (ICS), CalDAV.
- **Multi-user / family** view with shared schedules.
- **Wearables:** a tiny "now / next" view.
- **Localisation:** other languages and 24-hour clock option.
- **Tests:** a small automated suite for the schedule maths (`resolveOverlap`, `closeGap`, `swapDo`).

## How releases work

1. Build a feature on a branch, test it with a fresh (empty) install and an upgraded install.
2. Bump the service-worker cache name in `app/sw.js` so phones fetch the new files.
3. Add a line to `CHANGELOG.md`.
4. If `google/Code.gs` changed, say so at the top of the changelog entry: users must deploy a **New version**.
