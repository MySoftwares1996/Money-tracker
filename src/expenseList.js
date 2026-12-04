/**
 * The Transactions tab's list: search, filters (type, payment mode / account, category), sort, and the day sections
 * the virtualised list draws. Pure, so it is tested; screens/Expenses.js shows it.
 */
import { isExcluded } from './expenseFilter';

export const TXN_TYPES = [['all', 'All types'], ['spend', 'Spends'], ['income', 'Income'], ['transfer', 'Transfers']];
export const TXN_SORTS = [['newest', 'Newest'], ['oldest', 'Oldest'], ['high', 'Highest ₹'], ['low', 'Lowest ₹']];
export const EMPTY_LIST_FILTER = { type: 'all', mode: null, account: null, category: null, sort: 'newest' };

const amt = (x) => Math.abs(Number(x?.amount) || 0);
const time = (x) => new Date(x?.at).getTime() || 0;

/** How many filters (not the sort) are set, for the "Filters · 2" button. */
export function activeFilterCount(f = {}) {
  return [f.type && f.type !== 'all', !!f.mode, !!f.account, !!f.category].filter(Boolean).length;
}

/** Every word of the query must appear in the payee, a category level, mode, note, tags or the amount. */
export function matchesQuery(x, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [x.party, x.main, x.category, x.sub, x.mode, x.note, ...(x.tags || []), String(x.amount ?? '')].join(' ').toLowerCase();
  return words.every((w) => text.includes(w));
}

/**
 * `rows` filtered and sorted. `f`: { query, type, mode, account, category, sort }. An account matches either side of
 * a transfer; a category matches the category or its main category. Ties keep a stable order (newest first, then id).
 */
export function listTransactions(rows = [], f = {}) {
  const { query = '', type = 'all', mode = null, account = null, category = null, sort = 'newest' } = f;
  const out = rows.filter((x) => (type === 'all' || !type || x.type === type)
    && (!mode || x.mode === mode)
    && (!account || x.account === account || x.toAccount === account)
    && (!category || x.category === category || x.main === category)
    && matchesQuery(x, query));
  const tie = (a, b) => time(b) - time(a) || String(a.id).localeCompare(String(b.id));
  const cmp = {
    oldest: (a, b) => time(a) - time(b) || String(a.id).localeCompare(String(b.id)),
    high: (a, b) => amt(b) - amt(a) || tie(a, b),
    low: (a, b) => amt(a) - amt(b) || tie(a, b),
  }[sort] || tie;
  return out.sort(cmp);
}

/** The choices the filter sheet offers: only modes, accounts and categories that some entry uses, most used first. */
export function filterChoices(rows = [], accounts = []) {
  const count = (pick) => {
    const m = new Map();
    for (const x of rows) for (const v of [].concat(pick(x))) if (v) m.set(v, (m.get(v) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).map(([v]) => v);
  };
  const name = new Map((accounts || []).map((a) => [a.id, a.name]));
  return {
    modes: count((x) => x.mode),
    accounts: count((x) => [x.account, x.toAccount]).filter((id) => name.has(id)).map((id) => ({ id, name: name.get(id) })),
    categories: count((x) => x.category),
  };
}

/**
 * Rows -> SectionList sections. Sorted by date: one section per day (newest or oldest first, as sorted), each with
 * that day's counted spend and "not counted" total. Sorted by amount, days would break the order up, so it is one
 * section and each row shows its date. Keys are stable (the day, or 'amount').
 */
/** The heading of one day section: "Today", "Yesterday", else the day's own label (section.key is year-month-day, month from 1). */
export function dayHeading(day, now = new Date()) {
  const key = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (day?.key === key(now)) return 'Today';
  if (day?.key === key(y)) return 'Yesterday';
  return day?.label || '';
}

export function daySections(rows = [], sort = 'newest') {
  if (sort === 'high' || sort === 'low') return rows.length ? [{ key: 'amount', label: '', byAmount: true, spent: 0, notCounted: 0, data: rows }] : [];
  const days = [];
  for (const x of rows) {
    const d = new Date(x.at);
    const key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    let day = days[days.length - 1];
    if (!day || day.key !== key) {
      day = { key, label: d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), spent: 0, notCounted: 0, data: [] };
      days.push(day);
    }
    day.data.push(x);
    if (x.type === 'spend' && x.isExpense !== false) day.spent += Number(x.amount) || 0;
    else if (isExcluded(x)) day.notCounted += Number(x.amount) || 0;
  }
  return days;
}
