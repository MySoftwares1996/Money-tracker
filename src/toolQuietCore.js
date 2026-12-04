/**
 * Per-tool quiet hours: a window (from - to, default off) in which that tool's own reminders are not shown. A reminder that
 * falls inside it is moved to the moment the window ends (so it is not lost); reminders that would pile up there are one.
 * Pure, so it is tested. Each tool keeps the setting beside its own data as `quiet: { enabled, from, to }`
 * (water.quiet, deliveries.quiet, medicines.quiet); the app-wide information-only quiet hours
 * (steps, update alerts) are in quietCore.js and are separate.
 */
export const TOOL_QUIET_DEFAULT = { enabled: false, from: '22:00', to: '07:00' };

const validTime = (hm) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(hm || ''));
const minutesOf = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
const pad = (n) => String(n).padStart(2, '0');
const norm = (hm) => { const [h, m] = String(hm).split(':'); return `${pad(Number(h))}:${m}`; };

/** The setting as stored (or undefined), each part checked: a bad time falls back to the default. */
export function toolQuietOf(raw) {
  const q = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: q.enabled === true,
    from: validTime(q.from) ? norm(q.from) : TOOL_QUIET_DEFAULT.from,
    to: validTime(q.to) ? norm(q.to) : TOOL_QUIET_DEFAULT.to,
  };
}

/** The setting with a change applied (and tidied). */
export const withQuiet = (raw, patch) => toolQuietOf({ ...toolQuietOf(raw), ...(patch || {}) });

/** True when the window is on and has a length (from and to differing). */
export const quietActive = (cfg) => { const q = toolQuietOf(cfg); return q.enabled && q.from !== q.to; };

/** True when `date` is inside the window. The window may run past midnight (22:00 - 07:00). From is included, to is not. */
export function inToolQuiet(cfg, date) {
  if (!quietActive(cfg)) return false;
  const q = toolQuietOf(cfg);
  const d = new Date(date);
  const m = d.getHours() * 60 + d.getMinutes();
  const a = minutesOf(q.from);
  const b = minutesOf(q.to);
  return a < b ? m >= a && m < b : m >= a || m < b;
}

/** `date` itself when it is outside the window, else the moment the window ends (a new Date; the input is not changed). */
export function shiftOutOfQuiet(cfg, date) {
  const d = new Date(date);
  if (!inToolQuiet(cfg, d)) return d;
  const q = toolQuietOf(cfg);
  const [h, m] = q.to.split(':').map(Number);
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m, 0, 0);
  if (end.getTime() <= d.getTime()) end.setDate(end.getDate() + 1);
  return end;
}

/** A list of dates with each moved out of the window, the same moment kept once, oldest first. */
export function shiftAllOutOfQuiet(cfg, dates) {
  const seen = new Set();
  const out = [];
  for (const x of dates) {
    const s = shiftOutOfQuiet(cfg, x);
    if (seen.has(s.getTime())) continue;
    seen.add(s.getTime());
    out.push(s);
  }
  return out.sort((a, b) => a - b);
}

/**
 * A repeating time of day (a daily 23:00 reminder) moved out of the window: { hour, minute, dayShift } where dayShift is 1
 * when the window ends after midnight (a weekly reminder then moves to the next weekday).
 */
export function shiftTimeOfDay(cfg, hour, minute) {
  const probe = new Date(2026, 0, 7, hour, minute, 0, 0);
  const s = shiftOutOfQuiet(cfg, probe);
  const day = Math.round((new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime() - new Date(2026, 0, 7).getTime()) / 86400000);
  return { hour: s.getHours(), minute: s.getMinutes(), dayShift: day };
}

/**
 * An OS notification trigger moved out of the window. `T` is the trigger-type table (Notifications.SchedulableTriggerInputTypes).
 * A dated trigger moves to the window's end; a daily / weekly / monthly one gets the end time (a weekly one the next weekday
 * when the end is after midnight; a monthly one the next day of the month). Other triggers are returned as they are.
 */
export function shiftTrigger(cfg, trigger, T) {
  if (!quietActive(cfg) || !trigger) return trigger;
  if (trigger.type === T.DATE) return { ...trigger, date: shiftOutOfQuiet(cfg, trigger.date) };
  if (trigger.hour == null || trigger.minute == null) return trigger;
  if (![T.DAILY, T.WEEKLY, T.MONTHLY].includes(trigger.type)) return trigger;
  const s = shiftTimeOfDay(cfg, trigger.hour, trigger.minute);
  const out = { ...trigger, hour: s.hour, minute: s.minute };
  if (trigger.type === T.WEEKLY && s.dayShift) out.weekday = ((trigger.weekday - 1 + s.dayShift) % 7) + 1;
  // A monthly one moves to the next day of the month too (23:00 on the 15th -> 07:00 on the 16th). Day 31 has no "next day"
  // in its own month, so it moves to the 1st (of the following month): later than asked, never earlier.
  if (trigger.type === T.MONTHLY && s.dayShift && trigger.day != null) out.day = trigger.day >= 31 ? 1 : trigger.day + s.dayShift;
  return out;
}

