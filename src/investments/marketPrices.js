'use strict';
/*
 * Live prices with no key and no account: mutual-fund NAV (mfapi.in, AMFI data), stocks (Yahoo Finance chart feed)
 * and gold / silver / platinum (gold-api.com, Yahoo futures fallback; rupee rate from Yahoo or Frankfurter).
 * Pure logic: every function takes an optional `fetchFn` so tests never touch the network.
 *
 * The app sends only a fund name / scheme code, a ticker, or nothing at all (metals).
 */

const GRAMS_PER_OUNCE = 31.1035;
const TIMEOUT_MS = 12000;
const YAHOO = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';

const METALS = {
  gold: { goldApi: 'XAU', yahoo: 'GC=F', range: [100, 100000] },
  silver: { goldApi: 'XAG', yahoo: 'SI=F', range: [1, 5000] },
  platinum: { goldApi: 'XPT', yahoo: 'PL=F', range: [100, 50000] },
};
/** Default India adjustment (import duty and margin) over the world price, per cent. */
const DEFAULT_ADJUST = { gold: 6, silver: 6, platinum: 0 };

const round2 = (n) => Math.round(n * 100) / 100;

function makeGet(fetchFn) {
  const f = fetchFn || (typeof fetch === 'function' ? fetch : null);
  return async function getJson(url, headers) {
    if (!f) throw new Error('No network available');
    let t;
    const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timed out')), TIMEOUT_MS); });
    try {
      const res = await Promise.race([f(url, { method: 'GET', headers: { Accept: 'application/json', ...(headers || {}) } }), timeout]);
      if (res.ok === false) throw new Error(`answered ${res.status}`);
      return JSON.parse(await res.text());
    } finally { clearTimeout(t); }
  };
}

function makeYahoo(getJson) {
  return async (path) => {
    let last;
    for (const host of YAHOO) { try { return await getJson(host + path, { 'User-Agent': UA }); } catch (e) { last = e; } }
    throw last || new Error('Yahoo did not answer');
  };
}

/* ---------------------------------------------------------------- funds -- */

const navDate = (s) => { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(s || '')); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };

const STOP = new Set(['fund', 'plan', 'option', 'scheme', 'the', 'of', 'and', 'a', 'mutual', 'fof', 'india']);
const words = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean);
/** Brackets hold former names ("(erstwhile Bluechip Fund)"), which are not part of what the fund is. */
const keyWords = (s) => words(String(s || '').replace(/\([^)]*\)/g, ' ')).filter((w) => !STOP.has(w));
const NEUTRAL = new Set(['direct', 'growth', 'regular', 'option', 'plan']);

/**
 * How well a scheme name matches the name the user holds, 0..1.
 * Every distinctive word of the held name must be present, and the scheme may not add distinctive words of its own
 * ("Large Cap" is not "Large & Mid Cap"). Direct beats Regular and Growth beats IDCW / dividend unless the held name says otherwise.
 */
function fundScore(held, candidate) {
  const q = keyWords(held); const c = new Set(keyWords(candidate));
  if (!q.length) return 0;
  const cover = q.filter((w) => c.has(w)).length / q.length;
  const qs = new Set(q);
  const extra = [...c].filter((w) => !qs.has(w) && !NEUTRAL.has(w) && !['idcw', 'dividend', 'payout', 'reinvestment', 'bonus'].includes(w)).length;
  let score = 0.8 * cover + 0.2 - 0.5 * extra;
  const bad = (w) => c.has(w) && !qs.has(w);
  if (bad('idcw') || bad('dividend') || bad('payout') || bad('reinvestment') || bad('bonus')) score -= 0.25;
  // The plan type follows what is held: a name with "Direct" means Direct; without it, the Regular plan
  // (whose NAV is lower than the Direct plan's, so mixing them up misstates the value).
  const wantsDirect = qs.has('direct');
  const candDirect = c.has('direct') && !c.has('regular');
  const candRegular = c.has('regular') || !c.has('direct');
  if (wantsDirect) { if (candDirect) score += 0.04; else score -= 0.15; } else if (candDirect) score -= 0.15; else if (candRegular) score += 0.02;
  if (c.has('growth')) score += 0.04;
  return Math.max(0, Math.min(1, score));
}

/** Acceptable schemes for a held name from a search list, best first. */
function rankFunds(held, list) {
  const hw = keyWords(held);
  return (list || []).map((x) => {
    const cw = new Set(keyWords(x.schemeName));
    const cover = hw.filter((w) => cw.has(w)).length / Math.max(1, hw.length);
    return { schemeCode: String(x.schemeCode), schemeName: x.schemeName, score: fundScore(held, x.schemeName), cover };
  }).filter((x) => x.cover >= 0.8 && x.score >= 0.6).sort((a, b) => b.score - a.score);
}
const bestFund = (held, list) => rankFunds(held, list)[0] || null;

/** Acceptable schemes for a held name, best first (searches with 4, 3 then 2 words). */
async function findFunds(name, fetchFn) {
  const getJson = makeGet(fetchFn);
  const ws = words(String(name || '').replace(/\([^)]*\)/g, ' ')).filter((w) => !['direct', 'growth', 'plan'].includes(w));
  const seen = new Map();
  for (const n of [4, 3, 2]) {
    if (ws.length < Math.min(n, 2)) continue;
    let list;
    try { list = await getJson(`https://api.mfapi.in/mf/search?q=${encodeURIComponent(ws.slice(0, n).join(' '))}`); } catch (e) { continue; }
    rankFunds(name, Array.isArray(list) ? list : []).forEach((x) => { if (!seen.has(x.schemeCode)) seen.set(x.schemeCode, x); });
    if (seen.size) break;
  }
  return [...seen.values()].sort((a, b) => b.score - a.score).slice(0, 3);
}
async function findFund(name, fetchFn) { return (await findFunds(name, fetchFn))[0] || null; }

/** Latest NAV for a scheme code: { code, name, nav, date, prevNav, changePct }. */
async function fundNav(code, fetchFn) {
  const body = await makeGet(fetchFn)(`https://api.mfapi.in/mf/${encodeURIComponent(code)}`);
  const rows = (Array.isArray(body && body.data) ? body.data : []).filter((r) => Number(r && r.nav) > 0);
  if (!rows.length) throw new Error(`no NAV for ${code}`);
  const nav = Number(rows[0].nav); const prev = rows[1] ? Number(rows[1].nav) : null;
  return { code: String(code), name: (body.meta && body.meta.scheme_name) || null, nav, date: navDate(rows[0].date), prevNav: prev, changePct: prev ? round2(((nav - prev) / prev) * 100) : null };
}

/* --------------------------------------------------------------- stocks -- */

function toSymbol(text) {
  const s = String(text || '').trim().toUpperCase().replace(/\s+/g, '').replace(/^(NSE|BSE):/, '');
  if (!s || /[^A-Z0-9.&-]/.test(s)) return null;
  if (/\.(NS|BO)$/.test(s)) return s;
  return /^\d{6}$/.test(s) ? `${s}.BO` : `${s}.NS`;
}

/** BSE's own price service, for a stock Yahoo does not carry. Needs the 6-digit scrip code. */
async function bseQuote(code, fetchFn) {
  const getJson = makeGet(fetchFn);
  const body = await getJson(`https://api.bseindia.com/BseIndiaAPI/api/getScripHeaderData?Debtflag=&scripcode=${encodeURIComponent(code)}&seriesid=`,
    { Referer: 'https://www.bseindia.com/', Origin: 'https://www.bseindia.com', 'User-Agent': UA });
  const cand = [body && body.CurrRate && body.CurrRate.LTP, body && body.Header && body.Header.LTP, body && body.LTP, body && body.CurrRate && body.CurrRate.Price];
  const price = cand.map((x) => Number(String(x == null ? '' : x).replace(/,/g, ''))).find((n) => n > 0);
  if (!(price > 0)) throw new Error(`no BSE price for ${code}`);
  return { symbol: `${code}.BO`, price, time: null, changePct: null, source: 'BSE' };
}

async function stockQuote(symbolOrTicker, fetchFn) {
  const symbol = toSymbol(symbolOrTicker);
  if (!symbol) throw new Error('no symbol');
  try {
    const body = await makeYahoo(makeGet(fetchFn))(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`);
    const meta = body && body.chart && body.chart.result && body.chart.result[0] && body.chart.result[0].meta;
    const price = Number(meta && meta.regularMarketPrice);
    if (!(price > 0)) throw new Error(`no price for ${symbol}`);
    const prev = Number(meta.chartPreviousClose ?? meta.previousClose);
    const at = Number(meta.regularMarketTime);
    return { symbol, price, prevClose: prev > 0 ? prev : null, time: at > 0 ? new Date(at * 1000).toISOString() : null, changePct: prev > 0 ? round2(((price - prev) / prev) * 100) : null };
  } catch (e) {
    const m = /^(\d{6})\.BO$/.exec(symbol);
    if (!m) throw e;
    try { return await bseQuote(m[1], fetchFn); } catch (e2) { throw e; }
  }
}

/** Ways a broker's name may be searched: "Eternal (Zomato)" -> "Eternal", "Zomato", the whole name. */
function stockQueries(name) {
  const full = String(name || '').trim();
  const paren = (full.match(/\(([^)]*)\)/) || [])[1];
  const bare = full.replace(/\([^)]*\)/g, ' ').replace(/[.\u2026,]+/g, ' ').replace(/\s+/g, ' ').trim();
  const words = bare.split(' ').filter(Boolean);
  const out = [bare, paren && paren.trim(), full, words.slice(0, 2).join(' '), words[0]].filter(Boolean);
  return out.filter((q, i) => out.indexOf(q) === i);
}

/** Listings that fit a broker name, NSE first: [{ symbol, name }]. A listing must share the start of the name. */
async function findStocks(name, fetchFn) {
  const yahoo = makeYahoo(makeGet(fetchFn));
  const lead = String(name || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/)[0] || '';
  const paren = String((String(name).match(/\(([^)]*)\)/) || [])[1] || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const stems = [lead.slice(0, 5), paren.slice(0, 5)].filter((x) => x.length >= 3);
  let lastError = null;
  const found = new Map();
  for (const q of stockQueries(name)) {
    let body;
    try { body = await yahoo(`/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0&region=IN&lang=en-IN`); } catch (e) { lastError = e; continue; }
    ((body && body.quotes) || []).filter((x) => /\.(NS|BO)$/i.test(x.symbol || '') && ['EQUITY', 'ETF'].includes(String(x.quoteType || '').toUpperCase()))
      .filter((x) => { const hay = `${x.longname || ''} ${x.shortname || ''} ${x.symbol}`.toLowerCase().replace(/[^a-z0-9 ]+/g, ' '); return stems.some((st) => hay.includes(st)); })
      .forEach((x) => { if (!found.has(x.symbol)) found.set(x.symbol, { symbol: x.symbol, name: x.longname || x.shortname || x.symbol }); });
    if (found.size) break;
  }
  if (!found.size && lastError) throw lastError;
  return [...found.values()].sort((a, b) => (/\.NS$/i.test(b.symbol) ? 1 : 0) - (/\.NS$/i.test(a.symbol) ? 1 : 0)).slice(0, 4);
}
async function findStock(name, fetchFn) { return (await findStocks(name, fetchFn))[0] || null; }

/* --------------------------------------------------------------- metals -- */

async function metalUsd(metal, getJson, yahoo) {
  const m = METALS[metal];
  const ok = (n) => Number.isFinite(n) && n >= m.range[0] && n <= m.range[1];
  try {
    const b = await getJson(`https://api.gold-api.com/price/${m.goldApi}`);
    if (ok(Number(b && b.price))) return { usd: Number(b.price), source: 'gold-api.com' };
  } catch (e) { /* next source */ }
  const body = await yahoo(`/v8/finance/chart/${encodeURIComponent(m.yahoo)}?range=1d&interval=1d`);
  const price = Number(body && body.chart && body.chart.result && body.chart.result[0] && body.chart.result[0].meta.regularMarketPrice);
  if (!ok(price)) throw new Error(`no ${metal} price`);
  return { usd: price, source: 'Yahoo Finance (futures)' };
}

async function usdInr(getJson, yahoo) {
  try {
    const body = await yahoo('/v8/finance/chart/INR%3DX?range=1d&interval=1d');
    const p = Number(body && body.chart && body.chart.result && body.chart.result[0] && body.chart.result[0].meta.regularMarketPrice);
    if (p > 20 && p < 400) return p;
  } catch (e) { /* next source */ }
  const b = await getJson('https://api.frankfurter.app/latest?from=USD&to=INR');
  const r = Number(b && b.rates && b.rates.INR);
  if (!(r > 20 && r < 400)) throw new Error('no USD-INR rate');
  return r;
}

/** Rupees per gram of PURE metal, with the India adjustment: { gold, silver, platinum, usdInr } (a metal may be { error }). */
async function metalRates({ adjustPct = DEFAULT_ADJUST, fetchFn } = {}) {
  const getJson = makeGet(fetchFn); const yahoo = makeYahoo(getJson);
  const fx = await usdInr(getJson, yahoo);
  const out = { usdInr: fx };
  await Promise.all(Object.keys(METALS).map(async (metal) => {
    try {
      const u = await metalUsd(metal, getJson, yahoo);
      const adj = Number(adjustPct[metal]); const a = Number.isFinite(adj) ? adj : DEFAULT_ADJUST[metal];
      out[metal] = { perGram: round2(((u.usd * fx) / GRAMS_PER_OUNCE) * (1 + a / 100)), source: u.source, adjustPct: a };
    } catch (e) { out[metal] = { error: e.message }; }
  }));
  return out;
}

module.exports = { METALS, DEFAULT_ADJUST, fundScore, bestFund, rankFunds, findFund, findFunds, fundNav, toSymbol, stockQuote, bseQuote, findStock, findStocks, stockQueries, metalRates };
