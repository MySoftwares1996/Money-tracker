'use strict';
/*
 * Reads a stock "Holding details" screenshot with the SAME method as the mutual fund reader:
 *
 *   1. list every plausible reading of every printed number (as printed, ₹ read as a leading
 *      digit, decimal comma);
 *   2. check them against the page's own arithmetic, which is heavily redundant:
 *        quantity × market price   = current value
 *        quantity × average price  = invested
 *        current − invested        = returns, and returns ÷ invested = the shown percentage
 *        top price                 = market price
 *        each purchase: quantity × price = its amount
 *        all purchases             add up to the quantity and to the invested amount
 *   3. choose the combination of readings that satisfies the most relations, preferring the
 *      numbers exactly as printed whenever they already agree.
 *
 * A figure the OCR skipped is worked out from the others and is never counted as confirmation.
 * Purchases are imported only when they reconcile with the totals.
 */
const Calc = require('./../calc');
const { money } = require('./../format');
const H = require('./holdingScreenshot');
const F = require('./fundScreenshot');

const { toRows, extractDate, cleanName } = H;
const { tokensIn, readings, asMoney, bothSigns, printedDecimals } = F;

const LABELS = [
  ['mkt', /^(?:mkt|market)\.?\s*price\b/i],
  ['avg', /^avg\.?\s*(?:buy\s*)?price\b/i],
  ['qty', /^(?:total\s*)?qty\b/i],
  ['xirr', /^x\s*irr\b/i],
  ['returns', /^(?:unrealis?ed|total)\s*returns?\b/i],
  ['day', /^1\s*d\s*returns?\b/i],
];
const labelOf = (text) => { for (const [k, re] of LABELS) if (re.test(text)) return k; return null; };
const STOP = /^(?:order\s*history|breakdown\b|need\s*help)/i;
const isValueRow = (t) => !/[A-Za-z]{2,}/.test(t);
const PRICE_ROW = /^\D{0,2}\d[\d,]*\.\d{2}\s+[+\-−]?\s*\S{0,2}\s*\d[\d,]*\.?\d*\s*\(\s*[+\-−]?\s*\d+\.?\d*\s*%/;

const first = (tokens, kind) => (tokens && tokens.length ? readings(tokens[0].raw, kind, tokens[0].neg) : []);
const signed = (t) => (t.neg ? -asMoney(t.raw) : asMoney(t.raw));

/** Tokens after a label on its row, or on the row below when OCR split them. */
function tokensFor(rows, i, re) {
  let t = tokensIn(rows[i].text.replace(re, ' '));
  for (let k = i + 1; !t.length && k <= i + 2 && k < rows.length; k++) {
    if (labelOf(rows[k].text) || STOP.test(rows[k].text) || !isValueRow(rows[k].text)) break;
    t = tokensIn(rows[k].text);
  }
  return t;
}

/** "Current  Invested" (side by side or stacked) followed by two figures. */
function currentInvested(rows) {
  const ci = rows.findIndex((r) => /^cu?rr?ent\b/i.test(r.text));
  if (ci < 0) return null;
  let ii = /\binvested\b/i.test(rows[ci].text) ? ci : -1;
  if (ii < 0) for (let k = ci + 1; k <= ci + 2 && k < rows.length; k++) if (/^invested\b/i.test(rows[k].text)) { ii = k; break; }
  if (ii < 0) return null;
  const last = Math.max(ci, ii);
  const vals = [];
  for (let k = last + 1; k <= last + 3 && k < rows.length && vals.length < 2; k++) {
    if (labelOf(rows[k].text)) break;
    vals.push(...tokensIn(rows[k].text));
  }
  if (vals.length < 2) return null;
  return ci <= ii ? { cur: vals[0], inv: vals[1] } : { cur: vals[1], inv: vals[0] };
}

/** Purchases under "Breakdown": quantity, price and (amount) as raw tokens, plus the date. */
function findLots(rows) {
  const bi = rows.findIndex((r) => /^breakdown\b/i.test(r.text));
  if (bi < 0) return null;
  const entries = [];
  let cur = null;
  for (let i = bi + 1; i < rows.length; i++) {
    const text = rows[i].text;
    if (/^need\s*help|^(?:sip|sell|buy)\b/i.test(text)) break;
    const m = text.match(/^([0-9OolI]{1,7})\s*q\s*t\s*y\b(.*)$/i);
    if (m) { cur = { qty: parseInt(m[1].replace(/[Oo]/g, '0').replace(/[lI]/g, '1'), 10), rest: m[2] }; entries.push(cur); } else if (cur) cur.rest += ' ' + text;
  }
  const header = rows.slice(bi, bi + 2).map((r) => r.text).join(' ');
  return {
    header,
    entries: entries.map((e) => {
      let rest = e.rest;
      const date = extractDate(rest);
      if (date) rest = rest.replace(date.text, ' ');
      let amount = null;
      const paren = rest.match(/\(\s*([^)]*)\)?/);
      if (paren) { const t = tokensIn(paren[1])[0]; amount = t ? t.raw : null; rest = rest.replace(paren[0], ' '); }
      const t = tokensIn(rest);
      const price = t[0] ? t[0].raw : null;
      if (amount === null && t[1]) amount = t[1].raw;
      return { qty: e.qty, price, amount, date: date ? date.iso : null };
    }),
  };
}

/** Pick the (price, amount) reading of one purchase that satisfies qty × price = amount. */
function solveLot(e) {
  const pdp = printedDecimals(e.price);
  const P = e.price ? readings(e.price, 'money') : [];
  const A = e.amount ? readings(e.amount, 'money') : [];
  if (!(e.qty > 0)) return null;
  if (!P.length && !A.length) return null;
  if (!P.length) return { qty: e.qty, price: Calc.round2(A[0].value / e.qty), amount: A[0].value, date: e.date, reconciled: false, notes: [] };
  if (!A.length) return { qty: e.qty, price: P[0].value, amount: Calc.round2(e.qty * P[0].value), date: e.date, reconciled: false, notes: [] };
  const alts = [];
  P.forEach((p) => A.forEach((a) => {
    const tol = Math.min(0.011 + e.qty * 0.5 * Math.pow(10, -pdp) * (pdp >= 2 ? 1.02 : 1), Math.max(0.05, 0.01 * a.value));
    if (Math.abs(e.qty * p.value - a.value) > tol) return;
    alts.push({ price: p.value, amount: a.value, cost: p.cost + a.cost, notes: [p.note, a.note].filter(Boolean) });
  }));
  if (!alts.length) return { qty: e.qty, price: P[0].value, amount: A[0].value, date: e.date, reconciled: false, notes: [] };
  alts.sort((x, y) => x.cost - y.cost);
  // Several readings can satisfy qty × price = amount (a ₹ read as 7 on both makes them agree
  // with each other); keep them all and let the invested total decide.
  return { qty: e.qty, date: e.date, reconciled: true, alts: alts.slice(0, 4), ...alts[0] };
}

/** The purchase readings whose total matches the invested amount, cheapest first; else each purchase's own best. */
function chooseLots(hist, inv) {
  if (inv == null || !hist.some((h) => h.alts.length > 1)) return hist;
  const tol = 0.02 + hist.reduce((a, h) => a + h.qty, 0) * 0.0051 + Math.abs(inv) * 0.0001;
  let best = null;
  const walk = (i, sum, cost, pick) => {
    if (best && cost >= best.cost) return;
    if (i === hist.length) { if (Math.abs(sum - inv) <= tol) best = { cost, pick: pick.slice() }; return; }
    hist[i].alts.forEach((a) => { pick.push(a); walk(i + 1, sum + hist[i].qty * a.price, cost + a.cost, pick); pick.pop(); });
  };
  walk(0, 0, 0, []);
  if (!best) return hist;
  return hist.map((h, i) => ({ ...h, ...best.pick[i] }));
}

const near = (a, b, tol) => Math.abs(a - b) <= tol;
const whole = (v) => (Number.isInteger(v) ? 1 : 0);

/** Choose one reading per field so the most relations hold. */
function solve(L, hist) {
  const lists = ['qty', 'mkt', 'ltp', 'avg', 'cur', 'inv', 'ret', 'pct'].map((k) => [k, L[k] && L[k].length ? L[k].slice(0, 6) : [null]]);
  const sums = hist && hist.length && hist.every((h) => h.reconciled)
    ? { amount: hist.reduce((a, h) => a + h.qty * h.price, 0), qty: hist.reduce((a, h) => a + h.qty, 0), n: hist.length } : null;
  const RELATIONS = [
    ['current', 10, (v) => (v.qty != null && v.mkt != null && v.cur != null ? near(v.qty * v.mkt, v.cur, 0.011 + v.qty * 0.0051) : undefined)],
    ['invested', 10, (v) => (v.qty != null && v.avg != null && v.inv != null ? near(v.qty * v.avg, v.inv, 0.011 + v.qty * 0.0051) : undefined)],
    ['returns', 10, (v) => (v.cur != null && v.inv != null && v.ret != null ? near(v.cur - v.inv, v.ret, 0.03) : undefined)],
    ['returnsPct', 10, (v) => (v.inv && v.ret != null && v.pct != null ? near((v.ret / v.inv) * 100, v.pct, 0.03 + 0.6 / Math.abs(v.inv)) : undefined)],
    ['ltp', 3, (v) => (v.ltp != null && v.mkt != null ? near(v.ltp, v.mkt, 0.011) : undefined)],
    ['lotQty', 4, (v) => (sums && v.qty != null ? sums.qty === v.qty : undefined)],
    ['lotCost', 4, (v) => (sums && v.inv != null ? near(sums.amount, v.inv, 0.02 + (v.qty || sums.qty) * 0.0051 + v.inv * 0.0001) : undefined)],
  ];
  let best = null;
  const ties = [];
  const v = {};
  const idx = [];
  const walk = (i, cost) => {
    if (i === lists.length) {
      let score = 0;
      const results = {};
      RELATIONS.forEach(([name, w, fn]) => { const r = fn(v); results[name] = r; if (r === true) score += w; });
      score -= cost * 0.01;
      if (!best || score > best.score + 1e-9) { best = { score, pick: { ...v }, results, picked: lists.map(([, l], j) => l[idx[j]]) }; ties.length = 0; ties.push(best); }
      else if (Math.abs(score - best.score) <= 1e-9) ties.push({ pick: { ...v } });
      return;
    }
    const [key, list] = lists[i];
    list.forEach((r, j) => { idx[i] = j; v[key] = r ? r.value : null; walk(i + 1, cost + (r ? r.cost : 0)); });
  };
  walk(0, 0);
  const ambiguous = ties.some((t) => ['qty', 'cur', 'inv', 'mkt', 'avg'].some((k) => t.pick[k] !== best.pick[k]));
  return { best, ambiguous, sums };
}

function findName(rows, priceIdx) {
  let name = null;
  if (priceIdx > 0) name = cleanName(rows[priceIdx - 1].text);
  if (!name && rows.length && !/\d{3,}/.test(rows[0].text)) name = cleanName(rows[0].text);
  return name && /[A-Za-z]/.test(name) ? name : null;
}

function analyzeStockScreenshot(input) {
  const lines = H.toLines(input);
  const allRows = toRows(lines);
  const hi = allRows.findIndex((r) => /^holding\s*details/i.test(r.text));
  const rows = hi >= 0 ? allRows.slice(hi + 1) : allRows;
  const bi = rows.findIndex((r) => /^breakdown\b/i.test(r.text));
  const body = bi >= 0 ? rows.slice(0, bi) : rows;

  const priceIdx = body.findIndex((r) => PRICE_ROW.test(r.text));
  const topTokens = priceIdx >= 0 ? tokensIn(body[priceIdx].text) : [];
  const raw = {};
  body.forEach((row, i) => {
    const key = labelOf(row.text);
    if (!key || raw[key]) return;
    raw[key] = tokensFor(body, i, LABELS.find((l) => l[0] === key)[1]);
  });
  const ci = currentInvested(body);

  const L = {
    qty: raw.qty && raw.qty[0] ? [{ value: asMoney(raw.qty[0].raw), cost: 0, note: null }] : [],
    mkt: first(raw.mkt, 'money'), ltp: first(topTokens, 'money'), avg: first(raw.avg, 'money'),
    cur: ci ? readings(ci.cur.raw, 'money', ci.cur.neg) : [], inv: ci ? readings(ci.inv.raw, 'money', ci.inv.neg) : [],
    ret: bothSigns(first(raw.returns, 'money')),
    pct: raw.returns && raw.returns[1] ? bothSigns([{ value: signed(raw.returns[1]), cost: 0, note: null }]) : [],
  };

  const lotInfo = findLots(rows);
  const hist = lotInfo ? lotInfo.entries.map(solveLot) : null;
  const histOk = !!(hist && hist.length && hist.every((h) => h && h.reconciled));
  let qtyFromHistory = false;
  if (!L.qty.length && histOk) { L.qty = [{ value: hist.reduce((a, h) => a + h.qty, 0), cost: 0.5, note: null }]; qtyFromHistory = true; }

  const solved = solve(L, histOk ? hist : null);
  const { best, ambiguous } = solved;
  const p = best.pick;
  const R = best.results;
  // The invested amount settles which reading of each purchase is right.
  const lotsChosen = histOk ? chooseLots(hist, p.inv) : hist;
  const sums = histOk ? { amount: lotsChosen.reduce((a, h) => a + h.qty * h.price, 0), qty: lotsChosen.reduce((a, h) => a + h.qty, 0), n: lotsChosen.length } : null;
  if (histOk) {
    R.lotQty = p.qty != null ? sums.qty === p.qty : undefined;
    R.lotCost = p.inv != null ? Math.abs(sums.amount - p.inv) <= 0.02 + (p.qty || sums.qty) * 0.0051 + Math.abs(p.inv) * 0.0001 : undefined;
  }

  // A figure the OCR skipped is worked out from the others; it never counts as confirmation.
  const derived = new Set();
  const fill = (key, calc) => {
    if (p[key] !== null && p[key] !== undefined) return;
    const val = calc();
    if (val !== null && val !== undefined && Number.isFinite(val)) { p[key] = val; derived.add(key); }
  };
  fill('mkt', () => p.ltp);
  fill('mkt', () => (p.cur != null && p.qty ? Calc.round2(p.cur / p.qty) : null));
  fill('qty', () => (p.cur != null && p.mkt ? Math.round(p.cur / p.mkt) : null));
  fill('avg', () => (p.inv != null && p.qty ? Calc.round2(p.inv / p.qty) : null));
  fill('inv', () => (p.cur != null && p.ret != null ? Calc.round2(p.cur - p.ret) : null));
  fill('cur', () => (p.qty != null && p.mkt != null ? Calc.round2(p.qty * p.mkt) : null));

  const warnings = [];
  const checks = [];
  const add = (id, ok, pass, fail) => checks.push({ id, ok, text: ok ? pass : fail });
  const skip = (...ks) => ks.some((k) => derived.has(k));
  if (R.current !== undefined && !skip('qty', 'mkt', 'cur')) {
    add('current', R.current, `Quantity × price = current value (${money(p.qty * p.mkt, true)})`,
      `Quantity ${p.qty} × price ${money(p.mkt, true)} = ${money(p.qty * p.mkt, true)}, but the screen shows current value ${money(p.cur, true)}`);
  }
  if (R.invested !== undefined && !skip('qty', 'avg', 'inv')) {
    add('invested', R.invested, `Quantity × average price = invested (${money(p.qty * p.avg, true)})`,
      `Quantity ${p.qty} × average ${money(p.avg, true)} = ${money(p.qty * p.avg, true)}, but the screen shows invested ${money(p.inv, true)}`);
  }
  if (R.returns !== undefined && !skip('cur', 'inv')) {
    add('returns', R.returns, `Current − invested = returns (${money(p.cur - p.inv, true)})`,
      `Current − invested is ${money(p.cur - p.inv, true)}, but unrealised returns read ${money(p.ret, true)}`);
  }
  if (R.returnsPct !== undefined) {
    const pc = (p.ret / p.inv) * 100;
    add('returnsPct', R.returnsPct, `Returns % matches (${pc.toFixed(2)}%)`,
      `Returns of ${money(p.ret, true)} on ${money(p.inv, true)} is ${pc.toFixed(2)}%, but the screen shows ${p.pct}%`);
  }
  const mainChecks = checks.slice();

  let lotsImported = false;
  if (!lotInfo) {
    warnings.push('No purchase breakdown found. Scroll the screenshot so the "Breakdown" list is visible to import purchase history.');
  } else if (!hist.length) {
    warnings.push('The purchase breakdown could not be read.');
  } else if (!histOk) {
    warnings.push('Some purchases in the breakdown could not be read reliably, so the purchase history was not imported.');
    const bad = hist.find((h) => h && !h.reconciled);
    if (bad) add('lotRows', false, '', `Purchase of ${bad.qty} shares: quantity × price does not match its amount`);
  } else {
    add('lotRows', true, `Each purchase: quantity × price = amount (${hist.length} purchases)`, '');
    const okQty = R.lotQty !== false; const okCost = R.lotCost !== false;
    if (R.lotQty !== undefined) add('lotQty', R.lotQty, `Purchases add up to ${sums.qty} shares`, `Purchases add up to ${sums.qty} shares, but total quantity is ${p.qty}`);
    if (R.lotCost !== undefined) add('lotCost', R.lotCost, `Purchases add up to the invested amount (${money(sums.amount, true)})`, `Purchases add up to ${money(sums.amount, true)}, but invested is ${money(p.inv, true)}`);
    lotsImported = okQty && okCost && (R.lotQty !== undefined || R.lotCost !== undefined);
    if (!lotsImported) warnings.push('The purchases do not add up to the figures above. The screenshot may be cut off, so purchases were not imported. Scroll so the whole Breakdown is visible and import again.');
    if (lotInfo.header && !/avg/i.test(lotInfo.header)) { warnings.push('The breakdown does not look like the "Avg price (Invested)" view, so purchase prices may be wrong.'); lotsImported = false; }
    if (hist.some((h) => h && !h.date)) warnings.push('One or more purchase dates could not be read.');
  }

  const repairs = [];
  best.picked.forEach((r) => { if (r && r.note) repairs.push({ note: r.note }); });
  if (histOk) lotsChosen.forEach((h) => h.notes.forEach((n) => repairs.push({ note: n })));
  if (repairs.length) warnings.push(`Corrected ${repairs.length} amount${repairs.length > 1 ? 's' : ''} where the ₹ sign was read as a digit (${repairs.slice(0, 6).map((r) => r.note).join(', ')}${repairs.length > 6 ? ', …' : ''}).`);
  checks.filter((c) => !c.ok).forEach((c) => warnings.push(c.text));
  if (ambiguous) warnings.push('More than one reading of the quantity or amounts fits equally well. Compare with your screenshot.');
  if (qtyFromHistory) warnings.push('Total quantity was not readable; used the sum of your purchases.');
  if (derived.size) warnings.push(`${[...derived].map((k) => ({ mkt: 'Market price', qty: 'Quantity', avg: 'Average price', inv: 'Invested amount', cur: 'Current value' }[k])).join(', ')} could not be read, so it was worked out from the other figures.`);

  const mainFailed = checks.filter((c) => !c.ok).length;
  const passed = mainChecks.filter((c) => c.ok).length;
  const confidence = mainFailed > 0 || ambiguous || derived.size > 0 ? 'review' : passed >= 3 ? 'verified' : 'low';
  if (confidence === 'low') warnings.push('Too few figures to cross-check. Compare with your screenshot.');

  const name = findName(body, priceIdx);
  const missing = [];
  if (!name) missing.push('stock name');
  if (p.qty == null) missing.push('quantity');
  if (p.avg == null) missing.push('average price');
  const price = p.mkt != null ? p.mkt : null;
  if (price == null && !(name && p.qty != null && p.avg != null)) missing.push('market price');

  const lots = histOk ? lotsChosen.map((h) => ({ qty: h.qty, price: h.price, invested: h.amount, date: h.date })) : [];
  const xirr = raw.xirr && raw.xirr[0] ? signed(raw.xirr[0]) : null;
  return {
    kind: 'stocks',
    rows: allRows.map((r) => r.text),
    consistentLots: lotsImported ? lots.length : 0,
    ok: missing.length === 0,
    missing,
    fields: { name, ltp: p.ltp != null ? p.ltp : null, mktPrice: price, avgPrice: p.avg != null ? p.avg : null, qty: p.qty != null ? p.qty : null, invested: p.inv != null ? p.inv : null, current: p.cur != null ? p.cur : null, unrealised: p.ret != null ? p.ret : null, unrealisedPct: p.pct != null ? p.pct : null, xirr, price },
    lots,
    lotsOk: lotsImported,
    checks,
    warnings,
    ...(repairs.length ? { repairs } : {}),
    confidence,
  };
}

module.exports = { analyzeStockScreenshot };
