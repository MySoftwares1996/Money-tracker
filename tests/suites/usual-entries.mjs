import { usualEntries } from '../../src/usualEntries.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);
  section('New entry: your usual');
  const mk = (i, party, amount, extra = {}) => ({ id: 't' + i, type: 'spend', party, amount, category: 'Food', account: 'a1', at: `2026-11-${String(10 + i).padStart(2, '0')}T08:00:00Z`, ...extra });
  const txns = [mk(1, 'Tea', 20), mk(2, 'Tea', 20), mk(3, 'Tea', 20), mk(4, 'Auto', 60), mk(5, 'Auto', 60), mk(6, 'Once', 999), mk(7, 'Tea', 25)];
  const u = usualEntries(txns);
  ck(u.length === 2, 'only repeated entries count: ' + u.length);
  ck(u[0].label === 'Tea ₹20' && u[0].amount === 20 && u[0].category === 'Food', 'the most repeated comes first with its category');
  ck(u[1].label === 'Auto ₹60', 'then the next');
  ck(usualEntries(txns, { skip: ['Tea ₹20'] }).length === 1, 'a favourite with the same label is not shown twice');
  ck(usualEntries(txns, { count: 1 }).length === 1, 'the count limits it');
  ck(usualEntries([{ ...mk(1, 'X', 5), needsReview: true }, mk(2, 'X', 5)]).length === 0, 'unreviewed bank messages are ignored');
  ck(usualEntries(null).length === 0, 'no data is fine');
}
