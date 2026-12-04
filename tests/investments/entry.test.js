const test = require('node:test');
const assert = require('node:assert/strict');
const { applyEntry, DEFAULT_ACCOUNTS } = require('../../src/investments/entry.js');
const Calc = require('../../src/investments/calc.js');

const empty = () => ({ settings: { accounts: DEFAULT_ACCOUNTS.slice() }, holdings: { stocks: [], mf: [], metals: [], property: [], epf: [], others: [] }, transactions: [] });
const ok = (r) => { assert.equal(r.error, undefined, r.error); return r.state; };

test('buying a new stock creates it with a purchase lot, and records the transaction', () => {
  const s = ok(applyEntry(empty(), { type: 'buy', assetClass: 'stocks', name: 'Eternal (Zomato)', account: 'Daily Expenses', amount: 2950, units: 10, price: 295, date: '2025-12-15', notes: 'first buy' }));
  const h = s.holdings.stocks[0];
  assert.equal(h.name, 'Eternal (Zomato)');
  assert.deepEqual(h.lots, [{ qty: 10, price: 295, date: '2025-12-15' }]);
  assert.equal(h.qty, 10);
  assert.equal(h.avgPrice, 295);
  assert.equal(h.currentPrice, 295);
  assert.equal(s.transactions.length, 1);
  assert.equal(s.transactions[0].account, 'Daily Expenses');
  assert.equal(s.transactions[0].notes, 'first buy');
});

test('three buys reproduce the broker figures exactly (₹4,809.47 for 17 shares)', () => {
  let s = empty();
  s = ok(applyEntry(s, { type: 'buy', assetClass: 'stocks', name: 'Eternal (Zomato)', amount: 2950, units: 10, date: '2025-12-15' }));
  s = ok(applyEntry(s, { type: 'buy', assetClass: 'stocks', holdingId: s.holdings.stocks[0].id, amount: 1385, units: 5, date: '2026-01-07' }));
  s = ok(applyEntry(s, { type: 'buy', assetClass: 'stocks', holdingId: s.holdings.stocks[0].id, amount: 474.5, price: 237.25, currentPrice: 373.6, date: '2026-03-04' }));
  const h = s.holdings.stocks[0];
  assert.equal(h.qty, 17);
  assert.equal(h.avgPrice, 282.91);
  assert.equal(Calc.value('stocks', { ...h, currentPrice: 373.6 }).invested, 4809.47);
  assert.equal(s.holdings.stocks.length, 1);
});

test('units are worked out from amount ÷ price when left blank', () => {
  const s = ok(applyEntry(empty(), { type: 'buy', assetClass: 'stocks', name: 'ITC', amount: 4180, price: 418 }));
  assert.equal(s.holdings.stocks[0].qty, 10);
});

test('a stock entry needs units or a price', () => {
  assert.match(applyEntry(empty(), { type: 'buy', assetClass: 'stocks', name: 'ITC', amount: 1000 }).error, /units or the share price/);
});

test('selling uses the oldest purchases first and removes a holding sold in full', () => {
  let s = empty();
  s = ok(applyEntry(s, { type: 'buy', assetClass: 'stocks', name: 'ITC', amount: 1000, units: 10, date: '2025-01-01' }));
  s = ok(applyEntry(s, { type: 'buy', assetClass: 'stocks', name: 'ITC', amount: 2000, units: 10, date: '2026-01-01' }));
  const id = s.holdings.stocks[0].id;
  s = ok(applyEntry(s, { type: 'sell', assetClass: 'stocks', holdingId: id, amount: 1500, units: 12, price: 125 }));
  const h = s.holdings.stocks[0];
  assert.equal(h.qty, 8);
  assert.deepEqual(h.lots, [{ qty: 8, price: 200, date: '2026-01-01' }]);
  s = ok(applyEntry(s, { type: 'sell', assetClass: 'stocks', holdingId: id, amount: 1600, units: 8 }));
  assert.equal(s.holdings.stocks.length, 0);
  assert.equal(s.transactions.length, 4);
});

test('cannot sell more than held, or something not held', () => {
  const s = ok(applyEntry(empty(), { type: 'buy', assetClass: 'stocks', name: 'ITC', amount: 1000, units: 10 }));
  assert.match(applyEntry(s, { type: 'sell', assetClass: 'stocks', holdingId: s.holdings.stocks[0].id, amount: 5000, units: 11 }).error, /cannot sell/);
  assert.match(applyEntry(empty(), { type: 'sell', assetClass: 'stocks', name: 'XYZ', amount: 100, units: 1 }).error, /only sell something you hold/);
});

test('mutual fund buy adds to invested, units and NAV; units optional', () => {
  let s = ok(applyEntry(empty(), { type: 'sip', assetClass: 'mf', name: 'Flexi Cap', account: 'Savings account', amount: 10000, units: 108.2, price: 92.4, date: '2026-01-05' }));
  let h = s.holdings.mf[0];
  assert.equal(h.invested, 10000);
  assert.equal(h.units, 108.2);
  assert.equal(h.nav, 92.4);
  assert.equal(h.mode, 'SIP');
  assert.equal(h.startDate, '2026-01-05');
  s = ok(applyEntry(s, { type: 'sip', assetClass: 'mf', holdingId: h.id, amount: 10000, units: 100, price: 100, date: '2026-02-05' }));
  h = s.holdings.mf[0];
  assert.equal(h.invested, 20000);
  assert.equal(h.units, 208.2);
  assert.equal(h.nav, 100);
  // no units and no price: only the invested amount changes
  s = ok(applyEntry(s, { type: 'buy', assetClass: 'mf', holdingId: h.id, amount: 500 }));
  assert.equal(s.holdings.mf[0].invested, 20500);
  assert.equal(s.holdings.mf[0].units, 208.2);
});

test('mutual fund sell reduces units and invested in proportion', () => {
  let s = ok(applyEntry(empty(), { type: 'buy', assetClass: 'mf', name: 'Index', amount: 10000, units: 100, price: 100 }));
  const id = s.holdings.mf[0].id;
  s = ok(applyEntry(s, { type: 'sell', assetClass: 'mf', holdingId: id, amount: 3000, units: 25, price: 120 }));
  assert.equal(s.holdings.mf[0].units, 75);
  assert.equal(s.holdings.mf[0].invested, 7500);
  assert.equal(s.holdings.mf[0].nav, 120);
});

test('a new account name is remembered; the amount is required', () => {
  const s = ok(applyEntry(empty(), { type: 'buy', assetClass: 'mf', name: 'F', account: 'HDFC Salary', amount: 100 }));
  assert.ok(s.settings.accounts.includes('HDFC Salary'));
  assert.match(applyEntry(empty(), { type: 'buy', assetClass: 'mf', name: 'F', amount: 0 }).error, /total amount/);
});

test('an existing holding is matched by name instead of duplicated', () => {
  let s = ok(applyEntry(empty(), { type: 'buy', assetClass: 'mf', name: 'Parag Parikh Flexi', amount: 1000 }));
  s = ok(applyEntry(s, { type: 'buy', assetClass: 'mf', name: 'parag parikh flexi', amount: 500 }));
  assert.equal(s.holdings.mf.length, 1);
  assert.equal(s.holdings.mf[0].invested, 1500);
});

test('fund purchases are kept: each buy or SIP adds a purchase with its date, amount, units and NAV', () => {
  let s = ok(applyEntry(empty(), { type: 'sip', assetClass: 'mf', name: 'Index', amount: 1000, units: 10, price: 100, date: '2026-01-05' }));
  s = ok(applyEntry(s, { type: 'sip', assetClass: 'mf', holdingId: s.holdings.mf[0].id, amount: 1100, units: 10, price: 110, date: '2026-02-05' }));
  assert.deepEqual(s.holdings.mf[0].lots, [
    { amount: 1000, units: 10, price: 100, date: '2026-01-05' },
    { amount: 1100, units: 10, price: 110, date: '2026-02-05' },
  ]);
  assert.equal(s.holdings.mf[0].invested, 2100);
});

test('selling a fund uses the oldest purchases first and keeps a part-sold purchase proportionally', () => {
  let s = ok(applyEntry(empty(), { type: 'buy', assetClass: 'mf', name: 'Index', amount: 1000, units: 10, price: 100, date: '2026-01-05' }));
  const id = s.holdings.mf[0].id;
  s = ok(applyEntry(s, { type: 'buy', assetClass: 'mf', holdingId: id, amount: 1100, units: 10, price: 110, date: '2026-02-05' }));
  s = ok(applyEntry(s, { type: 'sell', assetClass: 'mf', holdingId: id, amount: 1500, units: 14, price: 120 }));
  assert.deepEqual(s.holdings.mf[0].lots, [{ amount: 660, units: 6, price: 110, date: '2026-02-05' }]);
  assert.equal(s.holdings.mf[0].units, 6);
});
