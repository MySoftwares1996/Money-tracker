/**
 * What the Calendar adds of its own beside the other tools' dates: your own events (one day, a few days, or repeating
 * every week, month or year, each with a colour), India's fixed-date days (Republic Day, Independence Day, Gandhi
 * Jayanti, the AP and Telangana formation days...), the days worked out each year (Good Friday and Easter, Mother's Day,
 * Father's Day, Friendship Day), and the date in the Indian national (Saka) calendar. Pure, so it is tested.
 *
 * Festivals on the lunar calendar (Sankranti, Ugadi, Vinayaka Chavithi, Dasara, Deepavali, Eid...) move every year and
 * differ by place, so they are never worked out here: they come from the government holiday lists (holidayLists.js) the
 * person chooses - Central Government, Andhra Pradesh, Telangana - for the years those lists have been notified.
 */

import { HOLIDAY_LISTS, DEFAULT_LISTS } from './holidayLists';
import { dayMonth } from './dateText';

const pad = (n) => String(n).padStart(2, '0');
const keyOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null; };
const utc = (p) => Date.UTC(p.y, p.m - 1, p.d);
const DAY = 86400000;
const monthLen = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The colours an event can have (keys of TILE in themeData.js). */
export const EVENT_COLOURS = ['violet', 'blue', 'green', 'orange', 'pink', 'teal'];
export const EVENT_REPEATS = [
  { key: 'none', label: 'Once' },
  { key: 'weekly', label: 'Every week' },
  { key: 'monthly', label: 'Every month' },
  { key: 'yearly', label: 'Every year' },
];

/** The same date every year: [month-day, name, kind] where kind 'national' is a national holiday. */
export const FIXED_DAYS = [
  ['01-01', "New Year's Day", 'day'],
  ['01-26', 'Republic Day', 'national'],
  ['03-08', "Women's Day", 'day'],
  ['04-14', 'Ambedkar Jayanti', 'day'],
  ['05-01', 'May Day', 'day'],
  ['06-02', 'Telangana Formation Day', 'day'],
  ['08-15', 'Independence Day', 'national'],
  ['09-05', "Teachers' Day", 'day'],
  ['10-02', 'Gandhi Jayanti', 'national'],
  ['11-01', 'Andhra Pradesh Formation Day', 'day'],
  ['11-14', "Children's Day", 'day'],
  ['12-25', 'Christmas', 'day'],
];

/** Easter Sunday of a year (the Gregorian computus): { m, d }. */
export function easter(y) {
  const a = y % 19; const b = Math.floor(y / 100); const c = y % 100;
  const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25); const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30; const i = Math.floor(c / 4); const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7; const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { m: month, d: day };
}

/** The n-th Sunday of a month (n from 1). */
const nthSunday = (y, m, n) => { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return 1 + ((7 - first) % 7) + (n - 1) * 7; };

/** Every special day of one year: [{ day: 'YYYY-MM-DD', name, kind }], in date order. */
export function specialDays(y) {
  const out = FIXED_DAYS.map(([md, name, kind]) => ({ day: `${y}-${md}`, name, kind }));
  const es = easter(y);
  const gf = new Date(Date.UTC(y, es.m - 1, es.d) - 2 * DAY);
  out.push({ day: keyOf(y, gf.getUTCMonth() + 1, gf.getUTCDate()), name: 'Good Friday', kind: 'day' });
  out.push({ day: keyOf(y, es.m, es.d), name: 'Easter', kind: 'day' });
  out.push({ day: keyOf(y, 5, nthSunday(y, 5, 2)), name: "Mother's Day", kind: 'day' });
  out.push({ day: keyOf(y, 6, nthSunday(y, 6, 3)), name: "Father's Day", kind: 'day' });
  out.push({ day: keyOf(y, 8, nthSunday(y, 8, 1)), name: 'Friendship Day', kind: 'day' });
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * Every special day and government holiday of one year for the lists chosen: [{ day, name, kind, lists, tentative }].
 * A day on a chosen list is a 'holiday' (red on the Calendar), or 'national' for the three national holidays; one name on
 * the same day from several lists (Christmas on the Central, AP and Telangana lists) is one row naming every list.
 */
export function holidaysFor(y, lists = DEFAULT_LISTS) {
  const rows = new Map();
  const put = (day, name, kind, list, tentative) => {
    const k = `${day}|${name}`;
    const r = rows.get(k) || { day, name, kind, lists: [], tentative: false };
    if (kind === 'national' || (kind === 'holiday' && r.kind === 'day')) r.kind = kind;
    if (list && !r.lists.includes(list)) r.lists.push(list);
    if (tentative) r.tentative = true;
    rows.set(k, r);
  };
  for (const h of specialDays(y)) put(h.day, h.name, h.kind, null, false);
  for (const key of lists || []) {
    for (const [md, name, tentative] of HOLIDAY_LISTS[key]?.years?.[y] || []) put(`${y}-${md}`, name, 'holiday', key, !!tentative);
  }
  return [...rows.values()].sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name));
}

/** The chosen lists that have no dates yet for a year (not notified), for the note on the Calendar. */
export const listsMissing = (y, lists = DEFAULT_LISTS) => (lists || []).filter((k) => HOLIDAY_LISTS[k] && !HOLIDAY_LISTS[k].years[y]);

/** The days of `events` that fall in one month: [{ day, event }]. A repeat starts on its first date; "until" ends it. */
export function eventDays(events, y, m) {
  const out = [];
  const len = monthLen(y, m);
  const first = utc({ y, m, d: 1 }); const last = utc({ y, m, d: len });
  for (const e of events || []) {
    const s = parse(e?.date);
    if (!s || !e.title) continue;
    const start = utc(s);
    const stop = parse(e.until) ? utc(parse(e.until)) : null;
    const skip = Array.isArray(e.skip) && e.skip.length ? new Set(e.skip) : null;        // days of a repeat taken out ("Only this one")
    const add = (d) => { const at = utc({ y, m, d }); if (at >= start && (stop == null || at <= stop || e.repeat === 'none') && !skip?.has(keyOf(y, m, d))) out.push({ day: keyOf(y, m, d), event: e }); };
    const repeat = e.repeat || 'none';
    if (repeat === 'none') {
      const end = Math.max(start, stop ?? start);
      for (let at = Math.max(start, first); at <= Math.min(end, last); at += DAY) add(new Date(at).getUTCDate());
    } else if (repeat === 'weekly') {
      const wd = new Date(start).getUTCDay();
      for (let d = 1; d <= len; d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === wd) add(d);
    } else if (repeat === 'monthly') {
      add(Math.min(s.d, len));                                    // the 31st falls on the month's last day
    } else if (repeat === 'yearly' && s.m === m) {
      add(Math.min(s.d, len));                                    // 29 Feb falls on 28 Feb in a common year
    }
  }
  return out;
}

const SAKA_MONTHS = ['Chaitra', 'Vaishakha', 'Jyeshtha', 'Ashadha', 'Shravana', 'Bhadra', 'Ashwin', 'Kartika', 'Agrahayana', 'Pausha', 'Magha', 'Phalguna'];
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/**
 * The date in the Indian national calendar (Saka era), as printed on Government of India calendars: the year starts on
 * Chaitra 1 = 22 March (21 March in a leap year); Chaitra has 30 days (31 in a leap year), the next five 31, the rest 30.
 *   sakaDate('2026-10-29') -> { day: 7, month: 'Kartika', year: 1948 }
 */
export function sakaDate(iso) {
  const p = parse(iso);
  if (!p) return null;
  const startOf = (gy) => utc({ y: gy, m: 3, d: isLeap(gy) ? 21 : 22 });
  let gy = p.y;
  if (utc(p) < startOf(gy)) gy -= 1;
  let left = Math.round((utc(p) - startOf(gy)) / DAY);
  const lens = [isLeap(gy) ? 31 : 30, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 30];
  let mi = 0;
  while (left >= lens[mi]) { left -= lens[mi]; mi++; }
  return { day: left + 1, month: SAKA_MONTHS[mi], year: gy - 78 };
}

/** Days from `fromIso` to `toIso` (calendar days, either sign). */
export const daysBetween = (fromIso, toIso) => { const a = parse(fromIso); const b = parse(toIso); return a && b ? Math.round((utc(b) - utc(a)) / DAY) : null; };

/** Week of the year (ISO 8601, weeks start on Monday) and day of the year. */
export function weekAndDay(iso) {
  const p = parse(iso);
  if (!p) return null;
  const at = utc(p);
  const dayOfYear = Math.round((at - utc({ y: p.y, m: 1, d: 1 })) / DAY) + 1;
  const wd = (new Date(at).getUTCDay() + 6) % 7;                 // Monday 0
  const thursday = at - wd * DAY + 3 * DAY;
  const ty = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(ty, 0, 1)) / (7 * DAY)) + 1;
  return { week, dayOfYear, daysInYear: isLeap(p.y) ? 366 : 365 };
}

/** A fresh event for the add sheet. */
export const blankEvent = (dayIso, id) => ({ id, title: '', date: dayIso, until: '', time: '', repeat: 'none', colour: 'violet', note: '', remind: 'at', alarm: false, skip: [] });

/** When to remind: key (stored), label (shown), and for a timed event the minutes before it (an all-day one is at 8:00 am, or 8:00 pm the day before). */
export const REMIND_CHOICES = [
  { key: 'none', label: "Don't remind", before: null },
  { key: 'at', label: 'At the time', before: 0 },
  { key: '10m', label: '10 min before', before: 10 },
  { key: '1h', label: '1 hour before', before: 60 },
  { key: '1d', label: '1 day before', before: 1440 },
];
export const REMIND_KEYS = REMIND_CHOICES.map((r) => r.key);
/** How a reminder reaches you: a notification, or the full-screen alarm screen. */
export const REMIND_MODES = [{ key: 'notification', label: 'Notification' }, { key: 'alarm', label: 'Alarm screen' }];

/** An event as it is saved: a title, a start, an end not before the start, a known repeat and colour. Null if not usable. */
export function cleanEvent(e) {
  const title = String(e?.title || '').trim();
  if (!title || !parse(e?.date)) return null;
  const until = parse(e.until) && e.until >= e.date ? String(e.until).slice(0, 10) : '';
  const time = /^\d{2}:\d{2}$/.test(String(e.time || '')) ? e.time : '';
  return {
    id: e.id, title: title.slice(0, 120), date: String(e.date).slice(0, 10), until, time,
    repeat: EVENT_REPEATS.some((r) => r.key === e.repeat) ? e.repeat : 'none',
    colour: EVENT_COLOURS.includes(e.colour) ? e.colour : 'violet',
    note: String(e.note || '').slice(0, 500),
    remind: REMIND_KEYS.includes(e.remind) ? e.remind : 'at',
    alarm: e.alarm === true,
    skip: cleanSkip(e.skip),
    updatedAt: e.updatedAt || null,
  };
}

/** Days taken out of a repeat: valid 'YYYY-MM-DD' only, once each, in date order, at most 366 (the oldest go first). */
export function cleanSkip(list) {
  const days = [...new Set((Array.isArray(list) ? list : []).filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && parse(d) && new Date(Date.UTC(parse(d).y, parse(d).m - 1, parse(d).d)).getUTCDate() === parse(d).d))].sort();
  return days.slice(-366);
}

/* ---------- Repeating events: Only this one / This and the following ones / All of them ---------- */

export const REPEAT_SCOPES = ['one', 'following', 'all'];
/** The day before / after a 'YYYY-MM-DD'. */
export const addDays = (iso, n) => { const p = parse(iso); const d = new Date(utc(p) + n * DAY); return keyOf(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };
const isRepeating = (e) => !!e && !!e.repeat && e.repeat !== 'none';
const stamp = (now) => (now instanceof Date ? now.getTime() : Number(now) || Date.now());

/** The event with `day` taken out of its repeat. */
export function skipDay(event, day, now = Date.now()) {
  return { ...event, skip: cleanSkip([...(event.skip || []), day]), updatedAt: stamp(now) };
}

/** Where the sheet's date is moved from the tapped day: the series start moves by the same number of days. */
const shiftedStart = (orig, edits, day) => (day && parse(day) && parse(edits.date) ? addDays(orig.date, daysBetween(day, edits.date)) : orig.date);

/** "All of them": the edits replace the event; a changed date moves the whole series (the sheet showed the tapped day). */
export function applyAll(events, id, edits, day, now = Date.now()) {
  const orig = (events || []).find((x) => x.id === id);
  if (!orig) return events;
  const date = isRepeating(orig) ? shiftedStart(orig, edits, day) : edits.date;
  const e = cleanEvent({ ...edits, id, date, until: edits.until && edits.until < date ? '' : edits.until, skip: orig.skip, updatedAt: stamp(now) });
  return e ? events.map((x) => (x.id === id ? e : x)) : events;
}

/**
 * "Only this one": the day goes into the original's skip list and the edits become a new single-day event (a new id,
 * on the sheet's date, which is the tapped day unless it was moved).
 */
export function applyOnlyThis(events, id, day, edits, newId, now = Date.now()) {
  const orig = (events || []).find((x) => x.id === id);
  const one = cleanEvent({ ...edits, id: newId, repeat: 'none', until: '', skip: [], updatedAt: stamp(now) });
  if (!orig || !one) return events;
  return [...events.map((x) => (x.id === id ? skipDay(x, day, now) : x)), one];
}

/**
 * "This and the following ones": the original ends the day before; a new repeating event starts on the sheet's date
 * (the tapped day unless moved) with the edits, and takes over the skipped days from there on. On the first day of the
 * series there is nothing before it, so it is the same as "All of them".
 */
export function applyThisAndFollowing(events, id, day, edits, newId, now = Date.now()) {
  const orig = (events || []).find((x) => x.id === id);
  if (!orig) return events;
  if (day <= orig.date) return applyAll(events, id, edits, day, now);
  const rest = cleanEvent({ ...edits, id: newId, until: edits.repeat === 'none' ? '' : orig.until || '', skip: (orig.skip || []).filter((d) => d >= day), updatedAt: stamp(now) });
  if (!rest) return events;
  const head = { ...orig, until: addDays(day, -1), skip: (orig.skip || []).filter((d) => d < day), updatedAt: stamp(now) };
  return [...events.map((x) => (x.id === id ? head : x)), rest];
}

/**
 * Deleting from a repeat. scope 'one' skips the day, 'following' ends the repeat the day before (and removes the event
 * when that leaves nothing), 'all' removes it. Returns { items, gone: ids removed altogether } - those get a tombstone.
 */
export function applyDelete(events, id, scope, day, now = Date.now()) {
  const orig = (events || []).find((x) => x.id === id);
  if (!orig) return { items: events || [], gone: [] };
  const remove = () => ({ items: events.filter((x) => x.id !== id), gone: [id] });
  if (!isRepeating(orig) || scope === 'all') return remove();
  if (scope === 'one') return { items: events.map((x) => (x.id === id ? skipDay(x, day, now) : x)), gone: [] };
  if (day <= orig.date) return remove();
  return { items: events.map((x) => (x.id === id ? { ...orig, until: addDays(day, -1), skip: (orig.skip || []).filter((d) => d < day), updatedAt: stamp(now) } : x)), gone: [] };
}

/**
 * Undo after a delete: the events as they were before (events added since stay), the marks for the ids that were deleted
 * removed, and those events stamped as just edited so a sync that already saw the deletion does not delete them again.
 */
export function undoDelete(calendar, prevItems, gone = [], now = Date.now()) {
  const cal = calendar || {};
  const had = new Set((prevItems || []).map((x) => x.id));
  const back = (prevItems || []).map((x) => (gone.includes(x.id) ? { ...x, updatedAt: stamp(now) } : x));
  return { ...cal, items: [...back, ...(cal.items || []).filter((x) => !had.has(x.id))], deleted: removeDeleted(cal.deleted, gone) };
}

/* ---------- Deleted events are remembered, so a restore or a sync does not bring them back ---------- */

export const TOMBSTONE_DAYS = 90;
/** Deletion marks [{ id, at }] kept 90 days, once per id (the latest), tidy. */
export function pruneDeleted(list, now = Date.now()) {
  const keep = new Map();
  for (const t of Array.isArray(list) ? list : []) {
    const at = Number(t?.at);
    if (!t || t.id == null || t.id === '' || !Number.isFinite(at) || at < stamp(now) - TOMBSTONE_DAYS * DAY) continue;
    const old = keep.get(t.id);
    if (!old || at > old.at) keep.set(t.id, { id: t.id, at });
  }
  return [...keep.values()].sort((a, b) => a.at - b.at);
}
/** The list with a mark for each deleted id. */
export const addDeleted = (list, ids, now = Date.now()) => pruneDeleted([...(Array.isArray(list) ? list : []), ...(ids || []).map((id) => ({ id, at: stamp(now) }))], now);
/** The list without the marks for these ids (an Undo). */
export const removeDeleted = (list, ids) => (Array.isArray(list) ? list : []).filter((t) => !(ids || []).includes(t?.id));

/**
 * Two copies of the Calendar section (this phone's `cur`, a restore or sync's `add`) as one. An event on both: the newer
 * `updatedAt` wins (this phone's on a tie). An event with a deletion mark newer than its last edit is gone, on either side;
 * one edited after the deletion stays. Marks from both are kept (pruned to 90 days); the other settings keep this phone's.
 */
export function mergeCalendar(cur, add, now = Date.now()) {
  if (!add || typeof add !== 'object') return cur;
  if (!cur || typeof cur !== 'object') return { ...add, deleted: pruneDeleted(add.deleted, now) };
  const deleted = pruneDeleted([...(cur.deleted || []), ...(add.deleted || [])], now);
  const mark = new Map(deleted.map((t) => [t.id, t.at]));
  const byId = new Map();
  for (const e of [...(Array.isArray(cur.items) ? cur.items : []), ...(Array.isArray(add.items) ? add.items : [])]) {
    if (!e || e.id == null) continue;
    const old = byId.get(e.id);
    if (!old || (Number(e.updatedAt) || 0) > (Number(old.updatedAt) || 0)) byId.set(e.id, e);
  }
  const items = [...byId.values()].filter((e) => !(mark.has(e.id) && mark.get(e.id) > (Number(e.updatedAt) || 0)));
  return { ...add, ...cur, items, deleted };
}

/* ---------- Reminders for your own events ---------- */

export const REMIND_HOURS = 48;
export const eventAlarmId = (eventId, at) => `event:${eventId}:${new Date(at).getTime()}~p1~s10`;
export const isEventAlarm = (id) => String(id || '').startsWith('event:');
const clockOf = (e) => { const m = /^(\d{2}):(\d{2})$/.exec(String(e.time || '')); return m ? { h: Number(m[1]), mi: Number(m[2]) } : null; };

/** The moment a reminder rings for the occurrence of `e` on `day`, or null for "Don't remind". */
export function remindTime(e, day) {
  const choice = REMIND_CHOICES.find((r) => r.key === (REMIND_KEYS.includes(e?.remind) ? e.remind : 'at'));
  const p = parse(day);
  if (!choice || choice.before == null || !p) return null;
  const c = clockOf(e);
  if (c) return new Date(p.y, p.m - 1, p.d, c.h, c.mi - choice.before, 0, 0);
  // All day: 8:00 am on the day, or 8:00 pm the day before for "1 day before"
  return choice.key === '1d' ? new Date(p.y, p.m - 1, p.d - 1, 20, 0, 0, 0) : new Date(p.y, p.m - 1, p.d, 8, 0, 0, 0);
}

/** "Today 10:00" / "Tomorrow 10:00" / "All day today" style words for the reminder, as keys to translate (`say`). */
export function remindBody(e, day, now, say = (s) => s, sayf = (s) => s) {
  const diff = daysBetween(keyOf(now.getFullYear(), now.getMonth() + 1, now.getDate()), day);
  const p = parse(day);
  const when = diff === 0 ? say('Today') : diff === 1 ? say('Tomorrow') : dayMonth(new Date(p.y, p.m - 1, p.d));
  const c = clockOf(e);
  return c ? `${when} ${e.time}` : sayf('{when}, all day', { when });
}

/**
 * Every reminder to book now: the occurrences of the events in the next 48 hours whose reminder time is still ahead
 * (a repeat is expanded with eventDays; skipped days are left out). [{ id, eventId, day, at, mode, title, body }].
 */
export function eventReminderPlan(events, now = new Date(), hours = REMIND_HOURS, say = (s) => s, sayf = (s, v) => String(s).replace(/\{(\w+)\}/g, (a, k) => (v?.[k] ?? a))) {
  const out = [];
  const from = now.getTime() + 1000;
  const to = now.getTime() + hours * 3600000;
  // The reminder for "1 day before" can be a day ahead of its event, so the days looked at run from today to 3 days on.
  const months = new Set();
  for (let i = -1; i <= Math.ceil(hours / 24) + 2; i++) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i); months.add(`${d.getFullYear()}-${d.getMonth() + 1}`); }
  const seen = new Set();
  for (const mk of months) {
    const [y, m] = mk.split('-').map(Number);
    for (const { day, event: e } of eventDays((events || []).filter((x) => x && (x.remind || 'at') !== 'none'), y, m)) {
      const at = remindTime(e, day);
      if (!at || at.getTime() < from || at.getTime() > to) continue;
      const id = eventAlarmId(e.id, at);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, eventId: e.id, day, at, mode: e.alarm === true ? 'alarm' : 'notification', title: e.title, body: remindBody(e, day, now, say, sayf) });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** A short string that changes only when something a reminder depends on does (so the app books again only then). */
export const eventRemindSignature = (events) => (events || []).filter((e) => e && e.title && (e.remind || 'at') !== 'none').map((e) => `${e.id}|${e.date}|${e.until || ''}|${e.time || ''}|${e.repeat || ''}|${e.remind || 'at'}|${e.alarm ? 1 : 0}|${e.title}|${(e.skip || []).length}`).sort().join(';');

/* ---------- Not colour only ---------- */

/** The shape each source's dot has on the month and in the filter chips, so colour is never the only cue. */
export const SOURCE_SHAPES = { Events: 'circle', Holidays: 'diamond', Occasions: 'plus', Documents: 'ring', Insurance: 'square', Vehicles: 'triangle', Medicines: 'diamond', Deliveries: 'plus' };
/** What an item is called in a day cell's spoken label (translated by the screen). */
export const KIND_WORDS = { event: 'Event', holiday: 'Holiday', occasion: 'Birthday', document: 'Document', insurance: 'Insurance', vehicle: 'Vehicle', refill: 'Medicine', delivery: 'Delivery' };
export const shapeOf = (tool) => SOURCE_SHAPES[tool] || 'circle';
/** The words for a day cell: "29 October. 3 items: Event, Bill, Holiday" (at most 4 named, then "and N more"). `kindLabel` maps an item to its translated kind. */
export function dayCellLabel(dateText, items, say = (s) => s, sayf = (s, v) => String(s).replace(/\{(\w+)\}/g, (a, k) => (v?.[k] ?? a)), kindLabel = (i) => i.kind) {
  const n = (items || []).length;
  if (!n) return dateText;
  const names = items.slice(0, 4).map(kindLabel);
  const more = n > 4 ? ` ${sayf('and {n} more', { n: n - 4 })}` : '';
  return `${dateText}. ${sayf(n === 1 ? '{n} item' : '{n} items', { n })}: ${names.join(', ')}${more}`;
}
