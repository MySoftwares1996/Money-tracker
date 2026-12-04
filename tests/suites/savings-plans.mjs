import { annuityValue, annuityContributions, monthlyForTarget, monthlySpend, emergencyTarget, dateAfterMonths, kindOf, GOAL_KINDS } from '../../src/savingsPlans.js';
import { makeGoal, goalPlan } from '../../src/goalsCore.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);
  section('Savings goals: gold, emergency fund, annuity');
  ck(annuityValue(5000, 10, 0) === 600000, '0% is just the sum: ' + annuityValue(5000, 10, 0));
  const v = annuityValue(5000, 10, 8);
  ck(v > 880000 && v < 920000, '₹5,000 a month for 10 years at 8% is about ₹9.1 lakh: ' + v);
  ck(annuityContributions(5000, 10) === 600000, 'what was put in');
  const need = monthlyForTarget(900000, 10, 8);
  ck(need > 4800 && need < 5100, 'the monthly saving that reaches ₹9 lakh: ' + need);
  ck(annuityValue(0, 10, 8) === 0 && annuityValue(5000, 0, 8) === 0 && monthlyForTarget(0, 5, 5) === 0, 'nothing in, nothing out');
  const now = new Date(2026, 11, 3, 12);
  const at = (y, m, d) => new Date(y, m - 1, d, 9).toISOString();
  const sp = (amount, when, extra = {}) => ({ type: 'spend', amount, at: when, ...extra });
  const txns = [sp(20000, at(2026, 9, 5)), sp(30000, at(2026, 10, 5)), sp(25000, at(2026, 11, 5)), sp(99999, at(2026, 12, 1)), sp(5000, at(2026, 10, 9), { link: { src: 'goal' } }), sp(7000, at(2026, 11, 9), { isExpense: false })];
  ck(monthlySpend(txns, now) === 25000, 'your usual month: this month, linked and not-expense entries are left out: ' + monthlySpend(txns, now));
  ck(emergencyTarget(txns, 6, now) === 150000, '6 months of spending: ' + emergencyTarget(txns, 6, now));
  ck(emergencyTarget([], 6, now) === 0, 'no entries: no number');
  ck(dateAfterMonths(12, now) === '2027-12-03' && dateAfterMonths(2, new Date(2026, 11, 31, 12)) === '2027-02-28', 'dates after some months');
  ck(kindOf({ kind: 'gold' }).icon === '🪙' && kindOf({}).key === 'other' && GOAL_KINDS.length === 4, 'kinds');
  const g = makeGoal({ name: 'Gold', target: 100000, date: '2027-12-03', kind: 'gold' });
  ck(g.kind === 'gold' && g.monthly === 0, 'a goal keeps its kind');
  ck(makeGoal({ name: 'x', target: 1, date: '2027-01-01', kind: 'bad' }).kind === 'other', 'an unknown kind becomes other');
  const a = makeGoal({ name: 'Annuity', kind: 'annuity', monthly: 5000, years: 10, rate: 8, target: 600000, date: '2036-12-03' });
  ck(a.monthly === 5000 && a.years === 10 && a.rate === 8, 'an annuity keeps its monthly, years and rate');
  ck(goalPlan(makeGoal({ name: 'Gold', target: 120000, date: '2027-12-03', saved: 20000 }), [], now).perMonth === 8334, 'the goal plan still gives the monthly saving');
}
