/**
 * Filters transactions by main category, category, sub-category and tags.
 * Every criterion is optional; an empty one matches everything.
 * Pure, so the Filter tab's numbers are tested rather than trusted.
 */
import { ownAmount } from './ownShare';
import { creditSetup, countsAfter } from './cardAccountCore';

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** A spend with "Count as expense" switched off (a loan repayment, a reimbursed bill, money lent...). */
export const isExcluded = (x) => x?.type === 'spend' && x.isExpense === false;
/** A spend that counts towards your expenses. */
export const countsAsExpense = (x) => x?.type === 'spend' && x.isExpense !== false;

/** mode: 'all' | 'counted' | 'excluded'. The two narrow modes are about spends only. */
export function filterByCounting(rows = [], mode = 'all') {
  if (mode === 'counted') return rows.filter(countsAsExpense);
  if (mode === 'excluded') return rows.filter(isExcluded);
  return rows;
}

/** Totals of spends that count and spends that do not. */
export function countSplit(rows = []) {
  const sum = (list) => list.reduce((s, x) => s + (ownAmount(x) || 0), 0);
  const counted = rows.filter(countsAsExpense); const excluded = rows.filter(isExcluded);
  return { counted: sum(counted), notCounted: sum(excluded), countedN: counted.length, notCountedN: excluded.length };
}

export function filterTxns(txns, f = {}) {
  const tags = (f.tags || []).filter(Boolean);
  // Whole days: "from" is the start of its day and "to" the end of it. A picked date carries a time of day, and
  // an entry later on the "to" day was left out.
  const dayEdge = (v, end) => { const d = new Date(v); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0).getTime(); };
  const from = f.from ? dayEdge(f.from, false) : null;
  const to = f.to ? dayEdge(f.to, true) : null;

  const rows = (txns || []).filter((x) => {
    if (x.needsReview) return false;                 // unconfirmed SMS imports
    if (f.type && x.type !== f.type) return false;
    if (f.counting === 'counted' && !countsAsExpense(x)) return false;
    if (f.counting === 'excluded' && !isExcluded(x)) return false;
    if (f.main && !same(x.main, f.main)) return false;
    if (f.category && !same(x.category, f.category)) return false;
    if (f.sub && !same(x.sub, f.sub)) return false;
    if (tags.length) {
      const own = x.tags || [];
      const hit = (t) => own.some((o) => same(o, t));
      if (f.tagMode === 'all' ? !tags.every(hit) : !tags.some(hit)) return false;
    }
    const at = new Date(x.at).getTime();
    if (from != null && at < from) return false;
    if (to != null && at > to) return false;
    return true;
  }).sort((a, b) => new Date(b.at) - new Date(a.at));

  const spent = rows.filter((x) => x.type === 'spend' && x.isExpense !== false)
    .reduce((s, x) => s + (ownAmount(x) || 0), 0);
  const received = rows.filter((x) => x.type === 'income')
    .reduce((s, x) => s + (ownAmount(x) || 0), 0);

  const notCounted = rows.filter(isExcluded).reduce((s2, x) => s2 + (ownAmount(x) || 0), 0);
  return { rows, spent, received, notCounted, count: rows.length };
}

/** True when no criterion is set, so the tab can prompt instead of listing everything. */
export const isEmptyFilter = (f = {}) => !f.main && !f.category && !f.sub && !(f.tags || []).length && !f.type && !f.counting;

/**
 * The month picked at the top of Daily Expenses. Every tab (dashboard,
 * filters, the transaction list, categories and accounts) reads through it,
 * so one choice changes the whole screen. ALL_MONTHS means no month limit.
 */
export const ALL_MONTHS = 'all';

const p2 = (n) => String(n).padStart(2, '0');
/** Local-time "YYYY-MM" of a transaction, or '' when its date is unreadable. */
const txnMonth = (x) => {
  const d = new Date(x?.at);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${p2(d.getMonth() + 1)}`;
};

export const inMonth = (x, mk) => mk === ALL_MONTHS || txnMonth(x) === mk;

/** Transactions in the chosen month (or all of them). */
export const scopeToMonth = (txns, mk) => (txns || []).filter((x) => inMonth(x, mk));

/** Every month that has an entry, newest first, always including `current`. */
export function monthsWithTxns(txns, current) {
  const set = new Set((txns || []).filter((x) => !x.needsReview).map(txnMonth).filter(Boolean));
  if (current) set.add(current);
  return [...set].sort().reverse();
}

/**
 * Per account, for the chosen month: the balance going in, money in and out
 * during the month, and the balance at month end. Transfers move money
 * between accounts; unreviewed SMS rows are left out, as everywhere else.
 * For ALL_MONTHS, opening is the account's own opening balance and closing is
 * today's balance.
 */
export function accountSummaries(accounts, txns, mk) {
  const live = (txns || []).filter((x) => !x.needsReview);
  return (accounts || []).map((a) => {
    let before = 0; let inflow = 0; let outflow = 0;
    // A credit card with a limit set up (src/cardAccountCore.js): the amount to pay starts at limit - available on its date, and only the
    // entries after that date count (the earlier ones are already inside the available credit).
    const card = creditSetup(a);
    for (const x of live) {
      const amt = Number(x.amount) || 0;           // an account moves by the FULL amount that left or came in
      let delta = 0;
      if (x.type === 'transfer') {
        if (x.account === a.id) delta -= amt;
        if (x.toAccount === a.id) delta += amt;
      } else if (x.account === a.id) {
        delta = x.type === 'income' ? amt : -amt;
      }
      if (!delta) continue;
      if (card && !countsAfter(card, x.at)) continue;
      const m = txnMonth(x);
      if (mk !== ALL_MONTHS && m > mk) continue;             // after the month: not yet
      if (mk !== ALL_MONTHS && m < mk) { before += delta; continue; }
      if (delta > 0) inflow += delta; else outflow -= delta;
    }
    const opening = (card ? -(card.limit - card.available) : (Number(a.opening) || 0)) + before;
    return { ...a, opening: a.opening, start: opening, inflow, outflow, balance: opening + inflow - outflow };
  });
}

/**
 * Which transactions a bulk delete removes, by local calendar day, month or
 * everything. Unreviewed SMS rows on that day / in that month go too, so a
 * cleared period is really empty. Returns { remove, keep } so the screen can
 * show what is about to go before anything is deleted.
 */
export function splitForDelete(txns = [], scope, { day, month } = {}) {
  const sameDay = (x) => {
    const a = new Date(x.at); const b = new Date(day);
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  };
  const hit = scope === 'all' ? () => true
    : scope === 'day' ? (day ? sameDay : () => false)
      : scope === 'month' ? (month && month !== ALL_MONTHS ? (x) => txnMonth(x) === month : () => false)
        : () => false;
  const remove = []; const keep = [];
  // An entry kept by Loans, Investments or Gold (src/links.js, `link`) stays: it is deleted in its own tool.
  for (const x of txns) (hit(x) && !x.link ? remove : keep).push(x);
  return { remove, keep };
}
