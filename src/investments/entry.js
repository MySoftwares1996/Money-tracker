'use strict';
/*
 * "New entry": record a buy, SIP or sell of a stock or mutual fund and apply it to the holding.
 * Pure logic with no React Native imports so it can be unit tested in Node.
 *
 * An entry is { type, assetClass, holdingId?, name?, account, amount, units?, price?, date, notes? }
 *   type        'buy' | 'sip' | 'sell'
 *   assetClass  'stocks' | 'mf'
 *   amount      total money paid (buy, sip) or received (sell)
 *   units       optional; worked out from amount ÷ price when blank
 *   price       share price / NAV on that date; also becomes the holding's current price
 */
const Calc = require('./calc');

const TYPES = ['Buy', 'SIP', 'Sell'];
const ASSET_CLASSES = ['Stock', 'Mutual fund'];
const DEFAULT_ACCOUNTS = ['Daily Expenses', 'Savings account', 'Cash'];

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const round = (v, d) => { const f = Math.pow(10, d); return Math.round(v * f + 1e-9) / f; };

function uid() { return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

/** Sort lots oldest first (undated lots count as oldest). */
function oldestFirst(lots) {
  return lots.slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
}

/** Purchase lots of a stock, seeding one from plain quantity and average price when none exist. */
function lotsOf(h) {
  const lots = Calc.stockLots(h).map((l) => ({ qty: l.qty, price: l.price, ...(l.date ? { date: l.date } : {}) }));
  if (lots.length) return lots;
  if (Calc.num(h.qty) > 0) return [{ qty: Calc.num(h.qty), price: Calc.num(h.avgPrice), ...(h.buyDate ? { date: h.buyDate } : {}) }];
  return [];
}

function withLots(h, lots) {
  const t = Calc.lotTotals(lots.map((l) => ({ qty: l.qty, price: l.price, date: l.date || null })));
  const dates = lots.map((l) => l.date).filter(Boolean).sort();
  const next = { ...h, lots, qty: t.qty, avgPrice: t.avgPrice, updatedAt: new Date().toISOString() };
  if (dates.length) next.buyDate = dates[0];
  return next;
}

/** Take `units` off a fund's purchases, oldest first; a part-sold purchase keeps its share of the amount. */
function reduceFundLots(lots, units) {
  let left = units;
  const out = [];
  oldestFirst(lots).forEach((l) => {
    if (l.units === undefined || l.units === null || left <= 1e-9) { out.push(l); return; }
    const take = Math.min(l.units, left);
    left -= take;
    if (l.units - take > 1e-9) out.push({ ...l, units: round(l.units - take, 4), amount: round(l.amount * ((l.units - take) / l.units), 2) });
  });
  return out;
}

/** Validate and apply an entry. Returns { state } or { error }. */
function applyEntry(state, entry) {
  const type = entry.type;
  const cls = entry.assetClass;
  if (!['buy', 'sip', 'sell'].includes(type)) return { error: 'Choose a type.' };
  if (!['stocks', 'mf'].includes(cls)) return { error: 'Choose an asset class.' };
  const sell = type === 'sell';
  const amount = Calc.num(entry.amount);
  if (!(amount > 0)) return { error: 'Enter the total amount.' };

  const list = state.holdings[cls];
  let holding = entry.holdingId ? list.find((h) => h.id === entry.holdingId) : null;
  const titleKey = cls === 'stocks' ? 'name' : 'scheme';
  const name = String(entry.name || (holding && holding[titleKey]) || '').trim();
  if (!holding && name) holding = list.find((h) => norm(h[titleKey]) === norm(name)) || null;
  if (!holding && !name) return { error: cls === 'stocks' ? 'Choose or enter the stock.' : 'Choose or enter the fund.' };
  if (sell && !holding) return { error: 'You can only sell something you hold.' };

  const priceGiven = Calc.has(entry.price) && Calc.num(entry.price) > 0;
  let price = priceGiven ? Calc.num(entry.price) : null;
  let units = Calc.has(entry.units) && Calc.num(entry.units) > 0 ? Calc.num(entry.units) : null;
  if (units === null && price) units = round(amount / price, 4);
  if (price === null && units) price = round(amount / units, 4);

  const date = entry.date && Calc.toDate(entry.date) ? entry.date : null;
  let holdings = state.holdings[cls];
  let holdingId;

  if (cls === 'stocks') {
    if (!units) return { error: 'Enter the units or the share price.' };
    if (!sell) {
      const base = holding ? lotsOf(holding) : [];
      const lots = base.concat([{ qty: units, price: round(amount / units, 4), ...(date ? { date } : {}) }]);
      const next = withLots(holding || { id: uid(), name, exchange: 'NSE', createdAt: new Date().toISOString() }, lots);
      if (priceGiven) next.currentPrice = price;
      holdingId = next.id;
      holdings = holding ? holdings.map((h) => (h.id === holding.id ? next : h)) : holdings.concat([next]);
    } else {
      const held = lotsOf(holding);
      const total = held.reduce((a, l) => a + l.qty, 0);
      if (units > total + 1e-9) return { error: `You hold ${round(total, 4)} units, so you cannot sell ${units}.` };
      let left = units;
      const remaining = [];
      oldestFirst(held).forEach((l) => {
        if (left <= 1e-9) { remaining.push(l); return; }
        const take = Math.min(l.qty, left);
        left -= take;
        if (l.qty - take > 1e-9) remaining.push({ ...l, qty: round(l.qty - take, 4) });
      });
      holdingId = holding.id;
      if (!remaining.length) holdings = holdings.filter((h) => h.id !== holding.id);
      else {
        const next = withLots(holding, remaining);
        if (priceGiven) next.currentPrice = price;
        holdings = holdings.map((h) => (h.id === holding.id ? next : h));
      }
    }
  } else {
    // Mutual fund
    const base = holding || { id: uid(), scheme: name, createdAt: new Date().toISOString() };
    const heldUnits = Calc.has(base.units) ? Calc.num(base.units) : 0;
    const invested = Calc.num(base.invested);
    let next;
    if (!sell) {
      next = { ...base, invested: round(invested + amount, 2), updatedAt: new Date().toISOString() };
      if (units) next.units = round(heldUnits + units, 4);
      if (priceGiven) next.nav = price;
      if (date && !next.startDate) next.startDate = date;
      if (type === 'sip' && !next.mode) next.mode = 'SIP';
      next.lots = (Array.isArray(base.lots) ? base.lots : []).concat([{
        amount: round(amount, 2), ...(units ? { units } : {}), ...(price ? { price } : {}), ...(date ? { date } : {}),
      }]);
      holdingId = next.id;
      holdings = holding ? holdings.map((h) => (h.id === holding.id ? next : h)) : holdings.concat([next]);
    } else {
      holdingId = base.id;
      if (heldUnits > 0) {
        if (!units) return { error: 'Enter the units sold, or the NAV.' };
        if (units > heldUnits + 1e-9) return { error: `You hold ${round(heldUnits, 4)} units, so you cannot sell ${units}.` };
        const keep = (heldUnits - units) / heldUnits;
        next = { ...base, units: round(heldUnits - units, 4), invested: round(invested * keep, 2), updatedAt: new Date().toISOString() };
        if (priceGiven) next.nav = price;
        if (Array.isArray(base.lots) && base.lots.length) next.lots = reduceFundLots(base.lots, units);
        holdings = next.units <= 0.0001 ? holdings.filter((h) => h.id !== base.id) : holdings.map((h) => (h.id === base.id ? next : h));
      } else {
        // No unit count on record: reduce the invested amount by what was sold.
        const left = Math.max(0, invested - amount);
        next = { ...base, invested: round(left, 2), updatedAt: new Date().toISOString() };
        holdings = left <= 0.005 ? holdings.filter((h) => h.id !== base.id) : holdings.map((h) => (h.id === base.id ? next : h));
      }
    }
  }

  const account = String(entry.account || '').trim();
  const known = (state.settings.accounts || []).map((a) => a.toLowerCase());
  const tx = {
    id: uid(), type, assetClass: cls, holdingId, name: name || (holding && holding[titleKey]) || '',
    account, amount: round(amount, 2), units, price, date, notes: String(entry.notes || '').trim() || undefined,
    createdAt: new Date().toISOString(),
  };
  return {
    state: {
      ...state,
      settings: { ...state.settings, accounts: account && !known.includes(account.toLowerCase()) ? (state.settings.accounts || []).concat([account]) : state.settings.accounts },
      holdings: { ...state.holdings, [cls]: holdings },
      transactions: [tx].concat(state.transactions || []),
    },
    transaction: tx,
  };
}

module.exports = { applyEntry, TYPES, ASSET_CLASSES, DEFAULT_ACCOUNTS };
