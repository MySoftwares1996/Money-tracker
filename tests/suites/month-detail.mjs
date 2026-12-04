import { categoryDetail, monthDetail, payDetail, prevMonth } from '../../src/monthDetail.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('Month screen detail');
  const now = new Date(2026, 10, 30, 20, 0);
  const e = (id, day, amount, over = {}) => ({ id, type: 'spend', isExpense: true, amount, at: new Date(2026, 10, day, 12).toISOString(), category: 'Food', party: 'Shop', account: 'b', needsReview: false, ...over });
  const txns = [
    e('1', 2, 100, { sub: 'Veg' }), e('2', 2, 50, { sub: 'Veg', party: 'Mart' }), e('3', 9, 300, { sub: 'Meat' }), e('4', 9, 40, { category: 'Fuel' }),
    e('p', 5, 100, { at: new Date(2026, 9, 5, 12).toISOString() }),
    e('x', 20, 999, { isExpense: false }), e('f', 29, 1, { at: new Date(2026, 11, 3, 12).toISOString() }),
    { id: 'in', type: 'income', amount: 1000, at: new Date(2026, 10, 1, 9).toISOString(), category: 'Salary', needsReview: false },
  ];
  ck(prevMonth('2026-01') === '2025-12', 'the month before January is December');
  const c = categoryDetail(txns, 'Food', '2026-11', now);
  ck(c.total === 450 && c.count === 3, `Food is 450 in 3 entries: ${c.total}/${c.count}`);
  ck(c.share === 91.8, 'its share of the 490 spent: ' + c.share);
  ck(c.bySub[0].label === 'Meat' && c.bySub[0].amount === 300, 'sub-categories are largest first');
  ck(c.byParty.length === 2 && c.biggest[0].id === '3', 'payees and biggest entry');
  ck(c.daily.length === 30 && c.daily[1].amount === 150 && c.busiest.day === 9, 'day by day: 2 Nov is 150, busiest 9 Nov');
  ck(c.vsLast.prev === 100 && c.vsLast.diff === 350 && c.vsLast.pct === 350, 'against last month: ' + JSON.stringify(c.vsLast));
  ck(c.perDay === 15, 'per day over the 30 days gone: ' + c.perDay);
  const m = monthDetail(txns, '2026-11', now);
  ck(m.spent === 490 && m.earned === 1000 && m.net === 510 && m.saveRate === 51, `spent 490, in 1000, kept 510: ${m.spent} ${m.earned} ${m.net}`);
  ck(!txns.some((x) => x.id === 'x') || m.spent === 490, 'an entry not counted as spending and one dated ahead are left out');
  ck(m.weeks[0].spent === 150 && m.weeks[1].spent === 340 && m.weeks.length === 5, 'weeks: ' + JSON.stringify(m.weeks.map((w) => w.spent)));
  ck(Math.abs(m.weeks.reduce((s, w) => s + w.spent, 0) - m.spent) < 0.005, 'the weeks add up to the month: ' + m.weeks.length);
  ck(m.topDays[0].day === 9 && m.biggest[0].id === '3' && m.categories[0].label === 'Food', 'top day, biggest entry, top category');
  ck(m.vsLastSpent.prev === 100, 'last month spent');
  const db = { expenses: { accounts: [{ id: 'b', name: 'Bank', kind: 'bank', opening: 5000 }, { id: 'c', name: 'Card', kind: 'credit card', opening: -2000 }], txns: [], settlements: [] }, loans: { items: [{ id: 'l1', dir: 'borrowed', person: 'Ravi', principal: 1000, rate: 0, unit: 'month', type: 'simple', start: '2026-11-01', due: '2026-12-05', closed: false, payments: [] }] } };
  const p = payDetail(db, now);
  ck(p.totals.all === p.totals.cards + p.totals.bills + p.totals.loans, 'totals add up');
  ck(p.items.length >= 1 && p.available === 5000, 'bank money available is listed: ' + p.available);
  ck(p.left === 5000 - p.totals.all && p.shortfall === (p.left < 0), 'what is left after paying everything');
  ck(p.first && p.first.kind === 'loan' && p.first.daysToDue === 5, 'the dated loan comes first: ' + JSON.stringify(p.first && [p.first.kind, p.first.daysToDue]));
}
