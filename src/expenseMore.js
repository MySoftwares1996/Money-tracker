/**
 * Daily Expenses, round 3, all pure (tested in tests/suites/expenses-more.mjs):
 *  - budgets that carry on into a new month until you change them;
 *  - the reminder the evening before a repeating expense, and "skip the next one";
 *  - what is left of a category's (or Needs / Wants) limit while an entry is typed;
 *  - the month's report given on the 1st (total, top 3 categories, against the month before);
 *  - who you paid most;
 *  - counting the cash in your wallet against the Cash account.
 */
import { ownAmount } from './ownShare';
import { advance } from './moneyBudget';
import { scopeToMonth } from './expenseFilter';
import { rolledCats } from './expensePlus';

const pad = (n) => String(n).padStart(2, '0');
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n) => Math.round(n * 100) / 100;
export const monthKeyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
/** The month before "YYYY-MM". */
export const prevMonth = (mk) => { const [y, m] = mk.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`; };
const hasAny = (o) => !!o && Object.values(o).some((v) => num(v) > 0);
const counted = (x) => x && x.type === 'spend' && x.isExpense !== false && !x.needsReview;

/* ---------- budgets carry on ---------- */

/** The newest month before `mk` that has any budget set (the whole month, a category or Needs / Wants), or null. */
export function lastBudgetMonth(ex = {}, mk) {
  const keys = new Set([...Object.keys(ex.budgets || {}), ...Object.keys(ex.categoryBudgets || {}), ...Object.keys(ex.mainCategoryBudgets || {})]);
  return [...keys].filter((k) => /^\d{4}-\d{2}$/.test(k) && k < mk
    && (num(ex.budgets?.[k]) > 0 || hasAny(ex.categoryBudgets?.[k]) || hasAny(ex.mainCategoryBudgets?.[k]))).sort().pop() || null;
}

/** The budgets of month `from` as they would be copied: { budget, cats, mains }. */
export function budgetsOf(ex = {}, from) {
  return { budget: num(ex.budgets?.[from]), cats: { ...(ex.categoryBudgets?.[from] || {}) }, mains: { ...(ex.mainCategoryBudgets?.[from] || {}) } };
}

/**
 * A month with no budget of its own takes the last month's (the month total, the category limits and the Needs / Wants
 * split), so the bars and the 80% / 100% notices go on in a new month. Returns the new expenses, or null when nothing changes
 * (the month already has a budget, or there is none before it). A budget cleared on purpose is saved as 0 and stays cleared.
 */
export function carryBudgets(ex = {}, mk) {
  if (Object.prototype.hasOwnProperty.call(ex.budgets || {}, mk) || ex.categoryBudgets?.[mk] || ex.mainCategoryBudgets?.[mk]) return null;
  const from = lastBudgetMonth(ex, mk);
  if (!from) return null;
  const b = budgetsOf(ex, from);
  // "Carry unspent category money over" (expenses.budgetRollover): straight after the last month, what was not spent of each
  // category's limit is added to it.
  if (ex.budgetRollover && from === prevMonth(mk)) b.cats = { ...b.cats, ...rolledCats(ex, from) };
  return {
    ...ex,
    budgets: { ...(ex.budgets || {}), [mk]: b.budget },
    categoryBudgets: { ...(ex.categoryBudgets || {}), [mk]: b.cats },
    mainCategoryBudgets: { ...(ex.mainCategoryBudgets || {}), [mk]: b.mains },
  };
}

/**
 * A month's salary / budget belongs to that month only: a new month starts at 0 until the salary comes in as income (AddTransaction sets
 * the month's budget from it) or the person sets it. Once, a month that was filled with an exact copy of the month before (what the app used
 * to do by itself) is emptied; after that, `expenses.budgetCarryOff` is set and nothing is touched again. Returns the new expenses or null.
 */
export function dropCarriedBudgets(ex = {}, mk) {
  if (ex.budgetCarryOff) return null;
  const from = prevMonth(mk);
  const same = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});
  const copy = num(ex.budgets?.[mk]) > 0 && num(ex.budgets?.[mk]) === num(ex.budgets?.[from]) && same(ex.categoryBudgets?.[mk], ex.categoryBudgets?.[from]) && same(ex.mainCategoryBudgets?.[mk], ex.mainCategoryBudgets?.[from]);
  if (!copy) return { ...ex, budgetCarryOff: true };
  const { [mk]: _b, ...budgets } = ex.budgets || {};
  const { [mk]: _c, ...categoryBudgets } = ex.categoryBudgets || {};
  const { [mk]: _m, ...mainCategoryBudgets } = ex.mainCategoryBudgets || {};
  return { ...ex, budgets, categoryBudgets, mainCategoryBudgets, budgetCarryOff: true };
}

/* ---------- repeating expenses: the evening before, and skip ---------- */

export const RECUR_REMIND_HOUR = 20;     // 8 pm the evening before

/** The reminders to book: one per repeating expense that is on, at 8 pm the day before its next date (only when that is still ahead). */
export function recurringReminders(recurring = [], now = new Date()) {
  const out = [];
  for (const r of recurring || []) {
    if (!r || r.paused || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.next || ''))) continue;
    const [y, m, d] = r.next.split('-').map(Number);
    const at = new Date(y, m - 1, d - 1, RECUR_REMIND_HOUR, 0, 0);
    if (at.getTime() <= now.getTime()) continue;
    out.push({ id: r.id, at, title: r.title, amount: num(r.amount), on: r.next });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The repeat with its next date moved on by one, without an entry for the skipped date. */
export const skipNext = (r) => (r && r.next ? { ...r, next: advance(r, r.next), skipped: [...(r.skipped || []), r.next].slice(-12) } : r);

/* ---------- what is left while typing ---------- */

/**
 * For an entry being typed: what is left of its category's limit this month after it (else of its Needs / Wants limit).
 * `editingId` leaves out the entry being edited, so its old amount is not counted twice. Null when no limit applies.
 */
export function limitLeftFor(ex = {}, { category, main, amount = 0, at = new Date(), editingId = null } = {}) {
  const mk = monthKeyOf(new Date(at));
  const spends = scopeToMonth(ex.txns || [], mk).filter((x) => counted(x) && x.id !== editingId);
  const pick = (kind, name, limits) => {
    const limit = num(limits?.[name]);
    if (!name || !(limit > 0)) return null;
    const spent = spends.filter((x) => x[kind] === name).reduce((s, x) => s + ownAmount(x), 0);
    const left = round2(limit - spent - num(amount));
    return { kind, name, limit, spent: round2(spent), left, over: left < 0 };
  };
  return pick('category', category, ex.categoryBudgets?.[mk]) || pick('main', main, ex.mainCategoryBudgets?.[mk]);
}

/* ---------- the month's report on the 1st ---------- */

/**
 * Last month in a few lines, given once when the app is first opened in a new month: { mk, total, top: [{ name, amount }],
 * prevTotal, change (share against the month before, null without one) }. Null when it was already given or last month is empty.
 */
export function monthReportDue(ex = {}, now = new Date()) {
  const mk = prevMonth(monthKeyOf(now));
  if (ex.monthReportSent && ex.monthReportSent >= mk) return null;
  const spendsOf = (k) => scopeToMonth(ex.txns || [], k).filter(counted);
  const rows = spendsOf(mk);
  if (!rows.length) return null;
  const total = round2(rows.reduce((s, x) => s + ownAmount(x), 0));
  const cats = {};
  for (const x of rows) { const c = x.category || 'Uncategorised'; cats[c] = (cats[c] || 0) + ownAmount(x); }
  const top = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, amount]) => ({ name, amount: round2(amount) }));
  const prevTotal = round2(spendsOf(prevMonth(mk)).reduce((s, x) => s + ownAmount(x), 0));
  return { mk, total, top, prevTotal, change: prevTotal > 0 ? (total - prevTotal) / prevTotal : null };
}

/* ---------- who you paid most ---------- */

/** The payees with the most counted spending, most first: [{ name, amount, count }]. Payee names are matched without case or spaces. */
export function topPayees(txns = [], n = 8) {
  const m = new Map();
  for (const x of txns) {
    if (!counted(x)) continue;
    const name = String(x.party || '').trim();
    if (!name) continue;
    const key = name.toLowerCase().replace(/\s+/g, ' ');
    const cur = m.get(key) || { name, amount: 0, count: 0 };
    cur.amount += ownAmount(x); cur.count += 1;
    m.set(key, cur);
  }
  return [...m.values()].map((p) => ({ ...p, amount: round2(p.amount) })).sort((a, b) => b.amount - a.amount || b.count - a.count).slice(0, n);
}

/* ---------- counting the cash ---------- */

/**
 * The cash you counted against what the Cash account says: { diff } (positive: more in the wallet than recorded) and the
 * entry that puts it right - money spent and not written down is a spend (counted, "Cash not recorded"), extra cash is
 * income ("Cash found"). Null when they match.
 */
export function cashFix(balance, countedCash, cashId, { id, at = new Date() } = {}) {
  const diff = round2(num(countedCash) - num(balance));
  if (!cashId || Math.abs(diff) < 0.01) return null;
  const spend = diff < 0;
  return {
    diff,
    entry: {
      id, type: spend ? 'spend' : 'income', amount: Math.abs(diff), at: new Date(at).toISOString(), party: spend ? 'Cash not recorded' : 'Cash found',
      mode: 'Cash', account: cashId, isExpense: true, main: null, sub: null, tags: [], repeats: false, category: spend ? 'Unknown' : 'Other',
      note: 'From counting the cash in hand', attachments: [], source: 'cash-count', needsReview: false,
    },
  };
}
