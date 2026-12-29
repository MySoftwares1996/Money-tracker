/**
 * "Money until payday" (the Dashboard card, src/PaydayCard.js): what is free until the next salary, worked out on the phone from your own data.
 *
 *   free = money in your accounts now  -  card bills, planned payments and loans you owe that fall due before salary  -  usual daily spending x days left
 *
 *   salaryDay(txns, now)            the day of the month salary usually arrives, learnt from the biggest income of each of the last months; null if unsure
 *   paydayPlan(db, now)             { state: 'ok' | 'tight' | 'short' | 'noBalance' | 'noSalary', free, start, events, daily, days, next, series, keepUnder, ... }
 * Settings: settings.payday = { day: 1..31 | null (auto), scope: 'all' | 'bank' }. Pure, no React.
 */
import { dueSoonCards } from './shell/dashboardCore';
import { loansView } from './loansView';
import { accountSummaries, ALL_MONTHS } from './expenseFilter';
import { advance } from './moneyBudget';

const DAY = 86400000;
const r0 = (n) => Math.round(Number(n) || 0);
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const pad = (n) => String(n).padStart(2, '0');
const mkOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const SALARY = /salary|salaries|wages|stipend|payroll/i;
export const PAY_SCOPES = [['all', 'All accounts'], ['bank', 'Bank only']];
const scopeKinds = (scope) => (scope === 'bank' ? ['bank'] : ['bank', 'cash', 'wallet']);

/** The usual salary day: the day of the biggest income in each of the last 6 months (a "Salary" entry first), when 2+ months agree within 3 days. */
export function salaryDay(txns = [], now = new Date(), months = 6) {
  const from = new Date(now.getFullYear(), now.getMonth() - months, 1).getTime();
  const best = new Map();   // month -> the entry that is most likely the salary
  for (const x of txns || []) {
    if (!x || x.type !== 'income' || x.needsReview || x.link || x.refundOf) continue;
    const d = new Date(x.at);
    if (!(d.getTime() >= from) || d > now) continue;
    const mk = mkOf(d);
    const score = (SALARY.test(`${x.category || ''} ${x.main || ''} ${x.party || ''}`) ? 1e12 : 0) + (Number(x.amount) || 0);
    const was = best.get(mk);
    if (!was || score > was.score) best.set(mk, { score, day: d.getDate(), salary: score >= 1e12, amount: Number(x.amount) || 0 });
  }
  const list = [...best.values()];
  if (list.length < 2) return null;
  // A salary paid at the end or start of a month (30th, 1st) is the same day: compare on a circle of 31 days.
  const days = list.map((x) => x.day).sort((a, b) => a - b);
  const median = days[Math.floor(days.length / 2)];
  const near = list.filter((x) => { const dd = Math.abs(x.day - median); return Math.min(dd, 31 - dd) <= 3; });
  if (near.length < 2 || near.length < Math.ceil(list.length / 2)) return null;
  return { day: median, months: near.length, amount: r0(near.reduce((s, x) => s + x.amount, 0) / near.length) };
}

/** The next salary date on or after today for `day` (a 31 in a 30-day month is the 30th). Already paid this month (an income of half the usual or more
 *  in the last 5 days) moves it to next month. */
export function nextSalary(day, now = new Date(), txns = [], usual = 0) {
  const today = midnight(now);
  const at = (y, m) => new Date(y, m, Math.min(day, daysIn(y, m)));
  let d = at(today.getFullYear(), today.getMonth());
  const paid = usual > 0 && (txns || []).some((x) => x && x.type === 'income' && !x.needsReview && !x.link && (Number(x.amount) || 0) >= usual / 2
    && new Date(x.at) <= now && now - new Date(x.at) <= 5 * DAY);
  if (d < today || (d.getTime() === today.getTime() && paid)) d = at(today.getFullYear(), today.getMonth() + 1);
  return d;
}

/** Usual spending per day from these accounts over the last `days` days; planned (repeating) entries are left out, they are counted on their day. */
export function usualDaily(txns = [], accountIds = new Set(), now = new Date(), days = 60) {
  const from = now.getTime() - days * DAY;
  let sum = 0;
  for (const x of txns || []) {
    if (!x || x.type !== 'spend' || x.needsReview || x.isExpense === false || x.recurringId || x.link || Number(x.amount) <= 0) continue;
    if (!accountIds.has(x.account)) continue;
    const t = new Date(x.at).getTime();
    if (t >= from && t <= now.getTime()) sum += Number(x.amount) || 0;
  }
  return r0(sum / days);
}

const dayOf = (key) => { const [y, m, d] = String(key).split('-').map(Number); return new Date(y, m - 1, d); };

export function paydayPlan(db, now = new Date()) {
  const ex = db?.expenses || {};
  const cfg = db?.settings?.payday || {};
  const scope = cfg.scope === 'bank' ? 'bank' : 'all';
  const txns = ex.txns || [];
  const kinds = scopeKinds(scope);
  const accounts = accountSummaries((ex.accounts || []).filter((a) => kinds.includes(a.kind || 'bank') && !a.hidden && !a.archived), txns, ALL_MONTHS);
  const known = accounts.filter((a) => a.balanceAt || Number(a.opening));
  const auto = salaryDay(txns, now);
  const pick = Number(cfg.day) >= 1 && Number(cfg.day) <= 31 ? Number(cfg.day) : null;
  const day = pick || (auto && auto.day) || null;
  const base = { scope, pick, auto, day, accounts: accounts.map((a) => ({ id: a.id, name: a.name, balance: r0(a.balance) })) };
  if (!day) return { ...base, state: 'noSalary' };
  if (!known.length) return { ...base, state: 'noBalance' };
  const next = nextSalary(day, now, txns, auto ? auto.amount : 0);
  const today = midnight(now);
  const days = Math.max(0, Math.round((next - today) / DAY));
  const start = r0(accounts.reduce((s, a) => s + (Number(a.balance) || 0), 0));
  const ids = new Set(accounts.map((a) => a.id));
  const daily = usualDaily(txns, ids, now);

  // What falls due before salary: card bills, planned (repeating) payments from these accounts, loans you owe with a due date.
  const events = [];
  for (const c of dueSoonCards(db, now)) if (c.days >= 0 && c.days < days && c.amount > 0) events.push({ key: `card:${c.id}`, kind: 'card', title: `${c.name} card bill`, amount: r0(c.amount), days: c.days });
  for (const r of ex.recurring || []) {
    if (!r || r.paused || !r.next || !(Number(r.amount) > 0) || (r.account && !ids.has(r.account))) continue;
    // A weekly one can come more than once before salary.
    let on = r.next;
    for (let i = 0; i < 6; i += 1) {
      const d = Math.round((dayOf(on) - today) / DAY);
      if (d >= days) break;
      if (d >= 0) events.push({ key: `rec:${r.id}:${on}`, kind: 'planned', title: r.title || r.category || 'Planned payment', amount: r0(r.amount), days: d });
      on = advance(r, on);
    }
  }
  for (const r of loansView(db || {}, now).dueSoon || []) {
    if (r.dir !== 'borrowed' || r.daysToDue == null || r.daysToDue < 0 || r.daysToDue >= days || !(r.amount > 0)) continue;
    events.push({ key: `loan:${r.id}`, kind: 'loan', title: `You owe ${r.person}`, amount: r0(r.amount), days: r.daysToDue });
  }
  events.sort((a, b) => a.days - b.days || b.amount - a.amount);

  // The balance at the end of each day until salary (today counts as a full day of usual spending: the rest of it is still ahead).
  const series = [];
  let bal = start;
  for (let d = 0; d < days; d += 1) {
    bal -= daily;
    for (const e of events) if (e.days === d) bal -= e.amount;
    series.push({ days: d, date: new Date(today.getTime() + d * DAY), balance: r0(bal) });
  }
  const free = days ? series[series.length - 1].balance : start;
  const dues = events.reduce((s, e) => s + e.amount, 0);
  const cushion = Math.max(2000, daily * 3);
  const low = series.reduce((m, p) => (m == null || p.balance < m.balance ? p : m), null);
  const tightFrom = series.find((p) => p.balance < cushion) || null;
  const state = free < 0 ? 'short' : free < cushion ? 'tight' : 'ok';
  // How much a day keeps the cushion until salary (only said when it is tight or short, and there is something to spend).
  const keepUnder = state !== 'ok' && days > 0 ? Math.max(0, Math.floor((start - dues - cushion) / days / 50) * 50) : null;
  return { ...base, state, next, days, start, daily, events, dues, free, series, low, tightFrom, cushion, keepUnder, known: known.length };
}

/** The short date "1 Jan". */
export const shortDate = (d) => `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}`;
/** "around the 1st" */
export const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

/**
 * The money range the payday chart draws, { lo, hi }. When the money never goes below zero the chart no longer starts at ₹0: a
 * balance of ₹4.8 lakh losing ₹900 a day was a flat line at the very top of an empty box. It starts a little under the lowest point
 * instead (1.5 times the fall below it), so the slope down to salary day shows. Below zero, zero stays in the range (the dashed line).
 */
export function chartRange(balances = []) {
  const v = (balances || []).map(Number).filter(Number.isFinite);
  if (!v.length) return { lo: 0, hi: 1 };
  const hi = Math.max(...v); const low = Math.min(...v);
  if (low < 0) return { lo: low, hi: Math.max(hi, 1) };
  const fall = hi - low;
  if (fall <= 0) return { lo: Math.max(0, low - Math.max(1, hi * 0.1)), hi: hi || 1 };
  return { lo: Math.max(0, low - fall * 1.5), hi };
}
