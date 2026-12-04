import { toolQuietOf, shiftAllOutOfQuiet, quietActive } from './toolQuietCore';

/**
 * Hydration: water drunk per day against a daily goal, and the reminder times. Pure, so it is tested;
 * the screen is screens/Water.js and the reminders are booked by waterNotify.js.
 */
export const DEFAULT_WATER = {
  goalMl: 2500,
  glassMl: 250,
  log: {},                       // { 'YYYY-MM-DD': [{ id, at, ml }] }
  // remind.days: the weekdays (Sunday 0) reminders come on; remind.extraTimes: more fixed times of day ('HH:MM') besides the every-N-minutes ones.
  // quiet: { enabled, from, to } - reminders inside that window wait until it ends (toolQuietCore.js); off unless set.
  remind: { enabled: true, everyMin: 60, from: '08:00', to: '21:00', stopAtGoal: true, alert: 'notification', days: [0, 1, 2, 3, 4, 5, 6], extraTimes: [] },   // alert: 'notification' | 'alarm' (rings full screen until Snooze / Done)
};
export const GOALS = [1500, 2000, 2500, 3000, 3500, 4000];
export const GLASSES = [100, 150, 200, 250, 330, 500, 750, 1000];
export const INTERVALS = [30, 45, 60, 90, 120, 180];

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const withDefaults = (w) => ({ ...DEFAULT_WATER, ...(w || {}), remind: { ...DEFAULT_WATER.remind, ...(w?.remind || {}) }, log: (w && w.log) || {} });

/**
 * What else counts, and how much of it as water: tea and coffee about 80% (the caffeine takes a little back), milk and juice
 * about 90%. A drink with no kind is water.
 */
export const DRINK_KINDS = [['water', 'Water', 1, '💧'], ['tea', 'Tea', 0.8, '🍵'], ['coffee', 'Coffee', 0.8, '☕'], ['milk', 'Milk', 0.9, '🥛'], ['buttermilk', 'Buttermilk', 0.95, '🥛'], ['juice', 'Juice', 0.9, '🧃']];
const FACTOR = Object.fromEntries(DRINK_KINDS.map(([k, , f]) => [k, f]));
/** The water a drink counts for. */
export const waterOf = (x) => Math.round((Number(x?.ml) || 0) * (FACTOR[x?.kind] ?? 1));

/** Millilitres drunk on a day (other drinks counted at their share of water). */
export const totalOn = (w, d = new Date()) => (withDefaults(w).log[dayKey(d)] || []).reduce((s, x) => s + waterOf(x), 0);

/** The log with one drink added (no change for an amount that is not positive). `kind`: a DRINK_KINDS key (water when left out). */
// The id has a random part: two drinks logged in the same millisecond shared one, and ✕ then removed both.
export function addDrink(w, ml, now = new Date(), id = `${now.getTime()}${Math.random().toString(36).slice(2, 6)}`, kind = 'water') {
  const cur = withDefaults(w);
  const n = Math.round(Number(ml));
  if (!(n > 0) || n > 5000) return w;
  const k = dayKey(now);
  if ((cur.log[k] || []).some((x) => x.id === id)) return cur;          // the same drink twice (a queue read again) is one drink
  return { ...cur, log: { ...cur.log, [k]: [...(cur.log[k] || []), { id, at: now.toISOString(), ml: n, ...(kind && kind !== 'water' ? { kind } : {}) }] } };
}

/**
 * Drinks added outside the app (the widget's buttons, a notification's buttons, the alarm screen while the app was
 * closed) wait in a small queue (src/waterQueue.js): [{ id, at, ml, kind }]. Added to the log here, once each.
 */
export function mergeQueued(w, queue = []) {
  let cur = withDefaults(w);
  for (const q of queue || []) if (q && q.id && Number(q.ml) > 0) cur = addDrink(cur, q.ml, new Date(q.at), q.id, q.kind || 'water');
  return cur;
}

/* ---------- the goal of each day ---------- */

/**
 * The goal a day had. A changed goal applies from the day it changed (goalHistory: [{ from: 'YYYY-MM-DD', ml }]), so
 * raising it no longer turns past days into misses and breaks the streak. An active or hot day's extra (bonusByDay) is
 * added on that day only.
 */
export function goalOn(w, d = new Date()) {
  const cur = withDefaults(w);
  const k = typeof d === 'string' ? d : dayKey(d);
  const hist = (cur.goalHistory || []).filter((g) => g && g.from <= k).sort((a, b) => a.from.localeCompare(b.from));
  const base = hist.length ? Number(hist[hist.length - 1].ml) || cur.goalMl : cur.goalMl;
  return base + (Number(cur.bonusByDay?.[k]) || 0);
}

/** Water with a new goal from `now` on; the old goal stays the goal of every day before. */
export function setGoal(w, ml, now = new Date()) {
  const cur = withDefaults(w);
  const n = Math.round(Number(ml));
  if (!(n > 0) || n === cur.goalMl && (cur.goalHistory || []).length) return { ...cur, goalMl: n > 0 ? n : cur.goalMl };
  const today = dayKey(now);
  const hist = (cur.goalHistory || []).length ? [...cur.goalHistory] : [{ from: '0000-00-00', ml: cur.goalMl }];
  const kept = hist.filter((g) => g.from !== today);
  return { ...cur, goalMl: n, goalHistory: [...kept, { from: today, ml: n }].slice(-40) };
}

/**
 * A busy or hot day's extra water (only with the goal on Auto): +250 ml from 6,000 steps and +500 from 10,000; +250 from a
 * 32 °C day and +500 from 37 °C. Returns { ml, why: [] }.
 */
export function dayBonus({ steps = 0, maxTempC = null } = {}) {
  const why = []; let ml = 0;
  if (Number(steps) >= 10000) { ml += 500; why.push('10,000+ steps'); } else if (Number(steps) >= 6000) { ml += 250; why.push('6,000+ steps'); }
  if (Number(maxTempC) >= 37) { ml += 500; why.push(`${Math.round(maxTempC)} °C`); } else if (Number(maxTempC) >= 32) { ml += 250; why.push(`${Math.round(maxTempC)} °C`); }
  return { ml, why };
}

export function removeDrink(w, id, day = new Date()) {
  const cur = withDefaults(w);
  const k = dayKey(day);
  return { ...cur, log: { ...cur.log, [k]: (cur.log[k] || []).filter((x) => x.id !== id) } };
}

/** The last `n` days, oldest first: { key, date, ml, hit }. */
export function lastDays(w, n = 7, now = new Date()) {
  const cur = withDefaults(w);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i));
    const ml = totalOn(cur, d);
    const goal = goalOn(cur, d);
    return { key: dayKey(d), date: d, ml, goal, hit: ml >= goal };
  });
}

/** Days in a row (ending today, or yesterday if today is still in progress) that reached the goal. */
export function streak(w, now = new Date()) {
  const cur = withDefaults(w);
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    if (totalOn(cur, d) >= goalOn(cur, d)) n++;
    else if (i === 0) continue;            // today not done yet: does not break the run
    else break;
  }
  return n;
}

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const MAX_EXTRA_TIMES = 8;
const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;
/** The weekdays reminders come on (all seven when unset or empty). */
export const remindDaysOf = (w) => { const d = (withDefaults(w).remind.days || []).map(Number).filter((x) => x >= 0 && x <= 6); return d.length ? [...new Set(d)].sort() : ALL_DAYS; };
/** The extra fixed times, tidied: real 'HH:MM' only, no repeats, in order. */
export const extraTimesOf = (w) => [...new Set((withDefaults(w).remind.extraTimes || []).map((x) => String(x || '').trim()).filter((x) => TIME_RE.test(x)).map((x) => x.padStart(5, '0')))].sort().slice(0, MAX_EXTRA_TIMES);
/** water with one more extra time (no change for a bad or repeated one). */
export const addExtraTime = (w, hhmm) => { const cur = withDefaults(w); return { ...cur, remind: { ...cur.remind, extraTimes: extraTimesOf({ remind: { extraTimes: [...extraTimesOf(cur), hhmm] } }) } }; };
export const removeExtraTime = (w, hhmm) => { const cur = withDefaults(w); return { ...cur, remind: { ...cur.remind, extraTimes: extraTimesOf(cur).filter((x) => x !== hhmm) } }; };
/** water with a weekday switched on or off (the last one cannot be switched off). */
export function toggleRemindDay(w, day) {
  const cur = withDefaults(w);
  const days = remindDaysOf(cur);
  const next = days.includes(day) ? days.filter((x) => x !== day) : [...days, day].sort();
  return next.length ? { ...cur, remind: { ...cur.remind, days: next } } : cur;
}

const minutesOf = (hhmm, fallback) => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
};

/**
 * Reminder times from now for `days` days: every `everyMin` minutes from `from` to `to` each day.
 * Today's are left out once the goal is reached (stopAtGoal). Capped at `cap`.
 */
/** How active today has been: 0 normal, 1 from 6,000 steps, 2 from 10,000 steps. More walking means more water, so reminders come closer. */
export const activeTier = (steps) => (Number(steps) >= 10000 ? 2 : Number(steps) >= 6000 ? 1 : 0);
const TIER_STEP = [1, 0.75, 0.6];

export function reminderTimes(w, now = new Date(), days = 2, cap = 40, steps = 0) {
  const cur = withDefaults(w);
  const r = cur.remind;
  if (!r.enabled) return [];
  const step = Math.max(15, Number(r.everyMin) || 60);
  const from = minutesOf(r.from, 8 * 60);
  const to = Math.max(from, minutesOf(r.to, 21 * 60));
  const out = [];
  const onDays = remindDaysOf(cur);
  const extras = extraTimesOf(cur).map((x) => minutesOf(x, -1)).filter((m) => m >= 0);
  for (let d = 0; d < days; d++) {
    if (d === 0 && r.stopAtGoal && totalOn(cur, now) >= goalOn(cur, now)) continue;
    if (!onDays.includes(new Date(now.getFullYear(), now.getMonth(), now.getDate() + d).getDay())) continue;
    // On an active day the rest of today's reminders come closer together.
    // Behind by half a litre or more: closer still, so the day can be caught up without one big drink.
    const behind = d === 0 && paceNow(cur, now).behind >= 500 ? 0.75 : 1;
    const gap = d === 0 ? Math.max(15, Math.round(step * TIER_STEP[activeTier(steps)] * behind)) : step;
    const mins = new Set(extras);
    for (let m = from; m <= to; m += gap) mins.add(m);
    for (const m of [...mins].sort((a, b) => a - b)) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, Math.floor(m / 60), m % 60);
      if (at.getTime() > now.getTime() + 1000) out.push(at);
    }
  }
  // Inside the tool's quiet hours a reminder waits for the end of the window (several that fall in it become one).
  const q = toolQuietOf(cur.quiet);
  return (quietActive(q) ? shiftAllOutOfQuiet(q, out) : out).slice(0, cap);
}

/** The words of a reminder booked now for a time on `at`'s day. */
export function reminderMessage(w, at, now = new Date(), steps = 0) {
  const cur = withDefaults(w);
  const today = at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth() && at.getDate() === now.getDate();
  const goal = goalOn(cur, at);
  const L = (ml) => `${(ml / 1000).toFixed(1).replace(/\.0$/, '')} L`;
  const m = at.getHours() * 60 + at.getMinutes();
  const from = minutesOf(cur.remind.from, 8 * 60); const to = minutesOf(cur.remind.to, 21 * 60);
  // The first of the day, and the last hour: a morning start, and small sips before sleep.
  if (m <= from) return { title: '💧 Start with a glass', body: `A glass of water to start the day. Goal: ${L(goal)}.` };
  if (m >= to - 60) return { title: '💧 Small sips now', body: `Nearly bedtime: a few sips rather than a big glass, so your sleep is not broken.` };
  // Written now but read later: the "so far" figures are only given for the next reminder, within the hour. Later ones say
  // nothing that goes out of date (a reminder at 6 pm used to show what had been drunk by 11 am).
  if (!today || at.getTime() - now.getTime() > 75 * 60000) return { title: '💧 Time for water', body: `Have a glass (${cur.glassMl} ml). Today's goal: ${L(goal)}.` };
  const left = Math.max(0, goal - totalOn(cur, now));
  const active = activeTier(steps) ? ` You have walked ${Math.round(steps).toLocaleString('en-IN')} steps today, so drink a little more.` : '';
  return { title: '💧 Time for water', body: `${totalOn(cur, now)} of ${goal} ml so far - ${left} ml to go. Have a glass (${cur.glassMl} ml).${active}` };
}

/** A day's drinks, newest first. */
export const drinksOn = (w, d = new Date()) => (withDefaults(w).log[dayKey(d)] || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));

/**
 * Where today should be by now if the goal is spread evenly over the reminder hours (from - to):
 * { expected, behind, share }. Before `from` nothing is expected yet; after `to` the whole goal is.
 */
export function paceNow(w, now = new Date()) {
  const cur = withDefaults(w);
  const from = minutesOf(cur.remind.from, 8 * 60);
  const to = Math.max(from + 1, minutesOf(cur.remind.to, 21 * 60));
  const m = now.getHours() * 60 + now.getMinutes();
  const share = Math.min(1, Math.max(0, (m - from) / (to - from)));
  const expected = Math.round((goalOn(cur, now) * share) / 50) * 50;
  return { expected, behind: Math.max(0, expected - totalOn(cur, now)), share };
}

/** Millilitres drunk in the 60 minutes before `now` (the kidneys clear about 0.8-1 L an hour). */
export function lastHourMl(w, now = new Date()) {
  const cut = now.getTime() - 3600000;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  // Yesterday's too: at 00:20 a drink at 23:50 is still within the hour.
  return [...drinksOn(w, now), ...drinksOn(w, yesterday)].filter((x) => { const t = new Date(x.at).getTime(); return t > cut && t <= now.getTime(); }).reduce((s, x) => s + (Number(x.ml) || 0), 0);
}

/** The next reminder time today or tomorrow, or null. */
export const nextReminder = (w, now = new Date()) => reminderTimes(w, now, 2, 1)[0] || null;

/**
 * The last `n` days in numbers: { days, total, avg, avgLogged, best, atGoal, logged }. `avg` is over all n days;
 * `avgLogged` only over days with something logged (a day with nothing logged may just not have been tracked).
 */
export function periodStats(w, n = 7, now = new Date()) {
  const days = lastDays(w, n, now);
  const total = days.reduce((s, d) => s + d.ml, 0);
  const logged = days.filter((d) => d.ml > 0);
  const best = days.reduce((b, d) => (d.ml > (b?.ml || 0) ? d : b), null);
  return {
    days, total, avg: Math.round(total / n), avgLogged: logged.length ? Math.round(total / logged.length) : 0,
    best, atGoal: days.filter((d) => d.hit).length, logged: logged.length,
  };
}

/**
 * A water alarm's booked id. It borrows the medicine alarm's shape (`alarm:med-...:...~p~s`) so the phone gives it the same
 * Snooze (10 minutes) and Done buttons without counting it as an alarm-clock ring; Done adds one glass.
 */
export const WATER_ALARM_PREFIX = 'alarm:med-water-';
export const waterAlarmId = (at) => `${WATER_ALARM_PREFIX}${new Date(at).getTime()}:glass~p1~s10`;
export const isWaterAlarm = (bookedId) => String(bookedId || '').startsWith(WATER_ALARM_PREFIX);
/** What the setting is called in the screen's words. */
export const alertWord = (w) => (withDefaults(w).remind.alert === 'alarm' ? 'alarm' : 'reminder');
/** The millilitres a water alarm's answer adds: "ADD500" is 500, "DONE" is one glass. */
export const waterAmount = (action, glassMl) => {
  const m = /^ADD(\d{2,4})$/.exec(String(action || ''));
  return m ? Number(m[1]) : glassMl;
};

/* ---------- the week, the plant, the family ---------- */

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PARTS = [['mornings', 0, 12], ['afternoons', 12, 17], ['evenings', 17, 24]];

/**
 * The seven days up to `at` in a few words, for the Sunday-evening notice: { title, body, hit, days, avg, best, driest }.
 * Null when nothing was logged that week.
 */
export function weekSummary(w, at = new Date()) {
  const cur = withDefaults(w);
  const days = lastDays(cur, 7, at);
  const logged = days.filter((d) => d.ml > 0);
  if (!logged.length) return null;
  const hit = days.filter((d) => d.hit).length;
  const avg = Math.round(days.reduce((s, d) => s + d.ml, 0) / 7);
  const best = logged.reduce((b, d) => (d.ml > b.ml ? d : b));
  // The part of the day with the least water for its length: where one more glass helps most.
  const share = PARTS.map(([name, from, to]) => {
    let ml = 0;
    for (const d of days) for (const x of cur.log[d.key] || []) { const h = new Date(x.at).getHours(); if (h >= from && h < to) ml += waterOf(x); }
    return { name, perHour: ml / (to - from) };
  });
  const driest = share.reduce((a, b) => (b.perHour < a.perHour ? b : a)).name;
  const L = (ml) => `${(ml / 1000).toFixed(1).replace(/\.0$/, '')} L`;
  return {
    hit, days: 7, avg, best: WEEKDAY_NAMES[best.date.getDay()], driest,
    title: hit >= 5 ? `💧 Great week: goal reached ${hit} of 7 days` : `💧 Your water this week: ${hit} of 7 days`,
    body: `Average ${L(avg)} a day. Best: ${WEEKDAY_NAMES[best.date.getDay()]}. Your driest time is ${driest}: one more glass then helps most.`,
  };
}

/**
 * The plant on the Today tab: it grows with the run of days at the goal and droops when yesterday was missed and today is
 * behind. { stage 0-4, emoji, label, wilted }.
 */
export function plantOf(w, now = new Date()) {
  const cur = withDefaults(w);
  const run = streak(cur, now);
  const stage = run >= 14 ? 4 : run >= 7 ? 3 : run >= 3 ? 2 : run >= 1 ? 1 : 0;
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const wilted = totalOn(cur, y) < goalOn(cur, y) && paceNow(cur, now).behind >= 500;
  const emoji = ['🌰', '🌱', '🌿', '🪴', '🌳'][stage];
  const label = ['A seed: reach today\'s goal to sprout it', 'A sprout', 'Growing leaves', 'A healthy plant', 'A full tree'][stage];
  return { stage, emoji, label, wilted, run, next: [1, 3, 7, 14, null][stage] };
}

export const WATER_SHARE_KIND = 'monthly-expenses-water-week';
/** This week's water to share with family (a small file): totals only. */
export function makeWaterShare(w, name = 'Me', now = new Date()) {
  const days = lastDays(w, 7, now);
  return { kind: WATER_SHARE_KIND, v: 1, name: String(name || 'Me').slice(0, 40), week: days[6].key, hit: days.filter((d) => d.hit).length, total: days.reduce((s, d) => s + d.ml, 0) };
}
/** A shared week read back, checked; null when the file is not one. */
export function parseWaterShare(text) {
  try {
    const o = JSON.parse(String(text || ''));
    if (!o || o.kind !== WATER_SHARE_KIND || !/^\d{4}-\d{2}-\d{2}$/.test(String(o.week))) return null;
    return { kind: WATER_SHARE_KIND, v: 1, name: String(o.name || 'Family member').slice(0, 40), week: o.week, hit: Math.max(0, Math.min(7, Math.round(Number(o.hit) || 0))), total: Math.max(0, Math.round(Number(o.total) || 0)) };
  } catch (e) { return null; }
}
/** The family's week, most days at goal first: you and each member's latest shared week (within 8 days of yours). */
export function familyBoard(members = [], mine, now = new Date()) {
  const latest = new Map();
  const cut = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 8));
  for (const s of members || []) if (s && s.week >= cut) { const k = s.name.toLowerCase(); if (!latest.has(k) || latest.get(k).week < s.week) latest.set(k, s); }
  return [{ ...mine, me: true }, ...latest.values()].sort((a, b) => b.hit - a.hit || b.total - a.total);
}

/* ---------- the Today tab's helpers ---------- */

/**
 * The amounts tapped most in the last 30 days, most first (ties: the smaller first), `n` of them; topped up from `fallback`
 * so a new user still sees the usual sizes. The glass size is always among them.
 */
export function topAmounts(w, n = 4, now = new Date(), fallback = [150, 250, 500, 750]) {
  const cur = withDefaults(w);
  const count = new Map();
  for (let i = 0; i < 30; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    for (const x of cur.log[dayKey(d)] || []) { const m = Math.round(Number(x.ml)); if (m > 0) count.set(m, (count.get(m) || 0) + 1); }
  }
  const used = [...count.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([m]) => m);
  const out = [...new Set([cur.glassMl, ...used, ...fallback])].slice(0, n);
  return out.sort((a, b) => a - b);
}

/** A drink taken back in again (Undo after ✕), on the day it was drunk; no change when it is already there. */
export function restoreDrink(w, drink) {
  const cur = withDefaults(w);
  if (!drink || !drink.id || !drink.at) return cur;
  const k = dayKey(new Date(drink.at));
  if ((cur.log[k] || []).some((x) => x.id === drink.id)) return cur;
  return { ...cur, log: { ...cur.log, [k]: [...(cur.log[k] || []), drink] } };
}

/**
 * When a drink logged "earlier" was drunk: `minsAgo` minutes before now, or an 'HH:MM' today (a time still ahead means
 * yesterday). Null for anything else.
 */
export function earlierTime(now = new Date(), { minsAgo = null, hhmm = null } = {}) {
  if (Number(minsAgo) > 0) return new Date(now.getTime() - Number(minsAgo) * 60000);
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(m[1]), Number(m[2]), 0);
  if (at.getTime() > now.getTime()) at.setDate(at.getDate() - 1);
  return at;
}

/** Saved containers (my bottle, the office mug): [{ id, name, ml }], at most 6; one with the same name is replaced. */
export const MAX_CONTAINERS = 6;
export function addContainer(w, name, ml, id = `c${Date.now().toString(36)}`) {
  const cur = withDefaults(w);
  const n = Math.round(Number(ml));
  const nm = String(name || '').trim().slice(0, 24);
  if (!nm || !(n > 0) || n > 5000) return cur;
  const rest = (cur.containers || []).filter((c) => c.name.toLowerCase() !== nm.toLowerCase());
  return { ...cur, containers: [...rest, { id, name: nm, ml: n }].slice(-MAX_CONTAINERS) };
}
export const removeContainer = (w, id) => { const cur = withDefaults(w); return { ...cur, containers: (cur.containers || []).filter((c) => c.id !== id) }; };
