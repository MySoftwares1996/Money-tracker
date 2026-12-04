'use strict';
/*
 * Reads a mutual fund "holding details" screenshot from OCR output: scheme name, current
 * value, invested amount, returns, XIRR, units, NAV and the purchase history.
 *
 * HOW IT STAYS ACCURATE
 * OCR is unreliable about exactly the things that matter here: the ₹ sign comes out as 7, 2, F,
 * T, R or #, a decimal point as a comma, and pages differ ("19.979 / 55.048" units across two
 * folios, different purchase lists, whole-rupee or paise figures). Rather than guessing one
 * reading per number and patching special cases, this reader:
 *
 *   1. lists every plausible reading of every number (as printed, ₹ read as a leading digit,
 *      decimal comma, thousands comma, and each number when a line holds several);
 *   2. checks them against the page's own arithmetic. A fund page is heavily redundant:
 *        units × NAV            = current value
 *        current − invested     = returns, and returns ÷ invested = the shown percentage
 *        units × average NAV    = invested
 *        short-term + long-term = current value
 *        each purchase: amount  = units × NAV
 *        all purchases          add up to the invested amount and to the units held
 *   3. chooses the combination of readings that satisfies the most relations, preferring
 *      the numbers exactly as printed whenever they already agree.
 *
 * A wrong reading cannot satisfy several independent relations by accident, so a "verified"
 * result is trustworthy. Anything that cannot be reconciled is reported, never silently
 * accepted.
 */
const Calc = require('./../calc');
const { money } = require('./../format');
const H = require('./holdingScreenshot');

const { toRows, extractDate, cleanName } = H;

// ------------------------------------------------------------ number readings

const MINUS_CLASS = '\\-\\u2212\\u2013\\u2014';
const TOKEN_RE = new RegExp(`([+${MINUS_CLASS}])?\\s*[^\\d\\s+${MINUS_CLASS}().,/]{0,2}\\s*(\\d[\\d,.]*\\d|\\d)`, 'g');

/** Numeric tokens in a text, with their sign: "+R689.97" → { raw: "689.97", neg: false }. */
function tokensIn(text) {
  const out = [];
  for (const m of String(text).matchAll(TOKEN_RE)) out.push({ raw: m[2], neg: !!m[1] && m[1] !== '+' });
  return out;
}

/** "1,385.00" → 1385; "2.950.00" → 2950; a comma is thousands grouping. */
function asMoney(t) {
  let s = String(t).replace(/\s+/g, '');
  const dots = (s.match(/\./g) || []).length;
  if (dots > 1) { const i = s.lastIndexOf('.'); s = s.slice(0, i).replace(/\./g, '') + s.slice(i); }
  const n = parseFloat(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

/** NAVs and unit counts are never in the thousands of rupees, so a lone comma is a decimal point. */
function asUnit(t) {
  const s = String(t).replace(/\s+/g, '');
  return /^\d+,\d{1,4}$/.test(s) ? parseFloat(s.replace(',', '.')) : asMoney(s);
}

/**
 * Every plausible value for one printed number, cheapest (most literal) first.
 * kind 'money' for rupee amounts, 'unit' for NAVs and unit counts.
 * Returns [{ value, cost, note }]; note says what was changed, for the review panel.
 */
function readings(raw, kind, neg) {
  const out = [];
  const add = (v, cost, note) => {
    if (!Number.isFinite(v) || !plausible(v)) return;
    const value = neg ? -v : v;
    const have = out.find((r) => r.value === value);
    if (have) { if (cost < have.cost) { have.cost = cost; have.note = note; } return; }
    out.push({ value, cost, note });
  };
  const parse = kind === 'unit' || kind === 'nav'
    ? [[asUnit, 0], [asMoney, 0.5]]
    : [[asMoney, 0]];
  const plausible = (v) => (kind === 'nav' ? v >= 0.01 && v <= 100000 : kind === 'unit' ? v >= 0 && v <= 1e8 : true);
  parse.forEach(([fn, c]) => add(fn(raw), c, null));
  // The ₹ sign read as a digit glued to the number: "7337.00", "76,656", "710.9346".
  const s = String(raw);
  if (/^\d/.test(s)) {
    const rest = s.slice(1).replace(/^[,.]+/, '');
    if (/\d/.test(rest)) parse.forEach(([fn, c]) => add(fn(rest), c + 1, `${raw} → ${rest}`));
  }
  return out.sort((a, b) => a.cost - b.cost);
}

/** A sign can be lost or misread, so the opposite sign is also a (slightly dearer) candidate. */
function bothSigns(list) {
  const out = list.slice();
  list.forEach((r) => { if (r.value !== 0 && !out.find((x) => x.value === -r.value)) out.push({ value: -r.value, cost: r.cost + 0.5, note: r.note ? r.note : 'sign' }); });
  return out;
}

const first = (tokens, kind) => (tokens && tokens.length ? readings(tokens[0].raw, kind, tokens[0].neg) : []);

// ----------------------------------------------------------------- the page

const LABELS = [
  ['avgNav', /^(?:avg\.?|average)\s*(?:buy\s*)?(?:nav|price)\b/i],
  ['nav', /^(?:current\s*|latest\s*|today'?s\s*)?nav\b/i],
  ['units', /^(?:total\s*|balance\s*|available\s*|redeemable\s*|current\s*)?units?\b/i],
  ['returns', /^(?:total\s*|unrealis?ed\s*)?(?:returns?|gain|p\s*&?\s*l)\b/i],
  ['xirr', /^x\s*irr\b/i],
  ['short', /^short\s*term\b/i],
  ['long', /^long\s*term\b/i],
  ['current', /^(?:current|present|market)\s*(?:value\b|(?=[₹\d])|$)/i],
  ['invested', /^(?:total\s*)?invested(?:\s*amount|\s*value)?\b(?!\s*for\b)/i],
  ['folio', /^folio\b/i],
];
const STOP = /^(?:order\s*history|transactions?|sip\s*details|nav\s*history|similar|need\s*help)/i;
const HEADER = /^\W*(?:[A-Za-z]\s+)?(?:holding|investment|fund|scheme|folio)\s*details/i;
const NAME_HINT = /\b(?:fund|plan|growth|direct|regular|index|etf|scheme|idcw|dividend|cap|elss|nifty|sensex)\b/i;
const NAME_END = /^(?:invested\s+for\b|all\s+folios|folio\b|prime\s*verdict|cu?rr?ent\b|total\s*returns|1\s*d\b|x\s*irr\b|nav\b|units?\b)/i;

function labelOf(text) {
  for (const [key, re] of LABELS) if (re.test(text)) return key;
  return null;
}

/** The longest piece of text in a row: logo fragments next to a title are shorter than the title. */
const mainText = (row) => (row.items && row.items.length > 1
  ? row.items.reduce((best, i) => (i.text.length > best.length ? i.text : best), '')
  : row.text);

/** Tokens after a label on its row, or on the row below when OCR split them. */
function tokensFor(rows, i, re, dropParens) {
  // "Short term (<1Y) ₹2,537.94": the bracket belongs to the label, not to the value.
  const clean = (text) => (dropParens ? text.replace(re, ' ').replace(/\([^)]*\)?/g, ' ') : text.replace(re, ' '));
  let t = tokensIn(clean(rows[i].text));
  for (let k = i + 1; !t.length && k <= i + 2 && k < rows.length; k++) {
    // A value row holds numbers and symbols only. A row with words ("1D returns …") is another
    // label, so the value this label should have had was missed rather than found there.
    if (labelOf(rows[k].text) || STOP.test(rows[k].text) || /[A-Za-z]{2,}/.test(rows[k].text)) break;
    t = tokensIn(rows[k].text);
  }
  return t;
}

function findName(body) {
  const nameEnd = body.findIndex((r) => NAME_END.test(mainText(r)) || labelOf(mainText(r)));
  const candidates = nameEnd >= 0 ? body.slice(0, nameEnd) : body.slice(0, 3);
  const positioned = candidates.length > 0 && candidates.every((r) => r.items && r.items.every((i) => i.box));
  const isText = (t) => /[A-Za-z]{3}/.test(t) && !/\d{4,}/.test(t);
  let parts = [];
  if (positioned) {
    // Names wrap over two lines and a logo with its own text sits to the left: keep what is
    // aligned with the first line, plus any long line (a logo can merge into a line's start).
    const lead = candidates.find((r) => isText(mainText(r)));
    const edge = lead ? lead.items.reduce((b, i) => (i.text.length > b.text.length ? i : b)).box.left : 0;
    candidates.forEach((r) => {
      const aligned = r.items.find((i) => Math.abs(i.box.left - edge) <= 24);
      const item = aligned || (r.items.length === 1 && r.items[0].text.length >= 16 ? r.items[0] : null);
      if (item && isText(item.text)) parts.push(item.text);
    });
  } else {
    parts = candidates.map(mainText).filter((t) => isText(t) && (t.length >= 16 || NAME_HINT.test(t) || parts.length === 0));
  }
  // Logo text read by OCR often repeats words of the name ("mòtilal", "JoSwal"): drop repeats.
  const plain = (w) => w.normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase();
  const seen = [];
  const words = [];
  parts.slice(0, 3).forEach((line, li) => {
    line.split(/\s+/).forEach((w) => {
      const k = plain(w);
      const repeat = li > 0 && k.length >= 4 && !NAME_HINT.test(w) && seen.some((u) => u.length >= 4 && (k === u || k.includes(u) || u.includes(k)));
      if (!repeat) words.push(w);
    });
    line.split(/\s+/).forEach((w) => seen.push(plain(w)));
  });
  // A screen title ('Investment details') is never part of the scheme name, even if OCR glued it on.
  const name = words.join(' ').replace(/^(?:[A-Za-z]\s+)?(?:holding|investment|fund|scheme|folio)\s+details\s*/i, '');
  return name ? cleanName(name).replace(/\s*[>›]+\s*$/, '') : null;
}

/** Purchases under "Transaction history", as raw tokens. Null when the list is not pure purchases. */
function findHistory(rows) {
  const hi = rows.findIndex((r) => /^transaction\s*history/i.test(r.text));
  if (hi < 0) return null;
  const entries = [];
  let cur = null;
  for (let i = hi + 1; i < rows.length; i++) {
    const text = rows[i].text;
    if (/^(?:invest\s*more|similar|need\s*help)/i.test(text)) break;
    const m = text.match(/^(invested|redeemed|redemption|switch\w*|sip)\b(.*)$/i);
    if (m) { cur = { kind: m[1].toLowerCase(), rest: m[2] }; entries.push(cur); } else if (cur) cur.rest += ' ' + text;
  }
  if (!entries.length) return null;
  // Redemptions and switches would need different arithmetic; only reconcile pure purchase lists.
  if (entries.some((e) => e.kind !== 'invested' && e.kind !== 'sip')) return { unsupported: true };
  return entries.map((e) => {
    let rest = e.rest;
    const date = extractDate(rest);
    if (date) rest = rest.replace(date.text, ' ');
    const u = rest.match(/(\d[\d,.]*)\s*units?\s*\/?\s*[^\d\s]{0,2}\s*(\d[\d,.]*)\s*nav/i);
    let units = null;
    let price = null;
    if (u) { units = u[1]; price = u[2]; rest = rest.replace(u[0], ' '); }
    const amt = tokensIn(rest)[0];
    return { date: date ? date.iso : null, amount: amt ? amt.raw : null, units, price };
  });
}

/** Pick the (amount, units, NAV) reading of one purchase that satisfies amount = units × NAV. */
/** Number of decimals as printed ("117.190" → 3, "7346,851" → 3). */
const printedDecimals = (t) => { const m = String(t || '').match(/[.,](\d+)$/); return m ? m[1].length : 0; };

function solvePurchase(p) {
  const udp = printedDecimals(p.units);
  const pdp = printedDecimals(p.price);
  const A = p.amount ? readings(p.amount, 'money') : [];
  const U = p.units ? readings(p.units, 'unit') : [];
  const P = p.price ? readings(p.price, 'nav') : [];
  if (!A.length) return null;
  if (!U.length || !P.length) return { date: p.date, amount: A[0].value, units: U.length ? U[0].value : null, price: P.length ? P[0].value : null, cost: A[0].cost, notes: A[0].note ? [A[0].note] : [], reconciled: false };
  let best = null;
  A.forEach((a) => U.forEach((u) => P.forEach((n) => {
    // The product is only as exact as the printed digits: units shown to N decimals are off by up
    // to half a unit in the last place, and so is the NAV. Read N from the text itself.
    const tol = Math.min(0.01 + 1.2 * (u.value * 0.5 * Math.pow(10, -pdp) + n.value * 0.5 * Math.pow(10, -udp)), Math.max(0.05, 0.01 * a.value));
    if (Math.abs(u.value * n.value - a.value) > tol) return;
    const cost = a.cost + u.cost + n.cost;
    if (!best || cost < best.cost) best = { a, u, n, cost };
  })));
  if (!best) return { date: p.date, amount: A[0].value, units: U[0].value, price: P[0].value, cost: 0, notes: [], reconciled: false };
  return {
    date: p.date, amount: best.a.value, units: best.u.value, price: best.n.value, cost: best.cost, reconciled: true,
    notes: [best.a.note, best.u.note, best.n.note].filter(Boolean),
  };
}

// --------------------------------------------------------------- the solver

const whole = (v) => (Number.isInteger(v) ? 1 : 0);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/**
 * Pick one reading per field so that as many of the page's own arithmetic relations hold as
 * possible. Returns { pick, relations, ambiguous }.
 */
function solve(F, hist, skipHistUnits) {
  const L = (k) => (F[k] && F[k].length ? F[k].slice(0, 6) : [null]);
  const sums = hist && hist.length && hist.every((h) => h.reconciled)
    ? { amount: hist.reduce((a, h) => a + h.amount, 0), units: hist.every((h) => h.units !== null) ? hist.reduce((a, h) => a + h.units, 0) : null, n: hist.length }
    : null;

  // Relations over (units, nav, avg, cur, inv, ret, pct, short, long). Each returns undefined
  // when it cannot be evaluated, true / false otherwise. Weights: page figures 10, purchase list 4.
  const cap = (tol, target) => Math.min(tol, Math.max(1.1, 0.003 * Math.abs(target)));
  const RELATIONS = [
    ['value', 10, (v) => (v.units != null && v.nav != null && v.cur != null ? near(v.units * v.nav, v.cur, cap(0.6 + v.units * 0.0051 + 0.5 * whole(v.cur), v.cur)) : undefined)],
    ['returns', 10, (v) => (v.cur != null && v.inv != null && v.ret != null ? near(v.cur - v.inv, v.ret, 0.03 + (whole(v.cur) && whole(v.inv) ? 1 : 0)) : undefined)],
    ['returnsPct', 10, (v) => (v.inv && v.ret != null && v.pct != null ? near((v.ret / v.inv) * 100, v.pct, 0.03 + (whole(v.inv) ? 100 / v.inv : 0)) : undefined)],
    ['cost', 10, (v) => (v.units != null && v.avg != null && v.inv != null ? near(v.units * v.avg, v.inv, cap(0.6 + v.units * 0.0051 + whole(v.inv), v.inv)) : undefined)],
    ['split', 10, (v) => (v.short != null && v.long != null && v.cur != null ? near(v.short + v.long, v.cur, 1.1 + 0.0005 * v.cur) : undefined)],
    ['historyCost', 4, (v) => (sums && v.inv != null ? near(sums.amount, v.inv, 1.1 + v.inv * 0.0006) : undefined)],
    ['historyUnits', 4, (v) => (sums && !skipHistUnits && sums.units !== null && v.units != null ? near(sums.units, v.units, 0.002 + sums.n * 0.001) : undefined)],
  ];

  const keys = ['units', 'nav', 'avg', 'cur', 'inv', 'ret', 'pct', 'short', 'long'];
  const lists = keys.map(L);
  let best = null;
  const ties = [];
  const v = {};
  const walk = (i, cost) => {
    if (i === keys.length) {
      let score = 0;
      const results = {};
      RELATIONS.forEach(([name, w, fn]) => { const r = fn(v); results[name] = r; if (r === true) score += w; });
      score -= cost * 0.01;
      if (!best || score > best.score + 1e-9) { best = { score, cost, pick: { ...v }, results, picked: keys.map((k, j) => lists[j][idx[j]]) }; ties.length = 0; ties.push(best); }
      else if (Math.abs(score - best.score) <= 1e-9) ties.push({ pick: { ...v } });
      return;
    }
    lists[i].forEach((r, j) => { idx[i] = j; v[keys[i]] = r ? r.value : null; walk(i + 1, cost + (r ? r.cost : 0)); });
  };
  const idx = [];
  walk(0, 0);

  // Ambiguous when another reading scores the same but disagrees on the figures that matter.
  const ambiguous = ties.some((t) => ['units', 'cur', 'inv', 'nav'].some((k) => t.pick[k] !== best.pick[k]));
  return { best, ambiguous, relations: RELATIONS, sums };
}

// ---------------------------------------------------------------- analysis

function analyzeFundScreenshot(input) {
  const lines = H.toLines(input);
  const allRows = toRows(lines);
  const hi = allRows.findIndex((r) => HEADER.test(r.text));
  let rows = hi >= 0 ? allRows.slice(hi + 1) : allRows;
  if (hi >= 0) {
    // OCR sometimes glues the screen title and the first line of the name together: keep the rest.
    const rest = allRows[hi].text.replace(/^\W*(?:[A-Za-z]\s+)?(?:holding|investment|fund|scheme|folio)\s*details\s*/i, '').trim();
    if (/[A-Za-z]{3}/.test(rest)) rows = [{ text: rest, items: [{ text: rest }] }].concat(rows);
  }
  const stopAt = rows.findIndex((r) => STOP.test(r.text));
  const body = stopAt >= 0 ? rows.slice(0, stopAt) : rows;

  const raw = {};
  body.forEach((row, i) => {
    const key = labelOf(row.text);
    if (!key || raw[key]) return;
    const re = LABELS.find((l) => l[0] === key)[1];
    if (key === 'folio') { const m = row.text.match(/folio\W*(?:n[o0]\b\W*)?(\d[\d/-]{4,})/i); if (m) raw.folio = m[1]; return; }
    raw[key] = tokensFor(body, i, re, key === 'short' || key === 'long');
  });
  // "Current  Invested" side by side, with both figures on the row below.
  const side = body.findIndex((r) => /^cu?rr?ent\b.*\binvested\b/i.test(r.text));
  if (side >= 0 && body[side + 1]) {
    const t = tokensIn(body[side + 1].text);
    if (t.length >= 2) { raw.current = [t[0]]; raw.invested = [t[1]]; }
  }
  if (!raw.folio) {
    const fr = allRows.find((r) => /folio/i.test(r.text));
    const m = fr && fr.text.match(/folio\W*(?:n[o0]\b\W*)?(\d[\d/-]{4,})/i);
    if (m) raw.folio = m[1];
  }

  const F = {
    units: [], nav: first(raw.nav, 'nav'), avg: first(raw.avgNav, 'nav'),
    cur: first(raw.current, 'money'), inv: first(raw.invested, 'money'),
    ret: bothSigns(first(raw.returns, 'money')),
    pct: raw.returns && raw.returns[1] ? bothSigns([{ value: raw.returns[1].neg ? -asMoney(raw.returns[1].raw) : asMoney(raw.returns[1].raw), cost: 0, note: null }]) : [],
    short: first(raw.short, 'money'), long: first(raw.long, 'money'),
  };
  // "Redeemable units 19.979 / 55.048": every number on the line is a candidate for the unit count.
  (raw.units || []).forEach((t) => readings(t.raw, 'unit').forEach((r) => { if (!F.units.find((x) => x.value === r.value)) F.units.push(r); }));

  // Purchases.
  const rawHist = findHistory(allRows);
  const historyUnsupported = !!(rawHist && rawHist.unsupported);
  const hist = Array.isArray(rawHist) ? rawHist.map(solvePurchase) : null;
  const histOk = !!(hist && hist.length && hist.every((h) => h && h.reconciled));

  // Units missing but the purchase list is readable: the units are the sum of the purchases' units.
  let unitsFromHistory = false;
  if (!F.units.length && histOk && hist.every((h) => h.units !== null)) {
    F.units = [{ value: Math.round(hist.reduce((a, h) => a + h.units, 0) * 1000) / 1000, cost: 0.5, note: null }];
    unitsFromHistory = true;
  }

  const derived = new Set();

  const { best, ambiguous, relations, sums } = solve(F, histOk ? hist : null, unitsFromHistory);
  const p = best.pick;

  // A figure the OCR skipped is worked out from the others, using the values the solver settled on.
  // Such a figure cannot confirm anything, and is never shown as verified.
  const fill = (key, calc) => {
    if (p[key] !== null && p[key] !== undefined) return;
    const val = calc();
    if (val !== null && Number.isFinite(val)) { p[key] = val; derived.add(key); }
  };
  fill('cur', () => (p.units != null && p.nav != null ? Calc.round2(p.units * p.nav) : null));
  fill('inv', () => (p.cur != null && p.ret != null ? Calc.round2(p.cur - p.ret) : null));
  fill('nav', () => (p.cur != null && p.units ? Math.round((p.cur / p.units) * 10000) / 10000 : null));
  fill('units', () => (p.cur != null && p.nav ? Math.round((p.cur / p.nav) * 1000) / 1000 : null));

  // ----- checks (what was confirmed, what disagreed)
  const warnings = [];
  const checks = [];
  const add = (id, ok, pass, fail) => checks.push({ id, ok, text: ok ? pass : fail });
  const used = (k) => (derived.has(k) ? null : p[k]);
  const doable = (name) => best.results[name] !== undefined;
  const R = best.results;
  const skipDerived = (...ks) => ks.some((k) => derived.has(k));
  if (doable('value') && !skipDerived('units', 'nav', 'cur')) {
    add('value', R.value, `Units × NAV = current value (${money(p.units * p.nav, true)})`,
      `Units ${p.units} × NAV ${money(p.nav, true)} = ${money(p.units * p.nav, true)}, but the screen shows current value ${money(p.cur, true)}`);
  }
  if (doable('returns') && !skipDerived('cur', 'inv')) {
    add('returns', R.returns, `Current − invested = returns (${money(p.cur - p.inv, true)})`,
      `Current − invested is ${money(p.cur - p.inv, true)}, but returns read ${money(p.ret, true)}`);
  }
  if (doable('returnsPct')) {
    const pc = (p.ret / p.inv) * 100;
    add('returnsPct', R.returnsPct, `Returns % matches (${pc.toFixed(2)}%)`,
      `Returns of ${money(p.ret, true)} on ${money(p.inv, true)} is ${pc.toFixed(2)}%, but the screen shows ${p.pct}%`);
  }
  if (doable('cost') && !skipDerived('units', 'inv')) {
    add('cost', R.cost, `Units × average NAV = invested (${money(p.units * p.avg, true)})`,
      `Units ${p.units} × average NAV ${money(p.avg, true)} = ${money(p.units * p.avg, true)}, but invested is ${money(p.inv, true)}`);
  }
  if (doable('split')) {
    add('split', R.split, `Short-term + long-term = current value (${money(p.short + p.long, true)})`,
      `Short-term + long-term is ${money(p.short + p.long, true)}, but current value is ${money(p.cur, true)}`);
  }
  const mainFailed = checks.filter((c) => !c.ok).length;

  // The purchase list supports the figures; if it does not add up the screenshot may simply be
  // cut off, which is not a reason to doubt the figures.
  let historyImported = false;
  if (historyUnsupported) {
    warnings.push('The transaction history includes redemptions or switches, so purchases were not imported.');
  } else if (hist && hist.length) {
    if (!histOk) {
      warnings.push('Some purchases in the transaction history could not be read reliably, so purchases were not imported.');
    } else {
      const okCost = R.historyCost !== false;
      const okUnits = R.historyUnits !== false;
      if (R.historyCost !== undefined) add('historyCost', R.historyCost, `The ${hist.length} purchases add up to the invested amount (${money(sums.amount, true)})`, `The purchases add up to ${money(sums.amount, true)}, but invested is ${money(p.inv, true)}`);
      if (R.historyUnits !== undefined) add('historyUnits', R.historyUnits, `The ${hist.length} purchases add up to ${Math.round(sums.units * 1000) / 1000} units`, `The purchases add up to ${Math.round(sums.units * 1000) / 1000} units, but the screen shows ${p.units}`);
      historyImported = okCost && okUnits && (R.historyCost !== undefined || R.historyUnits !== undefined);
      if (!historyImported) {
        warnings.push('The purchase list does not add up to the figures above. The screenshot may be cut off, so purchases were not imported. Scroll so the whole Transaction history is visible and import again.');
      }
    }
  }

  // Everything that was changed from what the OCR printed.
  const repairs = [];
  best.picked.forEach((r) => { if (r && r.note) repairs.push({ note: r.note }); });
  if (histOk) hist.forEach((h) => h.notes.forEach((n) => repairs.push({ note: n })));
  if (repairs.length) warnings.push(`Corrected ${repairs.length} number${repairs.length > 1 ? 's' : ''} where the ₹ sign was read as a digit (${repairs.slice(0, 6).map((r) => r.note).join(', ')}${repairs.length > 6 ? ', …' : ''}).`);
  checks.filter((c) => !c.ok).forEach((c) => warnings.push(c.text));
  if (ambiguous) warnings.push('More than one reading of the units or amounts fits equally well. Compare with your screenshot.');
  if (unitsFromHistory) warnings.push('Units were not readable, so they were taken from the sum of your purchases.');
  if (derived.size) warnings.push(`${[...derived].map((k) => ({ cur: 'Current value', inv: 'Invested amount', nav: 'NAV', units: 'Units' }[k])).join(', ')} could not be read, so it was worked out from the other figures.`);

  const mainChecks = checks.filter((c) => !c.id.startsWith('history'));
  const passed = mainChecks.filter((c) => c.ok).length;
  let confidence = mainFailed > 0 || ambiguous || derived.size > 0 ? 'review' : passed >= 3 ? 'verified' : 'low';
  if (confidence === 'low') warnings.push('Too few figures to cross-check. Compare with your screenshot.');

  const name = findName(body);
  const missing = [];
  if (!name) missing.push('fund name');
  if (p.inv === null || p.inv === undefined) missing.push('invested amount');

  const dates = historyImported ? hist.map((h) => h.date).filter(Boolean).sort() : [];
  return {
    kind: 'mf',
    rows: allRows.map((r) => r.text),
    consistentLots: 0,
    lots: [],
    ok: missing.length === 0,
    missing,
    fields: {
      name,
      current: p.cur, invested: p.inv, returns: p.ret, returnsPct: p.pct,
      xirr: raw.xirr && raw.xirr.length ? raw.xirr[0].neg ? -asMoney(raw.xirr[0].raw) : asMoney(raw.xirr[0].raw) : null,
      units: p.units, nav: p.nav, avgNav: p.avg, folio: raw.folio || null,
      startDate: dates.length ? dates[0] : null,
    },
    history: historyImported ? hist.map((h) => ({ date: h.date, amount: h.amount, units: h.units, price: h.price })) : [],
    checks,
    warnings,
    repairs,
    confidence,
    used,
  };
}

/** Mutual fund holding (the shape the Funds tab stores) from an analysis. */
function toFundHolding(a) {
  const f = a.fields;
  const item = { scheme: f.name, invested: f.invested };
  if (f.units !== null && f.units !== undefined) item.units = f.units;
  if (f.nav !== null && f.nav !== undefined) item.nav = f.nav;
  if (f.folio) item.folio = f.folio;
  if (f.startDate) item.startDate = f.startDate; // earliest purchase, when the purchase list reconciles
  // The purchase list is kept only when it adds up to the units and the invested amount.
  if (a.history && a.history.length) {
    item.lots = a.history.map((h) => ({
      amount: h.amount,
      ...(h.units !== null ? { units: h.units } : {}),
      ...(h.price !== null ? { price: h.price } : {}),
      ...(h.date ? { date: h.date } : {}),
    }));
  }
  return item;
}

module.exports = { analyzeFundScreenshot, toFundHolding, readings, tokensIn, asMoney, bothSigns, printedDecimals };
