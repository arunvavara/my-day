/**
 * My Day backend (live wallpaper + phone app): Google Calendar, news, tips, daily.dev,
 * and your saved settings (schedule, tags, goal) in a Google Sheet, reminders, to-dos.
 * Setup: script.google.com > New project > paste this > set your secret key > Deploy > New deployment
 *        > type "Web app" > Execute as: Me > Who has access: Anyone > Deploy > copy the URL.
 * For to-dos: in the editor, Services (+) > add "Google Tasks API" (identifier: Tasks).
 * After editing this file later: Deploy > Manage deployments > Edit > Version: New > Deploy.
 * Full guide: docs/SETUP.md
 */
// Your secret key. Best: Project Settings > Script properties > add  KEY = <a long random word>.
// That way you can paste a newer version of this file any time without losing your key.
// (Or just replace the text between the quotes below. Anyone without the key gets nothing.)
const KEY = PropertiesService.getScriptProperties().getProperty('KEY') || 'change-this-to-a-long-secret';

// News sources: [tag, RSS/Atom URL]. Edit freely.
const FEEDS = [
  ['AI',      'https://techcrunch.com/category/artificial-intelligence/feed/'],
  ['AI',      'https://venturebeat.com/category/ai/feed/'],
  ['Tech',    'https://www.theverge.com/rss/index.xml'],
  ['Gadgets', 'https://www.gsmarena.com/rss-news-reviews.php3'],
  ['Gadgets', 'https://www.engadget.com/rss.xml'],
  ['Dev',     'https://dev.to/feed/tag/javascript'],
  ['Dev',     'https://dev.to/feed/tag/react']
];

const TZ = Session.getScriptTimeZone() || 'UTC';   // set in Project Settings > Time zone
const todayIST = () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
const nowHM = () => Utilities.formatDate(new Date(), TZ, 'HH:mm');

function doGet(e) {
  if (!e || e.parameter.key !== KEY) return json([]);
  const t = e.parameter.type;
  if (t === 'news') return json(news(e.parameter.debug === '1'));
  if (t === 'dailydev') return json(dailydev(e.parameter.debug === '1'));
  if (t === 'tips') return json(tips(e.parameter.debug === '1', e.parameter.fresh === '1'));
  if (t === 'config') return json(safe(readConfig));
  if (t === 'reminders') return json(safe(listReminders));
  if (t === 'todos') return json(safe(listTodos));
  if (t === 'topic') return json({topic: ntfyTopic()});   // private channel name for instant sync (see docs/SYNC.md)
  if (t === 'day') {   // cheap check: if nothing was saved since the caller's version, answer instantly
    const rev = getRev();
    if (e.parameter.rev && e.parameter.rev === rev) return json({same: true, rev: rev});
    const r = safe(() => dayInfo(e.parameter.date || todayIST()));
    r.rev = rev;
    return json(r);
  }
  const start = new Date(e.parameter.start), end = new Date(e.parameter.end);
  const out = [];
  CalendarApp.getAllCalendars().forEach(cal => {
    if (cal.isHidden()) return;
    cal.getEvents(start, end).forEach(ev => out.push({
      t: ev.getTitle(), s: ev.getStartTime().toISOString(), e: ev.getEndTime().toISOString(),
      a: ev.isAllDayEvent(), c: cal.getColor(), r: isMyDay(ev) ? 1 : 0
    }));
  });
  // to-dos with a due date also show on the calendar
  try {
    taskItems().forEach(tk => {
      if (!tk.due || tk.status === 'completed') return;
      const d = new Date(tk.due);
      if (d >= start && d < end) out.push({t: '☑ ' + tk.title, s: tk.due, e: tk.due, a: true, c: '#9fe1c1', task: 1});
    });
  } catch (err) {}
  out.sort((x, y) => x.s.localeCompare(y.s));
  return json(out);
}

/* ---------- writes from the phone app (POST, JSON body) ---------- */
function doPost(e) {
  let b = {};
  try { b = JSON.parse(e.postData.contents || '{}'); } catch (err) { return json({error: 'Bad JSON'}); }
  if ((e.parameter.key || b.key) !== KEY) return json({error: 'Wrong key'});
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (b.type === 'saveConfig') return W(saveConfig(b.config));
    if (b.type === 'addReminder') return W(addReminder(b));
    if (b.type === 'deleteReminder') return W(deleteReminder(b.id));
    if (b.type === 'doneReminder') return W(reminderDone(b));
    if (b.type === 'addTodo') return W(addTodo(b));
    if (b.type === 'toggleTodo') return W(toggleTodo(b.id, b.done, b.linked));
    if (b.type === 'deleteTodo') return W(deleteTodo(b.id));
    if (b.type === 'saveDay') return W(saveDay(b.date, b.blocks));
    if (b.type === 'resetDay') return W(saveDay(b.date, null));
    if (b.type === 'logDone') return W(logSet(Object.assign({}, b, {type: b.logType})));
  } catch (err) { return json({error: String(err)}); }
  finally { try { lock.releaseLock(); } catch (x) {} }
  return json({error: 'Unknown type'});
}
/* Instant sync: the apps listen to a free ntfy.sh channel. The name is random and private to you. */
function ntfyTopic() {
  const p = PropertiesService.getScriptProperties();
  let t = p.getProperty('NTFY_TOPIC');
  if (!t) { t = 'myday-' + Utilities.getUuid().replace(/-/g, '').slice(0, 24); p.setProperty('NTFY_TOPIC', t); }
  return t;
}
function getRev() {
  const c = CacheService.getScriptCache();
  let v = c.get('rev');
  if (!v) { v = String(Date.now()); c.put('rev', v, 21600); }
  return v;
}
// every successful save changes the version, so phones and the wallpaper know to reload
function W(result) { CacheService.getScriptCache().put('rev', Date.now() + '-' + Math.floor(Math.random() * 1e6), 21600); return json(result); }
function safe(fn) { try { return fn(); } catch (err) { return {error: String(err)}; } }

/* ---------- settings stored in a Google Sheet ("My Day data") ---------- */
const SHEETS = {
  Profile:   ['key', 'value'],
  Tags:      ['id', 'name', 'emoji', 'color'],
  Schedules: ['id', 'name', 'days (0=Sun..6=Sat)', 'from (yyyy-mm-dd)', 'to (yyyy-mm-dd)'],
  Blocks:    ['schedule id', 'start', 'end', 'title', 'details', 'tag id'],
  KeyDates:  ['date', 'to (optional)', 'label', 'style'],
  Feeds:     ['name', 'tag', 'rss url', 'on (yes/no)'],
  Topics:    ['tag', 'topic', 'on (yes/no)'],
  Day:       ['date', 'changed plan for that day (json)'],
  'Daily Log': ['date', 'done at', 'type', 'item', 'planned', 'tag', 'id']
};
function book() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('SHEET_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (err) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('My Day data');
    props.setProperty('SHEET_ID', ss.getId());
    ss.getSheets()[0].setName('Profile');
  }
  ensureSheets(ss);
  return ss;
}
function ensureSheets(ss) {   // also adds the newer tabs to an older sheet
  Object.keys(SHEETS).forEach(n => {
    if (ss.getSheetByName(n)) return;
    const sh = ss.insertSheet(n);
    sh.getRange(1, 1, 1, SHEETS[n].length).setValues([SHEETS[n]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  const p = ss.getSheetByName('Profile');
  if (p && p.getLastRow() < 1) { p.getRange(1, 1, 1, 2).setValues([SHEETS.Profile]).setFontWeight('bold'); p.setFrozenRows(1); }
}
function rows(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, SHEETS[name].length).getDisplayValues().filter(r => r.join('') !== '');
}
function writeRows(ss, name, data) {
  let sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clearContents();
  const all = [SHEETS[name]].concat(data);
  const rg = sh.getRange(1, 1, all.length, SHEETS[name].length);
  rg.setNumberFormat('@');            // keep "07:30" and dates as plain text
  rg.setValues(all);
  sh.getRange(1, 1, 1, SHEETS[name].length).setFontWeight('bold');
}
// Links that open the spreadsheet straight on the right tab (shown in the app's Settings)
function sheetLinks(ss) {
  const url = ss.getUrl(), tab = n => { const sh = ss.getSheetByName(n); return sh ? url + '#gid=' + sh.getSheetId() : url; };
  return {all: url, schedule: tab('Schedules'), log: tab('Daily Log')};
}
function readConfig() {
  const ss = book(), sched = rows(ss, 'Schedules');
  if (!sched.length && !rows(ss, 'Tags').length) return {empty: true, sheet: ss.getUrl(), links: sheetLinks(ss)};   // never saved yet
  const profile = {};
  rows(ss, 'Profile').forEach(r => profile[r[0]] = r[1]);
  const blocks = rows(ss, 'Blocks'), fr = rows(ss, 'Feeds'), tr = rows(ss, 'Topics');
  return {
    v: 2, sheet: ss.getUrl(), links: sheetLinks(ss), profile: profile,
    tags: rows(ss, 'Tags').map(r => ({id: r[0], name: r[1], emoji: r[2], color: r[3]})),
    schedules: sched.map(r => ({
      id: r[0], name: r[1], days: String(r[2]).split(',').filter(x => x !== '').map(Number), from: r[3], to: r[4],
      blocks: blocks.filter(b => b[0] === r[0]).map(b => ({s: b[1], e: b[2], t: b[3], d: b[4], tag: b[5]}))
    })),
    keydates: rows(ss, 'KeyDates').map(r => ({date: r[0], to: r[1], label: r[2], style: r[3]})),
    feeds: fr.length ? fr.map((r, i) => ({id: 'f' + i, name: r[0], tag: r[1], url: r[2], on: String(r[3]).toLowerCase() !== 'no'})) : undefined,
    topics: tr.length ? tr.map(r => ({tag: r[0], label: r[1], on: String(r[2]).toLowerCase() !== 'no'})) : undefined
  };
}
function saveConfig(c) {
  if (!c || !c.schedules) return {error: 'No config'};
  const ss = book();
  const p = c.profile || {};
  writeRows(ss, 'Profile', Object.keys(p).map(k => [k, p[k]]));
  writeRows(ss, 'Tags', (c.tags || []).map(t => [t.id, t.name, t.emoji, t.color]));
  writeRows(ss, 'Schedules', c.schedules.map(s => [s.id, s.name, (s.days || []).join(','), s.from || '', s.to || '']));
  const b = [];
  c.schedules.forEach(s => (s.blocks || []).forEach(x => b.push([s.id, x.s, x.e, x.t, x.d || '', x.tag])));
  writeRows(ss, 'Blocks', b);
  writeRows(ss, 'KeyDates', (c.keydates || []).map(k => [k.date, k.to || '', k.label, k.style || '']));
  if (c.feeds) writeRows(ss, 'Feeds', c.feeds.map(f => [f.name, f.tag, f.url, f.on === false ? 'no' : 'yes']));
  if (c.topics) writeRows(ss, 'Topics', c.topics.map(t => [t.tag, t.label, t.on === false ? 'no' : 'yes']));
  CacheService.getScriptCache().remove('news_v3');     // new RSS list: fetch fresh news next time
  return {ok: true, saved: new Date().toISOString(), sheet: ss.getUrl(), links: sheetLinks(ss)};
}

/* ---------- one day's changed plan ("Day" tab) and the done-log ("Daily Log" tab) ---------- */
function dayInfo(date) {
  const ss = book();
  if (date === todayIST()) { try { syncTasks(ss, date); } catch (err) {} }   // tasks ticked inside Google Tasks
  const ov = rows(ss, 'Day').filter(r => r[0] === date)[0];
  const log = rows(ss, 'Daily Log').filter(r => r[0] === date)
    .map(r => ({at: r[1], type: r[2], item: r[3], planned: r[4], tag: r[5], id: r[6]}));
  let blocks = null;
  if (ov) { try { blocks = JSON.parse(ov[1]); } catch (err) { blocks = null; } }
  return {date: date, blocks: blocks, log: log, done: log.filter(x => x.type === 'block').map(x => x.id)};
}
function saveDay(date, blocks) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return {error: 'Bad date'};
  const ss = book(), cut = Utilities.formatDate(new Date(Date.now() - 45 * 864e5), TZ, 'yyyy-MM-dd');
  const keep = rows(ss, 'Day').filter(r => r[0] !== date && r[0] >= cut);
  if (Array.isArray(blocks)) keep.push([date, JSON.stringify(blocks)]);
  writeRows(ss, 'Day', keep);
  return {ok: true};
}
function tagName(ss, id) {
  const t = rows(ss, 'Tags').filter(r => r[0] === id)[0];
  return t ? t[1] : (id === 'todo' ? 'To-do' : id === 'rem' ? 'Reminder' : (id || ''));
}
// b: {date, type: block|task|reminder, id, title, planned, tag, done}
function logSet(b) {
  const ss = book(), sh = ss.getSheetByName('Daily Log'), id = String(b.id || '');
  if (!b.type || !id) return {error: 'Missing type or id'};
  const same = r => r[2] === b.type && r[6] === id && (b.type !== 'block' || r[0] === b.date);
  // find the sheet row (data rows are filtered of blanks, so read the real positions)
  const all = sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, 7).getDisplayValues();
  let hit = -1;
  for (let i = 0; i < all.length; i++) if (same(all[i])) { hit = i; break; }
  if (!b.done) { if (hit >= 0) sh.deleteRow(hit + 2); return {ok: true}; }
  const row = [b.date || todayIST(), hit >= 0 ? all[hit][1] : nowHM(), b.type, b.title || '', b.planned || '', tagName(ss, b.tag), id];
  const r = hit >= 0 ? hit + 2 : Math.max(sh.getLastRow(), 1) + 1;
  const rg = sh.getRange(r, 1, 1, 7); rg.setNumberFormat('@'); rg.setValues([row]);
  return {ok: true};
}
function splitTag(text) {
  const m = String(text || '').match(/\[tag:([^\]]+)\]/);
  return {tag: m ? m[1] : '', text: String(text || '').replace(/\n?\[tag:[^\]]+\]/, '').trim()};
}
// to-dos ticked inside the Google Tasks app are added to the log too
function syncTasks(ss, date) {
  const ov = rows(ss, 'Day').filter(r => r[0] === date)[0], linked = {};
  if (ov) { try { JSON.parse(ov[1]).forEach(x => { if (x.todo) linked[x.todo] = 1; }); } catch (err) {} }
  const have = {}; rows(ss, 'Daily Log').forEach(r => { if (r[2] === 'task') have[r[6]] = 1; });
  taskItems().forEach(t => {
    if (t.status !== 'completed' || !t.completed || have[t.id] || linked[t.id]) return;
    if (Utilities.formatDate(new Date(t.completed), TZ, 'yyyy-MM-dd') !== date) return;
    logSet({date: date, type: 'task', id: t.id, title: t.title, planned: t.due ? t.due.slice(0, 10) : '',
      tag: splitTag(t.notes).tag || 'todo', done: true});
  });
}

/* ---------- reminders = Google Calendar events with a popup alert ---------- */
const MARK = '#myday';
function isMyDay(ev) { return String(ev.getDescription() || '').indexOf(MARK) >= 0; }
function listReminders() {
  const now = new Date(), end = new Date(now.getTime() + 90 * 864e5), from = new Date(now.getTime() - 864e5);
  const done = {}; rows(book(), 'Daily Log').forEach(r => { if (r[2] === 'reminder') done[r[6]] = 1; });
  return CalendarApp.getDefaultCalendar().getEvents(from, end).filter(isMyDay).map(ev => {
    const p = splitTag(String(ev.getDescription() || '').replace(MARK, ''));
    return {id: ev.getId(), title: ev.getTitle(), start: ev.getStartTime().toISOString(), note: p.text,
      tag: p.tag || 'rem', done: !!done[ev.getId()], alert: (ev.getPopupReminders()[0] || 0)};
  });
}
function addReminder(b) {
  const start = new Date(b.start);
  if (isNaN(start)) return {error: 'Bad date'};
  const ev = CalendarApp.getDefaultCalendar().createEvent(b.title || 'Reminder', start,
    new Date(start.getTime() + (b.minutes || 15) * 60000),
    {description: (b.note || '') + (b.tag ? '\n[tag:' + b.tag + ']' : '') + '\n' + MARK});
  ev.removeAllReminders();
  ev.addPopupReminder(Math.max(0, Number(b.alert) || 0));
  return {ok: true, id: ev.getId()};
}
function deleteReminder(id) {
  const ev = CalendarApp.getDefaultCalendar().getEventById(id);
  if (ev) ev.deleteEvent();
  return {ok: true};
}
function reminderDone(b) {
  return logSet({date: todayIST(), type: 'reminder', id: b.id, title: b.title,
    planned: b.start ? Utilities.formatDate(new Date(b.start), TZ, 'yyyy-MM-dd HH:mm') : '', tag: b.tag || 'rem', done: !!b.done});
}

/* ---------- to-dos = Google Tasks (needs the "Google Tasks API" service) ---------- */
function taskItems() {
  const res = Tasks.Tasks.list('@default', {showCompleted: true, showHidden: true, maxResults: 100});
  return res.items || [];
}
function listTodos() {
  const week = Date.now() - 7 * 864e5;
  return taskItems().filter(t => t.title && (t.status !== 'completed' || new Date(t.completed).getTime() > week))
    .map(t => { const p = splitTag(t.notes);
      return {id: t.id, title: t.title, notes: p.text, tag: p.tag || 'todo', due: t.due ? t.due.slice(0, 10) : '', done: t.status === 'completed'}; });
}
function addTodo(b) {
  const t = {title: b.title || 'To-do', notes: (b.notes || '') + (b.tag ? '\n[tag:' + b.tag + ']' : '')};
  if (b.due) t.due = b.due + 'T00:00:00.000Z';
  const r = Tasks.Tasks.insert(t, '@default');
  return {ok: true, id: r.id};
}
function toggleTodo(id, done, linked) {
  Tasks.Tasks.patch(done ? {status: 'completed'} : {status: 'needsAction', completed: null}, '@default', id);
  if (!linked) {
    const t = Tasks.Tasks.get('@default', id);
    logSet({date: todayIST(), type: 'task', id: id, title: t.title, planned: t.due ? t.due.slice(0, 10) : '',
      tag: splitTag(t.notes).tag || 'todo', done: !!done});
  }
  return {ok: true};
}
function deleteTodo(id) { Tasks.Tasks.remove('@default', id); return {ok: true}; }

// RSS list comes from the "Feeds" tab (edit it in the phone app: Settings > News sources); FEEDS above is the fallback.
function activeFeeds() {
  try {
    const all = rows(book(), 'Feeds');
    if (all.length) return all.filter(r => r[2] && String(r[3]).toLowerCase() !== 'no').map(r => [r[1] || 'Tech', r[2]]);
  } catch (err) {}
  return FEEDS;
}
function news(debug) {
  const cache = CacheService.getScriptCache(), hit = cache.get('news_v3');
  if (hit && !debug) return JSON.parse(hit);
  const report = [];
  const groups = activeFeeds().map(([tag, url]) => {
    try {
      const r = UrlFetchApp.fetch(url, {muteHttpExceptions: true, followRedirects: true});
      const g = r.getResponseCode() === 200 ? parse(r.getContentText(), tag) : [];
      report.push({feed: url, status: r.getResponseCode(), items: g.length, withWriteUp: g.filter(n => n.x).length});
      return g;
    } catch (err) { report.push({feed: url, error: String(err).slice(0, 120)}); return []; }
  });
  // take turns from each source so AI, tech, gadgets and dev all appear
  const out = [], seen = {};
  for (let i = 0; i < 6; i++) groups.forEach(g => { const n = g[i]; if (n && !seen[n.t]) { seen[n.t] = 1; out.push(n); } });
  cache.put('news_v3', JSON.stringify(out.slice(0, 18)), 3600);   // refresh every hour
  return debug ? {feeds: report, sample: out.slice(0, 3)} : out.slice(0, 18);
}

/**
 * daily.dev "For You" feed. One-time setup:
 * 1. daily.dev > Settings > API Access > create a personal access token (shown once; copy it).
 *    Tip: in daily.dev, follow the tags you care about to shape this feed.
 * 2. Here: Project Settings (gear) > Script Properties > Add: DAILY_DEV_TOKEN = <your token>
 * Free accounts get 200 API calls per 30 days, so results are cached for 6 hours (~120 calls/month).
 */
function dailydev(debug) {
  const cache = CacheService.getScriptCache(), hit = cache.get('dd_v2');
  if (hit && !debug) return JSON.parse(hit);
  const token = PropertiesService.getScriptProperties().getProperty('DAILY_DEV_TOKEN');
  if (!token) return [];
  const r = UrlFetchApp.fetch('https://api.daily.dev/public/v1/feeds/foryou?limit=18',
    {headers: {Authorization: 'Bearer ' + token}, muteHttpExceptions: true});
  if (r.getResponseCode() !== 200) return debug ? {error: 'daily.dev ' + r.getResponseCode(), detail: r.getContentText().slice(0, 300)} : [];
  const body = JSON.parse(r.getContentText());
  if (debug) { const p0 = (body.data || [])[0] || {}; return {posts: (body.data || []).length, fields: Object.keys(p0), first: p0}; }
  const out = (body.data || []).slice(0, 18).map(p => ({
    t: p.title,
    l: p.url || p.permalink || p.commentsPermalink || 'https://app.daily.dev',
    s: (p.source && p.source.name) || 'daily.dev',
    d: p.createdAt || p.publishedAt || new Date().toISOString(),
    tag: 'Dev',
    x: String(p.summary || p.tldr || p.description || '').slice(0, 200),
    u: p.upvotes || p.numUpvotes || 0
  })).filter(p => p.t);
  cache.put('dd_v2', JSON.stringify(out), 14400);   // 4 hours: stays inside the free 200 calls / 30 days
  return out;
}

/**
 * Fresh tech tips once a day from an AI. One-time setup (Project Settings > Script Properties):
 *   Option A, free:  GEMINI_API_KEY    = key from https://aistudio.google.com/apikey
 *   Option B, Claude: ANTHROPIC_API_KEY = key from https://console.anthropic.com (pay-as-you-go,
 *                     separate from a Claude.ai plan; 8 short tips a day costs very little)
 * If both are set, Claude is used. If neither is set, the wallpaper uses its built-in tips.
 * Model names change over time: if a call fails, update the model below.
 */
const CLAUDE_MODEL = 'claude-haiku-5-5';
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const TIP_TAGS = ['AI', 'Focus', 'Health', 'Money', 'Writing'];   // used only if the Topics tab is empty
const TIP_LABELS = {AI: 'using AI tools well: prompts, workflows, safe habits', Focus: 'deep work, planning, avoiding distraction',
  Health: 'sleep, movement, nutrition, mental wellbeing', Money: 'personal finance basics, saving, budgeting', Writing: 'clear writing for email and work'};
// Topics come from the "Topics" tab (phone app: Settings > Tip topics). Returns [{tag, label}]
function activeTopics() {
  try {
    const all = rows(book(), 'Topics');
    if (all.length) return all.filter(r => r[0] && String(r[2]).toLowerCase() !== 'no').map(r => ({tag: r[0], label: r[1] || r[0]}));
  } catch (err) {}
  return TIP_TAGS.map(t => ({tag: t, label: TIP_LABELS[t]}));
}

function tips(debug, fresh) {
  const fail = (why, extra) => debug ? {error: why, detail: extra || ''} : [];
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const props = PropertiesService.getScriptProperties();
  const last = JSON.parse(props.getProperty('TIPS_JSON') || '[]');
  // Today's tips already made: return them (add &fresh=1 to force a new set)
  const topics = activeTopics(), tags = topics.map(t => t.tag), sig = tags.join(',');
  if (!topics.length) return fail('No tip topics are switched on');
  // a changed topic list means: make a fresh set today
  if (props.getProperty('TIPS_DAY') === today && !fresh && last.length && props.getProperty('TIPS_SIG') === sig) return last;
  const history = JSON.parse(props.getProperty('TIPS_HISTORY') || '[]');
  const prompt =
    'You write short, practical daily tips for a curious professional who likes to keep learning. ' +
    'Write exactly ' + (topics.length * 3) + ' tips: exactly 3 tips for EACH of these ' + topics.length +
    ' topics, using these exact tags: ' + topics.map(t => t.tag + (t.label && t.label !== t.tag ? ' (' + t.label + ')' : '')).join(', ') + '. ' +
    'Each tip: practical, for current stable versions, 1-2 sentences, max 220 characters, with a tiny code or ' +
    'command example in backticks when useful. Inside code use single quotes, never double quotes. ' +
    'Only state facts you are certain are correct; name the right package or service for every API you mention. ' +
    'No tips that repeat or closely match these recent ones: ' + JSON.stringify(history.slice(-72)) +
    '\nReturn ONLY a JSON array like [{"tag":"React","text":"..."}], no other text.';
  let lastError = '';
  // Try up to 3 times: AI services are sometimes busy (503) or return broken JSON
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const text = askAI(prompt, props, tags);
      if (text === null) return fail('No GEMINI_API_KEY or ANTHROPIC_API_KEY in Script Properties',
        'Found: ' + Object.keys(props.getProperties()).join(', '));
      const list = parseTips(text, tags);
      if (list.length >= Math.min(8, tags.length * 2)) {
        props.setProperty('TIPS_DAY', today);
        props.setProperty('TIPS_JSON', JSON.stringify(list));
        props.setProperty('TIPS_SIG', sig);
        props.setProperty('TIPS_HISTORY', JSON.stringify(history.concat(list.map(t => t.text.slice(0, 80))).slice(-150)));
        return list;
      }
      lastError = 'Only ' + list.length + ' valid tips in reply';
    } catch (err) {
      lastError = String(err);
    }
    Utilities.sleep(attempt * 4000);   // wait 4s, then 8s, before retrying
  }
  // Still failing: show the last good tips instead of nothing
  if (debug) return {error: 'All 3 attempts failed; wallpaper shows the previous tips', detail: lastError, previousTips: last.length};
  return last;
}

function askAI(prompt, props, tags) {
  const claudeKey = props.getProperty('ANTHROPIC_API_KEY'), geminiKey = props.getProperty('GEMINI_API_KEY');
  let r;
  if (claudeKey) {
    r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: {'x-api-key': claudeKey, 'anthropic-version': '2023-06-01'},
      payload: JSON.stringify({model: CLAUDE_MODEL, max_tokens: 4000, messages: [{role: 'user', content: prompt}]})
    });
    if (r.getResponseCode() !== 200) throw new Error('Claude API ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
    const b = JSON.parse(r.getContentText());
    return b.content && b.content[0] ? b.content[0].text : '';
  }
  if (geminiKey) {
    r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODEL +
      ':generateContent?key=' + geminiKey, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({
        contents: [{parts: [{text: prompt}]}],
        // structured output: Gemini must return valid JSON in this exact shape
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {type: 'ARRAY', items: {type: 'OBJECT',
            properties: {tag: {type: 'STRING', enum: tags}, text: {type: 'STRING'}}, required: ['tag', 'text']}}
        }
      })
    });
    if (r.getResponseCode() !== 200) throw new Error('Gemini API ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
    const b = JSON.parse(r.getContentText());
    return b.candidates && b.candidates[0] ? b.candidates[0].content.parts.map(p => p.text || '').join('') : '';
  }
  return null;
}

function parseTips(text, tags) {
  let arr;
  try { arr = JSON.parse(text); }
  catch (e) { const m = text.match(/\[[\s\S]*\]/); arr = m ? JSON.parse(m[0]) : []; }
  return (Array.isArray(arr) ? arr : []).filter(t => t && tags.indexOf(t.tag) >= 0 && t.text).slice(0, tags.length * 3);
}

function parse(xml, tag) {
  const root = XmlService.parse(xml).getRootElement(), items = [];
  const iso = s => { const d = new Date(s); return isNaN(d) ? new Date().toISOString() : d.toISOString(); };
  const host = u => String(u || '').replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
  // short write-up: the feed's description with HTML removed, cut to ~200 characters
  const clean = (html, title) => {
    let x = String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"').replace(/&#39;|&#8217;|&rsquo;/g, "'").replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
    if (!x || (title && x.indexOf(title.slice(0, 40)) === 0)) return '';   // Google News: description is just the title
    return x.length > 200 ? x.slice(0, 197).replace(/\s+\S*$/, '') + '…' : x;
  };
  if (root.getName() === 'rss') {
    root.getChild('channel').getChildren('item').forEach(i => {
      let t = i.getChildText('title') || '', s = i.getChildText('source') || host(i.getChildText('link'));
      const cut = t.lastIndexOf(' - '); if (i.getChildText('source') && cut > 0) t = t.slice(0, cut);
      items.push({t: t, l: i.getChildText('link'), s: s, d: iso(i.getChildText('pubDate')), tag: tag, x: clean(i.getChildText('description'), t)});
    });
  } else {
    const ns = root.getNamespace();
    root.getChildren('entry', ns).forEach(en => {
      const link = en.getChildren('link', ns)[0], l = link && link.getAttribute('href') ? link.getAttribute('href').getValue() : '';
      const t = en.getChildText('title', ns);
      items.push({t: t, l: l, s: host(l), d: iso(en.getChildText('updated', ns) || en.getChildText('published', ns)), tag: tag,
        x: clean(en.getChildText('summary', ns) || en.getChildText('content', ns), t)});
    });
  }
  return items.slice(0, 6);
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
