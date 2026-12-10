import { entryLoanDir, unlinkedLoanEntries, loanFromEntry, loansFromEntries } from '../../src/loanActions.js';
export async function run({ ck, section }) {
  section('entries in Loan given become loans');
  const x = { id: 'e1', type: 'spend', category: 'Loan given', party: 'Sri kethaki Sangameshwara', amount: 1100, at: '2026-12-05T13:27:00', account: 'hdfc' };
  const db = { expenses: { accounts: [{ id: 'hdfc', name: 'HDFC Bank AC', kind: 'bank' }], txns: [x, { id: 'e2', type: 'spend', category: 'Food', party: 'Zomato', amount: 200, at: '2026-12-05T10:00:00' }] }, loans: { items: [] } };
  ck('a Loan given spend is a loan', entryLoanDir(x) === 'lent');
  ck('another category is not', entryLoanDir(db.expenses.txns[1]) === null);
  ck('a Loan income is borrowed', entryLoanDir({ type: 'income', category: 'Loan', amount: 5 }) === 'borrowed');
  ck('it is offered', unlinkedLoanEntries(db).length === 1);
  ck('a bank message waiting for review is not', unlinkedLoanEntries({ ...db, expenses: { ...db.expenses, txns: [{ ...x, needsReview: true }] } }).length === 0);
  const r = loanFromEntry(db, 'e1');
  ck('a loan is made', r.db.loans.items.length === 1 && r.loan.dir === 'lent' && r.loan.principal === 1100 && r.loan.person === 'Sri kethaki Sangameshwara');
  ck('on the same day and account', r.loan.start === '2026-12-05' && r.loan.account === 'hdfc');
  ck('the entry leaves Daily Expenses (the loan puts it back)', !r.db.expenses.txns.some((t) => t.id === 'e1') && r.db.expenses.txns.length === 1);
  ck('it is not offered twice', unlinkedLoanEntries(r.db).length === 0 && !!loanFromEntry(r.db, 'e1').error);
  ck('no person, no loan', !!loanFromEntry({ ...db, expenses: { ...db.expenses, txns: [{ ...x, party: '' }] } }, 'e1').error);
  const all = loansFromEntries(db);
  ck('all at once', all.made === 1 && all.db.loans.items.length === 1);
  ck('a plain entry is refused', !!loanFromEntry(db, 'e2').error);
}
