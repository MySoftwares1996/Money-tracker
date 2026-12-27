/**
 * Loans paid back by a fixed monthly EMI, and the filters of the Payables tab. Pure (tested in tests/suites/loan-emi.mjs).
 *
 * A loan with `emi` (amount) and `emiDay` (1-31) is paid by a fixed monthly EMI; `emiMonths` (how many, optional) and `emiFrom`
 * ('YYYY-MM-DD', the first EMI, optional: else the EMI day of the month after the loan started). Without `emi` it has no fixed EMI.
 * Every payment on the loan counts towards the EMIs: what was paid in all, divided by the EMI, is how many EMIs are paid
 * (₹6,000 on a ₹3,000 EMI is two). Interest stays as the loan's ledger works it out.
 */
import { dayKeyOf, parseKey } from './screenTimeCore';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const isKey = (k) => /^\d{4}-\d{2}-\d{2}$/.test(String(k || ''));
const daysBetween = (a, b) => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86400000);

/** The EMI day in a month (the 31st in a 30-day month is the 30th; in February the 28th or 29th). */
export function emiDate(year, month0, day) {
  const d = new Date(year, month0, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(Math.min(day, last))}`;
}

/** The first EMI: `emiFrom` when set, else the EMI day of the month after the loan began (this month when it began with no start date). */
export function firstEmi(loan, today) {
  if (isKey(loan?.emiFrom)) return loan.emiFrom;
  const base = parseKey(isKey(loan?.start) ? loan.start : today);
  return emiDate(base.getFullYear(), base.getMonth() + 1, loan.emiDay);
}

export const hasEmi = (loan) => !!loan && Number(loan.emi) > 0 && Number(loan.emiDay) >= 1 && Number(loan.emiDay) <= 31;

/**
 * Where a fixed-EMI loan stands on `today`: { emi, day, months (null: until it is paid off), first, last (with months), paid (EMIs paid),
 * next ('YYYY-MM-DD', null when all are paid or nothing is left), lateDays (0 when on time), daysToNext, missed (EMIs past their day and unpaid) }.
 * null for a loan with no fixed EMI. `left` is what is still owed (from the ledger); 0 ends the EMIs.
 */
export function emiPlan(loan, today = dayKeyOf(new Date()), left = null) {
  if (!hasEmi(loan)) return null;
  const emi = r2(loan.emi); const day = Math.round(Number(loan.emiDay));
  const months = Number(loan.emiMonths) >= 1 ? Math.round(Number(loan.emiMonths)) : null;
  const first = firstEmi(loan, today);
  const f = parseKey(first);
  const at = (i) => emiDate(f.getFullYear(), f.getMonth() + i, i === 0 ? f.getDate() : day);
  const total = (Array.isArray(loan.payments) ? loan.payments : []).reduce((s, p) => s + (Number(p && p.amount) || 0), 0);
  let paid = Math.floor(total / emi + 1e-6);
  if (months) paid = Math.min(paid, months);
  const done = (months && paid >= months) || (left != null && left <= 0.005) || !!loan.closed;
  const next = done ? null : at(paid);
  let missed = 0;
  if (next) for (let i = paid; (!months || i < months) && at(i) < today; i += 1) missed += 1;
  const lateDays = next && next < today ? daysBetween(next, today) : 0;
  return { emi, day, months, first, last: months ? at(months - 1) : null, paid, next, lateDays, missed, daysToNext: next ? daysBetween(today, next) : null };
}

/** "₹3,000 every 5th" (with the money already written by `money`). */
export const ordinal = (n) => { const v = n % 100; return `${n}${v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`; };

/* ---------- Payables: filters, sort and sections ---------- */

export const PAY_SHOW = [['all', 'All'], ['emi', 'Fixed EMI'], ['flex', 'No fixed EMI'], ['cards', 'Credit cards'], ['late', 'Late'], ['month', 'Due this month']];
export const PAY_SORT = [['big', 'Biggest first'], ['due', 'Due soonest'], ['name', 'A–Z']];

const monthEnd = (today) => { const d = parseKey(today); return emiDate(d.getFullYear(), d.getMonth(), 31); };
/** The day a row is next to be paid: the EMI day for a fixed-EMI loan, else its due date ('' when none). */
export const payDay = (r) => (r && r.emiPlan ? r.emiPlan.next || '' : (r && r.due) || '');
const isLate = (r) => r.state === 'overdue';

/**
 * The Payables tab's rows after the chips: { emi: rows, flex: rows (loans and shared bills with no fixed EMI), cards: rows, count, perMonth }.
 * `rows` are loansView's payable rows, `cards` its card rows.
 */
export function payablesShown(rows = [], cards = [], show = 'all', sort = 'big', today = dayKeyOf(new Date())) {
  const end = monthEnd(today);
  const keep = (r) => {
    if (show === 'all') return true;
    if (show === 'emi') return r.kind === 'loan' && !!r.emiPlan;
    if (show === 'flex') return r.kind !== 'card' && !r.emiPlan;
    if (show === 'cards') return r.kind === 'card';
    if (show === 'late') return isLate(r);
    if (show === 'month') { const d = payDay(r); return !!d && d <= end; }
    return true;
  };
  const by = {
    big: (a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0),
    due: (a, b) => (payDay(a) || '9999').localeCompare(payDay(b) || '9999') || (Number(b.amount) || 0) - (Number(a.amount) || 0),
    name: (a, b) => String(a.person || '').localeCompare(String(b.person || ''), 'en', { sensitivity: 'base' }),
  }[sort] || null;
  const order = (list) => (by ? [...list].sort(by) : list);
  const loans = (rows || []).filter(keep);
  const emi = order(loans.filter((r) => r.kind === 'loan' && r.emiPlan));
  const flex = order(loans.filter((r) => !(r.kind === 'loan' && r.emiPlan)));
  const cardRows = order((cards || []).filter(keep));
  const perMonth = r2((rows || []).filter((r) => r.emiPlan && r.emiPlan.next).reduce((s, r) => s + r.emiPlan.emi, 0));
  return { emi, flex, cards: cardRows, count: emi.length + flex.length + cardRows.length, perMonth };
}

/** The EMIs to pay this month (late ones too): { amount, next ('YYYY-MM-DD' the earliest), count }. */
export function emisThisMonth(rows = [], today = dayKeyOf(new Date())) {
  const end = monthEnd(today);
  let amount = 0; let next = ''; let count = 0;
  for (const r of rows || []) {
    const p = r && r.emiPlan;
    if (!p || !p.next) continue;
    if (!next || p.next < next) next = p.next;
    if (p.next > end) continue;
    // A late loan owes every missed EMI, plus this month's when its day is still ahead.
    let n = Math.max(1, p.missed);
    if (p.missed > 0) { const d = parseKey(today); const cur = emiDate(d.getFullYear(), d.getMonth(), p.day); if (cur >= today && (!p.last || cur <= p.last)) n += 1; }
    amount += p.emi * n; count += 1;
  }
  return { amount: r2(amount), next, count };
}
