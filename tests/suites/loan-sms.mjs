import { loanSuggestion, loanSuggestions, namesPerson } from '../../src/loanSms.js';
import { adoptEntry } from '../../src/repayMatch.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('Loan repayments from read messages');
  const loan = (id, person, dir, principal) => ({ id, person, dir, principal, rate: 0, unit: 'month', type: 'simple', start: '2026-11-01', due: '', closed: false, payments: [], account: 'b' });
  const db = { expenses: { accounts: [{ id: 'b', name: 'Bank', kind: 'bank', opening: 0 }], txns: [], settlements: [] }, loans: { items: [loan('l1', 'Jagadeesh Rao', 'borrowed', 13000), loan('l2', 'Pabbu', 'lent', 1500)] } };
  const now = new Date(2026, 10, 30, 12);
  const sms = (over) => ({ id: 's1', type: 'spend', amount: 500, at: '2026-11-30T09:00:00.000Z', account: 'b', party: 'JAGADEESH', needsReview: true, ...over });
  ck(namesPerson('UPI to JAGADEESH R', 'Jagadeesh Rao'), 'a word of the name in the message matches');
  ck(!namesPerson('Chicken shop', 'Jagadeesh Rao'), 'another payee does not');
  const a = loanSuggestion(db, sms(), now);
  ck(a && a.target.loanId === 'l1' && a.reason === 'name', 'money out to the name of someone you borrowed from is a repayment: ' + JSON.stringify(a));
  ck(!loanSuggestion(db, sms({ type: 'income', party: 'JAGADEESH' }), now), 'money IN from a lender is not their repayment');
  const b = loanSuggestion(db, sms({ type: 'income', amount: 1500, party: 'xyz@upi' }), now);
  ck(b && b.target.loanId === 'l2' && b.reason === 'amount', 'an amount that exactly settles one loan suggests it');
  ck(!loanSuggestion(db, sms({ amount: 77, party: 'Chicken shop' }), now), 'an unrelated payment gets no suggestion');
  const list = loanSuggestions(db, [sms(), sms({ id: 's2', amount: 77, party: 'Chicken shop' })], now);
  ck(list.length === 1 && list[0].txn.id === 's1', 'only the likely ones are listed');
  const d2 = { ...db, expenses: { ...db.expenses, txns: [sms()] } };
  const r = adoptEntry(d2, 's1', a.target);
  ck(r.db.loans.items[0].payments.length === 1 && r.db.loans.items[0].payments[0].amount === 500 && !r.db.expenses.txns.length, 'matching makes it the loan payment and removes the plain entry');
}
