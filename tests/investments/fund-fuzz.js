'use strict';
/*
 * Generates synthetic mutual fund holding pages (text as a phone's OCR would read them) with a
 * known truth, so the reader can be measured on thousands of pages instead of a handful.
 * Deterministic: the same seed gives the same pages.
 */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const round = (v, d) => { const f = 10 ** d; return Math.round(v * f + 1e-9) / f; };

function indian(n, dec) {
  const [i, f] = Math.abs(n).toFixed(dec).split('.');
  const head = i.length > 3 ? i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + i.slice(-3) : i;
  return (n < 0 ? '-' : '') + head + (f ? '.' + f : '');
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// How a phone's OCR actually reads the ₹ sign (weights from the real readings seen so far).
const GLYPHS = [['7', 35], ['F', 15], ['', 15], ['T', 10], ['R', 10], ['₹', 8], ['#', 4], ['2', 3], ['E', 2], ['3', 1], ['1', 1], ['Z', 1], ['%', 1]];
function pickGlyph(r) {
  const total = GLYPHS.reduce((a, g) => a + g[1], 0);
  let x = r() * total;
  for (const [g, w] of GLYPHS) { x -= w; if (x <= 0) return g; }
  return '₹';
}

function generate(seed, opts = {}) {
  const r = rng(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const noise = opts.noise !== false;
  const sym = () => (noise ? pickGlyph(r) : '₹');

  // ----- truth
  const n = int(1, 12);
  const purchases = [];
  let d = new Date(Date.UTC(2026, int(3, 11), int(1, 28)));
  for (let i = 0; i < n; i++) {
    const nav = round(5 + r() * 600, 4);
    const amount = round(int(200, 50000) + (r() < 0.6 ? 0.95 : r() < 0.5 ? 0.85 : 0), 2);
    purchases.push({ date: new Date(d), amount, units: round(amount / nav, 3), price: nav, navDp: r() < 0.5 ? 3 : 4 });
    d = new Date(d.getTime() - int(20, 70) * 864e5);
  }
  const invRaw = purchases.reduce((a, p) => a + p.amount, 0);
  const unitsTotal = round(purchases.reduce((a, p) => a + p.units, 0), 3);
  const wholeFigures = r() < 0.7;
  const dp = wholeFigures ? 0 : 2;
  const inv = round(invRaw, dp);
  const navNow = round(5 + r() * 600, 4);
  const cur = round(unitsTotal * navNow, dp);
  const ret = round(cur - inv, 2);
  const pct = round((ret / inv) * 100, 2);
  const avg = round(inv / unitsTotal, 2);
  const longPart = r() < 0.4 ? 0 : round(cur * r() * 0.8, 2);
  const shortPart = round(cur - longPart, 2);
  const twoFolios = r() < 0.2;
  const redeemable = twoFolios ? round(unitsTotal * (0.2 + r() * 0.6), 3) : null;

  const truth = {
    current: cur, invested: inv, returns: ret, returnsPct: pct, units: unitsTotal, nav: navNow, avgNav: avg,
    lots: purchases.map((p) => ({ amount: p.amount, units: p.units, price: Number(p.price.toFixed(p.navDp)) })), // NAV as printed
  };

  // ----- text
  const money = (v, signed) => {
    const sgn = v < 0 ? '-' : signed ? '+' : '';
    return `${sgn}${sym()}${indian(Math.abs(v), dp === 0 && !signed ? 0 : 2)}`;
  };
  const exact = (v, decimals) => {
    // NAV / units: a decimal point may be read as a comma
    const s = v.toFixed(decimals);
    return noise && r() < 0.06 ? s.replace('.', ',') : s;
  };
  const lines = [`${int(1, 12)}:${int(10, 59)}`, 'Investment details'];
  const nameLines = r() < 0.5 ? ['Parag Parikh Flexi Cap Fund Direct', 'Growth'] : ['Motilal Oswal Diversified Equity', 'Flexicap Passive FoF Direct Growth'];
  lines.push(...nameLines);
  if (r() < 0.4) lines.push('mòtilal.');
  lines.push(`Invested for ${int(2, 40)} months`);
  lines.push(twoFolios ? 'All folios' : `Folio no. ${int(10000000, 999999999)} Demat`);
  lines.push('Prime Verdict Average', 'Recent returns are among the strongest in its category,', 'CURRENT', `${sym()}${indian(cur, dp)}`);
  const d1 = round((r() - 0.4) * 60, 2);
  lines.push(`1D returns ${d1 < 0 ? '-' : '+'}${sym()}${Math.abs(d1).toFixed(2)} (${Math.abs(round(d1 / cur * 100, 2)).toFixed(2)}%)`);
  lines.push(`Total returns ${ret < 0 ? '-' : '+'}${sym()}${indian(Math.abs(ret), 2)} (${pct.toFixed(2)}%)`);
  lines.push(`Invested ${sym()}${indian(inv, dp)}`);
  lines.push(`XIRR O ${round(r() * 25, 2).toFixed(2)}%`);
  lines.push(`Long term (>1Y) ${sym()}${indian(longPart, 2)}`);
  lines.push(`Short term (<1Y) ${sym()}${indian(shortPart, 2)}`);
  lines.push(`Current NAV ${sym()}${exact(navNow, 4)}`);
  lines.push(`Avg NAV ${sym()}${avg.toFixed(2)}`);
  lines.push(twoFolios ? `Redeemable units ${exact(redeemable, 3)} / ${exact(unitsTotal, 3)}` : `Redeemable units ${exact(unitsTotal, 3)}`);
  lines.push('Redeem to HDFC Bank 0985', 'Nominee Yarram Deepika', 'Switch STP Redeem', 'Transaction history');
  purchases.forEach((p) => {
    lines.push(`Invested +${sym()}${indian(p.amount, 2)}`);
    lines.push(`${String(p.date.getUTCDate()).padStart(2, '0')} ${MONTHS[p.date.getUTCMonth()]} '${String(p.date.getUTCFullYear()).slice(2)} ${exact(p.units, 3)} units/${sym()}${exact(p.price, p.navDp)} NAV`);
  });
  lines.push('Invest more in Regular Fund');
  let out = lines;
  if (opts.truncate && purchases.length > 1) {
    // a screenshot cut off partway down the transaction history
    const keep = int(1, purchases.length - 1);
    const at = out.indexOf('Transaction history') + 1;
    out = out.slice(0, at + keep * 2);
  }
  if (opts.dropFigures) {
    const droppable = [/^Current NAV/, /^Avg NAV/, /^Redeemable units/, /^Long term/, /^Short term/, /^Total returns/, /^Invested [^f+]/];
    out = out.filter((l) => !(droppable.some((re) => re.test(l)) && r() < opts.dropFigures));
  }
  if (opts.digitErrors) {
    // the OCR reads a wrong digit inside a number, or loses one
    out = out.map((l) => (/^(Current NAV|Avg NAV|Redeemable|Total returns|Invested|Long|Short)|units\//.test(l)
      ? l.replace(/\d/g, (c) => (r() < opts.digitErrors ? (r() < 0.5 ? String(int(0, 9)) : '') : c)) : l));
  }
  return { lines: out.join('\n'), truth, purchases, twoFolios, whole: wholeFigures };
}

module.exports = { generate, rng };

/** Synthetic stock holding-details pages (qty, prices, invested/current, returns, breakdown of buys). */
function generateStock(seed, opts = {}) {
  const r = rng(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const noise = opts.noise !== false;
  const sym = () => (noise ? pickGlyph(r) : '₹');
  const n = int(1, 10);
  const lots = [];
  let d = new Date(Date.UTC(2026, int(3, 11), int(1, 28)));
  for (let i = 0; i < n; i++) {
    const qty = int(1, 400);
    const price = round(20 + r() * 3000, r() < 0.3 ? 0 : 2);
    lots.push({ qty, price, date: new Date(d) });
    d = new Date(d.getTime() - int(20, 90) * 864e5);
  }
  const qty = lots.reduce((a, l) => a + l.qty, 0);
  const cost = lots.reduce((a, l) => a + l.qty * l.price, 0);
  const avg = round(cost / qty, 2);
  const inv = round(qty * avg, 2); // brokers show invested = qty × the rounded average
  const mkt = round(20 + r() * 3200, 2);
  const cur = round(qty * mkt, 2);
  const ret = round(cur - inv, 2);
  const pct = round((ret / inv) * 100, 2);
  const truth = { qty, avgPrice: avg, mktPrice: mkt, invested: inv, current: cur, lots: lots.map((l) => ({ qty: l.qty, price: l.price })) };
  const f2 = (v) => indian(v, 2);
  const L = ['Holding details', 'Eternal (Zomato)', `${sym()}${mkt.toFixed(2)} +0.00 (0.00%)`];
  if (r() < 0.5) { L.push('Current Invested', `${sym()}${f2(cur)} ${sym()}${f2(inv)}`); }
  else { L.push('Current', `Invested`, `${sym()}${f2(cur)}`, `${sym()}${f2(inv)}`); }
  L.push(`Unrealised returns ${ret < 0 ? '-' : '+'}${sym()}${f2(Math.abs(ret))} (${pct.toFixed(2)}%)`, `1D returns +${sym()}0.00 (0.00%)`);
  L.push(`Mkt price ${sym()}${mkt.toFixed(2)}`, `Avg price ${sym()}${avg.toFixed(2)}`, `Total qty ${qty}`, `XIRR O ${round(r() * 40, 2).toFixed(2)}%`, 'Order history', 'Breakdown <> Avg price (Invested)');
  lots.forEach((l) => {
    L.push(`${l.qty} qty ${sym()}${Number.isInteger(l.price) ? l.price : l.price.toFixed(2)}`);
    L.push(`${String(l.date.getUTCDate()).padStart(2, '0')} ${MONTHS[l.date.getUTCMonth()]} '${String(l.date.getUTCFullYear()).slice(2)} (${sym()}${f2(l.qty * l.price)})`);
  });
  L.push('Need help?', 'SIP Sell Buy');
  let out = L;
  if (opts.truncate && lots.length > 1) {          // cut off partway down the breakdown
    const at = out.indexOf('Breakdown <> Avg price (Invested)') + 1;
    out = out.slice(0, at + int(1, lots.length - 1) * 2);
  }
  if (opts.dropFigures) out = out.filter((l) => !(/^(Mkt price|Avg price|Total qty|Unrealised)/.test(l) && r() < opts.dropFigures));
  if (opts.digitErrors) out = out.map((l) => (/^(Mkt|Avg|Total qty|Unrealised)|qty|\(/.test(l) ? l.replace(/\d/g, (c) => (r() < opts.digitErrors ? (r() < 0.5 ? String(int(0, 9)) : '') : c)) : l));
  return { lines: out.join('\n'), truth };
}
module.exports.generateStock = generateStock;
