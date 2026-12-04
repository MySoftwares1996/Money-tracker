import { syncLinkedEntries, DUES_ACCOUNT } from '../../src/links.js';
import { accountSummaries, ALL_MONTHS } from '../../src/expenseFilter.js';
import { makeItem } from '../../src/deliveryCore.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('Milk & Water: every marked day is a bill entry, in every month');
  const now = new Date(2026, 10, 30, 12);
  const item = makeItem({ id: 'm1', name: 'Milk', qty: 1, price: 90, unit: 'L', start: '2026-09-01', autoCount: false }, now).item;
  const base = {
    expenses: { accounts: [{ id: 'b', name: 'Bank', kind: 'bank', opening: 1000 }, { ...DUES_ACCOUNT, opening: -500 }], txns: [{ id: 'old', at: '2026-11-29T04:30:00.000Z', type: 'spend', amount: 90, account: DUES_ACCOUNT.id, party: 'Milk' }], settlements: [] },
    deliveries: { items: [item], marks: { '2026-09-03': { m1: { qty: 1, at: 1 } }, '2026-10-10': { m1: { qty: 2, at: 1 } }, '2026-11-29': { m1: { qty: 1, at: 1 } } }, paid: {}, duesFrom: '2026-12' },
  };
  const bal = (db) => accountSummaries(db.expenses.accounts, db.expenses.txns, ALL_MONTHS).find((a) => a.id === DUES_ACCOUNT.id).balance;
  const before = bal({ ...base, expenses: { ...base.expenses } });
  const out = syncLinkedEntries(base, now);
  const days = out.expenses.txns.filter((x) => x.link && x.link.src === 'delivery').map((x) => x.link.key);
  ck(days.includes('day:2026-09-03:m1') && days.includes('day:2026-10-10:m1'), 'marked days of earlier months are listed: ' + days);
  ck(!days.includes('day:2026-11-29:m1'), 'a day already entered from the older app is not doubled');
  ck(!days.some((k) => k.includes('2026-09-04')), 'an unmarked day is not a bill when only marked days count');
  ck(Math.abs(bal(out) - before) < 0.005, `listing earlier months leaves the balance alone: ${before} -> ${bal(out)}`);
  // Another bill booked on the Milk & Water account that day (Baba textile, 1000) does not hide that day's milk.
  const other = { ...base, expenses: { ...base.expenses, txns: [...base.expenses.txns, { id: 'bt', at: '2026-09-03T02:20:00.000Z', type: 'spend', amount: 1000, account: DUES_ACCOUNT.id, party: 'Baba textile' }] } };
  const o2 = syncLinkedEntries(other, now);
  ck(o2.expenses.txns.some((x) => x.link && x.link.key === 'day:2026-09-03:m1'), 'a different bill on the same day does not hide the milk day');
  const again = syncLinkedEntries(out, now);
  ck(Math.abs(bal(again) - before) < 0.005 && again.expenses.txns.length === out.expenses.txns.length, 'a second sync changes nothing');
}
