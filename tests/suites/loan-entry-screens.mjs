import { syncLinkedEntries } from '../../src/links.js';
import { adoptEntry, repaymentTargets } from '../../src/repayMatch.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('Loans on the entry screens');
  const accounts = [{ id: 'bank', name: 'Bank', kind: 'bank', opening: 1000 }];
  const now = new Date(2026, 10, 30, 12);
  // An entry the Loans tool made that lost its link comes back linked, and opens in Loans.
  const db = {
    expenses: { accounts, txns: [{ id: 'lk_split_rp1', type: 'transfer', amount: 170, at: '2026-11-10T12:34:05.000Z', account: null, toAccount: 'bank', party: '1st Floor paid you back (shared bill)', source: 'split', needsReview: false }], settlements: [{ id: 'rp1', person: '1st Floor', amount: 170, dir: 'in', at: '2026-11-10T12:34:05.000Z', account: 'bank' }] },
    loans: { items: [] },
  };
  const out = syncLinkedEntries(db, now);
  const x = out.expenses.txns.find((t) => t.id === 'lk_split_rp1');
  ck(x && x.link && x.link.src === 'split', 'a stripped Loans entry is linked again: ' + JSON.stringify(x && x.link));
  // A one-sided transfer (money in from nowhere you keep) can be matched to a loan like an income.
  const db2 = { expenses: { accounts, txns: [{ id: 't1', type: 'transfer', amount: 500, at: '2026-11-20T10:00:00.000Z', account: null, toAccount: 'bank', party: 'x', needsReview: false }], settlements: [] },
    loans: { items: [{ id: 'l1', dir: 'lent', person: 'Ravi', principal: 800, rate: 0, unit: 'month', type: 'simple', start: '2026-10-01', due: '', closed: false, payments: [], account: 'bank' }] } };
  const targets = repaymentTargets(db2, db2.expenses.txns[0], now);
  ck(targets.length === 1 && targets[0].person === 'Ravi', 'a one-sided transfer in can settle a loan you gave: ' + JSON.stringify(targets));
  const r = adoptEntry(db2, 't1', targets[0]);
  ck(r.db.loans.items[0].payments.length === 1 && r.db.loans.items[0].payments[0].account === 'bank', 'the payment goes through the To account');
  ck(!r.db.expenses.txns.some((t) => t.id === 't1'), 'the plain entry is gone (the loan now makes it)');
}
