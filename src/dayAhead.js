/**
 * "Dated ahead" is a matter of the DAY, not the clock: an entry dated today counts as spent at once, whatever time of day it carries (a bill
 * moved to the 1st of the next month sits at 9 am, and on the 1st at 8 am it still belongs to that day). Only a later day is planned.
 */
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function isAhead(at, now = new Date()) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return false;
  return dayStart(d) > dayStart(now instanceof Date ? now : new Date(now));
}
