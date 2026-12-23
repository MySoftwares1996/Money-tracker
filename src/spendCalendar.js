/**
 * The month as a calendar of spending (pure, tested): one cell per day with what was spent and a shade 0-4, the busiest day and the
 * days with no spending (days that have passed). Counted spends only, the same ones the month's totals use.
 */
import { monthSpends } from './monthDetail';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** { mk, lead, days: [{ day, amount, level, future }], busiest: { day, amount } | null, noSpend, total } - `lead` is the blank cells before the 1st (Monday first). */
export function spendCalendar(txns, mk, now = new Date()) {
  const [y, m] = mk.split('-').map(Number);
  const n = new Date(y, m, 0).getDate();
  const per = Array.from({ length: n }, () => 0);
  for (const x of monthSpends(txns || [], mk, now)) per[new Date(x.at).getDate() - 1] += Number(x.amount) || 0;
  const max = Math.max(0, ...per);
  const today = now.getFullYear() === y && now.getMonth() === m - 1 ? now.getDate() : (new Date(y, m - 1, 1) > now ? 0 : n);
  const days = per.map((a, i) => {
    const amount = r2(a);
    const level = amount <= 0 ? 0 : amount / max > 0.75 ? 4 : amount / max > 0.5 ? 3 : amount / max > 0.25 ? 2 : 1;
    return { day: i + 1, amount, level, future: i + 1 > today };
  });
  const best = days.reduce((b, d) => (d.amount > (b ? b.amount : 0) ? d : b), null);
  return {
    mk, lead: (new Date(y, m - 1, 1).getDay() + 6) % 7, days,
    busiest: best ? { day: best.day, amount: best.amount } : null,
    noSpend: days.filter((d) => !d.future && d.amount <= 0).length,
    total: r2(per.reduce((s, a) => s + a, 0)),
  };
}

/** The counted spends on one day of the month, biggest first (the list under the calendar when a day is tapped). */
export function daySpends(txns, mk, day, now = new Date()) {
  return monthSpends(txns || [], mk, now).filter((x) => new Date(x.at).getDate() === day).sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
}

/** A day's amount shortened to fit under its number in a calendar cell: 90, 640, 1.8k, 12k, 1.2L. Empty for nothing spent. */
export function cellAmount(n) {
  const a = Math.round(Number(n) || 0);
  if (a <= 0) return '';
  if (a < 1000) return String(a);
  if (a < 10000) return `${(Math.round(a / 100) / 10).toString().replace(/\.0$/, '')}k`;
  if (a < 100000) return `${Math.round(a / 1000)}k`;
  return `${(Math.round(a / 10000) / 10).toString().replace(/\.0$/, '')}L`;
}
