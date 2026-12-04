'use strict';
// Measures the stock reader on synthetic pages: node scripts/fuzz-stock.js [trials] [firstSeed]
const { generateStock } = require('../tests/investments/fund-fuzz');
const { analyzeHoldingScreenshot } = require('../src/investments/importer/holdingScreenshot');
const trials = parseInt(process.argv[2] || '2000', 10);
const start = parseInt(process.argv[3] || '1', 10);
const s = { total: 0, exact: 0, verifiedWrong: 0, flaggedWrong: 0, notVerified: 0, lotsOk: 0, lotsMissing: 0, lotsWrong: 0, slowest: 0 };
const ex = {};
for (let seed = start; seed < start + trials; seed++) {
  const g = generateStock(seed); const T = g.truth;
  const t0 = Date.now(); const a = analyzeHoldingScreenshot(g.lines); s.slowest = Math.max(s.slowest, Date.now() - t0);
  const f = a.fields; s.total++;
  const ok = f.qty === T.qty && Math.abs(f.avgPrice - T.avgPrice) < 1e-9 && Math.abs(f.mktPrice - T.mktPrice) < 1e-9 && Math.abs(f.invested - T.invested) < 1e-6 && Math.abs(f.current - T.current) < 1e-6;
  if (ok) s.exact++; else if (a.confidence === 'verified') { s.verifiedWrong++; ex.vw = ex.vw || seed; } else { s.flaggedWrong++; ex.fw = ex.fw || seed; }
  if (a.confidence !== 'verified') { s.notVerified++; ex.nv = ex.nv || seed; }
  if (!a.lots.length || !a.lotsOk) s.lotsMissing++;
  else if (a.lots.length === T.lots.length && a.lots.every((l, i) => l.qty === T.lots[i].qty && Math.abs(l.price - T.lots[i].price) < 1e-9)) s.lotsOk++; else s.lotsWrong++;
}
console.log(JSON.stringify(s), JSON.stringify(ex));
