/**
 * Screen time, the way the phone makers' own tools measure it: the time apps are on screen, in total, per app, per
 * category and per hour, plus how often the phone was picked up and unlocked, against a daily goal. Pure logic (tested);
 * the numbers come from Android's usage access through modules/native-tools (src/screenTime.js reads them) and a day's
 * summary is kept here, because Android itself forgets after about a week.
 *
 * Stored at db.screenTime: { goalMin, days: { 'YYYY-MM-DD': { screenMs, appMs, unlocks, pickups, hours: [24 ms], apps: [{ pkg, label, ms, cat }], readAt: ms } },
 *   limits: [{ pkg, label, min }] }.
 */
export const GOAL_CHOICES = [120, 180, 240, 300, 360, 480];   // minutes: 2 h .. 8 h
const DEFAULT_GOAL_MIN = 240;
export const KEEP_DAYS = 90;
export const KEEP_APPS = 25;                                   // apps kept per day
const BACKFILL_DAYS = 7;                                // Android keeps about this much

const CATEGORIES = [
  { n: 0, key: 'game', label: 'Games', icon: '🎮' }, { n: 1, key: 'audio', label: 'Music & audio', icon: '🎧' },
  { n: 2, key: 'video', label: 'Video', icon: '🎬' }, { n: 3, key: 'image', label: 'Photos', icon: '🖼️' },
  { n: 4, key: 'social', label: 'Social', icon: '💬' }, { n: 5, key: 'news', label: 'News & reading', icon: '📰' },
  { n: 6, key: 'maps', label: 'Maps & travel', icon: '🗺️' }, { n: 7, key: 'productivity', label: 'Work & tools', icon: '🧰' },
  { n: 8, key: 'accessibility', label: 'Accessibility', icon: '♿' },
];
const OTHER = { n: -1, key: 'other', label: 'Other', icon: '📱' };
export const categoryOf = (n) => CATEGORIES.find((c) => c.n === Number(n)) || OTHER;

const pad = (n) => String(n).padStart(2, '0');
export const dayKeyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseKey = (k) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
export const addDays = (k, n) => { const d = parseKey(k); if (!d) return k; d.setDate(d.getDate() + n); return dayKeyOf(d); };

/** The start and end (ms) of a local day; the end of today is "now". */
export function dayWindow(key, now = new Date()) {
  const d = parseKey(key);
  const from = d.getTime();
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  return { from, to: key === dayKeyOf(now) ? Math.min(next, now.getTime()) : next };
}

/** "2 h 15 min", "45 min", "less than a minute". */
export function duration(ms) {
  const min = Math.round((Number(ms) || 0) / 60000);
  if (min <= 0) return (Number(ms) || 0) > 0 ? 'less than a minute' : '0 min';
  const h = Math.floor(min / 60); const m = min % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}
/** "2h 15m" for tight spaces. */
export function shortDuration(ms) {
  const min = Math.round((Number(ms) || 0) / 60000);
  const h = Math.floor(min / 60); const m = min % 60;
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}

const nice = (pkg) => String(pkg || '').split('.').filter(Boolean).slice(-1)[0] || 'App';

/** What the phone reported for a day, cleaned: apps sorted by time, tiny ones folded into "Other apps", the best KEEP_APPS kept. */
export function summariseDay(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const apps = (Array.isArray(r.apps) ? r.apps : [])
    .map((a) => ({ pkg: String(a.pkg || ''), label: String(a.label || nice(a.pkg)), ms: Math.max(0, Math.round(Number(a.ms) || 0)), cat: Number.isFinite(Number(a.cat)) ? Number(a.cat) : -1 }))
    .filter((a) => a.pkg && a.ms >= 1000)
    .sort((a, b) => b.ms - a.ms);
  const kept = apps.slice(0, KEEP_APPS);
  const rest = apps.slice(KEEP_APPS).reduce((s, a) => s + a.ms, 0);
  if (rest > 0) kept.push({ pkg: '*other', label: 'Other apps', ms: rest, cat: -1 });
  const hours = Array.from({ length: 24 }, (_, i) => Math.max(0, Math.round(Number(Array.isArray(r.hours) ? r.hours[i] : 0) || 0)));
  const appMs = apps.reduce((s, a) => s + a.ms, 0);
  return {
    screenMs: Math.max(0, Math.round(Number(r.screenMs) || 0)) || appMs,   // no screen events on this phone: the apps' own time
    appMs, unlocks: Math.max(0, Math.round(Number(r.unlocks) || 0)), pickups: Math.max(0, Math.round(Number(r.pickups) || 0)), hours, apps: kept,
  };
}

/** Puts one day into the stored data and drops anything older than KEEP_DAYS. Returns the new screenTime object. */
export function putDay(st, key, raw, now = new Date()) {
  const cur = withDefaults(st);
  // When it was read: a day read before it ended is read again later (see daysToRead).
  const days = { ...cur.days, [key]: { ...summariseDay(raw), readAt: now.getTime() } };
  const cutoff = addDays(dayKeyOf(now), -KEEP_DAYS);
  for (const k of Object.keys(days)) if (k < cutoff) delete days[k];
  return { ...cur, days };
}

export function withDefaults(st) {
  const s = st && typeof st === 'object' ? st : {};
  return {
    goalMin: GOAL_CHOICES.includes(Number(s.goalMin)) ? Number(s.goalMin) : DEFAULT_GOAL_MIN,
    days: s.days && typeof s.days === 'object' ? s.days : {},
    limits: Array.isArray(s.limits) ? s.limits.filter((l) => l && l.pkg && Number(l.min) > 0) : [],
  };
}

/**
 * Which of the last BACKFILL_DAYS days (today always) still need reading from the phone: today, any day with no summary,
 * and any day last read before it ended (it was "today" then, so its evening is missing). A summary saved before the
 * read time was kept is read again only for yesterday.
 */
export function daysToRead(st, now = new Date()) {
  const { days } = withDefaults(st);
  const today = dayKeyOf(now);
  const out = [today];
  for (let i = 1; i < BACKFILL_DAYS; i += 1) {
    const k = addDays(today, -i); const d = days[k];
    const cutOff = d && (d.readAt == null ? i === 1 : d.readAt < dayWindow(k, now).to);
    if (!d || cutOff) out.push(k);
  }
  return out;
}

/** Goal progress for a day: { pct (0..1+), left (ms), over (ms), state: 'under' | 'near' | 'over' }. Near = past 80%. */
export function goalStatus(screenMs, goalMin) {
  const goal = goalMin * 60000;
  const pct = goal ? screenMs / goal : 0;
  return { pct, left: Math.max(0, goal - screenMs), over: Math.max(0, screenMs - goal), state: pct >= 1 ? 'over' : pct >= 0.8 ? 'near' : 'under' };
}

/** The last `n` days ending at `endKey`, oldest first: [{ key, ms, weekday }]; a day with no summary counts as 0 and has `known: false`. */
export function series(st, endKey, n = 7) {
  const { days } = withDefaults(st);
  const out = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const key = addDays(endKey, -i); const d = days[key];
    out.push({ key, ms: d ? d.screenMs : 0, known: !!d, weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parseKey(key).getDay()] });
  }
  return out;
}

/** This week against the one before: { avgMs, prevAvgMs, changePct (null without a before), best, worst } over days that have data. */
export function weekCompare(st, endKey) {
  const cur = series(st, endKey, 7).filter((x) => x.known);
  const prev = series(st, addDays(endKey, -7), 7).filter((x) => x.known);
  const avg = (l) => (l.length ? l.reduce((s, x) => s + x.ms, 0) / l.length : 0);
  const a = avg(cur); const b = avg(prev);
  return {
    avgMs: a, prevAvgMs: b, changePct: b > 0 && cur.length ? Math.round(((a - b) / b) * 100) : null,
    best: cur.length ? cur.reduce((m, x) => (x.ms < m.ms ? x : m)) : null, worst: cur.length ? cur.reduce((m, x) => (x.ms > m.ms ? x : m)) : null,
  };
}

/** Time per category for one day, biggest first: [{ ...category, ms, pct }]. */
export function byCategory(day) {
  const total = (day?.apps || []).reduce((s, a) => s + a.ms, 0);
  const sums = new Map();
  for (const a of day?.apps || []) { const c = categoryOf(a.cat); sums.set(c.key, { ...c, ms: (sums.get(c.key)?.ms || 0) + a.ms }); }
  return [...sums.values()].sort((x, y) => y.ms - x.ms).map((c) => ({ ...c, pct: total ? c.ms / total : 0 }));
}

/** The apps with a limit set and how far each is: [{ pkg, label, limitMin, ms, state }] for the apps used or limited today. */
export function limitRows(st, day) {
  const { limits } = withDefaults(st);
  return limits.map((l) => {
    const ms = (day?.apps || []).find((a) => a.pkg === l.pkg)?.ms || 0;
    const g = goalStatus(ms, l.min);
    return { pkg: l.pkg, label: l.label || nice(l.pkg), limitMin: l.min, ms, state: g.state, left: g.left };
  });
}

/** Sets (or, with min 0, removes) an app's daily limit. */
export function setLimit(st, pkg, label, min) {
  const cur = withDefaults(st);
  const rest = cur.limits.filter((l) => l.pkg !== pkg);
  return { ...cur, limits: Number(min) > 0 ? [...rest, { pkg, label, min: Math.round(Number(min)) }] : rest };
}

/** One sentence for the home tile and the top of the screen. */
export function headline(st, now = new Date()) {
  const cur = withDefaults(st); const d = cur.days[dayKeyOf(now)];
  if (!d) return 'Time on your phone, by app';
  const g = goalStatus(d.screenMs, cur.goalMin);
  return g.state === 'over' ? `${duration(d.screenMs)} today · over your ${duration(cur.goalMin * 60000)} goal` : `${duration(d.screenMs)} today`;
}

/**
 * One app over the last `n` days ending at `endKey`: { pkg, label, cat, daily:[{key,ms,weekday,known}], totalMs, avgMs (over days that have data),
 * daysUsed, shareOfScreen (0..1 of all screen time in those days), peakDay, peakHour (busiest hour of the phone on the days the app was used —
 * the stored summary keeps hours for the whole screen, not per app), todayMs (the last day), changePct (this week's average against the week
 * before, null without a before), limitMin (0 = none) }.
 */
export function appHistory(st, pkg, endKey, n = 7) {
  const cur = withDefaults(st);
  const find = (d) => d?.apps?.find((a) => a.pkg === pkg);
  const daily = series(cur, endKey, n).map((x) => ({ ...x, ms: find(cur.days[x.key])?.ms || 0 }));
  let label = null; let cat = -1;
  for (const x of [...daily].reverse()) { const a = find(cur.days[x.key]); if (a) { label = a.label; cat = a.cat; break; } }
  const known = daily.filter((x) => x.known);
  const totalMs = daily.reduce((s, x) => s + x.ms, 0);
  const screen = known.reduce((s, x) => s + cur.days[x.key].screenMs, 0);
  const used = daily.filter((x) => x.ms > 0);
  const hours = Array(24).fill(0);
  for (const x of used) cur.days[x.key].hours.forEach((h, i) => { hours[i] += h; });
  const avgOf = (end) => { const l = series(cur, end, 7).filter((x) => x.known).map((x) => find(cur.days[x.key])?.ms || 0); return l.length ? l.reduce((s, v) => s + v, 0) / l.length : 0; };
  const a = avgOf(endKey); const b = avgOf(addDays(endKey, -7));
  const lim = cur.limits.find((l) => l.pkg === pkg);
  return {
    pkg, label: label || lim?.label || nice(pkg), cat, daily, totalMs,
    avgMs: known.length ? totalMs / known.length : 0, daysUsed: used.length, shareOfScreen: screen ? totalMs / screen : 0,
    peakDay: used.length ? used.reduce((m, x) => (x.ms > m.ms ? x : m)) : null,
    peakHour: hours.some((h) => h > 0) ? hours.indexOf(Math.max(...hours)) : null,
    todayMs: daily.at(-1)?.ms || 0, changePct: b > 0 ? Math.round(((a - b) / b) * 100) : null, limitMin: lim?.min || 0,
  };
}

const MIN = 60000;
/** Time on the phone between 11 pm and 5 am. */
const lateMs = (day) => (day?.hours || []).reduce((s, h, i) => s + (i >= 23 || i < 5 ? h : 0), 0);

/**
 * Personal ways to cut down, from the last week of the person's own numbers, most useful first (at most `max`):
 * [{ id, icon, title, body, stat }] — title and body are fixed sentences (the screen translates them), `stat` is the
 * person's own figure that triggered the tip. There is always at least one tip: a gentle habit when nothing stands out.
 */
export function suggestions(st, now = new Date(), max = 5) {
  const cur = withDefaults(st); const today = dayKeyOf(now);
  const days = series(cur, today, 7).filter((x) => x.known).map((x) => cur.days[x.key]);
  const out = [];
  const add = (id, icon, title, body, stat) => out.push({ id, icon, title, body, stat });
  if (days.length) {
    const goalMs = cur.goalMin * MIN;
    const avg = days.reduce((s, d) => s + d.screenMs, 0) / days.length;
    const overDays = days.filter((d) => d.screenMs > goalMs).length;
    if (overDays >= 2 || avg > goalMs) add('goal', '🎯', 'You are often over your goal', 'Pick the one app that takes the most time and give it a daily limit. A small limit on one app beats a big promise to cut everything.', `${overDays} of ${days.length} days over ${duration(goalMs)}`);
    const sums = new Map();
    for (const d of days) for (const a of d.apps) if (a.pkg !== '*other') { const s = sums.get(a.pkg) || { ...a, ms: 0 }; s.ms += a.ms; sums.set(a.pkg, s); }
    const top = [...sums.values()].sort((x, y) => y.ms - x.ms)[0];
    if (top && top.ms / days.length >= 45 * MIN && !cur.limits.some((l) => l.pkg === top.pkg)) add('topapp', '⏳', 'One app takes most of your time', 'Set a daily limit on it. When you get close, this page tells you, so you stop on purpose instead of by accident.', `${top.label}: ${duration(top.ms / days.length)} a day on average`);
    const broke = cur.limits.map((l) => ({ l, n: days.filter((d) => (d.apps.find((a) => a.pkg === l.pkg)?.ms || 0) > l.min * MIN).length })).filter((x) => x.n >= 3).sort((x, y) => y.n - x.n)[0];
    if (broke) add('limit', '🚧', 'You keep passing a limit', 'A limit you always break is too easy to ignore. Raise it to something you can keep, or move the app off your home screen.', `${broke.l.label}: over ${duration(broke.l.min * MIN)} on ${broke.n} days`);
    const late = days.reduce((s, d) => s + lateMs(d), 0) / days.length;
    if (late >= 20 * MIN) add('night', '🌙', 'Late-night phone use', 'Charge the phone away from your bed and switch on Do Not Disturb at night. Screens late in the evening make it harder to fall asleep.', `${duration(late)} a day between 11 pm and 5 am`);
    const pick = days.reduce((s, d) => s + d.pickups, 0) / days.length;
    if (pick >= 80) add('pickups', '🖐️', 'You pick up the phone very often', 'Turn off notifications from apps that are not people, and keep the phone out of reach while you work. Many short checks add up.', `${Math.round(pick)} pickups a day`);
    const cat = byCategory({ apps: days.flatMap((d) => d.apps) })[0];
    const tips = { social: ['Social apps lead your week', 'Log out of the apps you scroll without thinking, or move them to the last page of your home screen.'], video: ['Video leads your week', 'Turn off autoplay and decide how many videos you will watch before you open the app.'], game: ['Games lead your week', 'Play at a set time, not whenever you are bored, and set a limit so a quick round stays quick.'] };
    if (cat && cat.pct >= 0.45 && tips[cat.key]) add(`cat-${cat.key}`, cat.icon, tips[cat.key][0], tips[cat.key][1], `${Math.round(cat.pct * 100)}% of your week`);
    const cmp = weekCompare(cur, today);
    if (cmp.changePct != null && cmp.changePct >= 15) add('rising', '📈', 'Your screen time is going up', 'Look at which day was heaviest and what you were doing. Planning something else for that time of day works better than willpower.', `▲ ${cmp.changePct}% against last week`);
    if (cmp.changePct != null && cmp.changePct <= -10) add('improving', '🌱', 'You are cutting down', 'Keep what worked. Note the one change you made so you can repeat it on a heavy day.', `▼ ${Math.abs(cmp.changePct)}% against last week`);
  }
  add('habit', '🌿', 'Two habits that work for most people', 'Keep the phone out of the bedroom and off the table at meals. Then try a grey-scale screen for a day: apps look dull and you put the phone down sooner.', '');
  const order = ['night', 'limit', 'goal', 'topapp', 'rising', 'pickups'];
  const rank = (x) => (x.id === 'habit' ? 99 : order.indexOf(x.id) < 0 ? 50 : order.indexOf(x.id));
  return out.sort((x, y) => rank(x) - rank(y)).slice(0, max);
}
