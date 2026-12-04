import { inferKind, withGuessedKinds, applyAccountSetup } from '../../src/accountSetupCore.js';
import { csvRowsToExpenses } from '../../src/expenseCsv.js';
import { accountSummaries, ALL_MONTHS } from '../../src/expenseFilter.js';

export async function run({ ck, section }) {
  section('Account setup: the type a name suggests');
  ck('cash, wallet, card, bill to pay', inferKind('Cash') === 'cash' && inferKind('Paytm') === 'wallet' && inferKind('SBI Card ••1880') === 'credit card' && inferKind('Milk & Water (to pay)') === 'payable');
  ck('a plain bank name stays a bank', inferKind('HDFC Bank AC') === 'bank' && inferKind('ICICI Bank AC') === 'bank' && inferKind('') === 'bank');

  section('Account setup: a CSV import');
  const rows = [{ Date: '2026-11-02', Type: 'spend', Amount: '500', Party: 'Shop', Account: 'HDFC Bank Card ••8691' }, { Date: '2026-11-03', Type: 'spend', Amount: '90', Party: 'Tea', Account: 'Cash' }, { Date: '2026-11-04', Type: 'spend', Amount: '60', Party: 'Bus', Account: 'ICICI Bank AC' }];
  const res = csvRowsToExpenses(rows, { accounts: [], existing: [] });
  const kinds = Object.fromEntries(res.accounts.map((a) => [a.name, a.kind]));
  ck('new accounts get a guessed type, the rest are banks', kinds['HDFC Bank Card ••8691'] === 'credit card' && kinds.Cash === 'cash' && kinds['ICICI Bank AC'] === 'bank');
  const g = withGuessedKinds({ expenses: { accounts: [{ id: 'a', name: 'Paytm', kind: 'bank' }, { id: 'b', name: 'My card', kind: 'bank' }, { id: 'c', name: 'Other card', kind: 'wallet' }], txns: [] } });
  ck('already-imported banks are fixed; a type chosen on purpose is kept', g.changed === 2 && g.db.expenses.accounts[0].kind === 'wallet' && g.db.expenses.accounts[1].kind === 'credit card' && g.db.expenses.accounts[2].kind === 'wallet');

  section('Account setup: matching the old app\'s balances');
  const db = { expenses: { accounts: res.accounts, txns: res.txns } };
  const balOf = (d, name) => accountSummaries(d.expenses.accounts, d.expenses.txns, ALL_MONTHS).find((s) => d.expenses.accounts.find((a) => a.id === s.id).name === name).balance;
  const idOf = (d, name) => d.expenses.accounts.find((a) => a.name === name).id;
  const out = applyAccountSetup(db, [{ id: idOf(db, 'ICICI Bank AC'), kind: 'bank', balance: '16,631.3' }, { id: idOf(db, 'HDFC Bank Card ••8691'), kind: 'credit card', balance: '94736.13' }, { id: idOf(db, 'Cash'), kind: 'cash', balance: '' }]);
  ck('a bank shows the typed balance', balOf(out, 'ICICI Bank AC') === 16631.3);
  ck('a credit card shows what is owed (a minus balance)', balOf(out, 'HDFC Bank Card ••8691') === -94736.13);
  ck('a blank balance leaves the account alone; the entries are untouched', balOf(out, 'Cash') === balOf(db, 'Cash') && out.expenses.txns === db.expenses.txns);
  const withNew = applyAccountSetup(db, [{ name: 'Axis Bank AC', kind: 'bank', balance: '123.68' }, { name: 'cash', kind: 'cash', balance: '5' }, { name: '  ', kind: 'bank', balance: '1' }]);
  ck('an account the CSV never had is added with its balance; duplicates and blanks are not', withNew.expenses.accounts.length === db.expenses.accounts.length + 1 && balOf(withNew, 'Axis Bank AC') === 123.68);
}
