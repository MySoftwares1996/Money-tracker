import { emiPlan, emiDate, firstEmi, payablesShown, emisThisMonth, payDay } from '../../src/loanEmiCore.js';
import { makeLoan } from '../../src/loanCore.js';
import { loansView, rowWords } from '../../src/loansView.js';
import { saveLoan } from '../../src/loanActions.js';

export async function run({ ck, section }) {
  section('Fixed monthly EMI');
  const base = { id: 'j', dir: 'borrowed', person: 'Jagadeesh', principal: 12000, rate: 0, unit: 'month', type: 'simple', start: '2026-11-12', emi: 3000, emiDay: 5, emiMonths: 4, payments: [] };
  ck('the 31st in February is the last day', emiDate(2027, 1, 31) === '2027-02-28' && emiDate(2028, 1, 31) === '2028-02-29');
  ck('the first EMI is the EMI day of the month after the loan began', firstEmi(base, '2026-12-27') === '2026-12-05');
  ck('a first EMI set by hand wins', firstEmi({ ...base, emiFrom: '2027-01-20' }, '2026-12-27') === '2027-01-20');
  let p = emiPlan(base, '2026-12-27', 12000);
  ck('nothing paid: late by 22 days, 0 of 4', p.paid === 0 && p.next === '2026-12-05' && p.lateDays === 22 && p.missed === 1 && p.last === '2027-03-05');
  p = emiPlan({ ...base, payments: [{ amount: 6000, date: '2026-12-20' }] }, '2026-12-27', 6000);
  ck('₹6,000 on a ₹3,000 EMI counts as two: next 5 Feb, on time', p.paid === 2 && p.next === '2027-02-05' && p.lateDays === 0);
  ck('a part payment does not count as a whole EMI', emiPlan({ ...base, payments: [{ amount: 2500, date: '2026-12-20' }] }, '2026-12-27', 9500).paid === 0);
  ck('all EMIs paid: no next one', emiPlan({ ...base, payments: [{ amount: 12000, date: '2026-12-20' }] }, '2026-12-27', 0).next === null);
  ck('nothing left owed ends the EMIs (no months set)', emiPlan({ ...base, emiMonths: undefined, payments: [{ amount: 3000 }] }, '2026-12-27', 0).next === null);
  ck('two EMIs past their day are both missed', emiPlan(base, '2027-01-10', 12000).missed === 2);
  ck('a loan with no EMI has no plan', emiPlan({ ...base, emi: 0 }) === null);

  section('Saved and shown');
  const kept = makeLoan({ ...base, emiMonths: '4', emiFrom: '2026-12-05' }, 'j');
  ck('months and first EMI are kept', kept.emiMonths === 4 && kept.emiFrom === '2026-12-05');
  ck('no EMI amount: none of the EMI fields are kept', !('emiMonths' in makeLoan({ ...base, emi: '' }, 'j')) && !('emiDay' in makeLoan({ ...base, emi: '' }, 'j')));
  const db0 = { loans: { items: [base] }, expenses: { accounts: [], txns: [] } };
  const changed = saveLoan(db0, { ...base, emi: '', emiDay: '', emiMonths: '' }, 'j').db;
  ck('switching to No fixed EMI takes the EMI off', !('emi' in changed.loans.items[0]));
  const now = new Date(2026, 11, 27, 10);
  const flex = { id: 's', dir: 'borrowed', person: 'Srinidhi', principal: 100000, rate: 0, unit: 'month', type: 'simple', start: '2026-10-01', payments: [] };
  const old = { id: 'o', dir: 'borrowed', person: 'Jagadeesh', principal: 14000, rate: 0, unit: 'month', type: 'simple', start: '2026-10-03', due: '2026-12-01', payments: [] };
  const soon = { ...base, id: 'k', person: 'Kiran', principal: 50000, emi: 5000, emiDay: 10, emiMonths: 10, start: '2026-12-01' };
  const v = loansView({ loans: { items: [base, flex, old, soon] }, expenses: { accounts: [], txns: [] } }, now);
  const j = v.payable.find((r) => r.id === 'j');
  ck('a late EMI makes the loan late', j.state === 'overdue' && !!j.emiPlan);
  ck('words: "every 5th" and "EMI late by 22 days · 0 of 4 paid"', rowWords(j).top === 'every 5th' && rowWords(j).emi === 3000 && rowWords(j).bottom === 'EMI late by 22 days · 0 of 4 paid' && rowWords(j).late);
  ck('the next EMI two weeks away is not due soon yet; three days away is', v.payable.find((r) => r.id === 'k').state === 'running' && loansView({ loans: { items: [soon] }, expenses: { accounts: [], txns: [] } }, new Date(2027, 0, 7, 10)).payable[0].state === 'due-soon');

  section('Payables filters');
  const cards = [{ kind: 'card', id: 'c1', person: 'Yes Bank', amount: 71562.71, due: '2027-01-12', state: 'running' }, { kind: 'card', id: 'c2', person: 'HDFC', amount: 13409.38, due: '2026-12-30', state: 'due-soon' }];
  const today = '2026-12-27';
  const all = payablesShown(v.payable, cards, 'all', 'big', today);
  ck('All: EMI loans, others and cards in their own sections', all.emi.length === 2 && all.flex.length === 2 && all.cards.length === 2);
  ck('EMIs a month adds each running EMI', all.perMonth === 8000);
  ck('Fixed EMI shows only EMI loans', payablesShown(v.payable, cards, 'emi', 'big', today).count === 2);
  const fx = payablesShown(v.payable, cards, 'flex', 'big', today);
  ck('No fixed EMI shows the other loans, no cards', fx.count === 2 && !fx.cards.length && !fx.emi.length);
  ck('Credit cards shows only cards', payablesShown(v.payable, cards, 'cards', 'big', today).count === 2 && payablesShown(v.payable, cards, 'cards', 'big', today).emi.length === 0);
  const late = payablesShown(v.payable, cards, 'late', 'big', today);
  ck('Late: the late EMI and the loan past its date', late.count === 2 && late.emi[0].id === 'j' && late.flex[0].id === 'o');
  const month = payablesShown(v.payable, cards, 'month', 'big', today);
  ck('Due this month: late ones and those due by the 31st (not a loan with no date, not January)', month.count === 3 && !month.flex.some((r) => r.id === 's') && month.cards.length === 1);
  ck('Biggest first', all.flex[0].id === 's');
  ck('Due soonest: the earliest day first, no date last', payablesShown(v.payable, cards, 'all', 'due', today).flex.map((r) => r.id).join() === 'o,s');
  ck('A–Z', payablesShown(v.payable, cards, 'all', 'name', today).emi.map((r) => r.person).join() === 'Jagadeesh,Kiran');
  ck('the pay day of an EMI loan is its next EMI', payDay(j) === '2026-12-05');
  const e = emisThisMonth(v.payable, today);
  ck('EMIs this month: the missed one (the 10th is January\'s), next is the earliest', e.amount === 3000 && e.next === '2026-12-05');
}
