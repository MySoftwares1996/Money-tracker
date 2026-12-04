const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeFundScreenshot, toFundHolding } = require('../../src/investments/importer/fundScreenshot.js');
const { analyzeHoldingScreenshot } = require('../../src/investments/importer/holdingScreenshot.js');
const Calc = require('../../src/investments/calc.js');

/** Lay out text rows on a fake screen: [[left, right], ...]. */
function laidOut(rows) {
  const out = [];
  rows.forEach((cols, r) => cols.forEach((text, c) => {
    if (text) out.push({ text, frame: { left: c === 0 ? 50 : 800, top: 100 + r * 60, right: c === 0 ? 300 : 1000, bottom: 140 + r * 60 } });
  }));
  return out;
}

// units 134.812 × NAV 92.35 = 12,449.89; invested 10,000.00; returns 2,449.89 (24.50%)
const SCREEN = [
  ['Holding details'], ['Parag Parikh Flexi Cap Fund - Direct Growth'],
  ['Current', 'Invested'], ['12,449.89', '10,000.00'],
  ['Total returns', '+2,449.89 (24.50%)'], ['XIRR', '21.35%'],
  ['NAV', '92.35'], ['Units', '134.812'], ['Avg NAV', '74.18'], ['Folio no.', '1234567/89'],
  ['Order history'], ['Redeem'],
];
const edit = (rows, label, value) => rows.map((r) => (r[0] === label ? [r[0], value] : r));

test('a fund holding page is read exactly and fully verified', () => {
  const a = analyzeFundScreenshot(laidOut(SCREEN));
  assert.equal(a.ok, true);
  const f = a.fields;
  assert.equal(f.name, 'Parag Parikh Flexi Cap Fund - Direct Growth');
  assert.equal(f.current, 12449.89);
  assert.equal(f.invested, 10000);
  assert.equal(f.returns, 2449.89);
  assert.equal(f.returnsPct, 24.5);
  assert.equal(f.xirr, 21.35);
  assert.equal(f.nav, 92.35);
  assert.equal(f.units, 134.812);
  assert.equal(f.avgNav, 74.18);
  assert.equal(f.folio, '1234567/89');
  assert.equal(a.confidence, 'verified');
  assert.ok(a.checks.length >= 4 && a.checks.every((c) => c.ok), JSON.stringify(a.checks));
  assert.deepEqual(a.warnings, []);
});

test('the imported fund values to what the screen shows', () => {
  const item = toFundHolding(analyzeFundScreenshot(laidOut(SCREEN)));
  assert.deepEqual(item, { scheme: 'Parag Parikh Flexi Cap Fund - Direct Growth', invested: 10000, units: 134.812, nav: 92.35, folio: '1234567/89' });
  const v = Calc.value('mf', item);
  assert.equal(v.invested, 10000);
  assert.ok(Math.abs(v.current - 12449.89) < 0.01);
});

test('labels and values on separate lines (plain text) still work', () => {
  const text = ['Holding details', 'Axis Bluechip Fund - Direct Growth', 'Current value', '₹12,449.89', 'Invested amount', '₹10,000.00',
    'Total returns', '+₹2,449.89 (24.50%)', 'Current NAV', '₹92.35', 'Units', '134.812'].join('\n');
  const a = analyzeFundScreenshot(text);
  assert.equal(a.fields.name, 'Axis Bluechip Fund - Direct Growth');
  assert.equal(a.fields.current, 12449.89);
  assert.equal(a.fields.invested, 10000);
  assert.equal(a.fields.nav, 92.35);
  assert.equal(a.fields.units, 134.812);
  assert.equal(a.confidence, 'verified');
});

test('₹ read as a digit is repaired and reported', () => {
  const bad = laidOut(SCREEN).map((l) => (['12,449.89', '10,000.00', '92.35', '74.18'].includes(l.text) ? { ...l, text: '7' + l.text } : l));
  const a = analyzeFundScreenshot(bad);
  assert.equal(a.fields.current, 12449.89);
  assert.equal(a.fields.invested, 10000);
  assert.equal(a.fields.nav, 92.35);
  assert.equal(a.confidence, 'verified');
  assert.ok(a.warnings.some((w) => /Corrected \d+ numbers?/.test(w)));
});

test('a misread digit is flagged, not trusted', () => {
  const a = analyzeFundScreenshot(laidOut(edit(SCREEN, 'Units', '134.912')));
  assert.equal(a.confidence, 'review');
  assert.ok(a.checks.some((c) => !c.ok));
  assert.ok(a.warnings.length > 0);
});

test('a missing NAV or units is worked out from the others', () => {
  const noNav = analyzeFundScreenshot(laidOut(SCREEN.filter((r) => r[0] !== 'NAV')));
  assert.ok(Math.abs(noNav.fields.nav - 92.35) < 0.01);
  const noUnits = analyzeFundScreenshot(laidOut(SCREEN.filter((r) => r[0] !== 'Units')));
  assert.ok(Math.abs(noUnits.fields.units - 134.812) < 0.05);
});

test('a loss keeps its sign', () => {
  const rows = [['Holding details'], ['Some Index Fund - Direct Growth'], ['Current', 'Invested'], ['9,000.00', '10,000.00'],
    ['Total returns', '-1,000.00 (-10.00%)'], ['NAV', '90.00'], ['Units', '100.000']];
  const a = analyzeFundScreenshot(laidOut(rows));
  assert.equal(a.fields.returns, -1000);
  assert.equal(a.fields.returnsPct, -10);
  assert.equal(a.confidence, 'verified');
});

test('an unrelated screen, or a stock screen, is rejected', () => {
  assert.equal(analyzeFundScreenshot(['Settings', 'Notifications', 'Dark mode']).ok, false);
  const stock = require('./fixtures/holding-details.ocr.json');
  const a = analyzeFundScreenshot(stock);
  // The stock page has no fund name, so a fund reader must not claim it with confidence.
  assert.ok(!(a.ok && a.confidence === 'verified' && a.fields.units));
});

test('the stock reader does not claim a fund page either', () => {
  const a = analyzeHoldingScreenshot(laidOut(SCREEN));
  assert.ok(!a.ok || a.confidence !== 'verified');
});

test('empty and junk input never throws', () => {
  assert.equal(analyzeFundScreenshot([]).ok, false);
  assert.equal(analyzeFundScreenshot('').ok, false);
  assert.equal(analyzeFundScreenshot(null).ok, false);
});

// ---- a real fund page ("Investment details"): two-line name beside a logo, ₹ read as R / #,
// "Invested for 10 months" above the figures, "Redeemable units", figures rounded to whole rupees,
// and a transaction history.
const real = require('./fixtures/fund-details.ocr.json');
const { analyzeScreenshot } = require('../../src/investments/importer/index.js');

test('real fund page: every field is read and all checks pass', () => {
  const a = analyzeFundScreenshot(real);
  assert.equal(a.ok, true);
  const f = a.fields;
  assert.equal(f.name, 'Motilal Oswal Diversified Equity Flexicap Passive FoF Direct Growth');
  assert.equal(f.current, 10746);
  assert.equal(f.invested, 9881); // not 10, from "Invested for 10 months"
  assert.equal(f.returns, 865);
  assert.equal(f.returnsPct, 8.75);
  assert.equal(f.xirr, 10.88);
  assert.equal(f.nav, 10.9346);
  assert.equal(f.avgNav, 10.05);
  assert.equal(f.units, 982.734);
  assert.equal(f.folio, '910154164106');
  assert.equal(a.confidence, 'verified');
  assert.ok(a.checks.length >= 6 && a.checks.every((c) => c.ok), JSON.stringify(a.checks));
  assert.deepEqual(a.warnings.filter((w) => !/^Corrected/.test(w)), []); // nothing to doubt; only repairs, which are reported
});

test('real fund page: the purchase list reconciles to the units and invested amount', () => {
  const a = analyzeFundScreenshot(real);
  assert.equal(a.history.length, 5);
  assert.ok(a.checks.some((c) => c.id === 'historyUnits' && c.ok));
  assert.ok(a.checks.some((c) => c.id === 'historyCost' && c.ok));
  assert.equal(a.fields.startDate, '2026-01-22'); // earliest purchase
  const item = toFundHolding(a);
  assert.equal(item.units, 982.734);
  assert.equal(item.nav, 10.9346);
  assert.equal(item.startDate, '2026-01-22');
  assert.equal(item.folio, '910154164106');
});

test('real fund page: the misreads seen on a real phone (₹ as 7) are repaired and reported', () => {
  const bad = real.map((l) => ({ ...l, text: l.text.replace(/^\+865\.00\(/, '+7865.00(').replace(/^#10\.9346$/, '710.9346').replace(/^R9,881$/, '79,881') }));
  const a = analyzeFundScreenshot(bad);
  assert.equal(a.fields.returns, 865);
  assert.equal(a.fields.nav, 10.9346);
  assert.equal(a.fields.invested, 9881);
  assert.equal(a.confidence, 'verified');
  assert.ok(a.warnings.some((w) => /Corrected \d+ numbers/.test(w)), a.warnings.join(' | '));
});

test('real fund page: a wrong unit count is caught by the purchase history and the NAV check', () => {
  const bad = real.map((l) => (l.text === '982.734' ? { ...l, text: '952.734' } : l));
  const a = analyzeFundScreenshot(bad);
  assert.equal(a.confidence, 'review');
  assert.ok(a.checks.some((c) => c.id === 'historyUnits' && !c.ok));
});

test('auto-detect: the real fund page is a fund, the real stock page is a stock', () => {
  assert.equal(analyzeScreenshot(real).kind, 'mf');
  assert.equal(analyzeScreenshot(require('./fixtures/holding-details.ocr.json')).kind, 'stocks');
});

// ---- the exact text a phone's ML Kit read from that page (saved from the review panel):
// ₹ came out as 7, T, F or O, even on every purchase in the transaction history.
const fs = require('node:fs');
const path = require('node:path');
const phoneText = fs.readFileSync(path.join(__dirname, 'fixtures/fund-details.mlkit.txt'), 'utf8');

test('phone text: repaired to the right figures, name and start date, and every fix is reported', () => {
  const a = analyzeFundScreenshot(phoneText);
  const f = a.fields;
  assert.equal(f.name, 'Motilal Oswal Diversified Equity Flexicap Passive FoF Direct Growth');
  assert.equal(f.current, 10746);
  assert.equal(f.invested, 9881);
  assert.equal(f.returns, 865);
  assert.equal(f.nav, 10.9346);
  assert.equal(f.units, 982.734);
  assert.equal(f.folio, '910154164106');
  assert.equal(f.startDate, '2026-01-22');
  assert.equal(a.confidence, 'verified');
  assert.ok(a.checks.every((c) => c.ok), JSON.stringify(a.checks.filter((c) => !c.ok)));
  assert.ok(a.warnings.some((w) => /Corrected \d+ numbers/.test(w)));
});

test('line order does not matter when positions are known (OCR may list lines in any order)', () => {
  const shuffled = real.slice().sort((x, y) => ((x.text.length * 7919) % 13) - ((y.text.length * 7919) % 13));
  const bad = shuffled.map((l) => ({ ...l, text: l.text.replace(/^#10\.9346$/, '710.9346').replace(/^R9,881$/, '79,881') }));
  const a = analyzeFundScreenshot(bad);
  assert.equal(a.fields.invested, 9881);
  assert.equal(a.fields.nav, 10.9346);
  assert.equal(a.confidence, 'verified');
});

test('logo text beside the name does not end up in it', () => {
  assert.equal(analyzeFundScreenshot(real).fields.name, 'Motilal Oswal Diversified Equity Flexicap Passive FoF Direct Growth');
  assert.equal(analyzeFundScreenshot(phoneText).fields.name, 'Motilal Oswal Diversified Equity Flexicap Passive FoF Direct Growth');
});

// ---- a second real phone reading (another fund): ₹ read as R / 7 / F, and a decimal point read
// as a comma in a NAV ("R89,933" for 89.933).
const phoneText2 = fs.readFileSync(path.join(__dirname, 'fixtures/fund-details2.mlkit.txt'), 'utf8');
const { parseNumber } = require('../../src/investments/importer/holdingScreenshot.js');

test('second phone reading: fully verified, including the purchase whose NAV used a comma', () => {
  const a = analyzeFundScreenshot(phoneText2);
  const f = a.fields;
  assert.equal(f.name, 'Parag Parikh Flexi Cap Fund Direct Growth');
  assert.equal(f.current, 7475);
  assert.equal(f.invested, 7000);
  assert.equal(f.returns, 475);
  assert.equal(f.units, 76.714);
  assert.equal(f.nav, 97.4443);
  assert.equal(f.avgNav, 91.24);
  assert.equal(f.folio, '19036807');
  assert.equal(f.startDate, '2026-01-16');
  assert.equal(a.confidence, 'verified');
  assert.ok(a.checks.every((c) => c.ok), JSON.stringify(a.checks.filter((c) => !c.ok)));
  assert.deepEqual(a.history.map((h) => h.amount), [999.95, 999.95, 999.95, 999.95, 2999.85]);
  assert.equal(a.history[0].price, 89.933);
});

test('a decimal comma is only trusted where a thousands comma is impossible', () => {
  assert.equal(parseNumber('97,4443'), 97.4443); // 4 digits after the comma: not thousands
  assert.equal(parseNumber('1,385'), 1385); // 3 digits could be thousands: stays thousands
  assert.equal(parseNumber('1,385.00'), 1385);
  assert.equal(parseNumber('237,25'), 237.25);
});


// ---- a third real phone reading: "All folios", units printed as "19.979 / 55.048", seven
// purchases going back to 2024, ₹ read as F / R / T / 7, a NAV with a decimal comma ("F127,030"),
// and "(<1Y)" next to the short-term figure.
const phoneText3 = fs.readFileSync(path.join(__dirname, 'fixtures/fund-details3.mlkit.txt'), 'utf8');

test('third phone reading: the unit count that matches the page is chosen, not just the first number', () => {
  const a = analyzeFundScreenshot(phoneText3);
  const f = a.fields;
  assert.equal(f.name, 'ICICI Prudential Large Cap Fund Direct Growth');
  assert.equal(f.current, 6993);
  assert.equal(f.invested, 6656);
  assert.equal(f.returns, 337);
  assert.equal(f.units, 55.048); // not 19.979, the first of "19.979 / 55.048"
  assert.equal(f.nav, 127.03);
  assert.equal(f.avgNav, 120.91);
  assert.equal(f.startDate, '2024-08-02');
  assert.equal(a.history.length, 7);
  assert.equal(a.confidence, 'verified');
  assert.ok(a.checks.every((c) => c.ok), JSON.stringify(a.checks.filter((c) => !c.ok)));
});

test('a fund page whose figures are all consistent is verified however the ₹ signs were read', () => {
  ['7', 'F', 'T', 'R', '#', '', '2'].forEach((glyph) => {
    const text = phoneText3.replace(/[FRT7](?=[\d])/g, glyph);
    const a = analyzeFundScreenshot(text);
    assert.equal(a.fields.units, 55.048, `glyph "${glyph}"`);
    assert.equal(a.fields.invested, 6656, `glyph "${glyph}"`);
    assert.equal(a.confidence, 'verified', `glyph "${glyph}"`);
  });
});

test('a figure the OCR skipped is worked out but never shown as verified', () => {
  const noNav = phoneText3.split('\n').filter((l) => !/^Current NAV/.test(l)).join('\n');
  const a = analyzeFundScreenshot(noNav);
  assert.ok(Math.abs(a.fields.nav - 127.03) < 0.01);
  assert.equal(a.confidence, 'review');
  assert.ok(a.warnings.some((w) => /NAV could not be read/.test(w)));
  const noUnits = phoneText3.split('\n').filter((l) => !/^Redeemable units/.test(l)).join('\n');
  const b = analyzeFundScreenshot(noUnits);
  assert.equal(b.fields.units, 55.048); // exact, from the sum of the purchases
});

test('a screenshot cut off in the middle of the purchase list keeps the figures and skips the list', () => {
  const lines = phoneText3.split('\n');
  const cut = lines.slice(0, lines.indexOf('Transaction history') + 7).join('\n'); // only 3 of 7 purchases
  const a = analyzeFundScreenshot(cut);
  assert.equal(a.fields.units, 55.048);
  assert.equal(a.fields.invested, 6656);
  assert.equal(a.history.length, 0);
  assert.ok(a.warnings.some((w) => /cut off|could not be read|do not add up|does not add up/.test(w)));
});

test('a screen title glued to the name by OCR ("f Investment details") is not part of the name', () => {
  const garbled = phoneText3.replace('( Investment details', 'f Investment details');
  assert.equal(analyzeFundScreenshot(garbled).fields.name, 'ICICI Prudential Large Cap Fund Direct Growth');
  const glued = phoneText3.replace('( Investment details\nICICI Prudential Large Cap Fund Direct', 'f Investment details ICICI Prudential Large Cap Fund Direct');
  assert.equal(analyzeFundScreenshot(glued).fields.name, 'ICICI Prudential Large Cap Fund Direct Growth');
});
