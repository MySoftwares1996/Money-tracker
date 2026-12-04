const test = require('node:test');
const assert = require('node:assert/strict');
const { generate, generateStock } = require('./fund-fuzz');
const { analyzeFundScreenshot } = require('../../src/investments/importer/fundScreenshot.js');
const { analyzeHoldingScreenshot } = require('../../src/investments/importer/holdingScreenshot.js');

/*
 * Accuracy guarantees, measured on generated pages whose true values are known. These tests are the
 * reason a new kind of screenshot should not be able to slip a wrong number through unnoticed.
 * To run a much bigger sample:  node scripts/fuzz-fund.js 30000   |   node scripts/fuzz-stock.js 3000
 */
const USED = ['invested', 'units', 'nav'];
function runFunds(n, start, opts) {
  const s = { total: 0, exact: 0, verifiedWrong: 0, lotsWrong: 0 };
  for (let seed = start; seed < start + n; seed++) {
    const g = generate(seed, opts);
    const a = analyzeFundScreenshot(g.lines);
    const T = g.truth; const f = a.fields;
    s.total++;
    const wrong = USED.filter((k) => f[k] !== null && Math.abs(f[k] - T[k]) > Math.max(1e-9, Math.abs(T[k]) * 2e-4));
    if (!wrong.length && ['current', 'returns', 'avgNav'].every((k) => f[k] === null || Math.abs(f[k] - T[k]) < 1e-6)) s.exact++;
    if (wrong.length && a.confidence === 'verified') s.verifiedWrong++;
    if (a.history.length && !(a.history.length === T.lots.length && a.history.every((h, i) => Math.abs(h.amount - T.lots[i].amount) < 1e-9 && Math.abs(h.units - T.lots[i].units) < 1e-9 && Math.abs(h.price - T.lots[i].price) < 1e-9))) s.lotsWrong++;
  }
  return s;
}

test('funds: pages with the ₹ sign and decimal point misread are read exactly, every time', () => {
  const s = runFunds(1500, 1, {});
  assert.equal(s.exact, s.total);
  assert.equal(s.lotsWrong, 0);
});

test('funds: a screenshot cut off in the purchase list never gives a wrong figure or a wrong purchase', () => {
  const s = runFunds(800, 200000, { truncate: true });
  assert.equal(s.verifiedWrong, 0);
  assert.equal(s.lotsWrong, 0);
});

test('funds: lines the OCR skipped never produce a wrong figure shown as verified', () => {
  const s = runFunds(800, 300000, { dropFigures: 0.1 });
  assert.equal(s.verifiedWrong, 0);
  assert.equal(s.lotsWrong, 0);
});

test('funds: a wrong digit inside a number is never shown as verified', () => {
  const s = runFunds(800, 400000, { digitErrors: 0.005 });
  assert.equal(s.verifiedWrong, 0);
});

test('stocks: pages with the ₹ sign misread are read exactly, including every purchase', () => {
  let bad = 0; let wrongVerified = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const g = generateStock(seed);
    const a = analyzeHoldingScreenshot(g.lines);
    const T = g.truth; const f = a.fields;
    const ok = f.qty === T.qty && Math.abs(f.avgPrice - T.avgPrice) < 1e-9 && Math.abs(f.mktPrice - T.mktPrice) < 1e-9 && Math.abs(f.invested - T.invested) < 1e-6
      && a.lots.length === T.lots.length && a.lots.every((l, i) => l.qty === T.lots[i].qty && Math.abs(l.price - T.lots[i].price) < 1e-9);
    if (!ok) { bad++; if (a.confidence === 'verified') wrongVerified++; }
  }
  assert.equal(wrongVerified, 0);
  assert.equal(bad, 0);
});

function runStocks(n, start, opts) {
  const s = { total: 0, exact: 0, verifiedWrong: 0, lotsWrong: 0 };
  for (let seed = start; seed < start + n; seed++) {
    const g = generateStock(seed, opts);
    const a = analyzeHoldingScreenshot(g.lines);
    const T = g.truth; const f = a.fields;
    s.total++;
    const wrong = [['qty', 'qty'], ['avgPrice', 'avgPrice'], ['mktPrice', 'mktPrice'], ['invested', 'invested']].filter(([k, t]) => f[k] !== null && Math.abs(f[k] - T[t]) > Math.max(1e-9, Math.abs(T[t]) * 1e-6));
    if (!wrong.length) s.exact++;
    if (wrong.length && a.confidence === 'verified') s.verifiedWrong++;
    const lotsWrong = a.lotsOk && !(a.lots.length === T.lots.length && a.lots.every((l, i) => l.qty === T.lots[i].qty && Math.abs(l.price - T.lots[i].price) < 1e-9));
    if (lotsWrong) s.lotsWrong++;
  }
  return s;
}

test('stocks (same solver as funds): 1500 generated pages read exactly', () => {
  const s = runStocks(1500, 1000, {});
  assert.equal(s.exact, s.total);
  assert.equal(s.lotsWrong, 0);
});

test('stocks: a screenshot cut off in the breakdown never gives a wrong figure or purchase', () => {
  const s = runStocks(600, 50000, { truncate: true });
  assert.equal(s.verifiedWrong, 0);
  assert.equal(s.lotsWrong, 0);
});

test('stocks: lines the OCR skipped never produce a wrong figure shown as verified', () => {
  const s = runStocks(600, 60000, { dropFigures: 0.2 });
  assert.equal(s.verifiedWrong, 0);
  assert.equal(s.lotsWrong, 0);
});

test('stocks: a wrong digit inside a number is never shown as verified', () => {
  const s = runStocks(600, 70000, { digitErrors: 0.006 });
  assert.equal(s.verifiedWrong, 0);
  assert.equal(s.lotsWrong, 0);
});
