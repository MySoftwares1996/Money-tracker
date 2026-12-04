import { creditSetup, cardAccountInfo, cardBill } from '../../src/cardAccountCore.js';
import { SOURCES } from '../../src/optionSources.js';
import { accountSummaries, ALL_MONTHS } from '../../src/expenseFilter.js';

export async function run({ ck, section }) {
  section('Credit card: outstanding on the closing date');
  const card = { id: 'c1', name: 'Yes Bank ••6909', kind: 'credit card', owedMode: 'outstanding', outstandingAsOf: 34594.66, availableAsOf: '2026-11-25', statementDay: 25, dueDay: 5 };
  const s = creditSetup(card);
  ck('the outstanding is the amount to pay on that date; no limit needed', s && s.outstanding === 34594.66 && s.limitKnown === false && s.limit - s.available === 34594.66);
  ck('with a limit the available credit is shown too', creditSetup({ ...card, creditLimit: 110000 }).available === 75405.34 && creditSetup({ ...card, creditLimit: 110000 }).limitKnown === true);
  ck('a missing amount or date is not a set-up; the old way still works', creditSetup({ ...card, outstandingAsOf: '' }) === null && creditSetup({ ...card, availableAsOf: '' }) === null
    && creditSetup({ id: 'c2', kind: 'credit card', creditLimit: 1000, availableCredit: 400, availableAsOf: '2026-11-01' }).limit === 1000);
  ck('a bank account is never a card set-up', creditSetup({ ...card, kind: 'bank' }) === null);

  section('Credit card: the amount owed moves on from the closing date');
  const txns = [
    { id: '1', type: 'spend', amount: 9000, at: '2026-11-20T10:00:00', account: 'c1' },     // before the closing date: already inside the outstanding
    { id: '2', type: 'spend', amount: 1500, at: '2026-11-28T10:00:00', account: 'c1' },     // after: added
    { id: '3', type: 'transfer', amount: 4000, at: '2026-11-29T10:00:00', account: 'bank', toAccount: 'c1' },   // a payment into the card: taken off
  ];
  const accts = [card, { id: 'bank', name: 'Bank', kind: 'bank', opening: 50000 }];
  const bal = accountSummaries(accts, txns, ALL_MONTHS).find((x) => x.id === 'c1').balance;
  ck('owed = 34,594.66 + 1,500 - 4,000', Math.round(-bal * 100) / 100 === 32094.66);
  const info = cardAccountInfo(card, bal, new Date(2026, 10, 30), txns);
  ck('the screens show it as owed, without a limit line', info.setup === true && info.owed === 32094.66 && info.limit === 0 && info.available === null);
  const bill = cardBill(card, txns, new Date(2026, 10, 30));
  ck('the statement bill is the outstanding on the closing date less payments since', bill && bill.amount === 30594.66);

  section('Credit card: saving the fields');
  const db = { expenses: { accounts: [{ id: 'c1', name: 'Card', kind: 'credit card', opening: 0 }], txns: [] } };
  const r = SOURCES.account.update(db, 'c1', { owedMode: 'outstanding', outstandingAsOf: '34,594.66', availableAsOf: '2026-11-25', statementDay: '25', dueDay: '5' });
  const a = r.db.expenses.accounts[0];
  ck('saved as numbers; the mode is kept', !r.error && a.owedMode === 'outstanding' && a.outstandingAsOf === 34594.66 && a.availableAsOf === '2026-11-25' && a.statementDay === 25);
  ck('a wrong amount is refused in words', /outstanding amount/.test(SOURCES.account.update(db, 'c1', { owedMode: 'outstanding', outstandingAsOf: 'abc' }).error || ''));
  const back = SOURCES.account.update(r.db, 'c1', { owedMode: 'available', outstandingAsOf: '' }).db.expenses.accounts[0];
  ck('switching back removes the outstanding', back.owedMode === undefined && back.outstandingAsOf === undefined);
  const bank = SOURCES.account.update(r.db, 'c1', { kind: 'bank' }).db.expenses.accounts[0];
  ck('on a bank account the card fields are dropped', bank.outstandingAsOf === undefined && bank.owedMode === undefined);
}
