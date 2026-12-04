/**
 * Timer, round 2 - the maths only (tested in tests/suites/timer-plus.mjs):
 *  - typing a length on a keypad (digits fill from the right, like a phone's clock);
 *  - sequences: Pomodoro, HIIT, "repeat N times" and "every N hours" - one timer made of steps, each step's end booked
 *    ahead so it rings with the app closed;
 *  - the lengths you use most, the saved quick timers (now in the app's data, so they are in the backup), the focus history;
 *  - lap average and a lap list to share; how the ring is coloured near the end.
 */
import { MAX_MS, MIN_MS, clampMs, newId, makeTimer, remainingMs, isRunning, formatStopwatch, formatClock, durationParts, QUICK_MINUTES } from './timerCore';

const num = (x, d = 0) => (Number.isFinite(Number(x)) ? Number(x) : d);
const pad = (n) => String(n).padStart(2, '0');

/* ---------- keypad ---------- */

/** Up to six digits, read right to left as hh mm ss: '4500' is 45:00, '130' is 1:30. Extra minutes / seconds carry over (90 s is 1:30). */
export const KEYPAD_MAX = 6;
export const keypadPush = (digits, d) => (String(digits || '') + String(d)).replace(/[^0-9]/g, '').replace(/^0+/, '').slice(0, KEYPAD_MAX);
export const keypadBack = (digits) => String(digits || '').slice(0, -1);
export function msFromDigits(digits) {
  const s = String(digits || '').padStart(KEYPAD_MAX, '0').slice(-KEYPAD_MAX);
  const h = Number(s.slice(0, 2)); const m = Number(s.slice(2, 4)); const sec = Number(s.slice(4, 6));
  return clampMs((h * 3600 + m * 60 + sec) * 1000);
}
/** The keypad's digits as the screen shows them: 00h 45m 00s. */
export function keypadText(digits) {
  const s = String(digits || '').padStart(KEYPAD_MAX, '0').slice(-KEYPAD_MAX);
  return { h: s.slice(0, 2), m: s.slice(2, 4), s: s.slice(4, 6) };
}
/** A length back as keypad digits (to start the keypad from the last length used). */
export function digitsFromMs(ms) {
  const total = Math.round(clampMs(ms) / 1000);
  return `${pad(Math.floor(total / 3600))}${pad(Math.floor((total % 3600) / 60))}${pad(total % 60)}`.replace(/^0+/, '');
}

/* ---------- colours, icons ---------- */

export const COLOURS = ['accent', 'ok', 'warn', 'danger', 'indigo', 'pink'];
export const cleanColour = (c) => (COLOURS.includes(c) ? c : 'accent');

/** How the ring is drawn: 'last' in the final 10 seconds, 'warn' in the last 10% (from a minute up), else 'normal'. */
export function ringTone(t, now = Date.now()) {
  if (!isRunning(t)) return 'normal';
  const left = remainingMs(t, now);
  if (left <= 0) return 'normal';
  if (left <= 10000) return 'last';
  if (t.totalMs >= 60000 && left <= t.totalMs * 0.1) return 'warn';
  return 'normal';
}

/* ---------- restart ---------- */

/** The same timer from the start again, running now (Restart on a finished timer): a sequence starts at its first step. */
export function restartTimer(t, now = Date.now()) {
  if (!t) return t;
  return { ...t, endAt: now + t.baseMs, leftMs: null, totalMs: t.baseMs, seen: false };
}

/* ---------- sequences ---------- */

export const MAX_STEPS = 60;
const cleanStep = (s) => ({ label: String(s?.label || '').trim().slice(0, 30), ms: Math.max(MIN_MS, clampMs(s?.ms)), ring: s?.ring === 'beep' ? 'beep' : 'alarm' });
export const cleanSteps = (steps) => (Array.isArray(steps) ? steps : []).filter((s) => s && num(s.ms) >= MIN_MS).slice(0, MAX_STEPS).map(cleanStep);
const sumMs = (steps) => steps.reduce((a, s) => a + s.ms, 0);

/** A timer made of steps (each with a label and how its end sounds: 'alarm' rings full screen, 'beep' is a short notice). */
export function makeSequence({ id, name, icon, colour, steps, kind = 'sequence' }, now = Date.now()) {
  const list = cleanSteps(steps);
  if (!list.length) return null;
  const total = Math.min(MAX_MS, sumMs(list));
  const t = makeTimer({ id: id || newId(), name, icon, ms: total }, now);
  return { ...t, steps: list, kind, colour: cleanColour(colour) };
}

/** Pomodoro: work and short breaks, a long break after the last round. */
export function pomodoroSteps({ work = 25, short = 5, long = 15, rounds = 4 } = {}) {
  const out = [];
  const n = Math.max(1, Math.min(12, Math.round(num(rounds, 4))));
  for (let i = 1; i <= n; i++) {
    out.push({ label: `Focus ${i}/${n}`, ms: num(work, 25) * 60000, ring: 'alarm' });
    out.push(i < n ? { label: 'Short break', ms: num(short, 5) * 60000, ring: 'alarm' } : { label: 'Long break', ms: num(long, 15) * 60000, ring: 'alarm' });
  }
  return out;
}
/** HIIT: work and rest in seconds, a beep between them and the full ring at the very end. */
export function hiitSteps({ work = 40, rest = 20, rounds = 8 } = {}) {
  const out = [];
  const n = Math.max(1, Math.min(30, Math.round(num(rounds, 8))));
  for (let i = 1; i <= n; i++) {
    out.push({ label: `Work ${i}/${n}`, ms: num(work, 40) * 1000, ring: 'beep' });
    if (i < n) out.push({ label: 'Rest', ms: num(rest, 20) * 1000, ring: 'beep' });
  }
  return out;
}
/** The same length again and again ("repeat 3 times", or every 2 hours 4 times), each end ringing. */
export function repeatSteps(ms, times, label = '') {
  const n = Math.max(1, Math.min(24, Math.round(num(times, 1))));
  return Array.from({ length: n }, (_, i) => ({ label: `${label ? `${label} ` : ''}${i + 1}/${n}`.trim(), ms, ring: 'alarm' }));
}

/**
 * Where a sequence is: { idx, step, stepLeft, stepMs, count } - the step running at `now` and what is left of it. For a
 * timer without steps it is one step. Null for nothing.
 */
export function stepAt(t, now = Date.now()) {
  if (!t) return null;
  const steps = t.steps && t.steps.length ? t.steps : [{ label: '', ms: t.baseMs, ring: 'alarm' }];
  // Walked from the end: the later steps keep their lengths, so time added (+1 min) goes to the step running now.
  const left = remainingMs(t, now);
  let after = 0;                                   // the length of the steps after step i
  for (let i = steps.length - 1; i >= 0; i--) {
    if (i === 0 || left <= after + steps[i].ms) {
      const stepLeft = Math.max(0, left - after);
      return { idx: i, step: steps[i], stepLeft, stepMs: Math.max(steps[i].ms, stepLeft), count: steps.length };
    }
    after += steps[i].ms;
  }
  return null;
}

/** The ends of every step but the last, while running: [{ at, idx, label, next, ring }] (the last is the timer's own end). */
export function boundaries(t) {
  if (!isRunning(t) || !t.steps || t.steps.length < 2) return [];
  const out = [];
  let after = 0;
  for (let i = t.steps.length - 1; i >= 1; i--) {
    after += t.steps[i].ms;
    out.unshift({ at: t.endAt - after, idx: i - 1, label: t.steps[i - 1].label, next: t.steps[i].label, ring: t.steps[i - 1].ring });
  }
  return out;
}

/* ---------- the lengths used most ---------- */

/** One more use of a length (rounded to the second), kept to the 30 used most. */
export function noteUsage(usage = {}, ms) {
  const k = String(Math.round(clampMs(ms) / 1000) * 1000);
  if (Number(k) < MIN_MS) return usage;
  const next = { ...(usage || {}), [k]: (Number(usage?.[k]) || 0) + 1 };
  const keep = Object.entries(next).sort((a, b) => b[1] - a[1]).slice(0, 30);
  return Object.fromEntries(keep);
}
/** The quick-start chips: the `n` lengths used most (at least twice), topped up with the usual ones, shortest first. */
export function chipLengths(usage = {}, n = 6) {
  const used = Object.entries(usage || {}).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0])).map(([k]) => Number(k));
  const out = [...new Set([...used, ...QUICK_MINUTES.map((m) => m * 60000)])].slice(0, n);
  return out.sort((a, b) => a - b);
}

/* ---------- saved quick timers (in the app's data) ---------- */

export const MAX_SAVED = 20;
const cleanName = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, 40);
export function cleanQuick(q) {
  if (!q || !q.id || /[^a-zA-Z0-9]/.test(String(q.id))) return null;
  const steps = cleanSteps(q.steps);
  const ms = steps.length ? sumMs(steps) : Math.max(MIN_MS, clampMs(q.ms));
  if (!(ms >= MIN_MS)) return null;
  return { id: String(q.id), name: cleanName(q.name), icon: q.icon || '⏱️', colour: cleanColour(q.colour), ms, ...(steps.length ? { steps, kind: q.kind || 'sequence' } : {}), ...(Number(q.snoozeMin) > 0 ? { snoozeMin: Math.min(60, Math.round(Number(q.snoozeMin))) } : {}) };
}
export const quickList = (tm) => (Array.isArray(tm?.quick) ? tm.quick : []).map(cleanQuick).filter(Boolean);
/** The saved ones with the old phone-only ones added once (from before they moved into the app's data). */
export function mergeQuick(saved = [], legacy = []) {
  const ids = new Set(saved.map((q) => q.id));
  return [...saved, ...(legacy || []).map(cleanQuick).filter((q) => q && !ids.has(q.id))].slice(0, MAX_SAVED);
}
export const addQuick = (list, q) => (list.length >= MAX_SAVED ? null : [...list, cleanQuick({ ...q, id: q.id || newId() })].filter(Boolean));
export const updateQuick = (list, id, patch) => list.map((q) => (q.id === id ? cleanQuick({ ...q, ...patch, id }) || q : q));
export const removeQuick = (list, id) => list.filter((q) => q.id !== id);
/** One place earlier (-1) or later (+1) in the list. */
export function moveQuick(list, id, dir) {
  const i = list.findIndex((q) => q.id === id);
  const j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/* ---------- focus history ---------- */

export const HISTORY_DAYS = 120;
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** A finished timer, kept as { at, label, ms } (no more than 120 days, at most 2,000). Same `id` twice is kept once. */
export function logFocus(history = [], { id, at = Date.now(), label = '', ms = 0 } = {}, now = Date.now()) {
  const len = Math.round(clampMs(ms));
  if (!(len >= MIN_MS)) return history;
  if (id && (history || []).some((h) => h.id === id)) return history;
  const cut = now - HISTORY_DAYS * 86400000;
  return [...(history || []).filter((h) => h && h.at >= cut), { id: id || newId(), at: Math.round(num(at, now)), label: cleanName(label) || 'Timer', ms: len }].slice(-2000);
}
/** This week and the run of days with any finished timer: { total, byLabel: [{ label, ms }], days: [{ key, ms }], streak }. */
export function focusWeek(history = [], now = new Date()) {
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i)); return { key: dayKey(d), ms: 0 }; });
  const at = Object.fromEntries(days.map((d, i) => [d.key, i]));
  const labels = {};
  const any = new Set();
  for (const h of history || []) {
    const k = dayKey(new Date(h.at));
    any.add(k);
    if (at[k] == null) continue;
    days[at[k]].ms += h.ms;
    labels[h.label] = (labels[h.label] || 0) + h.ms;
  }
  let streak = 0;
  for (let i = 0; i < 400; i++) {
    const k = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
    if (any.has(k)) streak++;
    else if (i === 0) continue;
    else break;
  }
  return { total: days.reduce((s, d) => s + d.ms, 0), byLabel: Object.entries(labels).map(([label, ms]) => ({ label, ms })).sort((a, b) => b.ms - a.ms), days, streak };
}

/* ---------- laps ---------- */

export function lapAverage(laps = []) {
  const l = (laps || []).filter((x) => Number.isFinite(x?.lapMs));
  return l.length ? Math.round(l.reduce((s, x) => s + x.lapMs, 0) / l.length) : 0;
}
/** The laps as plain text to share, oldest first, with the fastest and the average. */
export function lapsText(laps = [], total = 0) {
  const l = [...(laps || [])].sort((a, b) => a.n - b.n);
  if (!l.length) return '';
  const best = l.reduce((b, x) => (x.lapMs < b.lapMs ? x : b));
  const lines = l.map((x) => `Lap ${x.n}  ${formatStopwatch(x.lapMs)}  (${formatStopwatch(x.totalMs)})${x.n === best.n && l.length > 1 ? '  fastest' : ''}`);
  return [`Stopwatch ${formatStopwatch(total || l[l.length - 1].totalMs)}`, ...lines, `Average lap ${formatStopwatch(lapAverage(l))}`].join('\n');
}

/* ---------- words ---------- */

/** "4:35 pm": when a running timer will end, in the phone's time. */
export const endsAt = (t, now = Date.now()) => (isRunning(t) ? new Date(now + remainingMs(t, now)).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
export const lengthLabel = (ms) => durationParts(ms).map((p) => `${p.n} ${p.unit}`).join(' ');
export const clockOf = formatClock;
