/**
 * The Dashboard's figures for the money kept in the Expenses and Loans parts (pure, tested). The portfolio figures come from the
 * Investment Tracker's own sums (src/investments/calc.js) in Dashboard.js.
 */
import { monthSpends } from '../monthDetail';
import { monthCard } from '../expensesHomeCore';
import { loansView } from '../loansView';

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
