import { addSampleData, removeSampleData, hasSampleData, sampleEntries, sampleMonths, isSample, SAMPLE_BUDGET } from '../../src/sampleData.js';

export async function run({ ck, section }) {
  const now = new Date(2026, 10, 18, 14, 0, 0);
  const mine = { id: 'm1', type: 'spend', amount: 99, at: new Date(2026, 10, 17, 9).toISOString(), party: 'My own', account: 'cash' };
  const db = { expenses: { accounts: [{ id: 'cash', name: 'Cash', kind: 'cash', opening: 0 }], txns: [mine], budgets: {} } };
  const rows = sampleEntries(now);

  section('Sample data: months and years');
  const months = sampleMonths(now);
  const years = new Set(rows.map((x) => new Date(x.at).getFullYear()));
  ck('25 months, oldest first, ending with this month', months.length === 25 && months[0] === '2024-11' && months[24] === '2026-11');
  ck('three calendar years of entries', years.size === 3 && years.has(2024) && years.has(2025) && years.has(2026));
  ck('every month has entries', months.every((mk) => rows.some((x) => x.at.startsWith(mk) || (new Date(x.at).getFullYear() + '-' + String(new Date(x.at).getMonth() + 1).padStart(2, '0')) === mk)));
  ck('the numbers are the same every time', JSON.stringify(sampleEntries(now)) === JSON.stringify(rows));
  ck('no sample entry is dated in the future (it would show as planned)', rows.every((x) => new Date(x.at).getTime() <= now.getTime()));
  ck('no two entries share an id; every one is marked', new Set(rows.map((x) => x.id)).size === rows.length && rows.every((x) => x.sample === true && isSample(x)));
  const localMonth = (x) => { const d = new Date(x.at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const spentIn = (mk) => rows.filter((x) => x.type === 'spend' && localMonth(x) === mk).reduce((s, x) => s + x.amount, 0);
  ck('a normal month stays inside the budget; one month goes over it', spentIn('2025-09') < SAMPLE_BUDGET && months.some((mk) => spentIn(mk) > SAMPLE_BUDGET));
  ck('a salary in every full month', months.slice(0, 24).every((mk) => rows.some((x) => x.type === 'income' && x.category === 'Salary' && localMonth(x) === mk)));
  ck('today and yesterday have entries', [0, 1].every((n) => rows.some((x) => new Date(x.at).getDate() === 18 - n)));
  ck('this month has one salary and one rent only', rows.filter((x) => localMonth(x) === '2026-11' && x.category === 'Salary').length === 1 && rows.filter((x) => localMonth(x) === '2026-11' && x.category === 'Rent').length === 1);
  const early = sampleEntries(new Date(2026, 10, 3, 9, 0, 0));
  ck('early in a month: still no future entries and one salary', early.every((x) => new Date(x.at) <= new Date(2026, 10, 3, 9)) && early.filter((x) => localMonth(x) === '2026-11' && x.category === 'Salary').length === 1);

  section('Sample data: money moves between accounts like real life');
  const bal = { 'sample-hdfc': 30000, 'sample-icici': 0, 'sample-paytm': 1500, 'sample-savings': 50000, cash: 0 };
  const low = { ...bal };
  for (const x of rows.slice().sort((p, q) => new Date(p.at) - new Date(q.at))) {
    if (x.type === 'income') bal[x.account] += x.amount; else if (x.type === 'spend') bal[x.account] -= x.amount; else { bal[x.account] -= x.amount; bal[x.toAccount] += x.amount; }
    for (const k of Object.keys(bal)) low[k] = Math.min(low[k], bal[k]);
  }
  ck('the bank, wallet, cash and savings never go below zero', ['sample-hdfc', 'sample-paytm', 'cash', 'sample-savings'].every((k) => low[k] >= 0));
  ck('the bank does not pile up (under ₹1,00,000) and the card owes less than ₹30,000', bal['sample-hdfc'] < 100000 && bal['sample-icici'] > -30000);
  ck('the card bill is paid from the bank each month, marked as a bill payment', rows.some((x) => x.type === 'transfer' && x.toAccount === 'sample-icici' && x.billPay === true && x.account === 'sample-hdfc'));
  ck('a transfer has both accounts and is not an expense', rows.filter((x) => x.type === 'transfer').every((x) => x.account && x.toAccount && x.isExpense === false && x.category === 'Transfer'));

  section('Sample data: adding');
  const s = addSampleData(db, now);
  ck('entries, accounts and a budget for every month; the own entry stays', hasSampleData(s) && s.expenses.txns.includes(mine) && s.expenses.accounts.length === 5 && months.every((mk) => s.expenses.budgets[mk] === SAMPLE_BUDGET));
  ck('adding twice adds nothing more', addSampleData(s, now) === s);

  section('Sample data: a budget you set yourself');
  const own = addSampleData({ expenses: { ...db.expenses, budgets: { '2026-11': 25000, '2025-03': 18000 } } }, now);
  ck('your own budgets are not replaced; the other months get one', own.expenses.budgets['2026-11'] === 25000 && own.expenses.budgets['2025-03'] === 18000 && own.expenses.budgets['2025-04'] === SAMPLE_BUDGET && !('2026-11' in own.expenses.sampleBudgets));

  section('Sample data: removing');
  const r = removeSampleData(s);
  ck('exactly the sample goes: entries, accounts and its budgets', !hasSampleData(r) && r.expenses.txns.length === 1 && r.expenses.txns[0] === mine && r.expenses.accounts.length === 1 && Object.keys(r.expenses.budgets).length === 0 && !('sampleBudgets' in r.expenses));
  const changed = { ...s, expenses: { ...s.expenses, budgets: { ...s.expenses.budgets, '2026-11': 30000 } } };
  ck('a budget you changed after adding is kept; the rest go', removeSampleData(changed).expenses.budgets['2026-11'] === 30000 && Object.keys(removeSampleData(changed).expenses.budgets).length === 1);
  ck('removing your own-budget case keeps your budgets', removeSampleData(own).expenses.budgets['2026-11'] === 25000 && removeSampleData(own).expenses.budgets['2025-03'] === 18000 && Object.keys(removeSampleData(own).expenses.budgets).length === 2);
  ck('removing with no sample changes nothing of yours', removeSampleData(db).expenses.txns.length === 1);
  const old = { expenses: { ...s.expenses, sampleBudgets: undefined, sampleBudget: { mk: '2026-11', amount: SAMPLE_BUDGET }, budgets: { '2026-11': SAMPLE_BUDGET } } };
  ck('sample data added by the first version (one budget) still removes cleanly', Object.keys(removeSampleData(old).expenses.budgets).length === 0 && !('sampleBudget' in removeSampleData(old).expenses));
}
