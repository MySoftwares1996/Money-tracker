/**
 * The two answers the ringing alarm screen added for alarms (pure, tested in tests/suites/alarm-symbols.mjs):
 *  - "To notification": NOTIFY. An alarm-clock alarm keeps `notify: true` and is booked as a notification from then on
 *    (src/alarmCore.js, src/alarmNotify.js).
 *  - "Repeat": REPEAT<code>, noted by the phone while the app is closed:
 *      N never   D every day   W weekdays (Mon to Fri)   K<0-6> every week on that weekday   M<1-31> every month on that day
 *      S<digits> chosen weekdays (0 Sunday .. 6 Saturday), alarms only
 * Both are read here the next time the app opens (or at once when the screen opened the app).
 */

const REPEAT = /^REPEAT(N|D|W|K[0-6]|M\d{1,2}|S[0-6]{1,7})$/;

/** { kind: 'never' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'days', day?: number, days?: number[] } or null. */
export function parseRepeat(action) {
  const m = REPEAT.exec(String(action || ''));
  if (!m) return null;
  const c = m[1];
  if (c === 'N') return { kind: 'never' };
  if (c === 'D') return { kind: 'daily' };
  if (c === 'W') return { kind: 'weekdays' };
  if (c[0] === 'K') return { kind: 'weekly', day: Number(c[1]) };
  if (c[0] === 'M') { const d = Number(c.slice(1)); return d >= 1 && d <= 31 ? { kind: 'monthly', day: d } : null; }
  const days = [...new Set(c.slice(1).split('').map(Number))].sort();
  return { kind: 'days', days };
}

/** The weekdays (0 Sunday..6) an alarm clock rings on for a repeat answer; [] = once. null when it does not apply to an alarm clock (monthly). */
export function clockDaysFor(rep) {
  if (!rep) return null;
  switch (rep.kind) {
    case 'never': return [];
    case 'daily': return [0, 1, 2, 3, 4, 5, 6];
    case 'weekdays': return [1, 2, 3, 4, 5];
    case 'weekly': return [rep.day];
    case 'days': return rep.days;
    default: return null;
  }
}

/** The text under an alarm's title: "Never", "Every day", "Mon-Fri", "Mon, Wed" ... (the same words as the Alarms list). */
export const REPEAT_WORDS = {
  never: 'Never', daily: 'Every day', weekdays: 'Weekdays (Mon to Fri)', weekly: 'Every week', monthly: 'Every month', days: 'Choose days…',
};
