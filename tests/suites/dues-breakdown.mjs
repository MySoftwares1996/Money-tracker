import { duesBreakdown } from '../../src/duesBreakdown.js';
import { DUES_ACCOUNT } from '../../src/links.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);
  section('Milk & Water: where the amount owed comes from');
  const e = (id, over) => ({ id, at: '2026-11-10T10:00:00.000Z', type: 'spend', amount: 90, account: DUES_ACCOUNT.id, party: 'Milk', needsReview: false, ...over });
  const db = { expenses: { accounts: [{ id: 'b', name: 'Bank', kind: 'bank', opening: 0 }, { ...DUES_ACCOUNT, opening: -500 }], settlements: [], txns: [
    e('d1', { link: { src: 'delivery', key: 'day:2026-11-10:m' } }), e('d2', { at: '2026-12-01T10:00:00.000Z', link: { src: 'delivery', key: 'day:2026-12-01:m' } }),
    e('o1', { amount: 1000, party: 'Baba textile' }),
    e('p1', { type: 'transfer', amount: 2520, account: 'b', toAccount: DUES_ACCOUNT.id, at: '2026-12-01T09:00:00.000Z' }),
  ] } };
  const b = duesBreakdown(db);
  ck(b.opening === -500 && b.milk === 180 && b.other === 1000 && b.paid === 2520, `the lines: ${JSON.stringify([b.opening, b.milk, b.other, b.paid])}`);
  ck(Math.abs(b.balance - (b.opening - b.milk - b.other + b.paid)) < 0.005, 'the lines add up to the balance exactly');
  ck(b.owed === 0 && b.balance === 840, `overpaid here: balance ${b.balance}`);
  ck(b.months[0].mk === '2026-12' && b.months[0].paid === 2520 && b.months[1].other === 1000, 'month by month, newest first');
  ck(duesBreakdown({ expenses: { accounts: [], txns: [] } }) === null, 'no account, no breakdown');
}
