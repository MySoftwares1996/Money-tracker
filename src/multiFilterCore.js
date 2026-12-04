/**
 * The Filters tab of Daily Expenses (iOS look): Spend and Income are filtered apart, every drop-down takes SEVERAL choices.
 * Within one drop-down a choice is "or"; across drop-downs it is "and". Pure, tested in tests/suites/multi-filter.mjs.
 *
 *   side 'spend'  : main, category, sub, account, counting, tags, date, amount, sort
 *   side 'income' : category, party (received from), account (received in), tags, date, amount, sort
 */
const norm = (v) => String(v ?? '').trim().toLowerCase();
const num = (x) => Number(x?.amount) || 0;

export const SIDE_FIELDS = {
  spend: ['main', 'category', 'sub', 'account', 'counting', 'tags', 'date', 'amount', 'sort'],
  income: ['category', 'party', 'account', 'tags', 'date', 'amount', 'sort'],
};
/** Fields that take many choices. `date` and `sort` take one. */
export const MULTI_FIELDS = ['main', 'category', 'sub', 'account', 'counting', 'party', 'tags', 'amount'];

export const COUNTING_CHOICES = [['counted', 'Counts as expense'], ['excluded', 'Not counted']];
export const DATE_CHOICES = [['any', 'Whole period'], ['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days']];
export const SORT_CHOICES = [['new', 'Newest'], ['old', 'Oldest'], ['high', 'Highest amount'], ['low', 'Lowest amount']];
/** [key, label, from (included), to (excluded; null = no limit)] */
export const AMOUNT_CHOICES = [['u500', 'Under ₹500', 0, 500], ['500', '₹500 to ₹2,000', 500, 2000], ['2000', '₹2,000 to ₹10,000', 2000, 10000], ['10000', 'Over ₹10,000', 10000, null]];

export const emptySide = () => ({ main: [], category: [], sub: [], account: [], counting: [], party: [], tags: [], amount: [], date: 'any', sort: 'new' });
export const emptyFilters = () => ({ spend: emptySide(), income: emptySide() });

const has = (list, v) => (list || []).some((c) => norm(c) === norm(v));
const anyOf = (list, values) => !(list || []).length || (Array.isArray(values) ? values : [values]).some((v) => has(list, v));

/** Rows of one side that pass every chosen filter, sorted, with the side's own total. */
export function filterSide(txns, side, f = emptySide(), now = Date.now()) {
  const isSpend = side === 'spend';
  const day = 86400000;
  const startOfToday = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate()).getTime();
  const since = f.date === 'today' ? startOfToday : f.date === '7d' ? startOfToday - 6 * day : f.date === '30d' ? startOfToday - 29 * day : null;
  const ranges = (f.amount || []).map((k) => AMOUNT_CHOICES.find((a) => a[0] === k)).filter(Boolean);
  const rows = (txns || []).filter((x) => {
    if (!x || x.needsReview || x.type !== side) return false;
    if (isSpend && !anyOf(f.main, x.main)) return false;
    if (!anyOf(f.category, x.category)) return false;
    if (isSpend && !anyOf(f.sub, x.sub)) return false;
    if (!isSpend && !anyOf(f.party, x.party)) return false;
    if ((f.account || []).length && !has(f.account, x.account)) return false;
    if (isSpend && (f.counting || []).length) {
      const state = x.isExpense === false ? 'excluded' : 'counted';
      if (!has(f.counting, state)) return false;
    }
    if ((f.tags || []).length && !anyOf(f.tags, x.tags || [])) return false;
    const at = new Date(x.at).getTime();
    if (since != null && !(at >= since && at < startOfToday + day)) return false;
    if (ranges.length) { const a = num(x); if (!ranges.some(([, , lo, hi]) => a >= lo && (hi == null || a < hi))) return false; }
    return true;
  });
  const by = { new: (a, b) => new Date(b.at) - new Date(a.at), old: (a, b) => new Date(a.at) - new Date(b.at), high: (a, b) => num(b) - num(a), low: (a, b) => num(a) - num(b) };
  rows.sort(by[f.sort] || by.new);
  const total = rows.filter((x) => (isSpend ? x.isExpense !== false : true)).reduce((s, x) => s + num(x), 0);
  return { rows, count: rows.length, total, notCounted: isSpend ? rows.filter((x) => x.isExpense === false).reduce((s, x) => s + num(x), 0) : 0 };
}

/**
 * The choices a drop-down offers: what the side's entries really have, narrowed by the earlier choices
 * (Main -> Category -> Sub-category). Returns [value, count] pairs, most used first.
 */
export function optionsFor(txns, side, f = emptySide(), field) {
  const count = new Map();
  for (const x of txns || []) {
    if (!x || x.needsReview || x.type !== side) continue;
    if (field === 'category' && side === 'spend' && !anyOf(f.main, x.main)) continue;
    if (field === 'sub' && !(anyOf(f.main, x.main) && anyOf(f.category, x.category))) continue;
    const raw = field === 'tags' ? (x.tags || []) : field === 'account' ? [x.account].filter(Boolean) : [x[field]];
    for (const v of raw) { const k = String(v ?? '').trim(); if (k) count.set(k, (count.get(k) || 0) + 1); }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Choices that no longer fit after an earlier drop-down changed (a Category outside the chosen Main) are dropped. */
export function pruneNarrowed(txns, side, f) {
  if (side !== 'spend') return f;
  const keep = (field) => (f[field] || []).filter((v) => optionsFor(txns, side, { ...f, ...(field === 'category' ? { category: [] } : { sub: [] }) }, field).some(([o]) => norm(o) === norm(v)));
  const category = keep('category');
  const sub = (() => { const g = { ...f, category }; return (g.sub || []).filter((v) => optionsFor(txns, side, { ...g, sub: [] }, 'sub').some(([o]) => norm(o) === norm(v))); })();
  return { ...f, category, sub };
}

export const toggleChoice = (list, v) => (has(list, v) ? (list || []).filter((c) => norm(c) !== norm(v)) : [...(list || []), v]);

/** "Bills, Fuel +2": up to two names, the rest counted. */
export function summarise(values = [], labelOf = (v) => v) {
  const names = values.map(labelOf);
  if (names.length <= 2) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
}

export const activeCountOf = (f = emptySide()) => MULTI_FIELDS.filter((k) => (f[k] || []).length).length + (f.date && f.date !== 'any' ? 1 : 0);
