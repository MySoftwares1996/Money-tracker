/**
 * The Dashboard's figures for the money kept in the Expenses and Loans parts (pure, tested). The portfolio figures come from the
 * Investment Tracker's own sums (src/investments/calc.js) in Dashboard.js.
 */
import { monthSpends, monthIncome, prevMonth } from '../monthDetail';
import { monthCard } from '../expensesHomeCore';
import { loansView } from '../loansView';
import { findSubscriptions } from '../subscriptions';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
export const monthOf = (now) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;

/** This month: what was spent, the budget, what is left, and today's spend. */
export function expenseFigures(data, now = new Date()) {
  const mk = monthOf(now);
  const txns = (data && data.expenses && data.expenses.txns) || [];
  const rows = monthSpends(txns, mk, now);
  const spent = r2(rows.reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const today = r2(rows.filter((x) => new Date(x.at).toDateString() === now.toDateString()).reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const budget = Number((data && data.expenses && data.expenses.budgets && data.expenses.budgets[mk]) || 0);
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
  const card = monthCard({ spent, budget, daysLeft });
  return { mk, spent, today, budget, hasBudget: budget > 0, left: card.left, pct: card.pct, over: card.line.kind === 'over' ? card.line.over : 0, daysLeft };
}

/** Loans: what you will get, what you have to pay, the difference, and how many are due soon. */
export function loanFigures(data, now = new Date()) {
  const v = loansView(data || {}, now);
  return { get: v.totals.get, pay: v.totals.pay, net: v.totals.net, dueSoon: (v.dueSoon || []).length };
}

/** The credit card bills to pay soonest: [{ id, name, amount, days }], nearest due date first, at most four. */
export function dueSoonCards(data, now = new Date()) {
  const v = loansView(data || {}, now);
  return (v.cards || []).filter((c) => c.due && c.daysToDue != null).sort((a, b) => a.daysToDue - b.daysToDue || b.amount - a.amount).slice(0, 4)
    .map((c) => ({ id: c.id, name: c.last4 ? `${c.person}` : c.person, amount: c.amount, days: c.daysToDue }));
}

/** This month against last month: spent (and the change), earned, saved with the saving rate, and the three biggest categories. Pure, tested. */
export function monthInsights(data, now = new Date()) {
  const mk = monthOf(now);
  const txns = (data && data.expenses && data.expenses.txns) || [];
  const rows = monthSpends(txns, mk, now);
  const sum = (xs) => r2(xs.reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const spent = sum(rows);
  const prevSpent = sum(monthSpends(txns, prevMonth(mk), new Date(9999, 0, 1)));
  const earned = sum(monthIncome(txns, mk, now));
  const saved = r2(earned - spent);
  const by = new Map();
  for (const x of rows) { const k = x.category || 'Uncategorised'; by.set(k, r2((by.get(k) || 0) + (Number(x.amount) || 0))); }
  const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, amount]) => ({ name, amount, pct: spent > 0 ? Math.round((amount / spent) * 100) : 0 }));
  return {
    spent, prevSpent, change: prevSpent > 0 ? Math.round(((spent - prevSpent) / prevSpent) * 100) : null,
    earned, saved, rate: earned > 0 ? Math.round((saved / earned) * 100) : null, top, any: rows.length > 0,
  };
}

/** What needs you today: bank messages waiting for review, overdue loans and subscriptions renewing within a day. Pure, tested. */
export function attentionItems(data, now = new Date()) {
  const txns = (data && data.expenses && data.expenses.txns) || [];
  const items = [];
  const review = txns.filter((x) => x && x.needsReview).length;
  if (review) items.push({ key: 'review', go: 'expenses', title: review === 1 ? '1 entry to review' : `${review} entries to review`, sub: 'Check the category and account', tone: 'orange' });
  const v = loansView(data || {}, now);
  for (const r of (v.dueSoon || []).filter((x) => x.state === 'overdue').slice(0, 2)) {
    items.push({ key: `loan:${r.id}`, go: 'loans', title: r.dir === 'borrowed' ? `You owe ${r.person}` : `${r.person} owes you`, amount: r.amount, sub: `Overdue by ${Math.abs(r.daysToDue)} ${Math.abs(r.daysToDue) === 1 ? 'day' : 'days'}`, tone: 'red' });
  }
  const recurring = (data && data.expenses && data.expenses.recurring) || [];
  const hidden = (data && data.settings && data.settings.subsHidden) || [];
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  for (const sub of findSubscriptions(txns, { recurring, hidden, now }).filter((x) => x.next === key(tomorrow) || x.next === key(now)).slice(0, 2)) {
    items.push({ key: `sub:${sub.key}`, go: 'expenses', title: `${sub.name} renews ${sub.next === key(now) ? 'today' : 'tomorrow'}`, amount: sub.amount, sub: 'Subscription', tone: 'purple' });
  }
  return items;
}
