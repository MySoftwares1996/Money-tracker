'use strict';
/*
 * Refresh prices for the whole portfolio. Pure and testable: `fetchFn` is injectable.
 * Returns what to change; the store applies it. One failure never stops the others.
 *
 *   stocks  -> currentPrice, plus `symbol` and `priceDate` remembered on the holding
 *   funds   -> nav, plus `schemeCode`, `schemeName` and `navDate` remembered on the holding
 *   metals  -> settings goldRate / silverRate / platinumRate (rupees per gram of pure metal)
 */
const M = require('./marketPrices');
const { isoDate } = require('./format');   // the phone's own date: toISOString() is UTC, so before 5:30 am in India it gave yesterday

/** A screen title glued on by an older import ("f Investment details HDFC Mid Cap …") is not part of the name. */
const cleanScheme = (n) => String(n || '').replace(/^\W*(?:[A-Za-z]\s+)?(?:holding|investment|fund|scheme|folio)\s+details\s*/i, '').trim();

/** What a unit of this fund cost you: the middle purchase NAV, else the saved NAV. */
function referenceNav(it) {
  const prices = (Array.isArray(it.lots) ? it.lots : []).map((l) => Number(l.price)).filter((x) => x > 0).sort((a, b) => a - b);
  if (prices.length) return prices[Math.floor(prices.length / 2)];
  return Number(it.nav) > 0 ? Number(it.nav) : null;
}

const LINK_KEYS = ['prevPrice', 'prevNav', 'priceIssue', 'symbolAuto', 'symbol', 'schemeCode', 'schemeName', 'priceDate', 'navDate'];

async function inBatches(list, size, fn) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(...(await Promise.all(list.slice(i, i + size).map(fn))));
  return out;
}

/** which: any of 'stocks', 'mf', 'metals'. Resolves to { patches, settings, updated, failed, skipped }. */
async function refreshPrices(state, { which = ['stocks', 'mf', 'metals'], fetchFn, today = isoDate(new Date()) } = {}) {
  const patches = []; const failed = []; let updated = 0; let settings = null;

  const stale = [];
  const dayMs = 864e5;
  if (which.includes('stocks')) {
    await inBatches((state.holdings.stocks || []).filter((x) => x.priceMode !== 'Manual only'), 4, async (it) => {
      try {
        // A price far from the one already saved, soon after it was saved, means the wrong listing was matched.
        const saved = Number(it.currentPrice) > 0 ? Number(it.currentPrice) : null;
        const ageDays = (Date.parse(today) - Date.parse(String(it.priceDate || it.updatedAt || it.createdAt || '').slice(0, 10))) / dayMs;
        // A ticker the user typed is trusted; only a symbol the app found by itself is double-checked.
        const typed = !!it.symbol && !it.symbolAuto;
        const guard = !typed && saved !== null && Number.isFinite(ageDays) && ageDays <= 7;
        const fits = (price) => !guard || Math.abs(price / saved - 1) <= 0.15;
        let chosen = null; let rejected = null;
        const tryQuote = async (symbol) => {
          const q = await M.stockQuote(symbol, fetchFn);
          if (fits(q.price)) chosen = q; else rejected = rejected || q;
        };
        // A bare ticker on a stock whose Exchange is BSE is the BSE listing (SHRAITECH -> SHRAITECH.BO).
        const bse = (sym) => (it.exchange === 'BSE' && !/\.(NS|BO)$/i.test(String(sym).trim()) ? `${String(sym).trim().toUpperCase().replace(/\s+/g, '')}.BO` : sym);
        // The Price symbol may list several candidates ("543976.BO, SHRAAITECH.BO"); the first that answers is used.
        const candidates = it.symbol ? String(it.symbol).split(/[\s,;]+/).filter(Boolean).map(bse) : [M.toSymbol(it.name)].filter(Boolean);
        let firstError = null;
        for (const c of candidates) {
          try { await tryQuote(c); if (chosen) break; } catch (e) { firstError = firstError || e; }
        }
        if (!chosen && it.symbol && !rejected) throw firstError || new Error('no price');
        if (!chosen && !it.symbol) {
          for (const c of await M.findStocks(it.name, fetchFn)) { await tryQuote(c.symbol); if (chosen) break; }
        }
        if (!chosen && it.symbol && rejected) {
          for (const c of await M.findStocks(it.name, fetchFn)) { if (c.symbol !== it.symbol) { await tryQuote(c.symbol); if (chosen) break; } }
        }
        if (!chosen) throw new Error(rejected ? `price ${rejected.price} (${rejected.symbol}) is far from your saved ${saved}. Check the Price symbol` : 'symbol not found. Open the stock, tap Edit and enter its NSE ticker under Price symbol');
        const day = (chosen.time || today).slice(0, 10);
        if ((Date.parse(today) - Date.parse(day)) / dayMs > 4) stale.push({ name: it.name, day });
        patches.push({ catId: 'stocks', id: it.id, patch: { currentPrice: chosen.price, prevPrice: chosen.prevClose || undefined, priceIssue: undefined, symbol: chosen.symbol, priceDate: day, ...(typed ? {} : { symbolAuto: true }) } });
        updated += 1;
      } catch (e) {
        const why = /404/.test(e.message) && it.symbol ? `no live quote for ${it.symbol}. Try its 6-digit BSE code (like 500325), or set Live price to Manual only` : e.message;
        failed.push({ name: it.name, why });
        patches.push({ catId: 'stocks', id: it.id, patch: { priceIssue: true } });
      }
    });
  }

  if (which.includes('mf')) {
    await inBatches(state.holdings.mf || [], 4, async (it) => {
      try {
        const scheme = cleanScheme(it.scheme);
        const ref = referenceNav(it);
        // A NAV far from what this fund has cost per unit means the wrong scheme was matched.
        const plausible = (nav) => !ref || (nav / ref >= 0.25 && nav / ref <= 4);
        let chosen = null; let rejected = null;
        // A saved code for the other plan type (Direct vs Regular) than the one held is dropped and re-matched.
        const wantsDirect = /direct/i.test(scheme); const savedName = String(it.schemeName || '');
        const planOk = !savedName || (wantsDirect ? !/regular/i.test(savedName) : !/direct/i.test(savedName));
        if (it.schemeCode && planOk) {
          try { const n = await M.fundNav(it.schemeCode, fetchFn); if (plausible(n.nav)) chosen = { n, code: String(it.schemeCode), name: it.schemeName }; else rejected = n; } catch (e) { rejected = rejected || null; }
        }
        if (!chosen) {
          for (const hit of await M.findFunds(scheme, fetchFn)) {
            const n = await M.fundNav(hit.schemeCode, fetchFn);
            if (plausible(n.nav)) { chosen = { n, code: hit.schemeCode, name: hit.schemeName }; break; }
            rejected = rejected || n;
          }
        }
        if (!chosen) throw new Error(rejected ? `matched a fund with NAV ${rejected.nav}, which does not fit your purchases (about ${Math.round(ref)}). Enter its AMFI scheme code` : 'fund not found by name. Enter its AMFI scheme code');
        patches.push({ catId: 'mf', id: it.id, patch: { ...(scheme !== it.scheme ? { scheme } : {}), nav: chosen.n.nav, priceIssue: undefined, prevNav: chosen.n.prevNav || undefined, schemeCode: chosen.code, schemeName: chosen.name || chosen.n.name || undefined, navDate: chosen.n.date || today } });
        updated += 1;
      } catch (e) { failed.push({ name: it.scheme, why: e.message }); patches.push({ catId: 'mf', id: it.id, patch: { priceIssue: true } }); }
    });
  }

  if (which.includes('metals') && (state.holdings.metals || []).length) {
    try {
      const adj = {};
      [['gold', 'goldAdjust'], ['silver', 'silverAdjust'], ['platinum', 'platinumAdjust']].forEach(([m, k]) => {
        const v = state.settings && state.settings[k];
        if (v !== '' && v !== undefined && v !== null && Number.isFinite(Number(v))) adj[m] = Number(v);
      });
      const r = await M.metalRates({ fetchFn, adjustPct: { ...M.DEFAULT_ADJUST, ...adj } });
      const s = {};
      [['gold', 'goldRate'], ['silver', 'silverRate'], ['platinum', 'platinumRate']].forEach(([m, key]) => {
        if (r[m] && r[m].perGram > 0) { s[key] = r[m].perGram; updated += 1; } else failed.push({ name: m[0].toUpperCase() + m.slice(1), why: (r[m] && r[m].error) || 'no rate' });
      });
      if (Object.keys(s).length) { s.ratesSource = [...new Set(['gold', 'silver', 'platinum'].map((m) => r[m] && r[m].source).filter(Boolean))].join(' + '); settings = s; }
    } catch (e) { failed.push({ name: 'Gold / silver rates', why: e.message }); }
  }

  return { patches, settings, updated, failed, stale };
}

/** Apply a refresh result to a state (pure). */
function applyRefresh(state, res, now = new Date().toISOString()) {
  const holdings = { ...state.holdings };
  res.patches.forEach(({ catId, id, patch }) => {
    holdings[catId] = holdings[catId].map((x) => (x.id === id ? { ...x, ...patch, updatedAt: now } : x));
  });
  let settings = res.settings ? { ...state.settings, ...res.settings, ratesUpdated: now.slice(0, 10) } : state.settings;
  if (res.updated > 0) settings = { ...settings, pricesUpdated: now };
  return { ...state, holdings, settings };
}

module.exports = { refreshPrices, applyRefresh, LINK_KEYS, cleanScheme };
