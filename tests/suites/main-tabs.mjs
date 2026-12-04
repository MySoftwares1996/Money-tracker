import { MAIN_TABS, DASHBOARD_TAB, withDashboardTab, backSection, lastBackTo, startSection } from '../../src/shell/shellCore.js';
import { tabFor } from '../../src/expensesHomeCore.js';
import { expenseFigures, loanFigures } from '../../src/shell/dashboardCore.js';

export async function run({ ck, section }) {
  section('Main tabs: Dashboard, Expenses, Loans, Investments, Settings');
  ck('six tabs in this order: Cards sits before Settings', MAIN_TABS.map((x) => x.key).join() === 'dashboard,expenses,loans,investments,cards,settings');
  ck('every tab has a name and an icon', MAIN_TABS.every((x) => x.label && x.icon));
  ck('Back from Loans or Settings returns to the Dashboard', backSection('loans') === 'dashboard' && backSection('settings') === 'dashboard');
  ck('Expenses and Investments step back inside first, then go to the Dashboard', backSection('expenses') === null && backSection('investments') === null && lastBackTo('expenses') === 'dashboard' && lastBackTo('investments') === 'dashboard');
  ck('the Dashboard leaves the app', backSection('dashboard') === null && lastBackTo('dashboard') === null);
  ck('the app opens on the Dashboard; a notification for a tab opens Expenses or Settings', startSection({}) === 'dashboard' && startSection({ params: { tab: 'all' } }) === 'expenses' && startSection({ params: { tab: 'settings' } }) === 'settings');
  const bar = withDashboardTab([{ key: 'home' }, { key: 'all' }]);
  ck('inside a section the bar starts with the way back to the Dashboard', bar[0] === DASHBOARD_TAB && bar[0].key === '__dashboard' && bar.slice(1).map((x) => x.key).join() === 'home,all');
  ck('a section never lists the five main tabs in its own bar', !bar.some((x) => ['dashboard', 'expenses', 'loans', 'investments'].includes(x.key)));
  ck('a notification asking for the settings tab still resolves', tabFor('settings') === 'settings');

  section('Dashboard: the month and the loans');
  const now = new Date(2026, 11, 10, 12, 0, 0);
  const at = (d, h = 10) => new Date(2026, 11, d, h).toISOString();
  const data = { expenses: { budgets: { '2026-12': 10000 }, txns: [
    { id: 'a', type: 'spend', amount: 1200, at: at(2) }, { id: 'b', type: 'spend', amount: 300, at: at(10) },
    { id: 'c', type: 'spend', amount: 999, at: at(3), isExpense: false }, { id: 'd', type: 'spend', amount: 5000, at: new Date(2026, 10, 20).toISOString() },
    { id: 'e', type: 'income', amount: 50000, at: at(1) }, { id: 'f', type: 'spend', amount: 77, at: at(4), needsReview: true },
  ], accounts: [] }, loans: { items: [] } };
  const f = expenseFigures(data, now);
  ck('spent counts this month\'s counted spends only', f.spent === 1500 && f.today === 300);
  ck('budget, what is left and the days to go', f.budget === 10000 && f.hasBudget && f.left === 8500 && f.daysLeft === 22 && f.over === 0);
  ck('over the budget is said as an amount', expenseFigures({ ...data, expenses: { ...data.expenses, budgets: { '2026-12': 1000 } } }, now).over === 500);
  ck('no budget: nothing left to show', !expenseFigures({ ...data, expenses: { ...data.expenses, budgets: {} } }, now).hasBudget);
  ck('an empty app gives zeros', expenseFigures({}, now).spent === 0 && loanFigures({}, now).net === 0);
}
