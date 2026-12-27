/**
 * Money lent or borrowed, kept as a ledger: the person, the rate (₹ per ₹100 per month, or % per year), the start date,
 * an optional due date, and every part-payment. Interest is simple (on the principal still outstanding) or compound (monthly, on
 * the principal plus interest not yet paid); a payment goes to
 * the interest built up so far first and the rest reduces the principal (the usual rule). Pure logic (tested).
 *
 * Stored at db.loans = { items: [{ id, dir: 'lent' | 'borrowed', person, phone, principal, rate, unit: 'month' | 'year', type: 'simple' | 'compound', start: 'YYYY-MM-DD',
 *   due: 'YYYY-MM-DD' | '', note, closed, payments: [{ id, date, amount, note }], emi, emiDay, emiMonths, emiFrom (a fixed monthly EMI, optional) }] }.
 */
import { loanInterest, rupeeText, toAnnual, toRupee } from './interestCore';
import { formatMoney } from './currency';
import { dayKeyOf, parseKey, addDays } from './screenTimeCore';

const r2 = (n) => Math.round(n * 100) / 100;
const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
export const rupees = (n) => formatMoney(r2(Math.abs(n)));

export const makeLoan = (f, id) => ({
  id: f.id || id,
  dir: f.dir === 'borrowed' ? 'borrowed' : 'lent',
  person: String(f.person || '').trim(),
  phone: String(f.phone || '').trim(),
  principal: r2(num(f.principal)),
  rate: num(f.rate),
  unit: f.unit === 'year' ? 'year' : 'month',
  type: f.type === 'compound' ? 'compound' : 'simple',
  start: /^\d{4}-\d{2}-\d{2}$/.test(f.start || '') ? f.start : '',
  due: /^\d{4}-\d{2}-\d{2}$/.test(f.due || '') ? f.due : '',
  note: String(f.note || '').trim(),
  closed: !!f.closed,
  ...(f.remindedAt ? { remindedAt: String(f.remindedAt) } : {}),
  payments: Array.isArray(f.payments) ? f.payments : [],
  // Links to the rest of the app (src/links.js): the Daily Expenses account the money left or arrived in, and the monthly EMI.
  ...(typeof f.account === 'string' && f.account ? { account: f.account } : {}),
  // A fixed monthly EMI (src/loanEmiCore.js): the amount and the day, and how many months and the first one when known.
  ...(num(f.emi) > 0 && Math.round(num(f.emiDay)) >= 1 && Math.round(num(f.emiDay)) <= 31 ? {
    emi: r2(num(f.emi)), emiDay: Math.round(num(f.emiDay)),
    ...(Math.round(num(f.emiMonths)) >= 1 && Math.round(num(f.emiMonths)) <= 600 ? { emiMonths: Math.round(num(f.emiMonths)) } : {}),
    ...(/^\d{4}-\d{2}-\d{2}$/.test(f.emiFrom || '') ? { emiFrom: f.emiFrom } : {}),
  } : {}),
});

/**
 * The loan's payments, each with an id. Old or imported payments saved without one get `pay-<loan id>-<index>`, the
 * same every time it is read, and keep it once the list is saved again (a removal writes these ids back).
 */
export const paymentsWithIds = (loan) => (Array.isArray(loan?.payments) ? loan.payments : []).map((p, i) => (p && p.id ? p : { ...p, id: `pay-${loan?.id || 'loan'}-${i}` }));

/** The payments left after removing the one with `id` (the rest keep their ids), or null when no payment has that id. */
export function removePayment(loan, id) {
  const all = paymentsWithIds(loan);
  return id && all.some((p) => p.id === id) ? all.filter((p) => p.id !== id) : null;
}

/** A list of reasons the loan cannot be saved yet (empty when it can). */
export function loanProblems(l) {
  const out = [];
  if (!l.person) out.push('Enter the person\'s name.');
  if (!(l.principal > 0)) out.push('Enter the amount.');
  if (!(l.rate >= 0) || l.rate > 1000) out.push('Enter the interest rate (0 for none).');
  if (!l.start) out.push('Pick the start date.');
  if (l.start && l.due && l.due < l.start) out.push('The due date is before the start date.');
  return out;
}

/** Interest gained from `from` to `to`: simple runs on the principal only; compound also on the interest not yet paid (added monthly). */
const accrue = (l, p, owed, from, to) => {
  const base = l.type === 'compound' ? p + owed : p;
  return base > 0 && to > from ? loanInterest({ principal: base, rate: l.rate, rateUnit: l.unit, type: l.type, from, to })?.interest || 0 : 0;
};

/**
 * Where a loan stands on `asOf` ('YYYY-MM-DD'): { outstanding (principal), interestDue (built up and unpaid), totalDue, paid, interestPaid,
 * principalPaid, interestAccrued (all interest so far), overpaid, rows: [{ date, kind: 'start' | 'payment' | 'today', id (a payment's, to remove it), amount, toInterest, toPrincipal, interestDue, outstanding }] }.
 */
export function ledger(loan, asOf) {
  const l = makeLoan(loan, loan.id);
  let principal = l.principal; let owed = 0; let cursor = l.start || asOf;
  let interestPaid = 0; let principalPaid = 0; let accrued = 0; let overpaid = 0;
  const rows = [{ date: cursor, kind: 'start', amount: principal, toInterest: 0, toPrincipal: 0, interestDue: 0, outstanding: principal }];
  const pays = paymentsWithIds(l).map((p, i) => ({ ...p, amount: num(p.amount), date: p.date < cursor ? cursor : p.date, i })).filter((p) => p.amount > 0 && p.date <= asOf)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i));
  for (const p of pays) {
    const gain = accrue(l, principal, owed, cursor, p.date);
    owed += gain; accrued += gain; cursor = p.date;
    const toInterest = Math.min(p.amount, owed); owed -= toInterest;
    const left = p.amount - toInterest;
    const toPrincipal = Math.min(left, principal); principal -= toPrincipal;
    overpaid += left - toPrincipal; interestPaid += toInterest; principalPaid += toPrincipal;
    rows.push({ date: p.date, kind: 'payment', id: p.id, amount: r2(p.amount), toInterest: r2(toInterest), toPrincipal: r2(toPrincipal), interestDue: r2(owed), outstanding: r2(principal) });
  }
  const gain = accrue(l, principal, owed, cursor, asOf);
  owed += gain; accrued += gain;
  rows.push({ date: asOf, kind: 'today', amount: 0, toInterest: 0, toPrincipal: 0, interestDue: r2(owed), outstanding: r2(principal) });
  return {
    outstanding: r2(principal), interestDue: r2(owed), totalDue: r2(principal + owed), paid: r2(interestPaid + principalPaid + overpaid),
    interestPaid: r2(interestPaid), principalPaid: r2(principalPaid), interestAccrued: r2(accrued), overpaid: r2(overpaid), rows,
  };
}

/** 'settled' (nothing left), 'overdue' (past its due date), 'due-soon' (within 7 days), 'running'. */
export function stateOf(loan, now = new Date()) {
  const today = dayKeyOf(now); const l = makeLoan(loan, loan.id);
  const g = ledger(l, today);
  if (l.closed || g.totalDue <= 0.005) return 'settled';
  if (!l.due) return 'running';
  if (l.due < today) return 'overdue';
  return l.due <= addDays(today, 7) ? 'due-soon' : 'running';
}

/** Totals over the open loans: what others owe you, what you owe, and the interest running on each side. */
export function totals(loans, now = new Date()) {
  const today = dayKeyOf(now); const t = { lent: 0, borrowed: 0, lentInterest: 0, borrowedInterest: 0, overdue: 0 };
  for (const loan of loans || []) {
    const st = stateOf(loan, now);      // once per loan: each call works out the whole ledger
    if (st === 'settled') continue;
    const g = ledger(loan, today); const lent = loan.dir !== 'borrowed';
    t[lent ? 'lent' : 'borrowed'] += g.totalDue; t[lent ? 'lentInterest' : 'borrowedInterest'] += g.interestDue;
    if (st === 'overdue') t.overdue += 1;
  }
  for (const k of Object.keys(t)) t[k] = r2(t[k]);
  return t;
}

const ORDER = { overdue: 0, 'due-soon': 1, running: 2, settled: 3 };
/** Open loans first (overdue, then soon, then the rest, by due date), settled ones last. */
export function sortLoans(loans, now = new Date()) {
  return [...(loans || [])].map((l) => ({ l, s: stateOf(l, now) })).sort((a, b) => ORDER[a.s] - ORDER[b.s] || (a.l.due || '9999').localeCompare(b.l.due || '9999') || a.l.person.localeCompare(b.l.person)).map((x) => x.l);
}

/** The rate as it was quoted and in the other form: "₹2 per ₹100 a month (24% a year)". */
export function rateText(l) {
  const base = l.unit === 'year' ? `${l.rate}% a year (${rupeeText(toRupee(l.rate))} per ₹100 a month)` : `${rupeeText(l.rate)} per ₹100 a month (${toAnnual(l.rate)}% a year)`;
  return `${base}, ${l.type === 'compound' ? 'compounded monthly' : 'simple'}`;
}

const dmy = (k) => { const d = parseKey(k); return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
export { dmy };

/** The line for the home tile. */
export function loanLine(state, now = new Date()) {
  const items = state?.items || [];
  if (!items.length) return 'Money you gave or took';
  const t = totals(items, now);
  const parts = [];
  if (t.lent > 0) parts.push(`${rupees(t.lent)} to get`);
  if (t.borrowed > 0) parts.push(`${rupees(t.borrowed)} to pay`);
  if (t.overdue) parts.push(`${t.overdue} late`);
  return parts.join(' · ') || 'All settled';
}

export const REMIND_TONES = [['polite', 'Polite'], ['short', 'Short'], ['firm', 'Firm']];

/** A message to send to the other person (SMS / WhatsApp). `tone`: polite (the whole story), short (one line) or firm (says it is late). */
export function reminderMessage(loan, now = new Date(), tone = 'polite') {
  const l = makeLoan(loan, loan.id); const g = ledger(l, dayKeyOf(now));
  if (l.dir === 'borrowed') {
    return `Hello ${l.person}, a note of what I owe you as on ${dmy(dayKeyOf(now))}: amount ${rupees(g.outstanding)} + interest ${rupees(g.interestDue)} = ${rupees(g.totalDue)}.`;
  }
  if (tone === 'short') return `Hi ${l.person}, ${rupees(g.totalDue)} is pending${l.due ? ` (due ${dmy(l.due)})` : ''}. Please send it when you can. Thanks!`;
  if (tone === 'firm') return `Hello ${l.person}, the ${rupees(g.totalDue)} you owe me${l.due ? ` was due on ${dmy(l.due)} and` : ''} is still unpaid. Please pay it today and let me know.`;
  return `Hello ${l.person}, a gentle reminder about the money I gave you on ${dmy(l.start)}. As on ${dmy(dayKeyOf(now))}: amount ${rupees(g.outstanding)} + interest ${rupees(g.interestDue)} = ${rupees(g.totalDue)}${l.due ? ` (due ${dmy(l.due)})` : ''}. Please let me know when you can pay. Thank you.`;
}

/** Whole days since a reminder was sent (0 = today), or null when none was. */
export function remindedAgo(loan, now = new Date()) {
  const t = loan && loan.remindedAt ? Date.parse(loan.remindedAt) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.floor((now.getTime() - t) / 86400000)) : null;
}

/** Reminders to book: 9 am three days before, the day before and on the due date, for open loans with a due date. */
export function reminderPlan(loan, now = new Date()) {
  const l = makeLoan(loan, loan.id);
  if (!l.due || stateOf(l, now) === 'settled') return [];
  const g = ledger(l, l.due >= dayKeyOf(now) ? l.due : dayKeyOf(now));
  const due = parseKey(l.due); const out = [];
  for (const d of [3, 1, 0]) {
    const at = new Date(due.getFullYear(), due.getMonth(), due.getDate() - d, 9, 0, 0);
    if (at.getTime() <= now.getTime() + 60000) continue;
    const when = d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`;
    out.push({
      at, daysBefore: d,
      title: l.dir === 'borrowed' ? `💸 Pay ${l.person} ${when}` : `💰 ${l.person} to pay you ${when}`,
      body: `About ${rupees(g.totalDue)} with interest by ${dmy(l.due)}. Tap to open Loans.`,
    });
  }
  return out;
}

/**
 * A loan told in plain words for anyone to follow (pieces as in interestCore.plainText): who and how much, what is paid for every ₹100, what has
 * been paid so far and where it went, and what is still to be paid today. `g` = ledger(loan, today).
 */
export function loanWords(loan, g) {
  const l = makeLoan(loan, loan.id);
  const lent = l.dir !== 'borrowed';
  const month = l.unit !== 'year';
  const lines = [];
  lines.push([lent ? 'You lent' : 'You borrowed', { m: l.principal }, lent ? 'to' : 'from', { t: l.person || 'someone' }, 'given on', { t: dmy(l.start) }, '.']);
  lines.push(['For every ₹100, the interest is', { t: month ? rupeeText(l.rate) : `₹${Math.round(Number(l.rate) * 100) / 100}` }, month ? 'every month.' : 'every year.']);
  if (l.type === 'compound') lines.push(['Interest not paid is added to the money every month, so it grows on itself.']);
  else lines.push(['Interest is only on the money still not paid back.']);
  if (g.paid > 0) lines.push([lent ? 'They have paid' : 'You have paid', { m: g.paid }, 'so far:', { m: g.interestPaid }, 'went to interest and', { m: g.principalPaid }, 'to the money taken.']);
  else lines.push([lent ? 'They have not paid anything yet.' : 'You have not paid anything yet.']);
  lines.push(['Interest built up until today:', { m: g.interestAccrued }, '.']);
  lines.push([lent ? 'Today they still owe' : 'Today you still owe', { m: g.totalDue }, ':', { m: g.outstanding }, 'of the money and', { m: g.interestDue }, 'interest.']);
  return lines;
}
