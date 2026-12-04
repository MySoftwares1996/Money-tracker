/**
 * Habit tracker: habits to quit ("no smoking") or to build ("walk"), a daily check-in for each, streaks, and
 * places that warn you when you arrive ("you are at the tea shop - don't smoke"). Pure, so it is tested;
 * screens/Habits.js draws it and habitGeofence.js raises the place alerts.
 *
 * data.habits = {
 *   items:  [{ id, name, icon, kind: 'quit' | 'build', createdAt }],
 *   places: [{ id, habitId, label, lat, lng, radius, message, enabled }],
 *   log:    { 'YYYY-MM-DD': { [habitId]: 'ok' | 'slip' } },
 * }
 */
export const KINDS = [{ key: 'quit', label: 'Quit a habit' }, { key: 'build', label: 'Build a habit' }];
export const ICONS = ['🚭', '🍬', '☕', '🍺', '📵', '🍟', '🏃', '💧', '📖', '🧘', '😴', '🥗'];
export const RADII = [100, 200, 300];
export const MIN_RADIUS = 100;            // below this, phone location cannot tell inside from outside
export const MAX_PLACES = 40;             // Android watches at most 100 places for an app
export const COOLDOWN_MIN = 30;           // the same place does not warn again within this
export const LOG_DAYS = 400;

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const shift = (key, days) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + days)); };

export const newId = (prefix = 'h') => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A cleaned new habit, or an error. */
export function makeHabit({ name, icon, kind }, now = Date.now()) {
  const n = String(name || '').trim();
  if (!n) return { error: 'Give the habit a name.' };
  if (n.length > 40) return { error: 'Keep the name under 40 letters.' };
  return { habit: { id: newId('h'), name: n, icon: icon || (kind === 'build' ? '🏃' : '🚭'), kind: kind === 'build' ? 'build' : 'quit', createdAt: new Date(now).toISOString() } };
}

/** A cleaned new place, or an error. `radius` is raised to the smallest the phone can really tell apart. */
export function makePlace({ habitId, label, lat, lng, radius, message }) {
  const l = String(label || '').trim();
  if (!habitId) return { error: 'Pick a habit first.' };
  if (!l) return { error: 'Name the place, for example "Tea shop".' };
  const la = Number(lat), lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180 || (la === 0 && lo === 0)) return { error: 'Set the place\'s location first.' };
  return { place: { id: newId('p'), habitId, label: l, lat: la, lng: lo, radius: Math.max(MIN_RADIUS, Number(radius) || MIN_RADIUS), message: String(message || '').trim(), enabled: true } };
}

/* ---------- the daily check-in ---------- */

export const statusOn = (log = {}, habitId, key) => log[key]?.[habitId] || null;

/** The log with one day's mark for one habit set; marking the same status again clears it. */
export function mark(log = {}, habitId, key, status) {
  const day = { ...(log[key] || {}) };
  if (day[habitId] === status || !status) delete day[habitId]; else day[habitId] = status;
  const next = { ...log };
  if (Object.keys(day).length) next[key] = day; else delete next[key];
  return next;
}

/**
 * Days in a row marked "ok", ending today - or yesterday while today is not marked yet (a day still to be lived
 * does not break it). A "slip" or a missed day ends it.
 */
export function streak(habitId, log = {}, today = dayKey()) {
  let k = today;
  if (!statusOn(log, habitId, k)) k = shift(k, -1);
  let n = 0;
  while (statusOn(log, habitId, k) === 'ok' && n < LOG_DAYS) { n++; k = shift(k, -1); }
  return n;
}

/** The longest run of "ok" days anywhere in the log. */
export function bestStreak(habitId, log = {}) {
  const days = Object.keys(log).filter((k) => log[k]?.[habitId] === 'ok').sort();
  let best = 0, run = 0, prev = null;
  for (const k of days) { run = prev && shift(prev, 1) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; }
  return best;
}

/** The last `n` days, oldest first: { key, status } with status 'ok' | 'slip' | null. */
export function lastDays(habitId, log = {}, today = dayKey(), n = 7) {
  return Array.from({ length: n }, (_, i) => { const key = shift(today, i - (n - 1)); return { key, status: statusOn(log, habitId, key) }; });
}

/** Marks older than LOG_DAYS dropped, and marks for habits that no longer exist. */
export function pruneLog(log = {}, habits = [], today = dayKey()) {
  const alive = new Set(habits.map((h) => h.id));
  const oldest = shift(today, -LOG_DAYS);
  const next = {};
  for (const [k, day] of Object.entries(log)) {
    if (k < oldest) continue;
    const kept = Object.fromEntries(Object.entries(day || {}).filter(([id]) => alive.has(id)));
    if (Object.keys(kept).length) next[k] = kept;
  }
  return next;
}

/** "2 of 3 done today" for the home screen. */
export function todaySummary(habits = {}, today = dayKey()) {
  const items = habits.items || [];
  if (!items.length) return null;
  const done = items.filter((h) => statusOn(habits.log, h.id, today) === 'ok').length;
  const slipped = items.filter((h) => statusOn(habits.log, h.id, today) === 'slip').length;
  return { total: items.length, done, slipped };
}

/* ---------- places ---------- */

/** What the phone is asked to watch: enabled places of habits that still exist, at most MAX_PLACES. */
export function regionsFor(habits = {}) {
  const alive = new Set((habits.items || []).map((h) => h.id));
  return (habits.places || [])
    .filter((p) => p.enabled !== false && alive.has(p.habitId) && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
    .slice(0, MAX_PLACES)
    .map((p) => ({ identifier: p.id, latitude: Number(p.lat), longitude: Number(p.lng), radius: Math.max(MIN_RADIUS, Number(p.radius) || MIN_RADIUS), notifyOnEnter: true, notifyOnExit: false }));
}

/** The warning to show on arriving at a place: { title, body }, or null if the place or its habit is gone. */
export function placeAlert(habits = {}, placeId) {
  const place = (habits.places || []).find((p) => p.id === placeId);
  const habit = place && (habits.items || []).find((h) => h.id === place.habitId);
  if (!place || !habit || place.enabled === false) return null;
  const quit = habit.kind !== 'build';
  const body = place.message || (quit
    ? `You are at ${place.label}. Remember your goal: no ${habit.name.toLowerCase()}. You can do this.`
    : `You are at ${place.label}. A good time for: ${habit.name.toLowerCase()}.`);
  return { title: `${habit.icon || '🎯'} ${place.label}`, body };
}

/** Whether a place may warn again: not within COOLDOWN_MIN of the last time. */
export const cooledDown = (lastAt, now = Date.now(), minutes = COOLDOWN_MIN) => !lastAt || now - Number(lastAt) >= minutes * 60000;

/** How many alerts (from the stored list [{ placeId, at }]) a place raised in the last `days` days. */
export function alertsFor(alerts = [], placeId, now = Date.now(), days = 7) {
  return alerts.filter((a) => a.placeId === placeId && now - new Date(a.at).getTime() <= days * 86400000).length;
}
