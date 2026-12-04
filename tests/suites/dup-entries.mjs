import { findDuplicateGroups, removeEntries, withoutDuplicatesOf } from '../../src/dupEntries.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('Duplicate entries');
  const e = (id, over = {}) => ({ id, type: 'spend', amount: 120, at: '2026-11-10T10:00:00.000Z', account: 'a', party: 'Chicken shop', ...over });
  const db = { expenses: { txns: [e('n1'), e('n2'), e('x', { amount: 5 }), e('o1', { party: 'Other' })], settlements: [] }, loans: { items: [] }, settings: {} };
  const g = findDuplicateGroups(db);
  ck(g.length === 1 && g[0].extras.length === 1, 'two identical entries are one group with one extra: ' + g.length);
  ck(g[0].keep.id === 'n2', 'the older one is kept: ' + g[0].keep.id);
  ck(!findDuplicateGroups({ ...db, settings: { dupKept: [g[0].key] } }).length, 'a group kept as real is not listed again');
  const cleaned = removeEntries(db, g[0].extras);
  ck(cleaned.expenses.txns.length === 3 && !findDuplicateGroups(cleaned).length, 'removing the extra leaves one');
  const lp = (id) => e(`lk_loan_L${id}`, { type: 'transfer', amount: 8000, account: '', toAccount: 'a', party: 'Pur paid back', link: { src: 'loan', key: `L${id}:p${id}` } });
  const db2 = { expenses: { txns: [lp(1), lp(2)], settlements: [] }, loans: { items: [{ id: 'L1', payments: [{ id: 'p1' }] }, { id: 'L2', payments: [{ id: 'p2' }] }] }, settings: {} };
  const g2 = findDuplicateGroups(db2);
  const c2 = removeEntries(db2, g2[0].extras);
  ck(c2.loans.items.filter((l) => l.payments.length === 0).length === 1, 'a loan payment counted twice is removed from its loan');
  const inc = withoutDuplicatesOf(db, [e('csv1'), e('csv2', { amount: 77 })]);
  ck(inc.length === 1 && inc[0].id === 'csv2', 'restoring does not add what is here under another id');
}
