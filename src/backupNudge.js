/**
 * The Dashboard's backup strip: orange "Back up now" when the last good backup is old (or there never was one and there is data),
 * green "Backed up today" for the day after one, nothing in between. `plan` is the saved backup plan (lastOkAt, places).
 * Pure and tested.
 */
const DAY = 86400000;
export const OLD_AFTER_DAYS = 3;

export function backupNudge(plan, now = new Date(), hasData = true) {
  const last = plan && plan.lastOkAt ? Date.parse(plan.lastOkAt) : NaN;
  if (Number.isFinite(last)) {
    const days = Math.floor((now.getTime() - last) / DAY);
    if (days < 1) return { kind: 'ok', text: 'Backed up today' };
    if (days >= OLD_AFTER_DAYS) return { kind: 'old', days, text: `Last backup ${days} days ago` };
    return null;
  }
  return hasData ? { kind: 'old', days: null, text: 'Not backed up yet' } : null;
}
