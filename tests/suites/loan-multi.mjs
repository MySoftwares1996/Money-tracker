import fs from 'node:fs';
import { splitAcross, multiTarget, adoptEntry, undoAdopt, repaymentTargets, firstPicks } from '../../src/repayMatch.js';

const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const loan = (id, principal, start, person = 'Naga Gopi') => ({ id, dir: 'lent', person, principal, rate: '0', unit: 'month', type: 'simple', start, due: '', account: 'hdfc', payments: [] });
const db0 = () => ({
  expenses: { accounts: [{ id: 'hdfc', name: 'HDFC Bank AC' }], txns: [{ id: 't1', type: 'income', amount: 8400, at: '2026-12-21T04:45:00.000Z', account: 'hdfc', party: 'Naga Gopi' }], settlements: [] },
  loans: { items: [loan('a', 3000, '2026-11-12'), loan('b', 5000, '2026-10-02'), loan('c', 2000, '2026-12-01'), loan('d', 900, '2026-09-01', 'Ravi')] },
});

export async function run({ ck, section }) {
  section('Loans: one payment knocks off several loans');
  const parts = [{ loanId: 'a', owed: 3000, start: '2026-11-12' }, { loanId: 'b', owed: 5000, start: '2026-10-02' }, { loanId: 'c', owed: 2000, start: '2026-12-01' }];
  const s = splitAcross(8400, parts);
  ck('oldest loan first, each up to what it owes, the rest on the next', s.map((x) => `${x.loanId}:${x.pay}`).join(' ') === 'b:5000 a:3000 c:400', JSON.stringify(s));
  ck('money that does not reach a loan leaves it out', splitAcross(4000, parts).map((x) => x.loanId).join(',') === 'b');
  const over = splitAcross(11000, parts);
  ck('more than all of them owe: the extra stays on the last loan', over.map((x) => x.pay).join(',') === '5000,3000,3000');
  const mt = multiTarget(parts.map((p) => ({ ...p, person: 'Naga Gopi' })));
  ck('the target names the person and the total owed', mt.kind === 'multi' && mt.person === 'Naga Gopi' && mt.owed === 10000 && mt.parts.length === 3);
  ck('different people read as "N people"', multiTarget([{ loanId: 'a', person: 'A', owed: 1 }, { loanId: 'b', person: 'B', owed: 1 }]).person === '2 people');

  const db = db0();
  const r = adoptEntry(db, 't1', mt);
  const pays = (d, id) => (d.loans.items.find((l) => l.id === id).payments || []);
  ck('saving pays each loan its share and removes the plain entry', pays(r.db, 'b')[0]?.amount === 5000 && pays(r.db, 'a')[0]?.amount === 3000 && pays(r.db, 'c')[0]?.amount === 400 && !r.db.expenses.txns.some((x) => x.id === 't1'));
  ck('the payments carry the account and the day of the entry', pays(r.db, 'a')[0].account === 'hdfc' && pays(r.db, 'a')[0].date === '2026-12-21');
  ck('what is left is reported', r.owed === 10000 && r.paid === 8400 && r.left === 1600);
  ck('other loans are untouched', pays(r.db, 'd').length === 0);
  const back = undoAdopt(r.db, r.undo);
  ck('Undo takes every share back and the entry returns', ['a', 'b', 'c'].every((id) => pays(back, id).length === 0) && back.expenses.txns.some((x) => x.id === 't1'));

  const targets = repaymentTargets(db, db.expenses.txns[0], new Date('2026-12-21T06:00:00Z'));
  ck('loan targets carry their start day (to tell them apart)', targets.filter((x) => x.kind === 'loan').every((x) => /^2026-/.test(x.start)));
  ck('the person named in the entry starts ticked', firstPicks(targets.filter((x) => x.kind === 'loan'), 'naga gopi ').sort().join(',') === 'a,b,c');

  const lp = src('src/LoanPick.js');
  const rm = src('src/RepayMatchSheet.js');
  ck('"Several loans" is offered in Add transaction and in Match when there are two or more loans', /loanCount > 1/.test(lp) && /Several loans/.test(lp) && /Several loans/.test(rm) && /<LoanMultiPick/.test(lp) && /<LoanMultiPick/.test(rm));
}
