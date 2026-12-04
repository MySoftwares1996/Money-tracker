const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeHoldingScreenshot } = require('../../src/investments/importer/holdingScreenshot.js');
const { buildStockTarget } = require('../../src/investments/importer/targets.js');

const analysis = analyzeHoldingScreenshot(require('./fixtures/holding-details.ocr.json'));
const stateWith = (stocks) => ({ holdings: { stocks } });

test('a new stock opens an add form prefilled from the screenshot', () => {
  const t = buildStockTarget(stateWith([]), analysis, { index: 1, total: 2 });
  assert.equal(t.catId, 'stocks');
  assert.equal(t.id, undefined);
  assert.equal(t.prefill.qty, 17);
  assert.equal(t.prefill.lots.length, 3);
  assert.equal(t.import.confidence, 'verified');
  assert.equal(t.import.updating, false);
  assert.equal(t.import.total, 2);
});

test('a stock already in the portfolio is updated, not duplicated', () => {
  const t = buildStockTarget(stateWith([{ id: 'abc', name: 'ETERNAL (zomato)', qty: 5, avgPrice: 100 }]), analysis);
  assert.equal(t.id, 'abc');
  assert.equal(t.import.updating, true);
  assert.equal(t.prefill.name, 'ETERNAL (zomato)'); // keeps the user's own spelling
});

test('stale purchase history is cleared when the screenshot has none and totals changed', () => {
  const bare = { ...analysis, lots: [], lotsOk: false };
  const existing = { id: 'abc', name: 'Eternal (Zomato)', lots: [{ qty: 3, price: 100, date: '2025-01-01' }] };
  const t = buildStockTarget(stateWith([existing]), bare);
  assert.deepEqual(t.prefill.lots, []);
  assert.ok(t.import.warnings.some((w) => /no longer matches/.test(w)));
});

test('matching purchase history is kept', () => {
  const bare = { ...analysis, lots: [], lotsOk: false };
  const existing = { id: 'abc', name: 'Eternal (Zomato)', lots: [{ qty: 10, price: 295, date: '2025-12-15' }, { qty: 5, price: 277, date: '2026-01-07' }, { qty: 2, price: 237.25, date: '2026-03-04' }] };
  const t = buildStockTarget(stateWith([existing]), bare);
  assert.equal(t.prefill.lots, undefined);
});

const { buildFundTarget, buildTarget } = require('../../src/investments/importer/targets.js');
const { analyzeScreenshot } = require('../../src/investments/importer/index.js');
const { analyzeFundScreenshot } = require('../../src/investments/importer/fundScreenshot.js');

const fundLines = [
  ['Holding details'], ['Parag Parikh Flexi Cap Fund - Direct Growth'], ['Current', 'Invested'], ['12,449.89', '10,000.00'],
  ['Total returns', '+2,449.89 (24.50%)'], ['NAV', '92.35'], ['Units', '134.812'],
].flatMap((cols, r) => cols.map((text, c) => ({ text, frame: { left: c === 0 ? 50 : 800, top: 100 + r * 60, right: c === 0 ? 300 : 1000, bottom: 140 + r * 60 } })));
const fundState = (mf) => ({ holdings: { stocks: [], mf } });

test('auto-detect picks the stock reader for a stock page and the fund reader for a fund page', () => {
  assert.equal(analyzeScreenshot(require('./fixtures/holding-details.ocr.json')).kind, 'stocks');
  const f = analyzeScreenshot(fundLines);
  assert.equal(f.kind, 'mf');
  assert.equal(f.analysis.ok, true);
  assert.equal(analyzeScreenshot(fundLines, 'stocks').kind, 'stocks'); // an explicit kind is respected
});

test('a new fund opens an add form; the same scheme is updated, not duplicated', () => {
  const a = analyzeFundScreenshot(fundLines);
  const fresh = buildFundTarget(fundState([]), a, { index: 1, total: 1 });
  assert.equal(fresh.catId, 'mf');
  assert.equal(fresh.id, undefined);
  assert.deepEqual(fresh.prefill, { scheme: 'Parag Parikh Flexi Cap Fund - Direct Growth', invested: 10000, units: 134.812, nav: 92.35 });
  const t = buildTarget(fundState([{ id: 'x1', scheme: 'parag parikh flexi cap fund direct growth', invested: 5000 }]), 'mf', a);
  assert.equal(t.id, 'x1');
  assert.equal(t.prefill.scheme, 'parag parikh flexi cap fund direct growth');
  assert.equal(t.import.updating, true);
});
