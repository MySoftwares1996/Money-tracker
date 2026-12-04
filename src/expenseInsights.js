/**
 * Small pure helpers for the Expenses screen, kept apart so they are tested:
 * reading a typed amount, budget limits against what was spent, and the
 * "Dues & Reminders" list of repeating payments.
 */
import { ownAmount } from './ownShare';
import { ringCounts, ringCfg } from './ringCore';

/**
 * A typed amount as a number. "1,250", "₹ 1,250.50" and "Rs. 500" all read;
 * plain Number() rejected every one of them with "Enter an amount first".
 * NaN when nothing numeric is left.
 */
export function parseAmountInput(s) {
  if (typeof s === 'number') return s;
  const clean = String(s ?? '').replace(/₹|rs\.?|inr/gi, '').replace(/[,\s]/g, '');
  if (!clean || !/^-?\d*\.?\d+$/.test(clean)) return NaN;
  return Number(clean);
}

/**
 * Each budget limit set for the month against what was spent in it:
 * main categories (Needs/Wants/Savings) first, then categories, the
 * fullest first within each. These limits were saved but never shown.
 */
export function budgetUsage(spends = [], catBudget = {}, mainBudget = {}) {
  const sum = (key) => {
    const m = new Map();
    for (const x of spends) {
      const k = x[key] || 'Uncategorised';
      m.set(k, (m.get(k) || 0) + (ownAmount(x) || 0));
    }
    return m;
  };
  const rows = (budgets, totals, kind) => Object.entries(budgets || {})
    .map(([name, v]) => ({ kind, name, limit: Number(v) || 0, spent: totals.get(name) || 0 }))
    .filter((r) => r.limit > 0)
    .map((r) => ({ ...r, pct: r.spent / r.limit, over: r.spent > r.limit, left: r.limit - r.spent }))
    .sort((a, b) => b.pct - a.pct);
  return [...rows(mainBudget, sum('main'), 'main'), ...rows(catBudget, sum('category'), 'category')];
}

const BUDGET_STEPS = [80, 100];

/**
 * Budget notices: when a month's spending first reaches 80% and then 100% of the monthly budget, or of a category or Needs/Wants limit.
 * `sent` = { mk, keys: { 'total:80': true } } from last time; each notice is given once a month. Returns { alerts: [{ key, title, body }], sent }.
 */
export function budgetAlertsNow({ spends = [], mk, budget = 0, catBudget = {}, mainBudget = {}, sent = null } = {}) {
  const keys = { ...(sent && sent.mk === mk ? sent.keys : {}) };
  const alerts = [];
  const rupees = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
  const rows = [];
  const total = spends.reduce((s, x) => s + (ownAmount(x) || 0), 0);
  if (Number(budget) > 0) rows.push({ id: 'total', name: 'your monthly budget', limit: Number(budget), spent: total });
  for (const r of budgetUsage(spends, catBudget, mainBudget)) rows.push({ id: `${r.kind}:${r.name}`, name: `${r.name} limit`, limit: r.limit, spent: r.spent });
  for (const r of rows) {
    const pct = (r.spent / r.limit) * 100;
    const hit = BUDGET_STEPS.filter((s) => pct >= s);
    for (const s of BUDGET_STEPS) keys[`${r.id}:${s}`] = keys[`${r.id}:${s}`] || false;
    const top = hit.length ? hit[hit.length - 1] : 0;
    // Both steps passed in one go give only the higher notice.
    for (const s of hit) { const k = `${r.id}:${s}`; if (keys[k] === true) continue; keys[k] = true; if (s === top) alerts.push({ key: k, title: s >= 100 ? `⚠️ ${r.name} is used up` : `💸 ${s}% of ${r.name} used`, body: s >= 100 ? `${rupees(r.spent)} spent against ${rupees(r.limit)}${r.spent > r.limit ? ` - ${rupees(r.spent - r.limit)} over` : ''}.` : `${rupees(r.spent)} of ${rupees(r.limit)} spent; ${rupees(r.limit - r.spent)} left this month.` }); }
  }
  for (const k of Object.keys(keys)) if (keys[k] === false) delete keys[k];
  return { alerts, sent: { mk, keys } };
}

const DAY = 24 * 60 * 60 * 1000;
const STOPPED_AFTER_DAYS = 45;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** The same day a month on, kept inside a shorter month (31 Jan -> 28/29 Feb). */
export function sameDayNextMonth(d) {
  const last = new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), last));
}

/**
 * Repeating payments with when each is next due: every payee marked
 * "repeats", or paid in 3 or more different months. Due a month after the
 * last payment. `state` is 'paid' (paid this calendar month), 'overdue',
 * 'today' or 'upcoming'; overdue first, then the soonest. The list used to
 * say "Due soon" for every payee, whatever the date.
 */
export function duesFromTxns(txns = [], now = new Date(), monthKeyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`) {
  const byParty = new Map();
  for (const x of txns) {
    if (!x || x.type !== 'spend' || x.needsReview || x.isExpense === false) continue;
    const name = String(x.party || '').trim();
    const k = name.toLowerCase();
    if (!k || k === 'unknown') continue;
    const at = new Date(x.at);
    if (Number.isNaN(at.getTime())) continue;
    const g = byParty.get(k) || { months: new Set(), repeats: false, last: null };
    g.months.add(monthKeyOf(at));
    if (x.repeats) g.repeats = true;
    if (!g.last || at > new Date(g.last.at)) g.last = x;
    byParty.set(k, g);
  }
  const today = startOfDay(now);
  const thisMonth = monthKeyOf(now);
  const out = [];
  for (const g of byParty.values()) {
    if (!g.repeats && g.months.size < 3) continue;
    const lastAt = new Date(g.last.at);
    const dueAt = sameDayNextMonth(lastAt);
    const days = Math.round((startOfDay(dueAt) - today) / DAY);
    // Not paid for well over a month past its due date: it stopped (a cancelled subscription, a moved-out rent),
    // and used to sit in "Due soon" for ever as "Overdue by 400 days".
    if (days < -STOPPED_AFTER_DAYS) continue;
    const state = monthKeyOf(lastAt) === thisMonth ? 'paid' : days < 0 ? 'overdue' : days === 0 ? 'today' : 'upcoming';
    out.push({ id: g.last.id, party: g.last.party, amount: Number(g.last.amount) || 0, last: g.last, lastAt: lastAt.toISOString(), dueAt: dueAt.toISOString(), days, state });
  }
  const rank = { overdue: 0, today: 1, upcoming: 2, paid: 3 };
  return out.sort((a, b) => rank[a.state] - rank[b.state] || a.days - b.days);
}

export function dueLabel(d) {
  if (d.state === 'paid') return 'Paid this month';
  if (d.state === 'today') return 'Due today';
  if (d.state === 'overdue') return `Overdue by ${-d.days} ${d.days === -1 ? 'day' : 'days'}`;
  return `Due in ${d.days} ${d.days === 1 ? 'day' : 'days'}`;
}

/**
 * Spending of the last `n` months side by side, grouped by category, main
 * category or tag ('category' | 'main' | 'tag'), ending with `endMk`
 * ("2026-10"). A spend with several tags counts under each of them.
 * Rows come biggest-in-the-latest-month first, each with its month values,
 * total and the change from the month before: { months, totals, rows }.
 */
export function compareMonths(txns = [], endMk, by = 'category', n = 3) {
  const [y, m] = String(endMk).split('-').map(Number);
  const months = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const idx = new Map(months.map((k, i) => [k, i]));
  const none = by === 'tag' ? 'No tag' : 'Uncategorised';
  const map = new Map();
  const totals = months.map(() => 0);
  for (const x of txns) {
    if (!x || x.type !== 'spend' || x.isExpense === false || x.needsReview) continue;
    const d = new Date(x.at);
    const i = idx.get(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    if (i === undefined) continue;
    const amt = ownAmount(x) || 0;
    totals[i] += amt;
    const keys = by === 'tag' ? (Array.isArray(x.tags) && x.tags.length ? x.tags : [none]) : [x[by] || none];
    for (const k of keys) {
      if (!map.has(k)) map.set(k, months.map(() => 0));
      map.get(k)[i] += amt;
    }
  }
  const rows = [...map.entries()].map(([label, values]) => {
    const last = values[values.length - 1];
    const prev = values[values.length - 2] ?? 0;
    return { label, values, total: values.reduce((s, v) => s + v, 0), change: last - prev, changePct: prev ? (last - prev) / prev : null };
  }).sort((a, b) => b.values[b.values.length - 1] - a.values[a.values.length - 1] || b.total - a.total);
  return { months, totals, rows };
}

/* ---------- budget split and savings ---------- */

/** The default split of a monthly budget across the main categories, in percent. */
const DEFAULT_MAIN_PCTS = { Needs: 40, Wants: 20, Savings: 40 };
export const isSavingsMain = (name) => /saving/i.test(String(name || ''));
/**
 * An entry that counts as SPENDING, by ONE rule everywhere (Home, the Expenses ring, the widget, the month-end card, Net worth): the Home ring's own
 * (src/ringCore.js ringCounts with settings.ringCfg). Without a choice it leaves out money put aside under Savings; what the person picked in Ring settings wins.
 * `cfg` is settings.ringCfg.
 */
export const countsAsSpent = (x, cfg) => ringCounts(x, ringCfg(cfg));

/** A percentage for every main category: the one you set, else the default, else 0 (a category you add yourself). */
export function mainPcts(stored = {}, mainCategories = []) {
  const out = {};
  for (const m of mainCategories) {
    const v = Number(stored?.[m] ?? DEFAULT_MAIN_PCTS[m] ?? 0);
    out[m] = Number.isFinite(v) && v >= 0 ? v : 0;
  }
  return out;
}

/** The monthly budget split by those percentages, in whole rupees: { Needs: 16600, ... }. */
export function splitBudget(budget = 0, pcts = {}) {
  const b = Number(budget) || 0;
  return Object.fromEntries(Object.entries(pcts).map(([k, p]) => [k, Math.round((b * (Number(p) || 0)) / 100)]));
}

const mkOf = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/**
 * One month's savings. The savings target is the Savings share of the
 * budget. Spending over a main category's limit (Needs, Wants or one you
 * added) comes off it, and so does spending beyond everything the budget
 * allows outside savings (spends with no main category count there) -
 * whichever is larger, so nothing is taken twice. Spends filed under Savings
 * are money set aside, not spending. A negative `saved` is spending beyond
 * the whole budget, taken from earlier months' savings.
 */
export function monthSavings(txns = [], mk, budget = 0, limits = {}) {
  const b = Number(budget) || 0;
  const savingsKey = Object.keys(limits).find(isSavingsMain);
  const target = savingsKey ? Number(limits[savingsKey]) || 0 : 0;
  const byMainSpent = {};
  let spent = 0;
  let setAside = 0;                          // money really put aside: entries filed under Savings (the planned share above is only a target)
  for (const x of txns) {
    if (x && x.type === 'spend' && !x.needsReview && isSavingsMain(x.main) && mkOf(x.at) === mk && Number.isFinite(Number(x.amount))) setAside += Number(x.amount);
    if (!x || x.type !== 'spend' || x.isExpense === false || x.needsReview || mkOf(x.at) !== mk) continue;
    if (isSavingsMain(x.main)) continue;
    const amt = ownAmount(x) || 0;
    spent += amt;
    const k = x.main || '';
    byMainSpent[k] = (byMainSpent[k] || 0) + amt;
  }
  const byMain = {};
  let perMain = 0;
  for (const [name, limit] of Object.entries(limits)) {
    if (isSavingsMain(name) || !(Number(limit) > 0)) continue;
    const over = Math.max(0, (byMainSpent[name] || 0) - Number(limit));
    if (over > 0) { byMain[name] = over; perMain += over; }
  }
  const overall = Math.max(0, spent - (b - target));
  const overspend = Math.max(perMain, overall);
  const saved = target - overspend;
  return { mk, budget: b, target, spent, overspend, byMain, saved, fromEarlier: Math.max(0, -saved), setAside, budgetLeft: Math.max(0, b - spent) };
}

/**
 * Savings month by month, for every month with a budget up to `upToMk`, and
 * the running total: a month over its whole budget draws on what earlier
 * months saved. { months, total, before } - `before` is the total up to the
 * month before `upToMk`.
 */
export function savingsLedger(txns = [], budgets = {}, mainBudgets = {}, upToMk) {
  const keys = Object.keys(budgets || {}).filter((k) => Number(budgets[k]) > 0 && (!upToMk || k <= upToMk)).sort();
  let total = 0; let before = 0; let setAsideTotal = 0;
  const months = keys.map((k) => {
    const m = monthSavings(txns, k, budgets[k], mainBudgets?.[k] || {});
    if (k !== upToMk) before += m.saved;
    total += m.saved;
    setAsideTotal += m.setAside;
    return m;
  });
  return { months, total, before, setAsideTotal };
}

/* ---------- planning the rest of the month ---------- */

/**
 * What is left to spend, for planning the days ahead. The savings share is set aside first, so the spendable
 * money is the budget less the savings target; spending to date (not counting money filed under Savings) comes
 * off it. Returns { spendable, spent, available, over, daysLeft, perDay, perWeek, mains, dues, duesTotal, afterDues }.
 *  - monthSaving: monthSavings(...) for the month ({ target, spent });
 *  - limits: { Needs: 16600, Wants: 8300, Savings: 16600 } (the month's main-category limits);
 *  - spends: the month's counted spends (to split what was spent per main category);
 *  - dues: duesFromTxns(...) - payments expected again this month and not yet paid are set against what is left.
 */
export function spendPlan({ budget = 0, monthSaving = null, limits = {}, spends = [], dues = [], now = new Date() } = {}) {
  const b = Number(budget) || 0;
  const target = Number(monthSaving?.target) || 0;
  const spendable = Math.max(0, b - target);
  const spent = monthSaving ? Number(monthSaving.spent) || 0 : spends.reduce((s, x) => s + (isSavingsMain(x.main) ? 0 : ownAmount(x) || 0), 0);
  const available = Math.max(0, spendable - spent);
  const daysLeft = Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1);   // today included
  const perDay = available / daysLeft;
  const perWeek = Math.min(available, perDay * 7);
  const byMain = {};
  for (const x of spends) {
    if (isSavingsMain(x.main)) continue;
    const k = x.main || '';
    byMain[k] = (byMain[k] || 0) + (ownAmount(x) || 0);
  }
  const mains = Object.entries(limits)
    .filter(([name, limit]) => !isSavingsMain(name) && Number(limit) > 0)
    .map(([name, limit]) => {
      const used = byMain[name] || 0;
      const left = Math.max(0, Number(limit) - used);
      return { name, limit: Number(limit), spent: used, left, over: Math.max(0, used - Number(limit)), perDay: left / daysLeft };
    });
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  // Everything still owed by the month's end - including a payment overdue from last month, which the old
  // same-calendar-month check left out, so "free to spend after these" came out too high.
  const coming = dues.filter((d) => d.state !== 'paid' && new Date(d.dueAt) <= monthEnd);
  const duesTotal = coming.reduce((s, d) => s + (Number(d.amount) || 0), 0);
  return {
    spendable, spent, available, over: Math.max(0, spent - spendable), daysLeft, perDay, perWeek, mains,
    dues: coming, duesTotal, afterDues: Math.max(0, available - duesTotal),
  };
}
