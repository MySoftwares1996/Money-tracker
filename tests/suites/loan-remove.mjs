import fs from 'node:fs';
import { personTimeline, removeStep, backToExpenses, cameFromExpenses } from '../../src/loanTimelineCore.js';
const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

export async function run({ ck, section }) {
  section('Loan story: remove a wrong loan or payment');
  const items = [
    { id: 'L1', dir: 'borrowed', person: 'Jagadeesh', principal: 2000, start: '2026-11-01', payments: [{ id: 'p1', date: '2026-11-28', amount: 500, note: 'From Daily Expenses · THANDLE' }] },
    { id: 'L2', dir: 'borrowed', person: 'jagadeesh ', principal: 70000, start: '2026-12-21', account: 'hdfc', payments: [{ id: 'rp_t9_1', date: '2026-12-22', amount: 40000, note: 'From Daily Expenses · PARAKALA', account: 'hdfc' }] },
    { id: 'L3', dir: 'borrowed', person: 'Jagadeesh', principal: 70000, start: '2026-12-25', payments: [{ id: 'rp_t9_2', date: '2026-12-22', amount: 30000, note: 'From Daily Expenses · PARAKALA', account: 'hdfc' }, { date: '2026-12-26', amount: 100 }] },
    { id: 'X', dir: 'borrowed', person: 'Other', principal: 5, start: '2026-12-01', payments: [] },
  ];
  const db = { loans: { items }, expenses: { txns: [{ id: 'keep', type: 'spend', amount: 1 }], deletedSms: ['k1'] } };
  const tl = personTimeline(items, 'Jagadeesh', 'borrowed');
  const gave = tl.steps.find((s) => s.key === 'g-L2');
  ck('a loan step names its loan and how many payments it has', gave.loanId === 'L2' && gave.paidCount === 1);
  const shared = tl.steps.find((s) => s.kind === 'paid' && s.amount === 70000);
  ck('a payment shared over 2 loans is one step listing both parts', shared && shared.cleared === 2 && shared.refs.length === 2);
  const r1 = removeStep(db, gave);
  ck('removing a loan step removes only that loan', r1.loans.items.length === 3 && !r1.loans.items.some((l) => l.id === 'L2'));
  const r2 = removeStep(db, shared);
  ck('removing a shared payment takes it off every loan it was on', !r2.loans.items.some((l) => (l.payments || []).some((p) => String(p.id || '').startsWith('rp_t9'))));
  ck('the other payments stay', r2.loans.items.find((l) => l.id === 'L3').payments.length === 1 && r2.loans.items.find((l) => l.id === 'L1').payments.length === 1);
  const noId = tl.steps.find((s) => s.kind === 'paid' && s.amount === 100);
  const r3 = removeStep(db, noId);
  ck('an old payment without an id can be removed too', r3.loans.items.find((l) => l.id === 'L3').payments.length === 1);
  ck('a payment matched from Daily Expenses is known', cameFromExpenses(shared) && !cameFromExpenses(noId) && !cameFromExpenses(gave));
  const b = backToExpenses(db, shared, 'borrowed');
  const e = b.expenses.txns[0];
  ck('"Back to Daily Expenses" removes the payment and adds the money back as a spend to review', e.type === 'spend' && e.amount === 70000 && e.needsReview && e.party === 'PARAKALA' && e.account === 'hdfc' && e.isExpense === true && b.expenses.txns.length === 2);
  ck('on its own day', new Date(e.at).getDate() === 22 && new Date(e.at).getMonth() === 11);
  ck('done twice it is not added twice', backToExpenses(b, shared, 'borrowed').expenses.txns.length === 2);
  ck('money paid to you comes back as income', backToExpenses(db, shared, 'lent').expenses.txns[0].type === 'income');
  ck('the bank message stays remembered (not read again)', b.expenses.deletedSms.length === 1);
  const ui = src('src/LoansSheet.js');
  ck('each step has a remove button that asks first', /onRemove=\{\(step, title, meta\) => setWrong/.test(ui) && /title="Remove this\?"/.test(ui));
  ck('the choices are chips, with Undo', /label="Remove the loan"/.test(ui) && /label="Back to Daily Expenses"/.test(ui) && /label="Keep it"/.test(ui) && /saveWithUndo\(fn, msg\)/.test(ui));
}
