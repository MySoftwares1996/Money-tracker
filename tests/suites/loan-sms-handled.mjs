import { applyCaptured } from '../../src/smsCapture.js';
import { adoptEntry, undoAdopt, multiTarget, rememberHandled } from '../../src/repayMatch.js';

const MSG = { body: 'Credit Alert! Rs.8400.00 credited to HDFC Bank A/c XX0985 on 21-12-26 from VPA *9312@ybl (UPI 250089530608)', sender: 'AD-HDFCBK-S', receivedAt: new Date('2026-12-21T05:30:00Z').getTime() };
const loan = (id, principal, start) => ({ id, dir: 'lent', person: 'YARRAM NAGA GOPI', principal, rate: '0', unit: 'month', type: 'simple', start, due: '', account: 'hdfc', payments: [] });
const base = () => ({
  settings: { smsFrom: '2020-01-01' },
  expenses: { accounts: [{ id: 'hdfc', name: 'HDFC Bank AC', kind: 'bank', last4: '0985' }], txns: [], settlements: [], deletedSms: [] },
  loans: { items: [loan('a', 5000, '2026-10-02'), loan('b', 3500, '2026-11-12')] },
});
const now = new Date('2026-12-21T06:00:00Z').getTime();

export async function run({ ck, section }) {
  section('Loans: a bank message paid against a loan does not come back to review');
  const one = applyCaptured(base(), [MSG], now);
  const row = one.expenses.txns[0];
  ck('the message comes in once, to review', one.expenses.txns.length === 1 && row && row.amount === 8400 && !!row.smsKey);
  const paid = adoptEntry(one, row.id, multiTarget([{ loanId: 'a', person: 'YARRAM NAGA GOPI', owed: 5000, start: '2026-10-02' }, { loanId: 'b', person: 'YARRAM NAGA GOPI', owed: 3500, start: '2026-11-12' }]));
  ck('paid against two loans: the review entry is gone and its message is remembered', !paid.db.expenses.txns.some((x) => x.id === row.id) && paid.db.expenses.deletedSms.includes(row.smsKey));
  const again = applyCaptured(paid.db, [MSG], now + 60000);
  const reviews = (again.expenses.txns || []).filter((x) => x.source === 'sms' && x.amount === 8400);
  ck('reading the messages again does not bring it back (it did before)', reviews.length === 0, JSON.stringify(reviews.map((x) => x.party)));
  const single = adoptEntry(one, row.id, { kind: 'loan', loanId: 'a', person: 'YARRAM NAGA GOPI' });
  ck('the same for one loan', applyCaptured(single.db, [MSG], now + 60000).expenses.txns.filter((x) => x.source === 'sms').length === 0);
  const undone = undoAdopt(paid.db, paid.undo);
  ck('Undo puts the entry back and forgets the message, so it is not skipped later', undone.expenses.txns.some((x) => x.id === row.id) && !undone.expenses.deletedSms.includes(row.smsKey));
  const asNewLoan = rememberHandled({ ...one, expenses: { ...one.expenses, txns: [] } }, row);
  ck('a message made into a new loan is remembered too', applyCaptured(asNewLoan, [MSG], now + 60000).expenses.txns.length === 0);
  ck('an entry typed by hand leaves the list as it was', rememberHandled(base(), { id: 'x', amount: 5, type: 'income' }).expenses.deletedSms.length === 0);
}
