/**
 * Timer and stopwatch: the maths only (no React, no phone), so it is tested (tests/suites/timer-core.mjs).
 * screens/Timer.js draws it, timerStore.js keeps it and timerNotify.js books the ring.
 *
 * A running timer keeps the instant it ends (`endAt`, epoch ms) and nothing that ticks, so it keeps counting with the app
 * closed or killed: what is left is always worked out from the clock. A paused timer keeps what was left (`leftMs`).
 *   timer = { id, name, icon, baseMs, totalMs, endAt: ms | null, leftMs: ms | null, seen: bool }
 *   state = { timers: [timer], quick: [{ id, name, icon, ms }], sw: stopwatch }
 *   stopwatch = { startedAt: ms | null, accMs, laps: [{ n, lapMs, totalMs }] }   (laps newest first)
 */

export const TIMER_KEY = 'MPT_TIMERS';
export const MAX_MS = (99 * 3600 + 59 * 60 + 59) * 1000;
export const MIN_MS = 1000;
export const NAME_MAX = 40;
export const MAX_TIMERS = 20;
export const MAX_QUICK = 20;
export const MAX_LAPS = 999;
export const SNOOZE_MIN = 5;
export const ADD_MS = 60000;
export const ICONS = ['⏱️', '☕', '🍳', '📚', '🏃', '💊', '💻', '🧘', '🍚', '🧺', '😴', '🌱', '🚿', '🧹', '🍅', '🏋️'];
export const DEFAULT_ICON = ICONS[0];
export const QUICK_MINUTES = [1, 5, 10, 15, 30, 60];
/** How long after the end a finished timer still pops up its "Time is up" sheet when the screen is opened. */
export const ALERT_WINDOW_MS = 10 * 60000;

const num = (x, fallback = 0) => (Number.isFinite(Number(x)) ? Number(x) : fallback);
export const clampMs = (ms) => Math.max(0, Math.min(MAX_MS, Math.round(num(ms))));
const pad = (n) => String(n).padStart(2, '0');
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.replace(/[^a-z0-9]/g, '');

/** { h, m, s } of a length in ms (rounded up to whole seconds, as a countdown shows it). */
export function parts(ms) {
  const total = Math.ceil(clampMs(ms) / 1000);
  return { h: Math.floor(total / 3600), m: Math.floor((total % 3600) / 60), s: total % 60 };
}
/** A length from hours, minutes and seconds (each clamped to what a stepper offers). */
export const msFrom = (h, m, s) => clampMs((Math.max(0, Math.min(99, Math.floor(num(h)))) * 3600 + Math.max(0, Math.min(59, Math.floor(num(m)))) * 60 + Math.max(0, Math.min(59, Math.floor(num(s))))) * 1000);

/** 05:00, or 1:05:00 from an hour up. */
export function formatClock(ms) {
  const { h, m, s } = parts(ms);
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** 01:23.45 (minutes, seconds, hundredths), or 1:01:23.45 from an hour up. */
export function formatStopwatch(ms) {
  const v = Math.max(0, Math.floor(num(ms)));
  const cs = Math.floor(v / 10) % 100;
  const total = Math.floor(v / 1000);
  const h = Math.floor(total / 3600); const m = Math.floor((total % 3600) / 60); const s = total % 60;
  return `${h > 0 ? `${h}:${pad(m)}` : pad(m)}:${pad(s)}.${pad(cs)}`;
}

/* ---------- timers ---------- */

const cleanName = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
const cleanIcon = (x) => (ICONS.includes(x) ? x : DEFAULT_ICON);

/** A timer that starts counting now. `ms` is clamped to 1 s .. 99:59:59. */
export function makeTimer({ id, name, icon, ms, ...extra }, now = Date.now()) {
  const len = Math.max(MIN_MS, clampMs(ms));
  return { id: id || newId(), name: cleanName(name), icon: cleanIcon(icon), baseMs: len, totalMs: len, endAt: now + len, leftMs: null, seen: false, ...extrasOf(extra) };
}

/**
 * What a timer may carry besides its length (round 2, src/timerPlus.js): steps of a sequence ([{ label, ms, ring }]), its
 * kind, a colour, its own snooze length, the 1-minute warning, and how its end rings ('native' full-screen alarm, or
 * 'notice' when the phone would not book one).
 */
function extrasOf(raw) {
  const out = {};
  const steps = (Array.isArray(raw.steps) ? raw.steps : []).filter((x) => x && num(x.ms) >= MIN_MS).slice(0, 60)
    .map((x) => ({ label: String(x.label || '').slice(0, 30), ms: clampMs(x.ms), ring: x.ring === 'beep' ? 'beep' : 'alarm' }));
  if (steps.length) { out.steps = steps; out.kind = String(raw.kind || 'sequence').slice(0, 12); }
  if (typeof raw.colour === 'string') out.colour = raw.colour.slice(0, 12);
  if (num(raw.snoozeMin) > 0) out.snoozeMin = Math.min(60, Math.round(num(raw.snoozeMin)));
  if (raw.warn1 === true) out.warn1 = true;
  if (raw.ring === 'native' || raw.ring === 'notice') out.ring = raw.ring;
  return out;
}

/** A stored timer made safe, or null when it cannot be used. */
export function normaliseTimer(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id || /[^a-zA-Z0-9]/.test(String(raw.id))) return null;
  const baseMs = Math.max(MIN_MS, clampMs(raw.baseMs || raw.totalMs));
  const totalMs = Math.max(MIN_MS, clampMs(raw.totalMs || baseMs));
  const running = Number.isFinite(Number(raw.endAt)) && Number(raw.endAt) > 0;
  const t = { id: String(raw.id), name: cleanName(raw.name), icon: cleanIcon(raw.icon), baseMs, totalMs, endAt: running ? Math.round(Number(raw.endAt)) : null, leftMs: null, seen: raw.seen === true };
  if (!running) t.leftMs = Math.min(MAX_MS, Math.max(0, Math.round(num(raw.leftMs, baseMs))));
  return { ...t, ...extrasOf(raw) };
}

export const isRunning = (t) => !!t && t.endAt != null;
export const remainingMs = (t, now = Date.now()) => (!t ? 0 : t.endAt != null ? Math.max(0, t.endAt - now) : Math.max(0, num(t.leftMs)));
/** Running and past its end: the time is up. */
export const isFinished = (t, now = Date.now()) => isRunning(t) && t.endAt <= now;
/** Paused with all of its time still there (never started, or reset): the button says Start rather than Resume. */
export const isFresh = (t) => !!t && t.endAt == null && num(t.leftMs) === t.baseMs;
/** How much of the ring is left, 0-1. */
export const fractionLeft = (t, now = Date.now()) => (!t || !t.totalMs ? 0 : Math.max(0, Math.min(1, remainingMs(t, now) / t.totalMs)));

export function pauseTimer(t, now = Date.now()) {
  if (!isRunning(t)) return t;
  return { ...t, leftMs: remainingMs(t, now), endAt: null };
}
export function resumeTimer(t, now = Date.now()) {
  if (isRunning(t)) return t;
  const left = Math.max(MIN_MS, num(t.leftMs, t.baseMs));
  return { ...t, endAt: now + left, leftMs: null, seen: false };
}
/** Back to the length it was started with, held (press Start to run it again). */
export const resetTimer = (t) => ({ ...t, endAt: null, leftMs: t.baseMs, totalMs: t.baseMs, seen: false });
/**
 * Adds time. A running timer ends later, a paused one has more left, and one that already ran out starts again from now for
 * just that long (the "+5 min" on the Time is up sheet). Never longer than 99:59:59 from now.
 */
export function addToTimer(t, ms, now = Date.now()) {
  const add = Math.max(0, clampMs(ms));
  if (!add) return t;
  if (isFinished(t, now)) return { ...t, endAt: now + Math.min(MAX_MS, add), totalMs: Math.min(MAX_MS, add), seen: false };
  if (isRunning(t)) { const end = Math.min(now + MAX_MS, t.endAt + add); return { ...t, endAt: end, totalMs: Math.min(MAX_MS, t.totalMs + (end - t.endAt)), seen: false }; }
  const left = Math.min(MAX_MS, num(t.leftMs) + add);
  return { ...t, leftMs: left, totalMs: Math.min(MAX_MS, t.totalMs + (left - num(t.leftMs))), seen: false };
}
/** Running timers first (soonest to end first), then the paused ones. */
export function sortTimers(list, now = Date.now()) {
  return [...(list || [])].sort((a, b) => (isRunning(b) - isRunning(a)) || (remainingMs(a, now) - remainingMs(b, now)));
}
/** Timers whose time just ran out and that have not been shown the "Time is up" sheet yet. */
// Not for a timer the phone rings full screen itself ('native'): that ring already has Snooze and Done, and the screen
// picks its answer up (two places asking the same thing was one too many).
export const needsAlert = (list, now = Date.now()) => (list || []).filter((t) => isFinished(t, now) && !t.seen && t.ring !== 'native' && now - t.endAt <= ALERT_WINDOW_MS);

/* ---------- a spoken / written length, in parts the screen translates ---------- */
/** [{ n, unit: 'hr' | 'min' | 'sec' }] of a length, biggest first, zero parts left out ("1 hr 5 min"). */
export function durationParts(ms) {
  const { h, m, s } = parts(ms);
  const out = [];
  if (h) out.push({ n: h, unit: 'hr' });
  if (m) out.push({ n: m, unit: 'min' });
  if (s || !out.length) out.push({ n: s, unit: 'sec' });
  return out;
}

/* ---------- the ring on the phone ---------- */

/**
 * A timer rings as a full-screen alarm shaped like a medicine alarm (`alarm:med-...`), which the phone already knows how to
 * ring with Snooze and Done and without the alarm clock's extras (wake-up check, history, sound of its own). The id holds
 * the timer and the end time; `~s5` makes Snooze five minutes and `~p2` is the priority the medicine alarms use.
 */
export const TIMER_ALARM_PREFIX = 'alarm:med-timer-';
export const timerAlarmId = (id, endAt, snoozeMin = SNOOZE_MIN) => `${TIMER_ALARM_PREFIX}${id}-${Math.round(endAt)}:end~p2~s${Math.max(1, Math.min(60, Math.round(Number(snoozeMin) || SNOOZE_MIN)))}`;
/** The end time a ring was booked for (a sequence books one per step), or null. */
export function timerEndOfAlarm(bookedId) {
  if (String(bookedId || '').includes(':snooze-')) return null;      // a snooze rings for the timer's end, whatever its id says
  const m = /^alarm:med-timer-[a-zA-Z0-9]+-(\d+):/.exec(String(bookedId || ''));
  return m ? Number(m[1]) : null;
}
/** The start of every ring (and snooze) of one timer. */
export const timerAlarmPrefix = (id) => `${TIMER_ALARM_PREFIX}${id}-`;
export const isTimerAlarm = (bookedId) => String(bookedId || '').startsWith(TIMER_ALARM_PREFIX);
export function timerIdOfAlarm(bookedId) {
  const m = /^alarm:med-timer-([a-zA-Z0-9]+)-\d+:/.exec(String(bookedId || ''));
  return m ? m[1] : null;
}
/** When a snooze the phone booked will ring again (ms), or null. */
export function snoozeAtOf(bookedId) {
  const m = /^alarm:med-timer-[a-zA-Z0-9]+-\d+:snooze-(\d{10,15})/.exec(String(bookedId || ''));
  return m ? Number(m[1]) : null;
}
/** What to do with a timer whose booked ring was snoozed on the phone: it runs again until the snooze rings. */
export function applySnooze(t, at, now = Date.now()) {
  if (!isFinished(t, now) || !(at > now)) return t;
  return { ...t, endAt: at, totalMs: Math.max(MIN_MS, at - t.endAt), seen: false };
}

/* ---------- saved quick timers ---------- */

export function makeQuick({ id, name, icon, ms }) {
  return { id: id || newId(), name: cleanName(name), icon: cleanIcon(icon), ms: Math.max(MIN_MS, clampMs(ms)) };
}
function normaliseQuick(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id || /[^a-zA-Z0-9]/.test(String(raw.id)) || !(num(raw.ms) >= MIN_MS)) return null;
  return makeQuick({ id: String(raw.id), name: raw.name, icon: raw.icon, ms: raw.ms });
}

/* ---------- stopwatch ---------- */

export const BLANK_STOPWATCH = { startedAt: null, accMs: 0, laps: [] };
export const swRunning = (sw) => !!sw && sw.startedAt != null;
export const swElapsed = (sw, now = Date.now()) => Math.max(0, num(sw?.accMs) + (swRunning(sw) ? Math.max(0, now - sw.startedAt) : 0));
export function swStart(sw, now = Date.now()) { return swRunning(sw) ? sw : { ...sw, startedAt: now }; }
export function swStop(sw, now = Date.now()) { return swRunning(sw) ? { ...sw, accMs: swElapsed(sw, now), startedAt: null } : sw; }
/** A lap while running: its own time since the last lap and the total, newest first. */
export function swLap(sw, now = Date.now()) {
  if (!swRunning(sw)) return sw;
  const total = swElapsed(sw, now);
  const laps = sw.laps || [];
  if (laps.length >= MAX_LAPS) return sw;
  const last = laps[0] ? laps[0].totalMs : 0;
  return { ...sw, laps: [{ n: laps.length + 1, lapMs: Math.max(0, total - last), totalMs: total }, ...laps] };
}
export const swReset = () => ({ ...BLANK_STOPWATCH, laps: [] });
export const swIsBlank = (sw) => !swRunning(sw) && !num(sw?.accMs) && !(sw?.laps || []).length;

/** The lap numbers of the fastest and the slowest lap; none until there are two laps that differ. */
export function lapStats(laps) {
  const list = (laps || []).filter((l) => l && Number.isFinite(l.lapMs));
  if (list.length < 2) return { best: null, worst: null };
  let best = list[0]; let worst = list[0];
  for (const l of list) { if (l.lapMs < best.lapMs) best = l; if (l.lapMs > worst.lapMs) worst = l; }
  if (best.lapMs === worst.lapMs) return { best: null, worst: null };
  return { best: best.n, worst: worst.n };
}
function normaliseSw(raw) {
  if (!raw || typeof raw !== 'object') return swReset();
  const laps = (Array.isArray(raw.laps) ? raw.laps : []).filter((l) => l && Number.isFinite(Number(l.lapMs)) && Number.isFinite(Number(l.totalMs)))
    .slice(0, MAX_LAPS).map((l) => ({ n: Math.round(num(l.n)), lapMs: Math.max(0, Math.round(num(l.lapMs))), totalMs: Math.max(0, Math.round(num(l.totalMs))) }));
  const startedAt = Number.isFinite(Number(raw.startedAt)) && Number(raw.startedAt) > 0 ? Math.round(Number(raw.startedAt)) : null;
  return { startedAt, accMs: Math.max(0, Math.round(num(raw.accMs))), laps };
}

/* ---------- what is kept ---------- */

export const BLANK_STATE = { timers: [], quick: [], sw: BLANK_STOPWATCH };

/** The stored value (a JSON string or an object) made safe: anything unreadable gives the empty state, a bad entry is dropped. */
export function normaliseState(raw) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  if (!v || typeof v !== 'object') return { timers: [], quick: [], sw: swReset() };
  const seen = new Set();
  const timers = (Array.isArray(v.timers) ? v.timers : []).map(normaliseTimer).filter((t) => t && !seen.has(t.id) && seen.add(t.id)).slice(0, MAX_TIMERS);
  const qseen = new Set();
  const quick = (Array.isArray(v.quick) ? v.quick : []).map(normaliseQuick).filter((q) => q && !qseen.has(q.id) && qseen.add(q.id)).slice(0, MAX_QUICK);
  const done = (Array.isArray(v.done) ? v.done : []).filter((d) => d && Number.isFinite(Number(d.at)) && Number(d.ms) >= MIN_MS).slice(-50);
  return { timers, quick, sw: normaliseSw(v.sw), ...(done.length ? { done } : {}) };
}
