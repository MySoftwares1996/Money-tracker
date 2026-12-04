'use strict';
// Measures the fund reader on synthetic pages: node scripts/fuzz-fund.js [trials] [firstSeed]
const { generate } = require('../tests/investments/fund-fuzz');
const { analyzeFundScreenshot } = require('../src/investments/importer/fundScreenshot');

const trials = parseInt(process.argv[2] || '2000', 10);
const start = parseInt(process.argv[3] || '1', 10);
const stats = { total: 0, exact: 0, verifiedWrong: 0, notVerified: 0, lotsWrong: 0, lotsMissing: 0, slowest: 0 };
const bad = [];
for (let seed = start; seed < start + trials; seed++) {
  const g = generate(seed, { truncate: process.env.TRUNCATE === '1', dropFigures: Number(process.env.DROP || 0), digitErrors: Number(process.env.DIGIT || 0) });
  const t0 = Date.now();
  const a = analyzeFundScreenshot(g.lines);
  stats.slowest = Math.max(stats.slowest, Date.now() - t0);
  const f = a.fields;
  const T = g.truth;
  const figuresOk = ['current', 'invested', 'returns', 'units', 'nav', 'avgNav'].every((k) => Math.abs(f[k] - T[k]) < 1e-9);
  const lotsOk = a.history.length === T.lots.length && a.history.every((h, i) => Math.abs(h.amount - T.lots[i].amount) < 1e-9 && Math.abs(h.units - T.lots[i].units) < 1e-9 && Math.abs(h.price - T.lots[i].price) < 1e-9);
  stats.total++;
  if (figuresOk) stats.exact++;
  if (!figuresOk && a.confidence === 'verified') { stats.verifiedWrong++; bad.push({ seed, why: 'VERIFIED BUT WRONG', f, T }); }
  else if (!figuresOk) bad.push({ seed, why: 'figures wrong (flagged ' + a.confidence + ')', f, T });
  if (a.confidence !== 'verified') stats.notVerified++;
  if (a.history.length === 0) stats.lotsMissing++;
  else if (!lotsOk) stats.lotsWrong++;
}
console.log(JSON.stringify(stats));
bad.slice(0, 5).forEach((b) => console.log(b.seed, b.why));
if (process.env.SHOW && bad[0]) { console.log(generate(bad[0].seed, { truncate: process.env.TRUNCATE === '1', dropFigures: Number(process.env.DROP || 0), digitErrors: Number(process.env.DIGIT || 0) }).lines); console.log(JSON.stringify(bad[0].f), '\n', JSON.stringify(bad[0].T)); }
process.exit(stats.verifiedWrong ? 1 : 0);
