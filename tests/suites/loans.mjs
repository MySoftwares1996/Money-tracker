import { loansView, rowWords, loanFlows } from '../../src/loansView.js';
import { saveLoan, deleteLoan, addPayment, dropPayment, setClosed } from '../../src/loanActions.js';
import { syncLinkedEntries } from '../../src/links.js';
import { accountSummaries, ALL_MONTHS } from '../../src/expenseFilter.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const balOf = (db, id) => accountSummaries(db.expenses.accounts, db.expenses.txns, ALL_MONTHS).find((a) => a.id === id).balance;

export async function run({ ck, section }) {
  const now = new Date(2026, 10, 30, 17, 0, 0);
  const loan = (o) => ({ type: 'simple', rate: 0, unit: 'year', phone: '', note: '', closed: false, payments: [], account: 'bank', ...o });
  const db = {
    expenses: {
      accounts: [
        { id: 'bank', name: 'HDFC Bank AC', kind: 'bank', opening: 50000 },
        { id: 'c1', name: 'HDFC Bank Card ••8691', kind: 'credit card', opening: -94736.13, last4: '8691' },
        { id: 'c2', name: 'Yes Bank ••6909', kind: 'credit card', opening: -39165.48, last4: '6909' },
      ],
      txns: [
        { id: 'b1', type: 'spend', amount: 519, at: new Date(2026, 10, 6, 10).toISOString(), party: 'Rent share', account: 'bank', shared: { with: ['1st Floor'], paidBy: 'me', total: 692, shares: { me: 346, '1st Floor': 173 } } },
      ],
      settlements: [{ id: 's1', person: '1st Floor', amount: 170, dir: 'in', at: new Date(2026, 10, 10, 12).toISOString(), account: 'bank' }],
    },
    loans: { items: [
      loan({ id: 'l1', dir: 'borrowed', person: 'Jagadeesh', principal: 23000, start: '2026-11-25', due: '2027-01-31', payments: [{ id: 'p1', date: '2026-11-25', amount: 10000 }] }),
      loan({ id: 'l2', dir: 'borrowed', person: 'Jagadeesh', principal: 10000, start: '2026-11-25' }),
      loan({ id: 'l3', dir: 'borrowed', person: 'Jagadeesh', principal: 1500, start: '2026-11-01', due: '2026-11-30' }),
      loan({ id: 'l4', dir: 'lent', person: 'PABBU NARASIMHA GOUD', principal: 1500, start: '2026-11-12', due: '2026-11-20' }),
      loan({ id: 'l5', dir: 'lent', person: 'Local cab', principal: 2000, start: '2026-11-07', payments: [{ id: 'p2', date: '2026-11-25', amount: 2000 }] }),
    ] },
  };
  const v = loansView(db, now);

  section('Loans: the totals (as in the old app)');
  ck('I will get = loans given + shared bills owed to you', v.totals.get === 1503 && v.receivable.length === 2);
  ck('I have to pay = loans taken + every credit card owed', v.totals.loanPay === 24500 && v.totals.cardPay === 133901.61 && v.totals.pay === 158401.61);
  ck('net position = get - pay', v.totals.net === 1503 - 158401.61 && v.totals.payLoans === 3 && v.totals.payCards === 2 && v.totals.people === 2);
  ck('a settled loan is not counted', !v.receivable.concat(v.payable).some((r) => r.id === 'l5'));

  section('Loans: the lists');
  ck('receivables: the late loan first, then the shared bill', v.receivable[0].person === 'PABBU NARASIMHA GOUD' && v.receivable[1].kind === 'shared' && v.receivable[1].amount === 3);
  ck('payables: due today first, then the dated one, then the undated', v.payable.map((r) => r.amount).join() === '1500,13000,10000');
  ck('credit cards: largest first, with their due text', v.cards[0].person.startsWith('HDFC Bank Card') && v.cards[0].amount === 94736.13);
  ck('due soon: the late one and the one due today', v.dueSoon.map((r) => r.person).join() === 'PABBU NARASIMHA GOUD,Jagadeesh' && v.dueSoon[0].state === 'overdue' && v.dueSoon[1].daysToDue === 0);
  ck('who owes you; whom you owe (a person with several loans is one line)', v.whoOwes[0].amount === 1500 && v.youOwe.some((x) => x.person === 'Jagadeesh' && x.amount === 24500));

  section('Loans: the words under a row');
  ck('late', rowWords(v.receivable[0]).bottom === 'Late by 10 days' && rowWords(v.receivable[0]).late === true);
  ck('due today and pay-by', rowWords(v.payable[0]).bottom === 'Pay by today' && rowWords(v.payable[1]).bottom === 'Pay by 31 Jan 2027 (62 days left)' && rowWords(v.payable[2]).bottom === 'No date');
  ck('shared bill and card', rowWords(v.receivable[1]).top === 'Shared bills · will pay you' && /^Credit card ••8691/.test(rowWords(v.cards[0]).top));

  section('Loans: money movements and the six months');
  ck('every given, taken and paid-back amount, signed for your money', loanFlows(db.loans.items[0]).map((f) => f.amount).join() === '23000,-10000' && loanFlows(db.loans.items[3])[0].amount === -1500);
  ck('settlements and shared bills are listed too (a bill moves no money)', v.flows.some((f) => f.label === 'Paid you (settled)' && f.amount === 170) && v.flows.some((f) => f.label === 'Shared bill · owes you' && f.amount === 0 && f.owed === 173));
  ck('newest first', v.flows.every((f, i) => i === 0 || v.flows[i - 1].at >= f.at));
  const nov = v.months.find((m) => m.mk === '2026-11');
  ck('six months, the last one November: money in and out of loans', v.months.length === 6 && v.months[5].mk === '2026-11' && nov.in === 23000 + 10000 + 1500 + 2000 + 170 && nov.out === 10000 + 1500 + 2000);

  section('Loans: adding, paying, settling, deleting');
  const added = saveLoan(clone(db), { dir: 'lent', person: 'Ravi', principal: '5000', rate: '0', unit: 'year', start: '2026-11-30', due: '2026-12-15' });
  ck('a loan is added, through the usual account', !added.error && added.db.loans.items.length === 6 && added.loan.account === 'bank');
  ck('a loan with no name or amount is refused in words', /name/.test(saveLoan(clone(db), { dir: 'lent', person: '', principal: '5', start: '2026-11-30' }).error) && /amount/.test(saveLoan(clone(db), { dir: 'lent', person: 'x', principal: '', start: '2026-11-30' }).error));
  let s = syncLinkedEntries(added.db, now);
  const base = syncLinkedEntries(clone(db), now);
  ck('its money goes out of the bank account as a linked entry: exactly 5,000 less than before', s.expenses.txns.some((x) => x.link && x.link.src === 'loan' && x.amount === 5000 && x.account === 'bank') && balOf(s, 'bank') === balOf(base, 'bank') - 5000);
  const paid = addPayment(s, added.loan.id, { amount: 2000, date: '2026-11-30' });
  s = syncLinkedEntries(paid.db, now);
  ck('a payment is recorded and comes into the bank; what is left is 3,000', !paid.error && loansView(s, now).receivable.find((r) => r.id === added.loan.id).amount === 3000 && s.expenses.txns.some((x) => x.link && x.link.src === 'loan' && x.amount === 2000 && x.toAccount === 'bank'));
  ck('an empty amount or bad date is refused', !!addPayment(s, added.loan.id, { amount: 0, date: '2026-11-30' }).error && !!addPayment(s, added.loan.id, { amount: 5, date: 'x' }).error);
  const undone = syncLinkedEntries(dropPayment(s, added.loan.id, paid.db.loans.items.find((x) => x.id === added.loan.id).payments[0].id), now);
  ck('taking the payment back brings the 5,000 back', loansView(undone, now).receivable.find((r) => r.id === added.loan.id).amount === 5000);
  ck('marked settled, it leaves the lists', !loansView(setClosed(undone, added.loan.id, true), now).receivable.some((r) => r.id === added.loan.id));
  const gone = syncLinkedEntries(deleteLoan(undone, added.loan.id), now);
  ck('deleted, its entries go too', !gone.expenses.txns.some((x) => x.link && x.link.src === 'loan' && x.link.key.startsWith(added.loan.id)));
  ck('a loan\'s entry from the older app (matching key) is kept, not doubled', (() => { const a = syncLinkedEntries(clone(db), now); const b = syncLinkedEntries(a, now); return a.expenses.txns.length === b.expenses.txns.length; })());
}
