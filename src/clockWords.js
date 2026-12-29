/**
 * One way to write a time of day across the app: "9:00 PM" (Settings, Reminders and Backup used to show 21:00, 9:00 PM and 6:00 pm for
 * the same kind of setting). Written by hand, not with toLocaleTimeString, so every phone shows the same words. Pure: tested in
 * tests/suites/browser-test-fixes.mjs.
 */
const pad = (n) => String(n).padStart(2, '0');

/** "21:00" (or "9:5") -> "9:00 PM"; anything that is not a time comes back as it was. */
export function clock12(hhmm) {
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(String(hhmm ?? '').trim());
  if (!m) return String(hhmm ?? '');
  const h = Number(m[1]) % 24; const min = Number(m[2]) % 60;
  return `${h % 12 || 12}:${pad(min)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** A Date's time of day the same way: "6:00 PM". */
export const clockOf = (d) => clock12(`${d.getHours()}:${d.getMinutes()}`);
