// Daily Expenses round 3: budgets carry on into a new month, repeating expenses entered and checked by the app (not only
// on the page), the evening-before reminder and "skip the next one", what is left while typing, the month's report on the
// 1st, who you paid most, counting the cash, undo after a bulk delete and income in the year view.
import { readFileSync } from 'node:fs';
import { carryBudgets, lastBudgetMonth, budgetsOf, recurringReminders, skipNext, limitLeftFor, monthReportDue, topPayees, cashFix, prevMonth } from '../../src/expenseMore.js';
import { yearSummary } from '../../src/moneyBudget.js';

const src = (f) => readFileSync(f, 'utf8');
const sp = (amount, at, extra = {}) => ({ id: `t${Math.random()}`, type: 'spend', amount, at: new Date(at).toISOString(), ...extra });

export async function run({ ck, section }) {
  section('Daily Expenses: budgets carry on into a new month');
  const ex = { budgets: { '2026-09': 30000, '2026-10': 40000 }, categoryBudgets: { '2026-10': { Food: 8000 } }, mainCategoryBudgets: { '2026-10': { Needs: 20000 } } };
  const nov = carryBudgets(ex, '2026-11');
  ck('November takes October\'s budget, category limits and Needs / Wants', nov.budgets['2026-11'] === 40000 && nov.categoryBudgets['2026-11'].Food === 8000 && nov.mainCategoryBudgets['2026-11'].Needs === 20000);
  ck('a month that has its own budget is left as it is', carryBudgets(nov, '2026-11') === null && carryBudgets(ex, '2026-10') === null);
  ck('a budget cleared on purpose (saved as 0) stays cleared', carryBudgets({ ...ex, budgets: { ...ex.budgets, '2026-11': 0 } }, '2026-11') === null);
  ck('nothing to carry with no earlier budget', carryBudgets({}, '2026-11') === null && lastBudgetMonth(ex, '2026-09') === null);
  ck('"Same as last month" reads the newest earlier month', lastBudgetMonth(ex, '2026-12') === '2026-10' && budgetsOf(ex, '2026-10').cats.Food === 8000 && prevMonth('2026-01') === '2025-12');

  section('Daily Expenses: repeating expenses - the evening before, and skip');
  const now = new Date(2026, 9, 30, 10, 0);
  const rec = [{ id: 'r1', title: 'Rent', amount: 12000, frequency: 'monthly', day: 1, next: '2026-11-01' }, { id: 'r2', title: 'Gym', amount: 900, frequency: 'monthly', day: 30, next: '2026-10-30' }, { id: 'r3', title: 'Paused', amount: 1, frequency: 'weekly', day: 0, next: '2026-11-02', paused: true }];
  const rem = recurringReminders(rec, now);
  ck('a reminder at 8 pm the evening before, only when still ahead, none for a paused one', rem.length === 1 && rem[0].id === 'r1' && rem[0].at.getDate() === 31 && rem[0].at.getHours() === 20);
  const s = skipNext(rec[0]);
  ck('skip moves the next date on by one, with no entry for the skipped date', s.next === '2026-12-01' && s.skipped.includes('2026-11-01'));

  section('Daily Expenses: what is left while typing');
  const data = { txns: [sp(5000, now, { category: 'Food', main: 'Needs' }), sp(300, now, { id: 'e1', category: 'Food' }), sp(9999, now, { category: 'Food', needsReview: true })], categoryBudgets: { '2026-10': { Food: 8000 } }, mainCategoryBudgets: { '2026-10': { Wants: 1000 } } };
  const l = limitLeftFor(data, { category: 'Food', amount: 1000, at: now });
  ck('a category limit: left after this entry (unreviewed rows left out)', l.kind === 'category' && l.left === 1700 && !l.over);
  ck('editing an entry does not count its old amount twice', limitLeftFor(data, { category: 'Food', amount: 1000, at: now, editingId: 'e1' }).left === 2000);
  ck('over the limit is said', limitLeftFor(data, { category: 'Food', amount: 3000, at: now }).over === true);
  ck('without a category limit, the Needs / Wants one; with none, nothing', limitLeftFor(data, { category: 'Travel', main: 'Wants', amount: 200, at: now }).left === 800 && limitLeftFor(data, { category: 'Travel', amount: 5, at: now }) === null);

  section('Daily Expenses: the month\'s report on the 1st');
  const rex = { txns: [sp(1000, new Date(2026, 8, 5), { category: 'Food' }), sp(1500, new Date(2026, 9, 5), { category: 'Food' }), sp(500, new Date(2026, 9, 6), { category: 'Travel' }), sp(99, new Date(2026, 9, 7), { category: 'Gifts', isExpense: false })] };
  const r = monthReportDue(rex, new Date(2026, 10, 1, 9));
  ck('October in a few lines: total, top categories, against September', r.mk === '2026-10' && r.total === 2000 && r.top[0].name === 'Food' && r.prevTotal === 1000 && Math.round(r.change * 100) === 100);
  ck('given once', monthReportDue({ ...rex, monthReportSent: '2026-10' }, new Date(2026, 10, 3)) === null && monthReportDue({ txns: [] }, new Date(2026, 10, 1)) === null);

  section('Daily Expenses: who you paid most, the cash count, the year');
  const p = topPayees([sp(100, now, { party: 'Swiggy' }), sp(250, now, { party: 'swiggy ' }), sp(300, now, { party: 'DMart' }), sp(1, now, { party: 'X', isExpense: false })]);
  ck('payees joined without case or spaces, most first, "not counted" left out', p[0].name === 'Swiggy' && p[0].amount === 350 && p[0].count === 2 && p.length === 2);
  const lost = cashFix(2000, 1650, 'cash', { id: 'c1', at: now });
  ck('less cash than recorded: a cash spend for the difference', lost.diff === -350 && lost.entry.type === 'spend' && lost.entry.amount === 350 && lost.entry.account === 'cash');
  ck('more cash: income; the same: nothing', cashFix(2000, 2100, 'cash', { id: 'c2' }).entry.type === 'income' && cashFix(2000, 2000, 'cash', {}) === null);
  const y = yearSummary([sp(400, new Date(2026, 1, 2)), { id: 'i', type: 'income', amount: 1000, at: new Date(2026, 1, 3).toISOString() }], 2026, now);
  ck('the year view has income beside spending, and what was saved', y.months[1].income === 1000 && y.income === 1000 && y.saved === 600);

  section('Daily Expenses: wired in');
  const app = src('App.js'); const chores = src('src/expenseChores.js'); const scr = src('src/screens/Expenses.js');
  ck('the app runs the upkeep at start, on return and after any money change (not only on the page)', /runExpenseChores\(\(\) => expenseData\.current, update\)/.test(app) && /bookOnStartAndFront\(startup, AppState, 'expenseChores'/.test(app) && /data\.expenses\?\.txns, data\.expenses\?\.recurring/.test(app));
  ck('the upkeep carries budgets, enters repeats, checks the limits, books the reminders and gives the report', /carryBudgets\(ex, mk\)/.test(chores) && /generateRecurring\(rec/.test(chores) && /checkDailyLimit\(ex/.test(chores) && /checkBudgets\(ex/.test(chores) && /syncRecurringReminders/.test(chores) && /monthReportDue\(ex, now\)/.test(chores));
  ck('budget notices are not given twice by two checks close together', /sentMemo && sentMemo\.mk === mk \? sentMemo : expenses\?\.budgetAlerted/.test(src('src/ExpenseExtras.js')));
  ck('a bulk delete can be undone; receipt photos go only after the undo has passed', /setPendingUndo\('Expenses', \{/.test(scr) && /undo: \(\) => update\(\(db\) => restoreExpenseTxns\(db, rows\)\)/.test(scr) && /commit: \(\) => rows\.forEach/.test(scr));
  ck('the budget sheet has "Same as last month", Insights has "Who you paid most", Add shows what is left', /Same as \{month\}/.test(scr) && /<PayeesCard txns=\{month\} \/>/.test(scr) && /limitLeftFor\(ex, \{ category, main/.test(src('src/screens/AddTransaction.js')));
  ck('Cash in hand has "Count my cash", repeating expenses have "Skip the next one"', /Count my cash/.test(src('src/ExpenseExtras.js')) && /Skip the next one/.test(src('src/MoneyPanels.js')));
  const words = ['Count my cash', 'Skip the next one', 'Who you paid most', 'It matches. Nothing to put right.', 'You can undo it for a few seconds after.'];
}
