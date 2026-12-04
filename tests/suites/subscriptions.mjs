import { findSubscriptions, subscriptionTotals } from '../../src/subscriptions.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);
  section('Subscription finder');
  const now = new Date(2026, 11, 3, 12);
  const at = (y, m, d) => new Date(y, m - 1, d, 9).toISOString();
  const sp = (party, amount, when, extra = {}) => ({ type: 'spend', party, amount, at: when, category: 'Bills', ...extra });
  const txns = [
    sp('Netflix', 649, at(2026, 9, 5)), sp('Netflix', 649, at(2026, 10, 5)), sp('Netflix', 649, at(2026, 11, 5)),
    sp('Gym', 1500, at(2026, 9, 1)), sp('Gym', 1500, at(2026, 10, 2)), sp('Gym', 1500, at(2026, 11, 1)),
    sp('Tea Stall', 20, at(2026, 11, 2)), sp('Tea Stall', 20, at(2026, 11, 9)), sp('Tea Stall', 35, at(2026, 11, 30)),
    sp('Old App', 99, at(2026, 1, 3)), sp('Old App', 99, at(2026, 2, 3)), sp('Old App', 99, at(2026, 3, 3)),
    sp('Insurance', 30000, at(2024, 12, 20)), sp('Insurance', 30000, at(2025, 12, 20)),
    sp('Milk', 54, at(2026, 11, 10)), sp('Milk', 54, at(2026, 11, 17)), sp('Milk', 54, at(2026, 11, 24)), sp('Milk', 54, at(2026, 12, 1)),
  ];
  const list = findSubscriptions(txns, { now });
  const by = (n) => list.find((s) => s.name === n);
  ck(by('Netflix') && by('Netflix').frequency === 'monthly' && by('Netflix').yearly === 7788, 'a monthly payment is found, with its yearly cost');
  ck(by('Netflix').next === '2026-12-05', 'the next date is the same day next: ' + (by('Netflix') || {}).next);
  ck(by('Gym') && by('Gym').frequency === 'monthly', 'a payment a day early or late is still monthly');
  ck(!by('Tea Stall'), 'two loose payments are not a subscription');
  ck(!by('Old App'), 'one that stopped months ago is not shown');
  ck(by('Insurance') && by('Insurance').frequency === 'yearly' && by('Insurance').yearly === 30000, 'a yearly payment is found');
  ck(by('Milk') && by('Milk').frequency === 'weekly' && by('Milk').yearly === 54 * 52, 'a weekly payment is found');
  ck(list[0].name === 'Insurance', 'the biggest yearly cost comes first');
  const done = findSubscriptions(txns, { now, recurring: [{ title: ' netflix ' }] });
  ck(done.find((s) => s.name === 'Netflix').known === true, 'one already set up is marked done');
  ck(!findSubscriptions(txns, { now, hidden: ['Gym'] }).some((s) => s.name === 'Gym'), 'a hidden one is not shown');
  const bigOne = findSubscriptions([...txns, sp('Netflix', 9000, at(2026, 11, 20))], { now });
  ck(bigOne.find((s) => s.name === 'Netflix').amount === 649, 'a one-off big payment to the same payee does not change the amount');
  ck(findSubscriptions([{ ...sp('Netflix', 649, at(2026, 9, 5)), needsReview: true }], { now }).length === 0, 'unreviewed bank messages are ignored');
  const t = subscriptionTotals(done);
  ck(t.count === done.length && t.todo === done.length - 1, 'totals count what is left to set up');
  ck(findSubscriptions(null, { now }).length === 0, 'no data is fine');
}
