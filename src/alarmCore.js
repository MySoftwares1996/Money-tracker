/**
 * Alarm clock: wake-up and other alarms at a time, once or on chosen days of the week, ringing through the
 * app's full-screen alarm (modules/native-tools: rings until Snooze or Done, also when the phone is locked).
 * Pure, so it is tested; src/alarmNotify.js books them and src/screens/Alarms.js is the screen.
 *
 * Stored at db.alarms: { items: [{ id, time: 'HH:MM', days: [0-6] (Sunday 0; empty = once), label, enabled,
 * skip: 'YYYY-MM-DD' | null (that day's ring is skipped), onceOn: 'YYYY-MM-DD' | null (the day a one-time alarm
 * rings, set when it is switched on) }] }.
 * A booked alarm's id is `alarm:<alarmId>:<YYYYMMDDHHMM>`, or `alarm:<alarmId>:snooze-<ms>` for a snooze.
 */
import { uid } from './storeCore';
import { parseRepeat, clockDaysFor } from './ringActions';

import { DEFAULT_SNOOZE_MIN, SNOOZE_CHOICES, snoozeMinOf } from './snooze';
export { SNOOZE_CHOICES, snoozeMinOf };
export const SNOOZE_MIN = DEFAULT_SNOOZE_MIN;   // the default; each alarm can choose its own (snoozeMin)
export const HORIZON_DAYS = 14;        // booked this far ahead (so they ring even if the app is not opened for days); re-booked on every open
/**
 * How important an alarm is. It colours the full-screen ringing screen (the native screen reads it from the `~p0`..`~p3`
 * ending of the booked id; an older build ignores that ending and rings in its usual navy) and the alarm's row.
 */
export const PRIORITIES = [
  { key: 'low', n: 0, label: 'Low', icon: '🟢', tone: 'ok' },
  { key: 'normal', n: 1, label: 'Normal', icon: '🔵', tone: 'accent' },
  { key: 'high', n: 2, label: 'High', icon: '🟠', tone: 'warn' },
  { key: 'critical', n: 3, label: 'Critical', icon: '🔴', tone: 'danger' },
];
export const priorityOf = (a) => PRIORITIES.find((p) => p.key === a?.priority) || PRIORITIES[1];
export const NOTE_MAX = 160;
/** The sounds an alarm can have of its own (the app's bundled ones; 'default' = the app-wide choice, which is the app's Bell unless changed; 'system' = the phone's own alarm sound). */
export const ALARM_SOUNDS = ['default', 'system', 'calm', 'dawn', 'chime', 'bell', 'ping', 'drop', 'alarm'];
export const ALARM_VOLUMES = [0, 50, 75, 100];     // an alarm's own volume floor in percent; 0 = the app-wide setting
const soundOf = (a) => (ALARM_SOUNDS.includes(a?.sound) ? a.sound : 'default');
const volumeOf = (a) => (ALARM_VOLUMES.includes(Number(a?.volume)) ? Number(a.volume) : 0);
/** The ~t<sound> ~v<volume> ending of a booked id (nothing when both are the app-wide ones); the phone reads them from the id. */
export const soundTokens = (a) => `${soundOf(a) !== 'default' ? `~t${soundOf(a)}` : ''}${volumeOf(a) ? `~v${volumeOf(a)}` : ''}`;
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const PRESETS = [
  { key: 'once', label: 'Once', days: [] },
  { key: 'daily', label: 'Every day', days: [0, 1, 2, 3, 4, 5, 6] },
  { key: 'weekdays', label: 'Mon-Fri', days: [1, 2, 3, 4, 5] },
  { key: 'mon-sat', label: 'Mon-Sat', days: [1, 2, 3, 4, 5, 6] },
  { key: 'weekend', label: 'Weekend', days: [0, 6] },
];

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const stamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`;
const items = (state) => (state && Array.isArray(state.items) ? state.items : []);

function parseTime(hm) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(hm || '').trim());
  return m ? { h: Number(m[1]), m: Number(m[2]) } : null;
}

const at = (date, t) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), t.h, t.m, 0, 0);

/** The day a one-time alarm set at `time` rings: today if that time is still ahead, otherwise tomorrow. */
export function onceDay(time, now = new Date()) {
  const t = parseTime(time);
  if (!t) return null;
  const today = at(now, t);
  return dayKey(today.getTime() > now.getTime() ? today : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
}

/** The skipped day while its ring is still ahead; one already passed counts as no skip. */
export function skipOf(alarm, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(alarm?.skip || ''));
  const t = parseTime(alarm?.time);
  if (!m || !t) return null;
  return at(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), t).getTime() > now.getTime() ? alarm.skip : null;
}

/** A cleaned alarm, or { error }. `now` fixes the day of a one-time alarm. */
export function makeAlarm(input = {}, now = new Date(), id = input.id) {
  const t = parseTime(input.time);
  if (!t) return { error: 'Set a time' };
  const time = `${pad(t.h)}:${pad(t.m)}`;
  const days = [...new Set((input.days || []).map(Number).filter((d) => d >= 0 && d <= 6))].sort();
  const enabled = input.enabled !== false;
  return {
    alarm: {
      id: id || uid(), time, days, label: String(input.label || '').trim().slice(0, 60), enabled,
      snoozeMin: snoozeMinOf(input), note: String(input.note || '').trim().slice(0, NOTE_MAX), sound: soundOf(input), volume: volumeOf(input), notify: input.notify === true, priority: PRIORITIES.some((p) => p.key === input.priority) ? input.priority : 'normal',
      skip: enabled && days.length ? skipOf({ ...input, time }, now) : null, onceOn: !days.length && enabled ? onceDay(time, now) : null,
    },
  };
}

/** Switched on or off; a one-time alarm switched on rings at its next time. */
export function setEnabled(alarm, enabled, now = new Date()) {
  return { ...alarm, enabled, skip: enabled ? alarm.skip : null, onceOn: enabled && !(alarm.days || []).length ? onceDay(alarm.time, now) : null };
}

/** The alarm's ring times from `now` over `days` days, soonest first (skipped day and finished one-time left out). */
export function ringTimes(alarm, now = new Date(), days = HORIZON_DAYS) {
  if (!alarm?.enabled) return [];
  const t = parseTime(alarm.time);
  if (!t) return [];
  const out = [];
  const repeat = (alarm.days || []).length > 0;
  for (let i = 0; i <= days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const when = at(d, t);
    if (when.getTime() <= now.getTime()) continue;
    const k = dayKey(d);
    if (alarm.skip === k) continue;
    if (repeat ? alarm.days.includes(d.getDay()) : alarm.onceOn === k) out.push(when);
  }
  return out;
}

/** What the ringing screen says under the title: the purpose first, then the time and how important it is. */
export function ringBody(a) {
  const p = priorityOf(a);
  const line = `${a.time} · ${p.label} priority`;
  return a?.note ? `${a.note}\n\n${line}` : `${line} · Snooze ${snoozeMinOf(a)} min or Done`;
}

/** Everything to book now: [{ id, at, title, body, alarmId }]. */
export function bookingPlan(state, now = new Date(), days = HORIZON_DAYS) {
  const plan = [];
  for (const a of items(state)) {
    for (const when of ringTimes(a, now, days)) {
      plan.push({ id: `alarm:${a.id}:${stamp(when)}~p${priorityOf(a).n}~s${snoozeMinOf(a)}${soundTokens(a)}`, at: when, alarmId: a.id, title: `⏰ ${a.label || 'Alarm'}`, body: ringBody(a), notify: a.notify === true });
    }
  }
  return plan.sort((x, y) => x.at - y.at);
}

/** The alarm a booked id belongs to, or null. */
export function alarmIdOf(bookedId) {
  const m = /^alarm:([^:]+):/.exec(String(bookedId || ''));
  return m ? m[1] : null;
}

/** The next ring of any alarm: { alarm, at } or null. */
export function nextRing(state, now = new Date()) {
  let best = null;
  for (const a of items(state)) {
    const when = ringTimes(a, now, 8)[0];
    if (when && (!best || when < best.at)) best = { alarm: a, at: when };
  }
  return best;
}

/** "in 7 h 20 min", "in 45 min". */
export function untilText(when, now = new Date()) {
  const mins = Math.max(1, Math.ceil((when.getTime() - now.getTime()) / 60000));
  const d = Math.floor(mins / 1440); const h = Math.floor((mins % 1440) / 60); const m = mins % 60;
  return `in ${[d ? `${d} d` : '', h ? `${h} h` : '', m && !d ? `${m} min` : ''].filter(Boolean).join(' ') || '1 min'}`;
}

/** "Mon-Fri", "Every day", "Once", "Tomorrow", or the day names; "· 🔔" after it when the alarm comes as a notification. */
export const daysText = (alarm, now = new Date()) => `${daysTextBase(alarm, now)}${alarm?.notify ? ' · 🔔' : ''}`;
function daysTextBase(alarm, now = new Date()) {
  const days = alarm.days || [];
  if (!days.length) {
    if (!alarm.enabled || !alarm.onceOn) return 'Once';
    return alarm.onceOn === dayKey(now) ? 'Today' : alarm.onceOn === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)) ? 'Tomorrow' : alarm.onceOn;
  }
  const p = PRESETS.find((x) => x.days.length && x.days.join() === [...days].sort().join());
  return p ? p.label : [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_NAMES[d]).join(', ');
}

/** Skips (or un-skips) the next ring only. */
export function toggleSkipNext(alarm, now = new Date()) {
  if (skipOf(alarm, now)) return { ...alarm, skip: null };
  const next = ringTimes(alarm, now, 8)[0];
  return next ? { ...alarm, skip: dayKey(next) } : alarm;
}

/**
 * After the alarm rang and Done or Snooze was pressed: a one-time alarm is switched off on Done; Snooze returns
 * the time to ring again. Returns { state, snoozeAt }.
 */
export function afterRing(state, bookedId, action, now = new Date()) {
  const id = alarmIdOf(bookedId);
  const list = items(state);
  const a = list.find((x) => x.id === id);
  if (!a) return { state, snoozeAt: null };
  if (action === 'SNOOZE') return { state, snoozeAt: new Date(now.getTime() + snoozeMinOf(a) * 60000) };
  // "To notification" on the alarm screen: from now on this alarm comes as a notification (booked by src/alarmNotify.js), not a ring.
  if (action === 'NOTIFY') return { state: { ...state, items: list.map((x) => (x.id === id ? { ...x, notify: true } : x)) }, snoozeAt: null };
  // "Repeat" on the alarm screen: REPEAT<code> sets the weekdays it rings on. Never: it just rang, so a one-time alarm is finished (switched off).
  const rep = parseRepeat(action);
  if (rep) {
    const days = clockDaysFor(rep);
    if (!days) return { state, snoozeAt: null };
    return { state: { ...state, items: list.map((x) => (x.id === id ? { ...x, days, skip: days.length ? skipOf({ ...x, days }, now) : null, onceOn: null, enabled: days.length > 0 } : x)) }, snoozeAt: null };
  }
  if (action === 'DONE' && !(a.days || []).length) {
    return { state: { ...state, items: list.map((x) => (x.id === id ? { ...x, enabled: false, onceOn: null } : x)) }, snoozeAt: null };
  }
  return { state, snoozeAt: null };
}

/* ---------- bedtime reminder ---------- */

const DEFAULT_BEDTIME = { enabled: false, hours: 8 };
export const SLEEP_HOURS = [6, 7, 8, 9];
export const BEDTIME_KIND = 'bedtime';

export const bedtimeOf = (state) => {
  const b = state?.bedtime || {};
  return { enabled: b.enabled === true, hours: SLEEP_HOURS.includes(Number(b.hours)) ? Number(b.hours) : DEFAULT_BEDTIME.hours };
};

/**
 * "Go to sleep now to get 8 hours": one notice per morning, `hours` before that morning's first alarm, for the next
 * `days` days. Only the future ones. [{ at, ringAt, hours, title, body }].
 */
export function bedtimePlan(state, now = new Date(), days = 3) {
  const b = bedtimeOf(state);
  if (!b.enabled) return [];
  const firstOfDay = new Map();
  for (const a of items(state)) {
    for (const when of ringTimes(a, now, days + 1)) {
      const k = dayKey(when);
      if (!firstOfDay.has(k) || when < firstOfDay.get(k)) firstOfDay.set(k, when);
    }
  }
  const out = [];
  for (const ringAt of [...firstOfDay.values()].sort((x, y) => x - y)) {
    const sleepAt = new Date(ringAt.getTime() - b.hours * 3600000);
    if (sleepAt.getTime() <= now.getTime() + 60000) continue;
    const hm = `${((ringAt.getHours() + 11) % 12) + 1}:${String(ringAt.getMinutes()).padStart(2, '0')} ${ringAt.getHours() < 12 ? 'AM' : 'PM'}`;
    out.push({ at: sleepAt, ringAt, hours: b.hours, title: '😴 Time to sleep', body: `Go to sleep now to get ${b.hours} hours before your ${hm} alarm.` });
  }
  return out;
}

/* ---------- ringing options, phone-settings check, diary ---------- */

export const RAMP_CHOICES = [0, 15, 30, 60];          // seconds for the volume to rise from quiet; 0 = full at once
export const MIN_VOLUME_CHOICES = [0, 50, 75, 100];   // floor for the alarm volume in percent; 0 = leave as set
export const GIVE_UP_CHOICES = [5, 10, 20, 30];       // minutes an unanswered alarm rings before it gives up
export const RE_RING_DELAY_CHOICES = [5, 10, 15];     // minutes after giving up that the one extra ring comes
export const MISSED_HOURS_CHOICES = [6, 12, 24];      // an alarm missed with the phone off is reported for this many hours
export const CHALLENGES = ['none', 'math', 'shake'];   // what must be done before Done works: nothing, a small sum, or shaking the phone
const DEFAULT_RING_OPTIONS = { rampSeconds: 0, minVolumePct: 50, reRing: false, giveUpMinutes: 10, reRingMinutes: 5, missedHours: 12, challenge: 'none', wakeCheck: false, ringMissedOnBoot: false, challengeMedicine: false };

/** The ringing options stored at db.alarms.options, each clamped to a choice that exists. */
export function ringOptionsOf(state) {
  const o = state?.options || {};
  const near = (v, list, d) => (list.includes(Number(v)) ? Number(v) : d);
  return {
    rampSeconds: near(o.rampSeconds, RAMP_CHOICES, DEFAULT_RING_OPTIONS.rampSeconds),
    // At least half volume (1.2.1) unless the person picked a volume themselves: a 0 saved before 1.2.1 came with any other
    // alarm setting, so it is the old default and not a choice.
    minVolumePct: o.volumeChosen === true || Number(o.minVolumePct) > 0 ? near(o.minVolumePct, MIN_VOLUME_CHOICES, DEFAULT_RING_OPTIONS.minVolumePct) : DEFAULT_RING_OPTIONS.minVolumePct,
    volumeChosen: o.volumeChosen === true,
    reRing: o.reRing === true,
    giveUpMinutes: near(o.giveUpMinutes, GIVE_UP_CHOICES, DEFAULT_RING_OPTIONS.giveUpMinutes),
    reRingMinutes: near(o.reRingMinutes, RE_RING_DELAY_CHOICES, DEFAULT_RING_OPTIONS.reRingMinutes),
    missedHours: near(o.missedHours, MISSED_HOURS_CHOICES, DEFAULT_RING_OPTIONS.missedHours),
    challenge: CHALLENGES.includes(o.challenge) ? o.challenge : 'none',
    wakeCheck: o.wakeCheck === true,
    ringMissedOnBoot: o.ringMissedOnBoot === true,
    challengeMedicine: o.challengeMedicine === true,
  };
}

/**
 * Phone settings that can make an alarm late or silent, as a list of { key, text, fix } the screen shows.
 * `perm` = { exact, full } from the permission checks, `health` = the native getAlarmHealth (null on an older build).
 * fix is 'exact' | 'full' | 'battery' | 'notifications' | 'sound' | 'dnd' (which settings screen helps) or '' (nothing to open).
 */
export function healthIssues(perm = {}, health = null) {
  const out = [];
  if (perm.exact === false) out.push({ key: 'exact', text: 'Exact alarms are blocked, so an alarm can ring late.', fix: 'exact' });
  if (perm.full === false) out.push({ key: 'full', text: 'Full-screen alerts are off, so a ringing alarm shows only as a notification.', fix: 'full' });
  if (!health) return out;
  if (health.batteryUnrestricted === false) out.push({ key: 'battery', text: 'Battery optimisation is on for this app. Some phones stop or mute it overnight; set it to Unrestricted / Don\'t optimise.', fix: 'battery' });
  if (health.notificationsOn === false) out.push({ key: 'notifications', text: 'Notifications are off for this app, so the ringing alarm cannot show.', fix: 'notifications' });
  const max = Number(health.alarmVolumeMax) || 0;
  if (max > 0 && Number(health.alarmVolume) === 0) out.push({ key: 'volume', text: 'The phone\'s alarm volume is at zero. Raise it in Settings > Sound > Alarm volume, or choose a volume floor below.', fix: 'sound' });
  if (health.sound === 'silent') out.push({ key: 'silent', text: 'The alarm sound is set to Silent in the app.', fix: '' });
  // 1 = all sounds allowed, 4 = alarms only (alarms get through); 2 / 3 / 0 can hold an alarm back on some phones.
  if (health.dndFilter === 3) out.push({ key: 'dnd', text: 'Do Not Disturb is set to "total silence", which also blocks alarms.', fix: 'dnd' });
  return out;
}

/** The diary lines for the screen: newest first, each { when: 'HH:MM:SS', day: 'YYYY-MM-DD', msg }. */
export function logLines(entries = []) {
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => e && Number.isFinite(Number(e.at)))
    .map((e) => {
      const d = new Date(Number(e.at));
      return { when: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`, day: dayKey(d), msg: String(e.msg || '') };
    })
    .reverse();
}

/** The text sent when someone shares what a silent alarm did: the diary, the phone's settings and the options. */
export function diaryText(lines = [], health = null, options = null, env = {}) {
  const out = ['Alarm report', `App ${env.version || '?'} · Android ${env.android || '?'} · ${env.device || '?'}`];
  if (health) out.push(`Phone: alarm volume ${health.alarmVolume}/${health.alarmVolumeMax}, battery ${health.batteryUnrestricted ? 'unrestricted' : 'optimised'}, notifications ${health.notificationsOn ? 'on' : 'off'}, Do Not Disturb filter ${health.dndFilter}, sound ${health.sound}`);
  if (options) out.push(`Options: volume rise ${options.rampSeconds}s, volume floor ${options.minVolumePct}%, extra ring ${options.reRing ? 'on' : 'off'}, give up ${options.giveUpMinutes} min`);
  out.push('', ...(lines.length ? lines.map((l) => `${l.day} ${l.when} ${l.msg}`) : ['(the alarm has written nothing yet)']));
  return out.join('\n');
}


/* ---------- history: what each alarm did ---------- */

/** One word per outcome, as the phone writes it. */
const OUTCOME_TEXT = { rang: 'rang', snoozed: 'snoozed', done: 'done', missed: 'not answered', 'missed-boot': 'missed (phone off)', 'wake-check': 'wake-up check answered' };

/**
 * The last `days` days of the phone's alarm history: [{ day, rang, snoozed, done, missed }] newest first, and the totals
 * the screen words as "You snoozed 4 times this week".
 */
export function historySummary(entries = [], now = new Date(), days = 7) {
  const list = Array.isArray(entries) ? entries : [];
  const rows = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    rows.push({ day: dayKey(d), rang: 0, snoozed: 0, done: 0, missed: 0 });
  }
  const byDay = new Map(rows.map((r) => [r.day, r]));
  for (const e of list) {
    if (!e || !Number.isFinite(Number(e.at))) continue;
    const r = byDay.get(dayKey(new Date(Number(e.at))));
    if (!r) continue;
    if (e.outcome === 'rang') r.rang++;
    else if (e.outcome === 'snoozed') r.snoozed++;
    else if (e.outcome === 'done' || e.outcome === 'wake-check') r.done++;
    else if (e.outcome === 'missed' || e.outcome === 'missed-boot') r.missed++;
  }
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  const totals = { rang: sum('rang'), snoozed: sum('snoozed'), done: sum('done'), missed: sum('missed') };
  const parts = [];
  if (totals.snoozed) parts.push(`You snoozed ${totals.snoozed} time${totals.snoozed === 1 ? '' : 's'} this week`);
  if (totals.missed) parts.push(`${totals.missed} alarm${totals.missed === 1 ? ' was' : 's were'} not answered`);
  if (!parts.length && totals.rang) parts.push(`${totals.done} alarm${totals.done === 1 ? '' : 's'} answered with Done, no snoozes`);
  return { rows, totals, line: parts.join(' · ') || 'No alarms rang this week yet.' };
}

/** The history entries as lines, newest first: { when: 'DD-MM HH:MM', text }. */
export function historyLines(entries = []) {
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => e && Number.isFinite(Number(e.at)))
    .map((e) => {
      const d = new Date(Number(e.at));
      return { when: `${pad(d.getDate())}-${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`, text: `${e.label || 'Alarm'} · ${OUTCOME_TEXT[e.outcome] || e.outcome}` };
    })
    .reverse();
}

/* ---------- sleep log ---------- */

const HOUR = 3600000;
const SLEEP_LOG_MAX = 80;

/** db.alarms.sleep = { logs: [{ kind: 'bed' | 'wake', at: ms }] }; a new log is added (the newest SLEEP_LOG_MAX are kept). */
export function addSleepLog(state, kind, at = Date.now()) {
  if (kind !== 'bed' && kind !== 'wake') return state;
  const logs = [...(state?.sleep?.logs || []), { kind, at: Number(at) }].filter((l) => Number.isFinite(l.at)).sort((a, b) => a.at - b.at).slice(-SLEEP_LOG_MAX);
  return { ...(state || { items: [] }), sleep: { logs } };
}

/**
 * Nights slept: each wake-up (a "I'm up" tap, else the first Done of that morning from the alarm history) paired with the
 * latest bedtime log 3 to 16 hours before it. [{ day, bed, wake, hours }] newest first, for the last `days` days.
 */
export function sleepNights(state, history = [], now = new Date(), days = 7) {
  const logs = (state?.sleep?.logs || []).filter((l) => l && Number.isFinite(Number(l.at)));
  const wakes = new Map();
  for (const l of logs) if (l.kind === 'wake') { const k = dayKey(new Date(l.at)); if (!wakes.has(k) || l.at < wakes.get(k)) wakes.set(k, l.at); }
  for (const e of Array.isArray(history) ? history : []) {
    if (!e || e.outcome !== 'done' || !Number.isFinite(Number(e.at))) continue;
    const k = dayKey(new Date(e.at));
    if (!wakes.has(k)) wakes.set(k, Number(e.at));        // a manual "I'm up" for that day wins over an alarm Done
  }
  const beds = logs.filter((l) => l.kind === 'bed').map((l) => l.at);
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = dayKey(d);
    const wake = wakes.get(k);
    if (!wake) continue;
    const bed = [...beds].reverse().find((b) => wake - b >= 3 * HOUR && wake - b <= 16 * HOUR);
    if (bed) out.push({ day: k, bed, wake, hours: Math.round(((wake - bed) / HOUR) * 10) / 10 });
  }
  return out;
}

/** { nights, avg, line } for the screen; avg is in hours or null. */
export function sleepSummary(nights = []) {
  if (!nights.length) return { nights, avg: null, line: 'Tap "Going to sleep" at bedtime and "I\'m up" in the morning (or just press Done on your alarm) to see your sleep here.' };
  const avg = Math.round((nights.reduce((n, x) => n + x.hours, 0) / nights.length) * 10) / 10;
  return { nights, avg, line: `Average ${avg} h over ${nights.length} night${nights.length === 1 ? '' : 's'}` };
}

/**
 * Asleep or awake right now, for the one Sleep button: { asleep, since } - asleep while the newest log is a bedtime of the last 16 hours
 * (then the button says "I'm up"), awake otherwise (it says "Going to sleep"). Pure.
 */
export function sleepMode(state, now = Date.now()) {
  const logs = (state?.sleep?.logs || []).filter((l) => l && Number.isFinite(Number(l.at)) && Number(l.at) <= Number(now));
  const last = logs[logs.length - 1];
  const asleep = !!last && last.kind === 'bed' && Number(now) - Number(last.at) < 16 * 3600 * 1000;
  return { asleep, since: asleep ? Number(last.at) : null };
}
