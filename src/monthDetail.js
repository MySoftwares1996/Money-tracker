/**
 * The detail behind the Month screen's cards (pure, tested in tests/suites/month-detail.mjs):
 *   categoryDetail(txns, category, mk, now)   one category of a month: total, share, per day, sub-categories, payees, days, against last month
 *   monthDetail(txns, mk, now)                the whole month: money in and out, weeks, weekdays, biggest days and entries, against last month
 *   payDetail(db, now)                        everything still to pay in the order to pay it, and what is left after paying it all
 * "Spent" is the same figure as Home: entries counted as spending, your own share of a shared bill, nothing dated ahead.
 */
import { ownRow } from './ownShare';
import { isAhead } from './dayAhead';
import { duesView } from './duesView';
import { loansView } from './loansView';
import { accountSummaries, ALL_MONTHS } from './expenseFilter';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const mkOf = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}` : ''; };
const dayOfMonth = (iso) => new Date(iso).getDate();
export const prevMonth = (mk) => { const [y, m] = mk.split('-').map(Number); const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const daysIn = (mk) => { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); };

/** The month's counted spends (own share, nothing dated ahead of `now`). */
export function monthSpends(txns, mk, now = new Date()) {
  return (txns || []).filter((x) => x && x.type === 'spend' && x.isExpense !== false && !x.needsReview && mkOf(x.at) === mk && !isAhead(x.at, now)).map(ownRow);
}
export function monthIncome(txns, mk, now = new Date()) {
  return (txns || []).filter((x) => x && x.type === 'income' && !x.needsReview && mkOf(x.at) === mk && !isAhead(x.at, now));
}
const sum = (rows) => r2(rows.reduce((s, x) => s + (Number(x.amount) || 0), 0));
/** Days of `mk` that have passed (all of them for an earlier month). */
const elapsed = (mk, now) => (mkOf(now.toISOString()) === mk ? now.getDate() : mk < mkOf(now.toISOString()) ? daysIn(mk) : 0);

function groupBy(rows, keyOf, limit) {
  const m = new Map();
  for (const x of rows) { const k = keyOf(x); const g = m.get(k) || { label: k, amount: 0, count: 0 }; g.amount = r2(g.amount + (Number(x.amount) || 0)); g.count += 1; m.set(k, g); }
  const list = [...m.values()].sort((a, b) => b.amount - a.amount);
  return limit ? list.slice(0, limit) : list;
}
const dailyOf = (rows, mk) => { const out = Array.from({ length: daysIn(mk) }, (_, i) => ({ day: i + 1, amount: 0 })); for (const x of rows) out[dayOfMonth(x.at) - 1].amount = r2(out[dayOfMonth(x.at) - 1].amount + (Number(x.amount) || 0)); return out; };
const against = (now0, prev) => ({ prev, diff: r2(now0 - prev), pct: prev > 0 ? Math.round(((now0 - prev) / prev) * 100) : null });

export function categoryDetail(txns, category, mk, now = new Date()) {
  const all = monthSpends(txns, mk, now);
  const rows = all.filter((x) => (x.category || 'Uncategorised') === category).sort((a, b) => new Date(b.at) - new Date(a.at));
  const total = sum(rows); const monthTotal = sum(all);
  const days = elapsed(mk, now) || 1;
  const daily = dailyOf(rows, mk);
  const prevRows = monthSpends(txns, prevMonth(mk), now).filter((x) => (x.category || 'Uncategorised') === category);
  return {
    category, rows, total, count: rows.length, share: monthTotal > 0 ? Math.round((total / monthTotal) * 1000) / 10 : 0,
    perDay: r2(total / days), average: rows.length ? r2(total / rows.length) : 0,
    biggest: [...rows].sort((a, b) => b.amount - a.amount).slice(0, 3),
    bySub: groupBy(rows, (x) => x.sub || 'No sub-category'),
    byMain: groupBy(rows, (x) => x.main || 'No main category'),
    byParty: groupBy(rows, (x) => x.party || 'Unknown', 6),
    byAccount: groupBy(rows, (x) => x.account || 'none'),
    daily, busiest: [...daily].sort((a, b) => b.amount - a.amount)[0] || null,
    vsLast: against(total, sum(prevRows)),
  };
}

export function monthDetail(txns, mk, now = new Date()) {
  const spends = monthSpends(txns, mk, now); const income = monthIncome(txns, mk, now);
  const spent = sum(spends); const earned = sum(income);
  const days = elapsed(mk, now) || 1; const total = daysIn(mk);
  const daily = dailyOf(spends, mk); const dailyIn = dailyOf(income, mk);
  const weeks = [0, 1, 2, 3, 4].map((w) => {
    const from = w * 7 + 1; const to = w === 4 ? total : from + 6;
    return { label: w === 4 ? `${from}–${total}` : `${from}–${to}`, spent: r2(daily.slice(from - 1, to).reduce((s, d) => s + d.amount, 0)), income: r2(dailyIn.slice(from - 1, to).reduce((s, d) => s + d.amount, 0)) };
  });
  const dow = [0, 0, 0, 0, 0, 0, 0]; const dowN = [0, 0, 0, 0, 0, 0, 0];
  const [y, m] = mk.split('-').map(Number);
  daily.forEach((d) => { const wd = new Date(y, m - 1, d.day).getDay(); dow[wd] = r2(dow[wd] + d.amount); dowN[wd] += 1; });
  const prevSp = monthSpends(txns, prevMonth(mk), now); const prevIn = monthIncome(txns, prevMonth(mk), now);
  const current = mkOf(now.toISOString()) === mk;
  return {
    spent, earned, net: r2(earned - spent), saveRate: earned > 0 ? Math.round(((earned - spent) / earned) * 100) : null,
    count: spends.length, perDay: r2(spent / days), projected: current ? r2((spent / days) * total) : spent, days, total, current,
    weeks, weekdays: dow.map((a, i) => ({ wd: i, amount: a, average: dowN[i] ? r2(a / dowN[i]) : 0 })),
    topDays: [...daily].filter((d) => d.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 3),
    quietDays: daily.filter((d) => d.day <= days && d.amount === 0).length,
    biggest: [...spends].sort((a, b) => b.amount - a.amount).slice(0, 5),
    categories: groupBy(spends, (x) => x.category || 'Uncategorised', 6).map((c) => ({ ...c, share: spent > 0 ? Math.round((c.amount / spent) * 1000) / 10 : 0 })),
    vsLastSpent: against(spent, sum(prevSp)), vsLastIncome: against(earned, sum(prevIn)),
  };
}

/** Everything to pay, most urgent first: dated ones by due date (overdue before today), then undated by amount. */
export function payDetail(db, now = new Date()) {
  const dues = duesView(db, now);
  const lv = loansView(db, now);
  const dueOf = new Map([...lv.cards, ...lv.payable].map((r) => [r.id, r]));
  const items = [
    ...dues.cards.map((x) => ({ ...x, kind: 'card' })),
    ...dues.bills.map((x) => ({ ...x, kind: 'bill' })),
    ...dues.loans.map((x) => ({ ...x, kind: 'loan' })),
  ].map((x) => { const r = dueOf.get(x.id); return { ...x, due: r && r.due ? r.due : '', daysToDue: r && Number.isFinite(r.daysToDue) ? r.daysToDue : null }; });
  items.sort((a, b) => {
    const ad = a.daysToDue === null ? 1e9 : a.daysToDue; const bd = b.daysToDue === null ? 1e9 : b.daysToDue;
    return ad - bd || b.amount - a.amount;
  });
  const accounts = db?.expenses?.accounts || [];
  const bal = accountSummaries(accounts, db?.expenses?.txns || [], ALL_MONTHS);
  const available = r2(bal.filter((a) => /bank|cash|wallet/i.test(a.kind || '') && a.balance > 0).reduce((s, a) => s + a.balance, 0));
  const urgent = items.filter((x) => x.daysToDue !== null && x.daysToDue <= 7);
  return { items, totals: dues.totals, available, left: r2(available - dues.totals.all), shortfall: available < dues.totals.all, first: items[0] || null, urgent, urgentTotal: r2(urgent.reduce((s, x) => s + x.amount, 0)) };
}

/**
 * One category's entries grouped the way they are filed: sub-category, then super sub-category inside it.
 *   [{ sub, total, count, supers: [{ superSub, total, count, rows }] }]  biggest first; entries newest first; a missing name is null.
 * Pure.
 */
export function groupBySubSuper(rows = []) {
  const subs = new Map();
  for (const x of rows || []) {
    const s = String(x.sub || '').trim() || null; const ss = String(x.superSub || '').trim() || null;
    if (!subs.has(s)) subs.set(s, new Map());
    const m = subs.get(s);
    if (!m.has(ss)) m.set(ss, []);
    m.get(ss).push(x);
  }
  const tot = (list) => r2(list.reduce((a, x) => a + (Number(x.amount) || 0), 0));
  const byNew = (a, b) => new Date(b.at) - new Date(a.at);
  const bigFirst = (a, b) => (a.key == null) - (b.key == null) || b.total - a.total;   // the unnamed group goes last
  return [...subs.entries()].map(([sub, m]) => {
    const supers = [...m.entries()].map(([superSub, list]) => ({ key: superSub, superSub, total: tot(list), count: list.length, rows: [...list].sort(byNew) })).sort(bigFirst);
    return { key: sub, sub, total: r2(supers.reduce((a, g) => a + g.total, 0)), count: supers.reduce((a, g) => a + g.count, 0), supers };
  }).sort(bigFirst).map(({ key, ...g }) => ({ ...g, supers: g.supers.map(({ key: k2, ...x }) => x) }));
}
