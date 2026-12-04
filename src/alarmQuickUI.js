/**
 * Pure helpers for the Alarm Clock screen's interactive pieces: the quick-add chips, the big hour / minute
 * steppers with AM / PM, and the live countdown to the next alarm. No React here, so they are tested
 * (tests/suites/alarm-ui.mjs).
 */
const pad = (n) => String(n).padStart(2, '0');

/** One-tap alarms: `inMin` minutes from now, or a fixed time `at`. Each makes a one-time alarm. */
export const QUICK_ADDS = [
  { key: 'nap', text: '+5 min nap', inMin: 5, label: 'Nap' },
  { key: 'in20', text: '+20 min', inMin: 20 },
  { key: 'in60', text: '+1 h', inMin: 60 },
  { key: 'at6', text: '6:00', at: '06:00' },
  { key: 'at7', text: '7:00', at: '07:00' },
];

/**
 * The 'HH:MM' a quick chip stands for. "In N minutes" rounds up to the next whole minute, so "+5 min" never
 * rings after only 4 and a bit.
 */
export function quickTime(q, now = new Date()) {
  if (q?.at) return q.at;
  const ms = now.getTime() + (Number(q?.inMin) || 0) * 60000;
  const d = new Date(Math.ceil(ms / 60000) * 60000);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const split = (hm) => {
  const [h, m] = String(hm || '').split(':').map(Number);
  return [Number.isFinite(h) ? ((h % 24) + 24) % 24 : 0, Number.isFinite(m) ? ((m % 60) + 60) % 60 : 0];
};

/** '18:05' → { h12: 6, m: 5, pm: true, clock: '6:05', ampm: 'PM' }. */
export function to12(hm) {
  const [h, m] = split(hm);
  return { h12: ((h + 11) % 12) + 1, m, pm: h >= 12, clock: `${((h + 11) % 12) + 1}:${pad(m)}`, ampm: h < 12 ? 'AM' : 'PM' };
}

/** One step of the hour ('h') or minute ('m') stepper. Hours go round the day; minutes go round the hour. */
export function stepTime(hm, part, delta) {
  const [h, m] = split(hm);
  if (part === 'h') return `${pad((((h + delta) % 24) + 24) % 24)}:${pad(m)}`;
  return `${pad(h)}:${pad((((m + delta) % 60) + 60) % 60)}`;
}

/** Same clock time, the other half of the day. */
export function setPm(hm, pm) {
  const [h, m] = split(hm);
  const nh = pm ? (h < 12 ? h + 12 : h) : (h >= 12 ? h - 12 : h);
  return `${pad(nh)}:${pad(m)}`;
}

/** Sets the hour from a 12-hour number (1 to 12), keeping the minute and whether it is AM or PM. */
export function setHour12(hm, h12) {
  const [h, m] = split(hm);
  const n = ((Math.round(Number(h12)) - 1 + 12) % 12) + 1;
  return `${pad((n % 12) + (h >= 12 ? 12 : 0))}:${pad(m)}`;
}

/** Sets the minute to a round value (the :00 / :15 / :30 / :45 chips). */
export function setMinute(hm, minute) {
  const [h] = split(hm);
  return `${pad(h)}:${pad(((Number(minute) % 60) + 60) % 60)}`;
}

/**
 * The live countdown to `at`: days, hours, minutes and seconds left, and `share` - the part of a day still to go
 * (1 = a full day or more away, 0 = ringing now) for the ring round the hero.
 */
export function countdown(at, now = new Date()) {
  const ms = Math.max(0, (at ? at.getTime() : now.getTime()) - now.getTime());
  const sec = Math.floor(ms / 1000);
  return {
    ms,
    d: Math.floor(sec / 86400),
    h: Math.floor((sec % 86400) / 3600),
    m: Math.floor((sec % 3600) / 60),
    s: sec % 60,
    share: Math.min(1, ms / 86400000),
  };
}

/** The ring's centre: "1d 3h", "7h 20m", or "4:05" (minutes and seconds) in the last hour. */
export function countdownShort(c) {
  if (c.d) return `${c.d}d ${c.h}h`;
  if (c.h) return `${c.h}h ${pad(c.m)}m`;
  return `${c.m}:${pad(c.s)}`;
}

/** Monday-first week for the day dots: [day number (Sunday 0), letter]. */
export const WEEK_DOTS = [[1, 'M'], [2, 'T'], [3, 'W'], [4, 'T'], [5, 'F'], [6, 'S'], [0, 'S']];
