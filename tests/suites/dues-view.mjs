import { duesView } from '../../src/duesView.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('Home: outstanding dues');
  const db = {
    expenses: {
      accounts: [
        { id: 'c1', name: 'Card A', kind: 'credit card', opening: -1000 },
        { id: 'p1', name: 'Gym', kind: 'payable', opening: -500 },
        { id: 'b1', name: 'Bank', kind: 'bank', opening: 9000 },
      ],
      txns: [], settlements: [],
    },
    loans: { items: [{ id: 'l1', dir: 'borrowed', person: 'Ravi', principal: 2000, rate: 0, unit: 'month', type: 'simple', start: '2026-10-01', due: '', closed: false, payments: [] }] },
  };
  const d = duesView(db, new Date(2026, 10, 30, 12));
  ck(d.totals.bills === 500, 'a payable account you owe is a bill: ' + d.totals.bills);
  ck(d.totals.loans === 2000, 'a loan you took is a loan payable: ' + d.totals.loans);
  ck(d.totals.all === d.totals.cards + d.totals.bills + d.totals.loans, 'the total is the sum of the three subtotals');
  ck(!d.bills.some((b) => b.name === 'Bank'), 'a bank account is not a due');
}
