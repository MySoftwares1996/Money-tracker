'use strict';
/*
 * Reads a stock "holding details" screenshot from OCR output: name, market price,
 * average price, quantity, invested / current value, XIRR and the purchase breakdown
 * (qty, price and date of every buy).
 *
 * Pure JavaScript with no React Native imports so it can be unit tested in Node.
 *
 * Input: ML Kit style lines [{ text, frame: { left, top, right, bottom } }]
 * (frame may also use width / height), or plain text. Positions are used to rebuild
 * the visual rows of the screen, so "Mkt price" and its value end up together even
 * when OCR returns them as separate lines.
 *
 * OCR is never perfect, so the result carries `checks`: independent consistency tests
 * (qty × price = current value, lots add up to the invested amount, ...). A misread
 * digit shows up as a failed check instead of silently becoming wrong data.
 */
const Calc = require('./../calc');
const { money } = require('./../format');

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MINUS = '-−–—'; // hyphen, minus sign, en dash, em dash
// Same set escaped for a regex character class (an unescaped '-' next to '+' would form a range).
const MINUS_CLASS = '\\-\\u2212\\u2013\\u2014';

// ---------------------------------------------------------------- numbers ---

/** "1,385.00" → 1385, "2.950.00" → 2950, "237,25" → 237.25. */
function parseNumber(tok) {
  let t = String(tok).replace(/\s+/g, '');
  const dots = (t.match(/\./g) || []).length;
  if (dots > 1) {
    const i = t.lastIndexOf('.');
    t = t.slice(0, i).replace(/\./g, '') + t.slice(i);
  }
  // A single comma followed by 4+ digits cannot be thousands grouping (that is 2 or 3 digits): a decimal comma.
  if (/^\d+,\d{1,2}$/.test(t) || /^\d+,\d{4,}$/.test(t)) t = t.replace(',', '.');
  t = t.replace(/,/g, '');
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : NaN;
}

const NUM_RE = /\d[\d,.]*\d|\d/g;

/** Every number in a string, ignoring currency symbols and whatever OCR turned them into. */
function numbersIn(text) {
  return (String(text).match(NUM_RE) || []).map(parseNumber).filter(Number.isFinite);
}

/** Numbers with a leading +/- sign applied: "+₹1,541.73 (32.06%)" → [1541.73, 32.06]. */
function signedNumbers(text) {
  const re = new RegExp(`([+${MINUS_CLASS}])?\\s*[^\\d\\s+${MINUS_CLASS}().,]{0,2}\\s*(\\d[\\d,.]*\\d|\\d)`, 'g'); // a stray symbol (even %) may sit between a sign and its number
  const out = [];
  for (const m of String(text).matchAll(re)) {
    const n = parseNumber(m[2]);
    if (Number.isFinite(n)) out.push(m[1] && MINUS.includes(m[1]) && m[1] !== '+' ? -n : n);
  }
  return out;
}

// ------------------------------------------------------------------ dates ---

/** Finds "04 Mar '26" even when OCR mangles the apostrophe. Returns { iso, text } or null. */
function extractDate(text) {
  const re = /(\d{1,2})\s*([A-Za-z]{3,9})\.?\s*[^\dA-Za-z\s]?\s*(\d{4}|\d{2})(?!\d)/g;
  for (const m of String(text).matchAll(re)) {
    const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
    const day = parseInt(m[1], 10);
    if (!mon || day < 1 || day > 31) continue;
    let year = parseInt(m[3], 10);
    if (m[3].length === 2) year += 2000;
    const d = new Date(Date.UTC(year, mon - 1, day));
    if (d.getUTCMonth() !== mon - 1) continue; // 31 Feb etc.
    const iso = `${year}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { iso, text: m[0] };
  }
  return null;
}

// ------------------------------------------------------------------- rows ---

function boxOf(frame) {
  if (!frame) return null;
  const left = Number(frame.left);
  const top = Number(frame.top);
  const right = frame.right !== undefined ? Number(frame.right) : left + Number(frame.width);
  const bottom = frame.bottom !== undefined ? Number(frame.bottom) : top + Number(frame.height);
  return [left, top, right, bottom].every(Number.isFinite) ? { left, top, right, bottom } : null;
}

/** Group OCR lines into visual rows (top to bottom, left to right). */
function toRows(input) {
  let lines;
  if (typeof input === 'string') lines = input.split(/\r?\n/).map((text) => ({ text }));
  else lines = (input || []).map((l) => (typeof l === 'string' ? { text: l } : l));
  const items = lines
    .map((l) => ({ text: String(l.text || '').replace(/\s+/g, ' ').trim(), box: boxOf(l.frame) }))
    .filter((i) => i.text);
  if (!items.length) return [];

  // Without positions for every line, fall back to reading order.
  if (!items.every((i) => i.box)) return items.map((i) => ({ text: i.text, items: [i] }));

  const heights = items.map((i) => i.box.bottom - i.box.top).sort((a, b) => a - b);
  const tolerance = Math.max(heights[Math.floor(heights.length / 2)] * 0.6, 1);
  items.forEach((i) => { i.cy = (i.box.top + i.box.bottom) / 2; });
  items.sort((a, b) => a.cy - b.cy);

  const rows = [];
  items.forEach((it) => {
    const last = rows[rows.length - 1];
    if (last && Math.abs(it.cy - last.cy) <= tolerance) {
      last.items.push(it);
      last.cy = last.items.reduce((a, x) => a + x.cy, 0) / last.items.length;
    } else rows.push({ items: [it], cy: it.cy });
  });
  rows.forEach((r) => {
    r.items.sort((a, b) => a.box.left - b.box.left);
    r.text = r.items.map((i) => i.text).join(' ');
  });
  return rows;
}

// ----------------------------------------------------------------- labels ---

const LABELS = [
  ['mktPrice', /^m(?:kt|arket)\.?\s*price\b/i],
  ['avgPrice', /^avg\.?\s*(?:buy\s*)?price\b|^average\s*(?:buy\s*)?price\b/i],
  ['qty', /^(?:total\s*)?(?:qty|quantity)\b/i],
  ['xirr', /^x\s*irr\b/i],
  ['unrealised', /^un\s*realis?ed\s*(?:returns?|p\s*&?\s*l)\b/i],
  ['day', /^(?:1\s*d|1\s*day)\s*returns?\b/i],
];

function labelOf(text) {
  for (const [key, re] of LABELS) if (re.test(text)) return key;
  return null;
}

const isStop = (text) => /need\s*help|^(?:sip|sell|buy)\b/i.test(text);

/** Value for a labelled row: numbers after the label, or on the next row when OCR split them. */
function labelledNumbers(rows, i, re) {
  let nums = signedNumbers(rows[i].text.replace(re, ' '));
  for (let k = i + 1; !nums.length && k <= i + 2 && k < rows.length; k++) {
    if (labelOf(rows[k].text) || isStop(rows[k].text)) break;
    nums = signedNumbers(rows[k].text);
  }
  return nums;
}

// ------------------------------------------------------------------ lots ----

const fixDigits = (s) => s.replace(/[Oo]/g, '0').replace(/[lI]/g, '1');

function finishLot(l) {
  let rest = l.rest;
  const date = extractDate(rest);
  if (date) rest = rest.replace(date.text, ' ');
  let invested = null;
  const paren = rest.match(/\(\s*([^)]*)\)?/);
  if (paren) {
    const n = numbersIn(paren[1]);
    if (n.length) invested = n[0];
    rest = rest.replace(paren[0], ' ');
  }
  const nums = numbersIn(rest);
  let price = nums.length ? nums[0] : null;
  if (invested === null && nums.length >= 2) invested = nums[1];
  if (price === null && invested !== null && l.qty > 0) price = Calc.round2(invested / l.qty);
  return { qty: l.qty, price, invested, date: date ? date.iso : null };
}

function parseLots(rows) {
  const bi = rows.findIndex((r) => /^breakdown\b/i.test(r.text));
  if (bi < 0) return { found: false, lots: [], header: '' };
  const lots = [];
  let cur = null;
  for (let i = bi + 1; i < rows.length; i++) {
    const text = rows[i].text;
    if (isStop(text)) break;
    const m = text.match(/^([0-9OolI]{1,7})\s*q\s*t\s*y\b(.*)$/i);
    if (m) {
      cur = { qty: parseInt(fixDigits(m[1]), 10), rest: m[2] };
      lots.push(cur);
    } else if (cur) cur.rest += ' ' + text;
  }
  return { found: true, lots: lots.map(finishLot), header: rows[bi].text };
}

// ---------------------------------------------------------------- the rest --

const cleanName = (t) => t.replace(/^[^A-Za-z0-9]+/, '').replace(/\s+/g, ' ').trim();

const PRICE_ROW = new RegExp(`^\\D{0,2}(\\d[\\d,]*\\.\\d{2})\\s+[+${MINUS_CLASS}]?\\s*\\S{0,2}\\s*\\d[\\d,]*\\.?\\d*\\s*\\(\\s*[+${MINUS_CLASS}]?\\s*\\d+\\.?\\d*\\s*%`);

function parseCurrentInvested(rows) {
  const ci = rows.findIndex((r) => /^cu?rr?ent\b/i.test(r.text));
  if (ci < 0) return {};
  const combined = /\binvested\b/i.test(rows[ci].text);
  let ii = ci;
  if (!combined) {
    for (let k = ci + 1; k <= ci + 2 && k < rows.length; k++) if (/^invested\b/i.test(rows[k].text)) { ii = k; break; }
  }
  const last = Math.max(ci, ii);
  const vals = [];
  for (let k = last + 1; k <= last + 3 && k < rows.length && vals.length < 2; k++) {
    if (labelOf(rows[k].text)) break;
    vals.push(...numbersIn(rows[k].text));
  }
  if (vals.length < 2) return {};
  // Values follow the order of the labels on screen.
  const currentFirst = ci <= ii;
  return currentFirst ? { current: vals[0], invested: vals[1] } : { current: vals[1], invested: vals[0] };
}

const close = (a, b, tol) => Math.abs(a - b) <= tol;

/**
 * Analyse OCR output. Never throws. Returns:
 *   ok        – true when a name, quantity and average price were found
 *   fields    – values read from the screen
 *   lots      – [{ qty, price, invested, date }] purchase breakdown
 *   checks    – [{ id, ok, text }] consistency checks that could be run
 *   warnings  – things the user should look at
 *   confidence– 'verified' | 'review' | 'low'
 */
function analyzeOnce(lines) {
  const allRows = toRows(lines);
  const hi = allRows.findIndex((r) => /^holding\s*details/i.test(r.text));
  const rows = hi >= 0 ? allRows.slice(hi + 1) : allRows;

  const f = { name: null, ltp: null, mktPrice: null, avgPrice: null, qty: null, invested: null, current: null, unrealised: null, unrealisedPct: null, xirr: null };

  const priceIdx = rows.findIndex((r) => PRICE_ROW.test(r.text));
  if (priceIdx >= 0) {
    f.ltp = numbersIn(rows[priceIdx].text)[0];
    if (priceIdx > 0) f.name = cleanName(rows[priceIdx - 1].text);
  }
  if (!f.name && rows.length && !/\d{3,}/.test(rows[0].text)) f.name = cleanName(rows[0].text);
  if (f.name && !/[A-Za-z]/.test(f.name)) f.name = null;

  const ci = parseCurrentInvested(rows);
  if (ci.current !== undefined) { f.current = ci.current; f.invested = ci.invested; }

  // Labelled figures live above the "Breakdown" heading; its "Avg price (Invested)" toggle
  // must not be mistaken for the Avg price row. The first occurrence of a label wins.
  const breakdownAt = rows.findIndex((r) => /^breakdown\b/i.test(r.text));
  const summaryRows = breakdownAt >= 0 ? rows.slice(0, breakdownAt) : rows;
  summaryRows.forEach((row, i) => {
    const key = labelOf(row.text);
    if (!key) return;
    const re = LABELS.find((l) => l[0] === key)[1];
    const nums = labelledNumbers(summaryRows, i, re);
    if (!nums.length) return;
    if (key === 'mktPrice' && f.mktPrice === null) f.mktPrice = Math.abs(nums[0]);
    else if (key === 'avgPrice' && f.avgPrice === null) f.avgPrice = Math.abs(nums[0]);
    else if (key === 'qty' && f.qty === null) f.qty = Math.abs(nums[0]);
    else if (key === 'xirr' && f.xirr === null) f.xirr = nums[0];
    else if (key === 'unrealised' && f.unrealised === null) { f.unrealised = nums[0]; f.unrealisedPct = nums.length > 1 ? nums[1] : null; }
  });

  const lotInfo = parseLots(rows);
  const lots = lotInfo.lots;
  const lotsCost = lots.reduce((a, l) => a + l.qty * (l.price || 0), 0);
  const lotsQty = lots.reduce((a, l) => a + l.qty, 0);

  // Fill gaps from other figures so one unreadable value does not lose the holding.
  const price = f.mktPrice !== null ? f.mktPrice : f.ltp;
  const warnings = [];
  const missing = [];
  let qty = f.qty;
  if (qty === null && lots.length) { qty = lotsQty; warnings.push('Total quantity was not readable; used the sum of your purchases.'); }
  if (qty === null && f.current !== null && price) { qty = Math.round(f.current / price); warnings.push('Total quantity was not readable; worked it out from current value ÷ price.'); }
  let avg = f.avgPrice;
  if (avg === null && f.invested !== null && qty) { avg = Calc.round2(f.invested / qty); warnings.push('Average price was not readable; worked it out from invested ÷ quantity.'); }

  if (!f.name) missing.push('stock name');
  if (qty === null) missing.push('quantity');
  if (avg === null) missing.push('average price');
  if (price === null || price === undefined) missing.push('market price');

  // ------------------------------------------------------------- checks ----
  const checks = [];
  const add = (id, ok, passText, failText) => checks.push({ id, ok, text: ok ? passText : failText });

  if (qty !== null && price && f.current !== null) {
    const calc = qty * price;
    add('current', close(calc, f.current, 0.011 + qty * 0.0051),
      `Quantity × price = current value (${money(calc, true)})`,
      `Quantity ${qty} × price ${money(price, true)} = ${money(calc, true)}, but the screen shows current value ${money(f.current, true)}`);
  }
  if (qty !== null && avg !== null && f.invested !== null) {
    const calc = qty * avg;
    add('invested', close(calc, f.invested, 0.011 + qty * 0.0051),
      `Quantity × average price = invested (${money(calc, true)})`,
      `Quantity ${qty} × average ${money(avg, true)} = ${money(calc, true)}, but the screen shows invested ${money(f.invested, true)}`);
  }
  if (f.current !== null && f.invested !== null && f.unrealised !== null) {
    const calc = f.current - f.invested;
    add('returns', close(calc, f.unrealised, 0.03),
      `Current − invested = returns (${money(calc, true)})`,
      `Current − invested is ${money(calc, true)}, but unrealised returns read ${money(f.unrealised, true)}`);
  }
  if (f.invested && f.unrealised !== null && f.unrealisedPct !== null) {
    const pct = (f.unrealised / f.invested) * 100;
    add('returnsPct', close(pct, f.unrealisedPct, 0.03),
      `Returns % matches (${pct.toFixed(2)}%)`,
      `Returns of ${money(f.unrealised, true)} on ${money(f.invested, true)} is ${pct.toFixed(2)}%, but the screen shows ${f.unrealisedPct}%`);
  }

  let lotsOk = false;
  if (lots.length) {
    const unreadable = lots.filter((l) => !(l.qty > 0) || !(l.price > 0));
    if (unreadable.length) {
      warnings.push('Some purchases in the breakdown could not be read, so the purchase history was not imported.');
    } else {
      const lotMismatch = lots.filter((l) => l.invested !== null && !close(l.qty * l.price, l.invested, 0.011 + l.qty * 0.0051));
      add('lotRows', lotMismatch.length === 0,
        `Each purchase: quantity × price = amount (${lots.length} purchases)`,
        `Purchase of ${lotMismatch[0] ? lotMismatch[0].qty : ''} shares: quantity × price does not match its amount`);
      if (qty !== null) {
        add('lotQty', lotsQty === qty,
          `Purchases add up to ${qty} shares`,
          `Purchases add up to ${lotsQty} shares, but total quantity is ${qty}`);
      }
      const costRef = f.invested !== null ? f.invested : avg !== null && qty !== null ? avg * qty : null;
      if (costRef !== null) {
        add('lotCost', close(lotsCost, costRef, 0.02 + (qty || lotsQty) * 0.0051),
          `Purchases add up to the invested amount (${money(lotsCost, true)})`,
          `Purchases add up to ${money(lotsCost, true)}, but invested is ${money(costRef, true)}`);
      }
      lotsOk = checks.filter((c) => c.id.startsWith('lot')).every((c) => c.ok);
      if (lotInfo.header && !/avg/i.test(lotInfo.header)) {
        warnings.push('The breakdown does not look like the "Avg price (Invested)" view, so purchase prices may be wrong.');
        lotsOk = false;
      }
      if (lots.some((l) => !l.date)) warnings.push('One or more purchase dates could not be read.');
    }
  } else if (!lotInfo.found) {
    warnings.push('No purchase breakdown found. Scroll the screenshot so the "Breakdown" list is visible to import purchase history.');
  } else {
    warnings.push('The purchase breakdown could not be read.');
  }

  checks.filter((c) => !c.ok).forEach((c) => warnings.push(c.text));

  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.length - passed;
  const confidence = failed > 0 ? 'review' : passed >= 3 ? 'verified' : 'low';

  const consistentLots = lots.filter((l) => l.price > 0 && l.invested !== null && close(l.qty * l.price, l.invested, 0.011 + l.qty * 0.0051)).length;
  return {
    rows: allRows.map((r) => r.text),
    consistentLots,
    ok: missing.length === 0 || (missing.length === 1 && missing[0] === 'market price' && !!f.name && qty !== null && avg !== null),
    missing,
    fields: { ...f, qty, avgPrice: avg, price: price === undefined ? null : price },
    lots,
    lotsOk,
    checks,
    warnings,
    confidence,
  };
}

// ----------------------------------------------------------- ₹ repair -------

const TOKEN_RE = /\d[\d,.]*\d|\d/g;

/** Lines from any accepted input shape. */
function toLines(input) {
  if (typeof input === 'string') return input.split(/\r?\n/).map((text) => ({ text }));
  return (input || []).map((l) => (typeof l === 'string' ? { text: l } : l)).filter((l) => l && l.text !== undefined);
}

/**
 * Amounts that might carry a misread "₹" as their first digit. OCR often turns the rupee
 * sign into a 7, 2 or 3 glued to the number ("₹373.60" read as "7373.60").
 */
function candidateTokens(lines) {
  const out = [];
  lines.forEach((l, line) => {
    const text = String(l.text);
    const d = extractDate(text);
    const from = d ? text.indexOf(d.text) : -1;
    for (const m of text.matchAll(TOKEN_RE)) {
      const tok = m[0];
      const pos = m.index;
      if (d && pos >= from && pos < from + d.text.length) continue; // part of a date
      if (text[pos + tok.length] === '%') continue; // a percentage
      const digits = tok.replace(/\D/g, '').length;
      if (!(/\.\d{2}$/.test(tok) || digits >= 3)) continue; // quantities, day numbers
      out.push({ line, pos, tok });
    }
  });
  return out;
}

/** Remove the first digit of each picked token. */
function stripTokens(lines, picks) {
  const byLine = new Map();
  picks.forEach((p) => { if (!byLine.has(p.line)) byLine.set(p.line, []); byLine.get(p.line).push(p); });
  return lines.map((l, i) => {
    const ps = byLine.get(i);
    if (!ps) return l;
    let text = String(l.text);
    ps.slice().sort((a, b) => b.pos - a.pos).forEach((p) => { text = text.slice(0, p.pos) + text.slice(p.pos + 1); });
    return { ...l, text };
  });
}

const allPass = (a) => a.checks.length >= 3 && a.checks.every((c) => c.ok);
/** More passing checks is better; each repair costs a little so untouched values win ties. */
const scoreOf = (a, repairs) => a.checks.filter((c) => c.ok).length * 10 + a.consistentLots - repairs * 0.01;

/**
 * Run `analyzeOnce(lines)` and, when its arithmetic checks do not hold, try reading a leading
 * digit as a misread ₹ sign, keeping a repair only when it makes more checks pass. Repairs are
 * listed in `warnings` so the user can see them. Works for any analyzer that returns
 * { checks, warnings, consistentLots }.
 */
function analyzeWithRepair(input, analyzeOnce, options = {}) {
  const lines = toLines(input);
  let best = analyzeOnce(lines);
  if (allPass(best)) return best;

  // Only lines above `stopAt` (e.g. a transaction list) are worth repairing; it also keeps the search small.
  // Positions are used when every line has them (OCR may list lines in any order); otherwise list order.
  let region = lines;
  if (options.stopAt) {
    const hits = lines.map((l, i) => (options.stopAt.test(String(l.text)) ? i : -1)).filter((i) => i >= 0);
    if (hits.length) {
      const boxes = lines.map((l) => boxOf(l.frame));
      if (boxes.every(Boolean)) {
        const stopTop = Math.min(...hits.map((i) => boxes[i].top));
        region = lines.map((l, i) => (boxes[i].top < stopTop ? l : { ...l, text: '' }));
      } else region = lines.slice(0, hits[0]);
    }
  }
  const cands = candidateTokens(region);
  let picked = [];
  let bestScore = scoreOf(best, 0);
  for (let round = 0; round < 8 && !allPass(best); round++) {
    let improved = null;
    const free = cands.filter((c) => !picked.includes(c));
    const attempt = (extra) => {
      const picks = picked.concat(extra);
      const r = analyzeOnce(stripTokens(lines, picks));
      const sc = scoreOf(r, picks.length);
      if (sc > bestScore + 1e-9 && (!improved || sc > improved.sc)) improved = { picks, r, sc };
    };
    free.forEach((c) => attempt([c]));
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) attempt([free[i], free[j]]);
    if (!improved) break;
    picked = improved.picks;
    best = improved.r;
    bestScore = improved.sc;
  }

  if (picked.length) {
    const fixes = picked.map((p) => `${p.tok} → ${p.tok.slice(1)}`).join(', ');
    best.warnings.push(`Corrected ${picked.length} amount${picked.length > 1 ? 's' : ''} where the ₹ sign was read as a digit (${fixes}).`);
    best.repairs = picked.map((p) => ({ read: p.tok, used: p.tok.slice(1) }));
  }
  return best;
}

/** Analyse a stock holding-details screenshot (ML Kit style lines, or plain text). */
function analyzeHoldingScreenshot(input) {
  // The same solver that reads fund pages (stockScreenshot.js). Loaded here, not at the top, because it builds on this file.
  return require('./stockScreenshot').analyzeStockScreenshot(input);
}

/** The earlier reader (one reading per number, ₹ repaired by search). Kept for comparison in tests. */
function analyzeHoldingLegacy(input) {
  return analyzeWithRepair(input, analyzeOnce);
}

/** Stock holding (the shape the Stocks tab stores) from an analysis. */
function toStockHolding(a) {
  const f = a.fields;
  const item = { name: f.name, qty: f.qty, avgPrice: f.avgPrice };
  if (f.price !== null && f.price !== undefined) item.currentPrice = f.price;
  // Only keep the purchase history when it reconciles with the totals; otherwise the
  // headline numbers from the screen win and the user can re-enter the buys by hand.
  if (a.lots.length && a.lotsOk) {
    item.lots = a.lots.map((l) => ({ qty: l.qty, price: l.price, date: l.date || undefined }));
    const dates = a.lots.map((l) => l.date).filter(Boolean).sort();
    if (dates.length) item.buyDate = dates[0];
  }
  return item;
}

module.exports = {
  analyzeHoldingScreenshot, analyzeHoldingLegacy, analyzeWithRepair, extractDate, toStockHolding, toRows, toLines, parseNumber, numbersIn, signedNumbers,
  parseCurrentInvested, labelledNumbers, cleanName, close, isStop,
};
