const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeHoldingScreenshot, toStockHolding, extractDate, parseNumber, signedNumbers } = require('../../src/investments/importer/holdingScreenshot.js');
const Calc = require('../../src/investments/calc.js');

// Real OCR output (RapidOCR) of a holding-details screenshot: ₹ signs dropped or misread
// ("+#0.00", "R2,950.00"), apostrophes turned into "°" / "‘" / nothing.
const real = require('./fixtures/holding-details.ocr.json');

const CLEAN = [
  'Holding details', 'Eternal (Zomato)', '₹373.60 +0.00 (0.00%)',
  'Current', 'Invested', '₹6,351.20', '₹4,809.47',
  'Unrealised returns', '+₹1,541.73 (32.06%)', '1D returns', '+₹0.00 (0.00%)',
  'Mkt price', '₹373.60', 'Avg price', '₹282.91', 'Total qty', '17', 'XIRR', '35.16%',
  'Order history', 'Breakdown', 'Avg price (Invested)',
  '2 qty', '₹237.25', "04 Mar '26", '(₹474.50)',
  '5 qty', '₹277', "07 Jan '26", '(₹1,385.00)',
  '10 qty', '₹295', "15 Dec '25", '(₹2,950.00)',
  'Need help?', 'SIP', 'Sell', 'Buy',
];

/** Lay out text lines as rows on a fake screen: [[left text, right text], ...]. */
function laidOut(rows) {
  const out = [];
  rows.forEach((cols, r) => cols.forEach((text, c) => {
    if (text) out.push({ text, frame: { left: c === 0 ? 50 : 800, top: 100 + r * 60, right: c === 0 ? 300 : 1000, bottom: 140 + r * 60 } });
  }));
  return out;
}

const SCREEN = [
  ['Holding details'], ['Eternal (Zomato)'], ['373.60 +0.00 (0.00%)'],
  ['Current', 'Invested'], ['6,351.20', '4,809.47'],
  ['Unrealised returns', '+1,541.73 (32.06%)'], ['Mkt price', '373.60'], ['Avg price', '282.91'], ['Total qty', '17'], ['XIRR', '35.16%'],
  ['Breakdown', 'Avg price (Invested)'],
  ['2 qty', '237.25'], ["04 Mar '26", '(474.50)'],
  ['5 qty', '277'], ["07 Jan '26", '(1,385.00)'],
  ['10 qty', '295'], ["15 Dec '25", '(2,950.00)'],
  ['Need help?'],
];
const withValue = (rows, label, value) => rows.map((r) => (r[0] === label ? [r[0], value] : r));

test('real OCR output of the screenshot is read exactly and fully verified', () => {
  const a = analyzeHoldingScreenshot(real);
  assert.equal(a.ok, true);
  assert.deepEqual(a.missing, []);
  const f = a.fields;
  assert.equal(f.name, 'Eternal (Zomato)');
  assert.equal(f.mktPrice, 373.6);
  assert.equal(f.avgPrice, 282.91);
  assert.equal(f.qty, 17);
  assert.equal(f.invested, 4809.47);
  assert.equal(f.current, 6351.2);
  assert.equal(f.unrealised, 1541.73);
  assert.equal(f.unrealisedPct, 32.06);
  assert.equal(f.xirr, 35.16);
  assert.deepEqual(a.lots.map((l) => [l.qty, l.price, l.invested, l.date]), [
    [2, 237.25, 474.5, '2026-03-04'],
    [5, 277, 1385, '2026-01-07'],
    [10, 295, 2950, '2025-12-15'],
  ]);
  assert.equal(a.confidence, 'verified');
  assert.ok(a.checks.length >= 6 && a.checks.every((c) => c.ok), JSON.stringify(a.checks));
  assert.deepEqual(a.warnings, []);
});

test('the imported holding values to exactly what the broker screen shows', () => {
  const item = toStockHolding(analyzeHoldingScreenshot(real));
  assert.equal(item.name, 'Eternal (Zomato)');
  assert.equal(item.lots.length, 3);
  assert.equal(item.buyDate, '2025-12-15');
  const v = Calc.value('stocks', item, { today: '2026-12-01' });
  assert.equal(v.invested, 4809.47);
  assert.ok(Math.abs(v.current - 6351.2) < 1e-6);
  assert.ok(Math.abs(v.gain - 1541.73) < 1e-6);
  assert.equal(v.lotCount, 3);
  assert.equal(Math.round(v.xirr * 10000) / 100, 35.16); // the broker's own XIRR
});

test('ML Kit style frames (left/top/right/bottom) work the same as width/height', () => {
  const mlkit = real.map((l) => ({ text: l.text, frame: { left: l.frame.left, top: l.frame.top, right: l.frame.left + l.frame.width, bottom: l.frame.top + l.frame.height } }));
  const a = analyzeHoldingScreenshot(mlkit);
  assert.equal(a.confidence, 'verified');
  assert.equal(a.fields.qty, 17);
});

test('plain text without positions (labels and values on separate lines)', () => {
  const a = analyzeHoldingScreenshot(CLEAN.join('\n'));
  assert.equal(a.fields.name, 'Eternal (Zomato)');
  assert.equal(a.fields.qty, 17);
  assert.equal(a.fields.avgPrice, 282.91);
  assert.equal(a.fields.mktPrice, 373.6);
  assert.equal(a.lots.length, 3);
  assert.equal(a.lots[0].date, '2026-03-04');
});

test('laid-out rows on a clean screen verify', () => {
  const a = analyzeHoldingScreenshot(laidOut(SCREEN));
  assert.equal(a.confidence, 'verified');
  assert.equal(a.lots.length, 3);
});

test('a misread digit in current value is flagged, not trusted silently', () => {
  const rows = SCREEN.map((r) => (r[0] === '6,351.20' ? ['6,531.20', '4,809.47'] : r));
  const a = analyzeHoldingScreenshot(laidOut(rows));
  assert.equal(a.confidence, 'review');
  assert.ok(a.warnings.some((w) => /6,531\.20/.test(w)), a.warnings.join(' | '));
  assert.ok(a.checks.some((c) => c.id === 'current' && !c.ok));
});

test('a misread quantity breaks the quantity checks', () => {
  const a = analyzeHoldingScreenshot(laidOut(withValue(SCREEN, 'Total qty', '11')));
  assert.equal(a.confidence, 'review');
  assert.ok(a.checks.some((c) => c.id === 'lotQty' && !c.ok));
  // Purchases do not reconcile with the headline numbers, so they are not imported.
  assert.equal(a.lotsOk, false);
  assert.equal(toStockHolding(a).lots, undefined);
});

test('a misread purchase price is caught by the lot checks', () => {
  const rows = SCREEN.map((r) => (r[0] === '5 qty' ? ['5 qty', '227'] : r));
  const a = analyzeHoldingScreenshot(laidOut(rows));
  assert.equal(a.confidence, 'review');
  assert.ok(a.checks.some((c) => c.id === 'lotRows' && !c.ok));
});

test('a loss-making stock keeps its signs', () => {
  const rows = [
    ['Holding details'], ['Some Company'], ['90.00 -1.00 (-1.10%)'],
    ['Current', 'Invested'], ['900.00', '1,000.00'],
    ['Unrealised returns', '-₹100.00 (-10.00%)'], ['Mkt price', '90.00'], ['Avg price', '100.00'], ['Total qty', '10'],
  ];
  const a = analyzeHoldingScreenshot(laidOut(rows));
  assert.equal(a.fields.unrealised, -100);
  assert.equal(a.fields.unrealisedPct, -10);
  assert.equal(a.confidence, 'verified');
  assert.ok(a.checks.every((c) => c.ok), JSON.stringify(a.checks));
});

test('without a breakdown the headline values still import, with a hint', () => {
  const a = analyzeHoldingScreenshot(laidOut(SCREEN.slice(0, 10)));
  assert.equal(a.ok, true);
  assert.equal(a.lots.length, 0);
  assert.ok(a.warnings.some((w) => /breakdown/i.test(w)));
  const item = toStockHolding(a);
  assert.equal(item.qty, 17);
  assert.equal(item.avgPrice, 282.91);
  assert.equal(item.lots, undefined);
});

test('missing average price is derived from invested ÷ quantity', () => {
  const rows = SCREEN.filter((r) => r[0] !== 'Avg price');
  const a = analyzeHoldingScreenshot(laidOut(rows));
  assert.equal(a.fields.avgPrice, 282.91);
  assert.ok(a.warnings.some((w) => /average price/i.test(w)));
});

test('an unrelated screenshot is rejected', () => {
  const a = analyzeHoldingScreenshot(['Settings', 'Notifications', 'Dark mode', 'Language', 'About']);
  assert.equal(a.ok, false);
  assert.ok(a.missing.includes('quantity'));
});

test('empty and junk input never throws', () => {
  assert.equal(analyzeHoldingScreenshot([]).ok, false);
  assert.equal(analyzeHoldingScreenshot('').ok, false);
  assert.equal(analyzeHoldingScreenshot(null).ok, false);
  assert.equal(analyzeHoldingScreenshot([{ text: 'x', frame: { left: 'a' } }]).ok, false);
});

test('dates survive mangled apostrophes', () => {
  assert.equal(extractDate("04 Mar '26").iso, '2026-03-04');
  assert.equal(extractDate('04 Mar °26').iso, '2026-03-04');
  assert.equal(extractDate('15 Dec‘25').iso, '2025-12-15');
  assert.equal(extractDate('7 Jan 2026').iso, '2026-01-07');
  assert.equal(extractDate('07 Sept 26').iso, '2026-09-07');
  assert.equal(extractDate('31 Feb 26'), null);
  assert.equal(extractDate('10 qty 295'), null);
});

test('number parsing tolerates OCR punctuation', () => {
  assert.equal(parseNumber('1,385.00'), 1385);
  assert.equal(parseNumber('2.950.00'), 2950);
  assert.equal(parseNumber('237,25'), 237.25);
  assert.deepEqual(signedNumbers('+₹1,541.73 (32.06%)'), [1541.73, 32.06]);
  assert.deepEqual(signedNumbers('−₹5.50 (−2.10%)'), [-5.5, -2.1]);
});

// ---- the phone's OCR sometimes reads the ₹ sign as a digit glued to the amount

/** Prefix a misread currency digit onto selected money lines of the real OCR fixture. */
function withRupeeMisread(digit, only) {
  const money = /^\(?[+-]?\d[\d,]*\.\d{2}\)?$|^\d{3}$/;
  return real.map((l) => {
    const t = l.text;
    if (only && !only.test(t)) return l;
    if (money.test(t) && !/%/.test(t)) return { ...l, text: t.replace(/^(\(?[+-]?)(\d)/, `$1${digit}$2`) };
    if (/^373\.60 \+/.test(t)) return { ...l, text: digit + t };
    return l;
  });
}

function assertFullyRecovered(a) {
  assert.equal(a.fields.mktPrice, 373.6);
  assert.equal(a.fields.avgPrice, 282.91);
  assert.equal(a.fields.qty, 17);
  assert.equal(a.fields.current, 6351.2);
  assert.equal(a.fields.invested, 4809.47);
  assert.deepEqual(a.lots.map((l) => [l.qty, l.price, l.invested]), [[2, 237.25, 474.5], [5, 277, 1385], [10, 295, 2950]]);
  assert.equal(a.confidence, 'verified');
  assert.ok(a.checks.every((c) => c.ok));
  assert.equal(toStockHolding(a).lots.length, 3);
}

test('₹ read as "7" on every amount is repaired and reported', () => {
  const a = analyzeHoldingScreenshot(withRupeeMisread('7'));
  assertFullyRecovered(a);
  assert.ok(a.repairs.length >= 3);
  assert.ok(a.warnings.some((w) => /Corrected \d+ amounts? where the ₹ sign was read as a digit/.test(w)));
});

test('₹ read as other digits ("2", "3") is repaired too', () => {
  assertFullyRecovered(analyzeHoldingScreenshot(withRupeeMisread('2')));
  assertFullyRecovered(analyzeHoldingScreenshot(withRupeeMisread('3')));
});

test('only the market price misread (the case seen on a real phone: 7373.6)', () => {
  const a = analyzeHoldingScreenshot(real.map((l) => (l.text === '373.60' ? { ...l, text: '7373.60' } : l)));
  assert.equal(a.fields.mktPrice, 373.6);
  assert.equal(a.fields.current, 6351.2);
  assert.equal(a.confidence, 'verified');
});

test('only the purchase amounts misread: purchase history still imported', () => {
  const a = analyzeHoldingScreenshot(real.map((l) => (/^237\.25$|^\(474\.50\)$|^277$|^\(1,385\.00\)$/.test(l.text) ? { ...l, text: l.text.replace(/(\d)/, '7$1') } : l)));
  assert.equal(a.lots.length, 3);
  assert.equal(a.confidence, 'verified');
  assert.deepEqual(a.lots.map((l) => l.price), [237.25, 277, 295]);
});

test('clean OCR is never "repaired"', () => {
  const a = analyzeHoldingScreenshot(real);
  assert.equal(a.repairs, undefined);
  assert.deepEqual(a.warnings, []);
});

test('hopeless corruption is not turned into confident nonsense', () => {
  // current value and market price both unreadable in unrelated ways
  const a = analyzeHoldingScreenshot(real.map((l) => (l.text === '6,351.20' ? { ...l, text: '9,999.99' } : l.text === '373.60' ? { ...l, text: '412.50' } : l)));
  assert.equal(a.confidence, 'review');
  assert.ok(a.warnings.length > 0);
});

test('the analysis exposes the rows the phone read, for troubleshooting', () => {
  const a = analyzeHoldingScreenshot(real);
  assert.ok(a.rows.includes('Mkt price 373.60'));
});
