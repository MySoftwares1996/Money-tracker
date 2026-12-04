const test = require('node:test');
const assert = require('node:assert/strict');
const Calc = require('../../src/investments/calc.js');

const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('num / has parse user input', () => {
  assert.equal(Calc.num('1,25,000'), 125000);
  assert.equal(Calc.num('₹ 99.5'), 99.5);
  assert.equal(Calc.num(''), 0);
  assert.equal(Calc.num(undefined), 0);
  assert.equal(Calc.has(0), true);
  assert.equal(Calc.has('0'), true);
  assert.equal(Calc.has(''), false);
  assert.equal(Calc.has(null), false);
  assert.equal(Calc.has('abc'), false);
});

test('stock: qty × price, falls back to buy price', () => {
  const v = Calc.value('stocks', { qty: 10, avgPrice: 100, currentPrice: 150 });
  assert.equal(v.invested, 1000);
  assert.equal(v.current, 1500);
  assert.equal(v.gain, 500);
  const noPrice = Calc.value('stocks', { qty: 10, avgPrice: 100 });
  assert.equal(noPrice.current, 1000);
});

test('mutual fund: units × NAV, falls back to invested', () => {
  assert.equal(Calc.value('mf', { invested: 10000, units: 200, nav: 60 }).current, 12000);
  assert.equal(Calc.value('mf', { invested: 10000 }).current, 10000);
});

test('metals: weight × rate × purity, with override', () => {
  const rates = { goldRate: 10000, silverRate: 100 };
  close(Calc.value('metals', { metal: 'Gold', purity: '22K (916)', weight: 10, purchasePrice: 50000 }, { rates }).current, 91600);
  assert.equal(Calc.value('metals', { metal: 'Silver', purity: 'Fine (24K / 999)', weight: 1000, purchasePrice: 70000 }, { rates }).current, 100000);
  assert.equal(Calc.value('metals', { metal: 'Gold', weight: 10, purchasePrice: 50000, currentValue: 65000 }, { rates }).current, 65000);
  // No rate set → valued at cost
  assert.equal(Calc.value('metals', { metal: 'Platinum', weight: 10, purchasePrice: 30000 }, { rates }).current, 30000);
});

test('property: includes costs, loan becomes liability', () => {
  const v = Calc.value('property', { purchasePrice: 5000000, otherCosts: 300000, marketValue: 7000000, loanOutstanding: 2000000 });
  assert.equal(v.invested, 5300000);
  assert.equal(v.current, 7000000);
  assert.equal(v.liability, 2000000);
  assert.equal(v.equity, 5000000);
});

test('EPF: contributions + interest, EPS excluded', () => {
  const v = Calc.value('epf', { employeeShare: 100000, employerShare: 30000, interest: 20000, epsBalance: 50000 });
  assert.equal(v.invested, 130000);
  assert.equal(v.current, 150000);
});

test('others: explicit value, FD estimate, capped at maturity', () => {
  assert.equal(Calc.value('others', { type: 'PPF', invested: 100000, currentValue: 120000 }).current, 120000);
  assert.equal(Calc.value('others', { type: 'PPF', invested: 100000, rate: 7.1, startDate: '2020-01-01' }).current, 100000);

  const fd = Calc.value('others', { type: 'Fixed Deposit (FD)', invested: 100000, rate: 8, startDate: '2024-01-01' }, { today: '2025-01-01' });
  assert.equal(fd.estimated, true);
  close(fd.current, 100000 * Math.pow(1.02, 4 * (366 / 365.25)), 1);

  const matured = Calc.value('others', { type: 'NSC', invested: 100000, rate: 10, startDate: '2020-01-01', maturityDate: '2021-01-01' }, { today: '2026-01-01' });
  close(matured.current, 100000 * Math.pow(1.1, 366 / 365.25), 1);
});

test('cagr is null under one year', () => {
  assert.equal(Calc.cagr(100, 200, 0.5), null);
  close(Calc.cagr(100, 121, 2), 0.1, 1e-9);
  assert.equal(Calc.cagr(0, 100, 3), null);
});

test('summarize totals and net worth', () => {
  const s = Calc.summarize([
    { invested: 100, current: 150, liability: 0 },
    { invested: 1000, current: 900, liability: 400 },
  ]);
  assert.equal(s.invested, 1100);
  assert.equal(s.current, 1050);
  assert.equal(s.gain, -50);
  assert.equal(s.net, 650);
  close(s.gainPct, -50 / 1100, 1e-9);
  assert.equal(Calc.summarize([]).gainPct, null);
});

test('stock with purchase lots: qty and average come from the lots, like broker apps', () => {
  const lots = [{ qty: 10, price: 295, date: '2025-12-15' }, { qty: 5, price: 277, date: '2026-01-07' }, { qty: 2, price: 237.25, date: '2026-03-04' }];
  const v = Calc.value('stocks', { lots, currentPrice: 373.6, qty: 999, avgPrice: 1 }, { today: '2026-12-01' });
  assert.equal(v.invested, 4809.47); // 17 × 282.91, as shown by the broker
  close(v.current, 6351.2, 1e-6);
  assert.equal(v.startDate, '2025-12-15');
  assert.equal(v.lotCount, 3);
  close(v.xirr, 0.3516, 5e-5);
});

test('xirr: single cash flows and edge cases', () => {
  close(Calc.xirr([{ date: '2024-01-01', amount: -100 }, { date: '2025-01-01', amount: 110 }]), 0.1, 0.002);
  assert.equal(Calc.xirr([{ date: '2024-01-01', amount: -100 }]), null);
  assert.equal(Calc.xirr([{ date: '2024-01-01', amount: -100 }, { date: '2025-01-01', amount: -50 }]), null);
});

test('xirr is withheld for lots without dates or very recent buys', () => {
  const undated = Calc.value('stocks', { lots: [{ qty: 1, price: 100 }], currentPrice: 120 }, { today: '2026-12-01' });
  assert.equal(undated.xirr, null);
  const fresh = Calc.value('stocks', { lots: [{ qty: 1, price: 100, date: '2026-11-20' }], currentPrice: 120 }, { today: '2026-12-01' });
  assert.equal(fresh.xirr, null);
});

test('stock without lots still uses qty × avg', () => {
  const v = Calc.value('stocks', { qty: 10, avgPrice: 100, currentPrice: 130 });
  assert.equal(v.invested, 1000);
  assert.equal(v.current, 1300);
  assert.equal(v.xirr, null);
});

test('metals: value on net weight, falling back to gross, then to the old single weight', () => {
  const rates = { goldRate: 10000 };
  const base = { metal: 'Gold', purity: 'Fine (24K / 999)', purchasePrice: 50000 };
  assert.equal(Calc.value('metals', { ...base, grossWeight: 12, netWeight: 10 }, { rates }).current, 100000);
  assert.equal(Calc.value('metals', { ...base, grossWeight: 12 }, { rates }).current, 120000);
  assert.equal(Calc.value('metals', { ...base, weight: 8 }, { rates }).current, 80000);
});

test('metals: purchase cost is optional (no cost means no gain, not a fake 100% gain)', () => {
  const rates = { goldRate: 10000 };
  const v = Calc.value('metals', { metal: 'Gold', purity: 'Fine (24K / 999)', netWeight: 10 }, { rates });
  assert.equal(v.current, 100000);
  assert.equal(v.invested, 100000);
  assert.equal(v.gain, 0);
  assert.equal(v.costKnown, false);
  assert.equal(Calc.value('metals', { metal: 'Gold', netWeight: 10 }, { rates: {} }).current, 0);
});

test('fund invested uses the exact purchase total when it only differs from the rounded page figure by rounding', () => {
  const lots = [689.97, 690.97, 1024.95, 1249.94, 999.95, 999.95, 999.95].map((amount) => ({ amount }));
  const v = Calc.value('mf', { scheme: 'F', invested: 6656, units: 55.048, nav: 127.03, lots }, {});
  assert.equal(v.invested, 6655.68);
  // a figure that disagrees by more than rounding is kept as entered
  const w = Calc.value('mf', { scheme: 'F', invested: 7000, units: 55.048, nav: 127.03, lots }, {});
  assert.equal(w.invested, 7000);
});

test("today's change comes from the previous close or NAV saved with a recent live quote", () => {
  const st = Calc.value('stocks', { name: 'X', qty: 10, avgPrice: 100, currentPrice: 110, prevPrice: 108, priceDate: '2026-12-02' }, { today: '2026-12-03' });
  assert.equal(st.dayChange, 20);
  const mf = Calc.value('mf', { scheme: 'F', invested: 1000, units: 50, nav: 22, prevNav: 21.5, navDate: '2026-12-02' }, { today: '2026-12-03' });
  assert.equal(mf.dayChange, 25);
  // an old quote, or a price typed by hand (no quote date), has no "today"
  assert.equal(Calc.value('stocks', { name: 'X', qty: 10, avgPrice: 100, currentPrice: 110, prevPrice: 108, priceDate: '2026-11-01' }, { today: '2026-12-03' }).dayChange, null);
  assert.equal(Calc.value('stocks', { name: 'X', qty: 10, avgPrice: 100, currentPrice: 110 }, { today: '2026-12-03' }).dayChange, null);
  const s = Calc.summarize([st, mf, Calc.value('property', { name: 'P', purchasePrice: 100, marketValue: 120 }, {})]);
  assert.equal(s.day, 45);
  assert.equal(s.dayHoldings, 2);
});

test('summarize splits gains and losses by holding', () => {
  const s = require('../../src/investments/calc').summarize([{ invested: 100, current: 130 }, { invested: 100, current: 90 }, { invested: 50, current: 45 }]);
  assert.equal(s.profit, 30); assert.equal(s.loss, 15); assert.equal(s.gain, 15);
  const t2 = require('../../src/investments/calc').summarize([s, s]);
  assert.equal(t2.profit, 60); assert.equal(t2.loss, 30);
});
