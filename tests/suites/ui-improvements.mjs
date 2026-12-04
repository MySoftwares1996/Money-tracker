import { repaidShare } from '../../src/loansView.js';
import { dueBadge, limitUsed } from '../../src/cardAccountCore.js';
import { dueSoonCards, monthInsights, attentionItems } from '../../src/shell/dashboardCore.js';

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
  const at = (m, d) => new Date(2026, m, d, 12).toISOString();
  const ins = monthInsights({ expenses: { txns: [
    { id: '1', type: 'spend', amount: 600, at: at(11, 2), category: 'Food' }, { id: '2', type: 'spend', amount: 400, at: at(11, 3), category: 'Rent' },
    { id: '3', type: 'spend', amount: 500, at: at(10, 5), category: 'Food' }, { id: '4', type: 'income', amount: 5000, at: at(11, 1) },
  ] } }, now);
  ck('insights: spent, change against last month, saved and the saving rate', ins.spent === 1000 && ins.prevSpent === 500 && ins.change === 100 && ins.earned === 5000 && ins.saved === 4000 && ins.rate === 80);
  ck('insights: top categories biggest first with their share', ins.top[0].name === 'Food' && ins.top[0].pct === 60 && ins.top[1].name === 'Rent');
  const none = monthInsights({}, now);
  ck('insights: no entries means nothing to show, no rate', none.any === false && none.change === null && none.rate === null && none.top.length === 0);
  ck('repaid share: nothing paid is null, half paid is 50%, fully paid is 100%', repaidShare({ paid: 0, totalDue: 100 }) === null && repaidShare({ paid: 50, totalDue: 50 }) === 0.5 && repaidShare({ paid: 100, totalDue: 0 }) === 1);
  const att = attentionItems({ expenses: { txns: [{ id: 'r1', type: 'spend', amount: 5, at: at(11, 3), needsReview: true }, { id: 'r2', type: 'spend', amount: 5, at: at(11, 3), needsReview: true }] }, loans: { items: [{ id: 'l1', person: 'Ravi', dir: 'lent', principal: 5000, start: '2026-09-01', due: '2026-11-28' }] } }, now);
  ck('attention: reviews are counted and an overdue loan is listed', att.some((a) => a.key === 'review' && a.title === '2 entries to review') && att.some((a) => a.key === 'loan:l1' && a.tone === 'red' && a.sub === 'Overdue by 6 days'));
  ck('attention: nothing to do means an empty list', attentionItems({}, now).length === 0);
}
