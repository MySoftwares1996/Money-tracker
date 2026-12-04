import { daysLeftIn, budgetLevel, budgetLine, budgetLines, makeRecurring, advance, generateRecurring, yearSummary } from '../../src/moneyBudget.js';
import { parseAmountInput } from '../../src/expenseInsights.js';

const spend = (amount, category, at, extra = {}) => ({ id: `${category}${at}${amount}`, type: 'spend', isExpense: true, amount, category, at, ...extra });

export async function run({ ck, section }) {
  section('Money: budgets, left per day');
  const now = new Date(2026, 9, 24, 10);            // 24 Oct 2026, 31 days
  ck('days left counts today', daysLeftIn('2026-10', now) === 8);
  ck('a past month has none, a future month all of it', daysLeftIn('2026-09', now) === 0 && daysLeftIn('2026-11', now) === 30);
  ck('levels: ok below 80, amber from 80, red from 100', budgetLevel(79, 100) === 'ok' && budgetLevel(80, 100) === 'amber' && budgetLevel(100, 100) === 'red' && budgetLevel(5, 0) === 'ok');
  const l = budgetLine('Food', 5000, 4200, '2026-10', now);
  ck('left and level', l.left === 800 && l.level === 'amber');
  ck('left per day for the rest of the month', l.perDay === 100 && l.days === 8);
  ck('over budget: negative left, nothing per day, red', (() => { const o = budgetLine('Food', 1000, 1500, '2026-10', now); return o.left === -500 && o.perDay === 0 && o.level === 'red'; })());
  const lines = budgetLines({ spends: [spend(3000, 'Food', '2026-10-02'), spend(900, 'Travel', '2026-10-03')], budget: 10000, catBudgets: { Food: 3000, Travel: 2000, Bills: 0 }, mk: '2026-10', now });
  ck('month line uses all spend', lines.month.spent === 3900 && lines.month.left === 6100);
  ck('only categories with a budget, most used first', lines.cats.map((c) => c.name).join() === 'Food,Travel' && lines.cats[0].level === 'red');
  ck('no month budget gives no month line', budgetLines({ spends: [], budget: 0, catBudgets: {}, mk: '2026-10', now }).month === null);

  section('Money: repeating expenses');
  ck('an entry needs a title, an amount and a date', makeRecurring({ title: '', amount: 5, next: '2026-10-01' }) === null && makeRecurring({ title: 'Rent', amount: 0, next: '2026-10-01' }) === null && makeRecurring({ title: 'Rent', amount: 5 }) === null);
  const rent = makeRecurring({ title: 'Rent', amount: 15000, category: 'Bills', frequency: 'monthly', next: '2026-10-05' }, 'r1');
  ck('monthly takes its day from the next date', rent.day === 5 && rent.frequency === 'monthly');
  ck('a 31st becomes the last day of a shorter month', advance({ frequency: 'monthly', day: 31 }, '2026-01-31') === '2026-02-28' && advance({ frequency: 'monthly', day: 31 }, '2026-02-28') === '2026-03-31');
  ck('December moves to January', advance(rent, '2026-12-05') === '2027-01-05');
  ck('weekly adds seven days', advance({ frequency: 'weekly' }, '2026-10-24') === '2026-10-31');
  let n = 0; const mk = () => `id${++n}`;
  const g1 = generateRecurring([rent], [], now, mk);
  ck('one entry on its day, with the repeat remembered', g1.added.length === 1 && g1.added[0].recurringId === 'r1' && g1.added[0].recurringOn === '2026-10-05' && g1.added[0].amount === 15000 && g1.added[0].category === 'Bills');
  ck('the date moves on', g1.recurring[0].next === '2026-11-05');
  const g2 = generateRecurring(g1.recurring, g1.added, now, mk);
  ck('opening again makes nothing', g2.added.length === 0);
  const g3 = generateRecurring([rent], g1.added, now, mk);
  ck('even from the old date (a restored backup) it is not made twice', g3.added.length === 0 && g3.recurring[0].next === '2026-11-05');
  const late = generateRecurring([{ ...rent, next: '2026-08-05' }], [], now, mk);
  ck('missed months are caught up once each', late.added.map((x) => x.recurringOn).join() === '2026-08-05,2026-09-05,2026-10-05');
  const wk = generateRecurring([makeRecurring({ title: 'Milk', amount: 100, frequency: 'weekly', next: '2026-10-10' }, 'w1')], [], now, mk);
  ck('weekly catches up each week', wk.added.length === 3 && wk.recurring[0].next === '2026-10-31');
  ck('a paused repeat makes nothing and keeps its date', (() => { const p = generateRecurring([{ ...rent, paused: true }], [], now, mk); return p.added.length === 0 && p.recurring[0].next === '2026-10-05'; })());
  ck('a future date waits', generateRecurring([{ ...rent, next: '2026-11-05' }], [], now, mk).added.length === 0);
  ck('a very long gap does not flood the list', generateRecurring([{ ...rent, frequency: 'weekly', next: '2020-01-01' }], [], now, mk).added.length === 12);
  ck('the entry counts as an ordinary spend', g1.added[0].type === 'spend' && g1.added[0].isExpense === true && g1.added[0].needsReview === false);

  section('Money: the year');
  const txns = [
    spend(1000, 'Food', '2026-01-10T12:00:00'), spend(2000, 'Food', '2026-02-10T12:00:00'), spend(500, 'Travel', '2026-02-11T12:00:00'),
    spend(4000, 'Bills', '2026-10-02T12:00:00'), spend(300, 'Food', '2025-12-31T12:00:00'),
    { ...spend(999, 'Food', '2026-03-01T12:00:00'), type: 'income' }, spend(777, 'Food', '2026-03-02T12:00:00', { needsReview: true }),
  ];
  const y = yearSummary(txns, 2026, now);
  ck('12 months, spend only in this year', y.months.length === 12 && y.months[0].spent === 1000 && y.months[1].spent === 2500 && y.months[9].spent === 4000);
  ck('income and entries awaiting review are left out', y.months[2].spent === 0);
  ck('total and average over the months so far', y.total === 7500 && y.avg === 750);
  ck('best and worst month among months with spend', y.best.mk === '2026-01' && y.worst.mk === '2026-10');
  ck('top categories with shares', y.top[0].name === 'Bills' && y.top[0].amount === 4000 && Math.abs(y.top[0].share - 4000 / 7500) < 1e-9 && y.top.length === 3);
  const past = yearSummary(txns, 2025, now);
  ck('a past year averages over 12 months', past.total === 300 && past.avg === 25);
  ck('an empty year is all zero', yearSummary([], 2026, now).best === null && yearSummary([], 2026, now).total === 0);
}
