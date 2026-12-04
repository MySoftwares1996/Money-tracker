import { dueBadge, limitUsed } from '../../src/cardAccountCore.js';
import { dueSoonCards } from '../../src/shell/dashboardCore.js';

export async function run({ ck, section }) {
  section('Due badges, limit bars and the Dashboard due list');
  ck('badges: overdue, today and tomorrow are red; up to 3 days red, up to 9 amber, later green', dueBadge(-2).text === 'Overdue' && dueBadge(0).text === 'Due today' && dueBadge(1).text === 'Due tomorrow' && dueBadge(1).tone === 'red' && dueBadge(3).tone === 'red' && dueBadge(9).tone === 'amber' && dueBadge(17).tone === 'green' && dueBadge(17).text === 'Due in 17 days');
  ck('no due date, no badge', dueBadge(null) === null && dueBadge('x') === null);
  const u = limitUsed({ setup: true, limit: 100000, owed: 94736.13 });
  ck('the limit bar: 95% used is high', Math.round(u.pct * 100) === 95 && u.high === true && u.used === 94736.13);
  ck('3% used is not high; no limit means no bar', limitUsed({ setup: true, limit: 110000, owed: 3746 }).high === false && limitUsed({ setup: true, limit: 0, owed: 5 }) === null && limitUsed(null) === null);
  ck('owing more than the limit is capped at 100%', limitUsed({ setup: true, limit: 1000, owed: 1500 }).pct === 1);
  const now = new Date(2026, 11, 4, 10);
  const data = { expenses: { txns: [], accounts: [
    { id: 'h', name: 'HDFC', kind: 'credit card', opening: 0, creditLimit: 100000, availableCredit: 5263.87, availableAsOf: '2026-11-16', statementDay: 31, dueDay: 21 },
    { id: 'y', name: 'Yes', kind: 'credit card', opening: 0, creditLimit: 110000, availableCredit: 69641.52, availableAsOf: '2026-11-16', statementDay: 15, dueDay: 5 },
    { id: 'b', name: 'Savings', kind: 'bank', opening: 100 },
  ] } };
  const d = dueSoonCards(data, now);
  ck('the Dashboard lists card bills nearest first, and no bank accounts', d.length === 2 && d[0].id === 'y' && d[1].id === 'h' && d[0].days < d[1].days);
}
