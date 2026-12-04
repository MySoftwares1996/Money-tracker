/**
 * Medicines: what each person in the house takes, when, and whether it was taken. Pure, so it is tested;
 * screens/Medicines.js draws it and medicineNotify.js books the reminders.
 *
 * data.medicines = {
 *   items: [{ id, name, person, dose, times: ['08:00', '21:00'], food: 'before' | 'after' | 'any',
 *             startDate: 'YYYY-MM-DD', endDate: 'YYYY-MM-DD' | null, stock: number | null, perDose: number,
 *             refillAt: number, active: bool, note, createdAt: iso, pauses: [{ from: iso, to: iso | null }] }],
 *   log:   { 'YYYY-MM-DD': { [itemId]: { 'HH:MM': { status: 'taken' | 'skipped', at: iso, used?: number } } } },
 * }
 * `used` is how much stock a "taken" mark removed, so undoing it puts back exactly that much.
 * `pauses` are the stretches it was switched off (to: null while it still is), so those doses are not counted as missed.
 */
export const FOODS = [{ key: 'before', label: 'Before food' }, { key: 'after', label: 'After food' }, { key: 'any', label: 'Any time' }];
const LOG_KEEP_DAYS = 120;
export const DEFAULT_REFILL_AT = 5;
const FOLLOW_UP_MIN = 30;     // a dose not marked this long after its time gets one more reminder
const MISSED_AFTER_MIN = 60;   // ...and counts as missed this long after its time
export const REFILL_DAYS = 3;         // a refill warning comes when stock covers this many days or fewer

const EMPTY = { items: [], log: {} };
const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
export const shiftDay = (key, days) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + days)); };
const isDayKey = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && dayKey(new Date(...s.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0)))) === s;
/** The moment a dose is due: day 'YYYY-MM-DD' at 'HH:MM', local time. */
export const doseDate = (key, time) => { const [y, m, d] = key.split('-').map(Number); const [h, mi] = time.split(':').map(Number); return new Date(y, m - 1, d, h, mi, 0, 0); };

export const newId = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** data.medicines with its defaults filled in; never undefined. */
export const normalize = (state) => ({ ...EMPTY, ...(state || {}), items: state?.items || [], log: state?.log || {} });

/** '8:00, 21:00 ,8:00' -> ['08:00', '21:00'], or null if any part is not a real time. Arrays are accepted too. */
export function parseTimes(input) {
  const parts = (Array.isArray(input) ? input : String(input || '').split(/[,;\s]+/)).map((s) => String(s).trim()).filter(Boolean);
  const out = new Set();
  for (const p of parts) {
    const m = /^(\d{1,2})[:.](\d{2})$/.exec(p);
    if (!m) return null;
    const h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    out.add(`${pad(h)}:${pad(mi)}`);
  }
  return [...out].sort();
}

const numOrNull = (v) => (v === '' || v == null ? null : Number(v));

/**
 * A cleaned medicine, or an error. Passing an existing `id` keeps it (editing); `active` defaults to true.
 * Stock is optional (null = not tracked).
 */
export function makeMedicine(input = {}, now = new Date()) {
  const name = String(input.name || '').trim();
  if (!name) return { error: 'Give the medicine a name.' };
  if (name.length > 60) return { error: 'Keep the name under 60 letters.' };
  const times = parseTimes(input.times);
  if (!times) return { error: 'Times must be like 08:00, 21:00.' };
  if (!times.length) return { error: 'Add at least one time to take it.' };
  const startDate = String(input.startDate || '').trim() || dayKey(now);
  if (!isDayKey(startDate)) return { error: 'The start date must be like 2026-10-08.' };
  const endDate = String(input.endDate || '').trim() || null;
  if (endDate && !isDayKey(endDate)) return { error: 'The end date must be like 2026-10-31.' };
  if (endDate && endDate < startDate) return { error: 'The end date is before the start date.' };
  const stock = numOrNull(input.stock);
  if (stock != null && (!Number.isFinite(stock) || stock < 0)) return { error: 'Stock must be a number of tablets (or empty).' };
  const perDose = numOrNull(input.perDose) ?? 1;
  if (!Number.isFinite(perDose) || perDose <= 0) return { error: 'Per dose must be more than 0.' };
  const refillAt = numOrNull(input.refillAt) ?? DEFAULT_REFILL_AT;
  if (!Number.isFinite(refillAt) || refillAt < 0) return { error: 'The refill alert level must be a number.' };
  return {
    medicine: {
      id: input.id || newId(),
      name,
      person: String(input.person || '').trim(),
      dose: String(input.dose || '').trim(),
      times,
      food: ['before', 'after'].includes(input.food) ? input.food : 'any',
      startDate,
      endDate,
      stock,
      perDose,
      refillAt,
      active: input.active !== false,
      note: String(input.note || '').trim(),
      alert: input.alert === 'alarm' ? 'alarm' : 'notification',   // 'alarm' rings full screen until answered; 'notification' is a normal alert
      // Doses earlier on the day it was added are not counted as missed. An edited medicine saved before this was noted
      // keeps none, or its whole start day would drop out.
      ...(input.createdAt || !input.id ? { createdAt: input.createdAt || new Date(now).toISOString() } : {}),
      ...(Array.isArray(input.pauses) && input.pauses.length ? { pauses: input.pauses } : {}),
      ...(Number(input.lastRefill) > 0 ? { lastRefill: Number(input.lastRefill) } : {}),
    },
  };
}

/* ---------- choosing times and dates (no typing) ---------- */

export const ALERTS = [{ key: 'alarm', label: '⏰ Alarm (rings until you answer)' }, { key: 'notification', label: '🔔 Notification' }];
const DEFAULT_TIMES = ['08:00', '13:00', '20:00', '21:00', '07:00', '12:00', '18:00', '22:00'];

/** The times of a draft as a sorted list ("08:00, 21:00" or an array); [] when it holds none. */
export const timesList = (input) => parseTimes(input) || [];

/** A time to offer for "Add a time": the first usual time not already taken, else an hour after the last one. */
export function nextFreeTime(times) {
  const have = new Set(timesList(times));
  const free = DEFAULT_TIMES.find((t) => !have.has(t));
  if (free) return free;
  const last = [...have].sort().pop() || '08:00';
  const [h, m] = last.split(':').map(Number);
  return `${pad((h + 1) % 24)}:${pad(m)}`;
}

/** The times with the one at `index` (in sorted order) changed to `hm` - no repeats, sorted. */
export function replaceTime(times, index, hm) {
  const list = timesList(times);
  const parsed = parseTimes([hm]);
  if (!parsed || !parsed.length) return list;
  list[index] = parsed[0];
  return [...new Set(list)].sort();
}

/** The times without the one at `index`. */
export const withoutTime = (times, index) => timesList(times).filter((_, i) => i !== index);

/** "8:00 AM" from "08:00". */
export function timeWords(hm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || ''));
  if (!m) return String(hm || '');
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

/** A 'YYYY-MM-DD' day as a Date at noon (so the date picker never lands on the day before), or null. */
export function dayToDate(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0) : null;
}

/**
 * A medicine's alarm for one dose: the id the phone books it under. `alarm:med-<id>@<day>-<hhmm>:dose~p2~s10` reuses the alarm
 * clock's Snooze (10 minutes) and Done buttons. The dose is in the part the phone copies into a snooze's id
 * (`alarm:med-<id>@<day>-<hhmm>:snooze-<ms>~p2~s10`), so Done on a snooze marks that same dose.
 */
export const doseAlarmId = (item, day, time) => `alarm:med-${item.id}@${day}-${String(time).replace(':', '')}:dose~p2~s10`;
export const MED_ALARM_PREFIX = 'alarm:med-';
export const isMedAlarm = (bookedId) => String(bookedId || '').startsWith(MED_ALARM_PREFIX);
/** The start every alarm (and snooze) of one dose shares, for stopping it from ringing. */
export const doseAlarmPrefix = (id, day, time) => `alarm:med-${id}@${day}-${String(time).replace(':', '')}:`;

/** The medicine a booked alarm id belongs to. */
export function medIdOfAlarm(bookedId) {
  const m = /^alarm:med-([^:@]+)[@:]/.exec(String(bookedId || ''));
  return m ? m[1] : null;
}

/**
 * The dose an answered alarm was for, or null. An alarm (or its snooze) names its day and time. A snooze booked by an
 * older version only names the medicine, so it is the most recent dose of that medicine due by now (today or, after
 * midnight, yesterday) that is not marked yet.
 */
export function doseOfAlarm(state, bookedId, now = new Date()) {
  const id = medIdOfAlarm(bookedId);
  if (!id) return null;
  const m = /^alarm:med-[^:@]+@(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2}):/.exec(String(bookedId)) || /:(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(?:~|$)/.exec(String(bookedId));
  if (m) return { id, day: m[1], time: `${m[2]}:${m[3]}` };
  const today = dayKey(now);
  for (const key of [today, shiftDay(today, -1)]) {
    const due = dosesOn(state, key).filter((d) => d.item.id === id && !d.status && doseDate(key, d.time) <= now).sort((a, b) => b.time.localeCompare(a.time));
    if (due.length) return { id, day: key, time: due[0].time };
  }
  return null;
}

/**
 * Whether a medicine is taken on that day: within its start/end dates, and switched on - or switched off with the time
 * noted (`pauses`), when the days before it count and dosesOn leaves out the doses since.
 */
export const takenOn = (item, key) => !!item && (item.active !== false || (item.pauses || []).some((p) => !p.to)) && (!item.startDate || item.startDate <= key) && (!item.endDate || key <= item.endDate);

/** Whether a dose fell while the medicine was switched off. */
const pausedAt = (item, key, time) => { const at = doseDate(key, time).getTime(); return (item.pauses || []).some((p) => new Date(p.from).getTime() <= at && (!p.to || at < new Date(p.to).getTime())); };

/** Whether a dose was really due: not while the medicine was switched off, and not before it was added on the day it was added. */
function wasDue(item, key, time) {
  const added = item.createdAt ? new Date(item.createdAt) : null;
  if (added && key === item.startDate && key === dayKey(added) && doseDate(key, time) < added) return false;
  return !pausedAt(item, key, time);
}

/** The medicine switched on or off, with the time noted so the doses while it was off are not counted as missed. */
export function setActive(item, on, now = new Date()) {
  if ((item.active !== false) === !!on) return item;
  const at = new Date(now).toISOString();
  const pauses = [...(item.pauses || [])];
  const open = pauses.findIndex((p) => !p.to);
  if (!on) pauses.push({ from: at, to: null });
  else if (open >= 0) pauses[open] = { ...pauses[open], to: at };
  return { ...item, active: !!on, ...(pauses.length ? { pauses } : {}) };
}

/** Every dose due on a day, by time then name: [{ item, time, status: 'taken' | 'skipped' | null, at }]. */
export function dosesOn(state, key) {
  const s = normalize(state);
  const out = [];
  for (const item of s.items) {
    if (!takenOn(item, key)) continue;
    for (const time of item.times || []) {
      const m = s.log[key]?.[item.id]?.[time];
      if (!m && !wasDue(item, key, time)) continue;     // switched off then, or before it was added: not due
      out.push({ item, time, status: m?.status || null, at: m?.at || null });
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time) || a.item.name.localeCompare(b.item.name));
}

/**
 * The state with one dose marked. Marking the same status again (or passing null) clears it. "Taken" takes
 * `perDose` off the stock (never below 0); clearing or changing a "taken" mark puts back what it took.
 */
export function markDose(state, key, id, time, status, now = new Date()) {
  const s = normalize(state);
  const item = s.items.find((x) => x.id === id);
  if (!item) return s;
  const prev = s.log[key]?.[id]?.[time] || null;
  const clear = !status || prev?.status === status;
  let stock = item.stock;
  if (prev?.status === 'taken' && stock != null) stock += prev.used || 0;
  let entry = null;
  if (!clear) {
    entry = { status, at: new Date(now).toISOString() };
    if (status === 'taken' && stock != null) { const used = Math.min(stock, item.perDose || 1); stock -= used; entry.used = used; }
  }
  const forItem = { ...(s.log[key]?.[id] || {}) };
  if (entry) forItem[time] = entry; else delete forItem[time];
  const forDay = { ...(s.log[key] || {}) };
  if (Object.keys(forItem).length) forDay[id] = forItem; else delete forDay[id];
  const log = { ...s.log };
  if (Object.keys(forDay).length) log[key] = forDay; else delete log[key];
  const items = stock === item.stock ? s.items : s.items.map((x) => (x.id === id ? { ...x, stock } : x));
  return { ...s, items, log };
}

/** A dose nobody marked, more than an hour after its time (one due before the medicine was added does not count). */
export const isMissed = (dose, key, now = new Date()) => !dose.status && (!dose.item || wasDue(dose.item, key, dose.time)) && now.getTime() - doseDate(key, dose.time).getTime() >= MISSED_AFTER_MIN * 60000;

/** How many doses of one medicine went unmarked over the last `days` days (today included): the "missed" in its history. */
export function missedCount(state, id, days = 7, now = new Date()) {
  const today = dayKey(now);
  let n = 0;
  for (let i = 0; i < days; i++) {
    const key = shiftDay(today, -i);
    n += dosesOn(state, key).filter((d) => d.item.id === id && isMissed(d, key, now)).length;
  }
  return n;
}

/** One more reminder for doses still unmarked FOLLOW_UP_MIN minutes after their time: [{ at, item, time, day }] still to come from `now`. */
export function followUps(state, now = new Date(), horizonDays = 2, delayMin = FOLLOW_UP_MIN) {
  const today = dayKey(now);
  const out = [];
  for (let i = -1; i < horizonDays; i++) {
    const key = shiftDay(today, i);
    for (const d of dosesOn(state, key)) {
      if (d.status || !wasDue(d.item, key, d.time)) continue;
      const at = new Date(doseDate(key, d.time).getTime() + delayMin * 60000);
      if (at > now) out.push({ at, item: d.item, time: d.time, day: key });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The follow-up's wording. */
export const followUpMessage = (item, time) => ({ title: `💊 Did you take ${item.name}?`, body: `It was due at ${time}. Open the app and mark it Taken or Skip so it is not counted as missed.` });

/** Today's counts for the header / home line: { total, taken, skipped, pending, doses }. */
export function todayStatus(state, key = dayKey(), now = new Date()) {
  const doses = dosesOn(state, key).map((d) => ({ ...d, missed: isMissed(d, key, now) }));
  const taken = doses.filter((d) => d.status === 'taken').length;
  const skipped = doses.filter((d) => d.status === 'skipped').length;
  return { total: doses.length, taken, skipped, pending: doses.length - taken - skipped, missed: doses.filter((d) => d.missed).length, doses };
}

/**
 * Percent of doses taken over the last `days` days (today included), counting only doses already due by
 * `now` and only days the medicine was being taken. null when nothing was due.
 */
export function adherence(state, id, days = 7, now = new Date()) {
  const s = normalize(state);
  const item = s.items.find((x) => x.id === id);
  if (!item) return null;
  const today = dayKey(now);
  let due = 0, taken = 0;
  for (let i = 0; i < days; i++) {
    const key = shiftDay(today, -i);
    if (!takenOn(item, key)) continue;
    for (const time of item.times || []) {
      if (doseDate(key, time) > now) continue;
      if (!s.log[key]?.[id]?.[time] && !wasDue(item, key, time)) continue;
      due++;
      if (s.log[key]?.[id]?.[time]?.status === 'taken') taken++;
    }
  }
  return due ? Math.round((taken / due) * 100) : null;
}

/** Whole days of stock left at the current schedule, or null if stock is not tracked. */
export function daysLeft(item) {
  if (!item || item.stock == null) return null;
  const perDay = (item.times?.length || 0) * (item.perDose || 1);
  return perDay ? Math.floor(item.stock / perDay) : null;
}

/** Medicines still being taken whose stock is at or under their refill level, lowest days-left first. */
export function lowStock(state, key = dayKey()) {
  return normalize(state).items
    .filter((x) => x.active !== false && x.stock != null && (x.stock <= (x.refillAt ?? DEFAULT_REFILL_AT) || (daysLeft(x) != null && daysLeft(x) <= REFILL_DAYS)) && (!x.endDate || x.endDate >= key))
    .sort((a, b) => (daysLeft(a) ?? 0) - (daysLeft(b) ?? 0));
}

/** The words of a medicine name that identify it, without strengths or forms: "Dolo 650 mg tablet" -> "dolo". */
const baseName = (s) => String(s || '').toLowerCase().replace(/\b\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|%)?\b/g, ' ').replace(/\b(tablets?|tabs?|caps?|capsules?|syrup|drops?|injection|cream|gel|ointment|sr|er|xr|forte|plus)\b/g, ' ').replace(/[^a-z\u0900-\u0fff ]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Medicines already on the list that look like the one being added (the same name once strengths and forms are ignored), for the same
 * person and still being taken: [{ id, name }]. A heads-up against taking the same medicine twice, not a medical interaction check.
 */
export function similarMedicines(state, { id = '', name = '', person = '' } = {}, key = dayKey()) {
  const base = baseName(name);
  if (!base) return [];
  const who = String(person || '').trim().toLowerCase();
  return normalize(state).items.filter((x) => x.id !== id && x.active !== false && takenOn(x, key) && String(x.person || '').trim().toLowerCase() === who && baseName(x.name) === base).map((x) => ({ id: x.id, name: x.name }));
}

/** The doses still to come from `now` over `horizonDays` days (today first), skipping ones already marked. */
export function upcomingReminders(state, now = new Date(), horizonDays = 2) {
  const s = normalize(state);
  const today = dayKey(now);
  const out = [];
  for (let i = 0; i < horizonDays; i++) {
    const key = shiftDay(today, i);
    for (const d of dosesOn(s, key)) {
      if (d.status) continue;
      const at = doseDate(key, d.time);
      if (at > now) out.push({ at, item: d.item, time: d.time, day: key });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The state with log days older than `keepDays` and marks for deleted medicines removed. */
export function pruneLog(state, keepDays = LOG_KEEP_DAYS, now = new Date()) {
  const s = normalize(state);
  const cutoff = shiftDay(dayKey(now), -keepDays);
  const ids = new Set(s.items.map((x) => x.id));
  const log = {};
  for (const [key, day] of Object.entries(s.log)) {
    if (key < cutoff) continue;
    const kept = Object.fromEntries(Object.entries(day || {}).filter(([id]) => ids.has(id)));
    if (Object.keys(kept).length) log[key] = kept;
  }
  return { ...s, log };
}

/** Medicines grouped by person, people A-Z with "unnamed" last: [{ person, items }]. */
export function byPerson(state) {
  const groups = new Map();
  for (const item of normalize(state).items) {
    const p = item.person || '';
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p).push(item);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (!a ? 1 : !b ? -1 : a.localeCompare(b)))
    .map(([person, items]) => ({ person, items: items.sort((a, b) => a.name.localeCompare(b.name)) }));
}

export const foodHint = (food) => (food === 'before' ? 'before food' : food === 'after' ? 'after food' : '');

/** A dose reminder's wording. */
export function reminderMessage(item, time) {
  const bits = [item.dose || `${item.perDose || 1} dose`];
  if (item.person) bits.push(`for ${item.person}`);
  const hint = foodHint(item.food);
  if (hint) bits.push(hint);
  return { title: `💊 Time for ${item.name}`, body: `${time} · ${bits.join(' · ')}${item.note ? ` - ${item.note}` : ''}` };
}

/** The daily low-stock notice, or null when nothing is low. */
export function lowStockMessage(state, key = dayKey()) {
  const low = lowStock(state, key);
  if (!low.length) return null;
  const line = (x) => { const d = daysLeft(x); return `${x.name}${x.person ? ` (${x.person})` : ''}: ${x.stock} left${d != null ? `, ~${d} day${d === 1 ? '' : 's'}` : ''}`; };
  return { title: `💊 ${low.length === 1 ? `${low[0].name} is` : `${low.length} medicines are`} running low`, body: `Time to refill. ${low.map(line).join('; ')}` };
}

export const DEFAULT_REFILL_TIME = '10:00';
const fillIn = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

/** The time of day the once-a-day refill notice rings (HH:MM); the person can change it, 10:00 otherwise. */
export const refillTimeOf = (state) => (/^\d{1,2}:\d{2}$/.test(String(state?.refillTime || '')) ? String(state.refillTime) : DEFAULT_REFILL_TIME);

/**
 * "Running low: 6 tablets left, about 3 days" for the card. `say` translates a sentence, `fill` fills its {n} {unit} {d}
 * (the screen passes tr and trf). null when stock is not tracked.
 */
export function lowStockLine(item, say = (s) => s, fill = fillIn) {
  const d = daysLeft(item);
  if (!item || item.stock == null) return null;
  if (item.stock <= 0) return say('Out of stock - time to refill');
  const unit = say(item.stock === 1 ? 'tablet' : 'tablets');
  const base = { n: item.stock, unit, d };
  if (d == null) return fill(say('Running low: {n} {unit} left'), base);
  if (d <= 0) return fill(say('Running low: {n} {unit} left, less than a day'), base);
  return fill(say(d === 1 ? 'Running low: {n} {unit} left, about 1 day' : 'Running low: {n} {unit} left, about {d} days'), base);
}

/** A way to look ahead: the same medicines with `days` days of doses taken off the stock (never below 0). */
export function projectStock(state, days = 0) {
  const s = normalize(state);
  if (!days) return s;
  return { ...s, items: s.items.map((x) => (x.stock == null ? x : { ...x, stock: Math.max(0, Math.round((x.stock - days * (x.times?.length || 0) * (x.perDose || 1)) * 100) / 100) })) };
}

/** What to put in the refill box: the last amount added, else about a month's doses (at least 1). */
export function suggestedRefill(item) {
  if (Number(item?.lastRefill) > 0) return Number(item.lastRefill);
  const perDay = (item?.times?.length || 0) * (item?.perDose || 1);
  return Math.max(1, Math.round(perDay * 30));
}

/** "Refilled": adds `qty` to a medicine's stock (a medicine without stock starts at `qty`) and remembers the amount. {error} for a bad amount. */
export function refillStock(state, id, qty) {
  const s = normalize(state);
  const n = Number(qty);
  if (!Number.isFinite(n) || n <= 0) return { error: 'Enter how many were added (more than 0).' };
  if (!s.items.some((x) => x.id === id)) return { error: 'That medicine is not on the list.' };
  return { state: { ...s, items: s.items.map((x) => (x.id === id ? { ...x, stock: Math.round(((x.stock ?? 0) + n) * 100) / 100, lastRefill: n } : x)) } };
}

/**
 * A refill that was bought: { id, medId, at (YYYY-MM-DD), qty, amount, account } in state.purchases (the last 200). With a price and a
 * Daily Expenses account it is a Health spend there (src/links.js); removing it here removes that spend.
 */
export function addPurchase(state, medId, { qty, amount, account, at = new Date(), id = `mp${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}` } = {}) {
  const s = normalize(state);
  const a = Math.round((Number(String(amount ?? '').replace(/[, ₹]/g, '')) || 0) * 100) / 100;
  if (!(a > 0)) return s;
  const d = new Date(at);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const row = { id, medId, at: day, qty: Number(qty) > 0 ? Number(qty) : null, amount: a, ...(account ? { account } : {}) };
  return { ...s, purchases: [...(s.purchases || []), row].slice(-200) };
}
export const removePurchase = (state, id) => { const s = normalize(state); return { ...s, purchases: (s.purchases || []).filter((p) => p.id !== id) }; };

/** "Dolo runs out in 3 days (Sat 10 Oct)" for the low-stock card; "has run out" at zero. null when stock is not tracked. */
export function runsOutText(item, now = new Date()) {
  const d = daysLeft(item);
  if (d == null) return null;
  if (d <= 0) return `${item.name} has run out`;
  const on = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
  return `${item.name} runs out in ${d} day${d === 1 ? '' : 's'} (${on.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })})`;
}

/**
 * The medicine list to share (with a doctor, a pharmacist or family): every medicine still being taken, grouped by
 * person, with its dose, times, food rule, stock and note. [{ person, items: [{ name, dose, times, food, stock, note, until }] }].
 * `say` translates the fixed words (the names and notes typed in stay as they are).
 */
export function medicineList(state, { say = (s) => s, includePaused = false } = {}) {
  return byPerson(state)
    .map((g) => ({
      person: g.person,
      items: g.items.filter((x) => includePaused || x.active !== false).map((x) => {
        const food = FOODS.find((f) => f.key === x.food);
        return {
          name: x.name,
          dose: x.dose || `${x.perDose ?? 1} ${say('dose')}`,
          times: (x.times || []).map(timeWords).join(', '),
          food: say(food ? food.label : 'Any time'),
          stock: x.stock == null ? '' : `${x.stock} ${say('left')}`,
          note: x.note || '',
          until: x.endDate || '',
        };
      }),
    }))
    .filter((g) => g.items.length);
}

const dmyOf = (key) => { const [y, m, d] = String(key || '').split('-'); return d && m && y ? `${d}-${m}-${y}` : String(key || ''); };

/** The list as plain text, for WhatsApp or SMS. */
export function medicineListText(state, { say = (s) => s, now = new Date() } = {}) {
  const groups = medicineList(state, { say });
  if (!groups.length) return say('No medicines on the list.');
  const out = [`💊 ${say('Medicine list')} (${dmyOf(dayKey(now))})`];
  for (const g of groups) {
    out.push('', `👤 ${g.person || say('No name given')}`);
    for (const x of g.items) {
      out.push(`• ${x.name} - ${x.dose}`);
      out.push(`  ${[x.times, x.food, x.stock, x.until ? `${say('until')} ${dmyOf(x.until)}` : ''].filter(Boolean).join(' · ')}`);
      if (x.note) out.push(`  ${x.note}`);
    }
  }
  return out.join('\n');
}

/** The same list as a simplePdf.js spec: one section per person with a table of its medicines. */
export function medicineListSpec(state, { say = (s) => s, now = new Date() } = {}) {
  const groups = medicineList(state, { say });
  const count = groups.reduce((n, g) => n + g.items.length, 0);
  const notes = groups.flatMap((g) => g.items.filter((x) => x.note).map((x) => `${x.name}${g.person ? ` (${g.person})` : ''}: ${x.note}`));
  return {
    title: say('Medicine list'),
    subtitle: `${dmyOf(dayKey(now))} · ${count} ${say(count === 1 ? 'medicine' : 'medicines')}`,
    sections: [
      ...groups.map((g) => ({
        heading: g.person || say('No name given'),
        table: {
          head: [say('Medicine'), say('Dose'), say('Times'), say('Food'), say('Stock')],
          rows: g.items.map((x) => [x.until ? `${x.name} (${say('until')} ${dmyOf(x.until)})` : x.name, x.dose, x.times, x.food, x.stock || '-']),
          widths: [0.3, 0.17, 0.25, 0.16, 0.12],
          align: ['l', 'l', 'l', 'l', 'l'],
        },
      })),
      ...(notes.length ? [{ heading: say('Notes'), lines: notes }] : []),
    ],
    footer: say('Made with Monthly Expenses. Do not change a medicine or its dose without asking your doctor.'),
  };
}
