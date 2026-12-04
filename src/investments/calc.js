/*
 * Pure valuation helpers. No React Native imports, so they run under plain Node for unit tests.
 */
'use strict';

const DAY_MS = 864e5;
const YEAR_DAYS = 365.25;

/** Purity factor relative to fine metal (24K / 999). */
const PURITY = {
  'Fine (24K / 999)': 1,
  '22K (916)': 0.916,
  '18K (750)': 0.75,
  '14K (585)': 0.585,
  'Sterling silver (925)': 0.925,
};

/** Types in the Others tab whose value can be estimated from rate + start date (compounds per year). */
const ESTIMABLE = {
  'Fixed Deposit (FD)': 4,
  'Corporate FD': 4,
  'NSC': 1,
  'KVP': 1,
  'Bonds / Debentures': 1,
  'Post Office Time Deposit': 4,
};

/** Parse a number-ish value; returns 0 for blanks / invalid input. */
function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v === undefined || v === null) return 0;
  const x = parseFloat(String(v).replace(/[,₹\s]/g, ''));
  return Number.isFinite(x) ? x : 0;
}

/** True when the value was actually supplied as a number (0 counts). */
function has(v) {
  if (v === undefined || v === null) return false;
  if (typeof v === 'number') return Number.isFinite(v);
  const s = String(v).replace(/[,₹\s]/g, '');
  return s !== '' && Number.isFinite(parseFloat(s));
}

function toDate(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

/** Fractional years between two dates (null when `from` is missing/invalid). */
function yearsBetween(from, to) {
  const a = toDate(from);
  const b = toDate(to || new Date());
  if (!a || !b) return null;
  return (b - a) / (YEAR_DAYS * DAY_MS);
}

function daysBetween(from, to) {
  const a = toDate(from);
  const b = toDate(to || new Date());
  if (!a || !b) return null;
  return Math.round((b - a) / DAY_MS);
}

/**
 * Compound annual growth rate. Returns null for holding periods under a year,
 * where annualising a return is misleading.
 */
function cagr(invested, current, years) {
  if (!(invested > 0) || !(current > 0) || years === null || years === undefined || years < 1) return null;
  return Math.pow(current / invested, 1 / years) - 1;
}

/** Value of `principal` after `years` at `ratePct` % p.a., compounded `freq` times a year. */
function compound(principal, ratePct, years, freq) {
  const f = freq || 1;
  if (!(years > 0)) return principal;
  return principal * Math.pow(1 + ratePct / 100 / f, f * years);
}

function result(invested, current, extra) {
  return Object.assign({ invested, current, gain: current - invested, liability: 0, estimated: false, startDate: null, xirr: null, dayChange: null }, extra || {});
}

// ---- Per-category valuation -------------------------------------------------

/** Purchase lots with a positive quantity: [{ qty, price, date }]. */
function stockLots(it) {
  if (!it || !Array.isArray(it.lots)) return [];
  return it.lots
    .map((l) => ({ qty: num(l && l.qty), price: num(l && l.price), date: (l && l.date) || null }))
    .filter((l) => l.qty > 0);
}

const round2 = (v) => Math.round(v * 100 + 1e-9) / 100;

/**
 * Quantity and average price implied by a list of lots. Like broker apps, the
 * average is rounded to paise, so qty × avg matches the "Invested" they show.
 */
function lotTotals(lots) {
  const qty = lots.reduce((a, l) => a + l.qty, 0);
  const cost = lots.reduce((a, l) => a + l.qty * l.price, 0);
  return { qty, cost, avgPrice: qty > 0 ? round2(cost / qty) : 0 };
}

/**
 * XIRR: the annualised return that makes the dated cash flows net to zero
 * (365-day year, as Excel and broker apps use). Returns a fraction (0.35 = 35%),
 * or null when it cannot be computed.
 */
function xirr(flows) {
  const f = flows
    .map((x) => ({ t: toDate(x.date), a: num(x.amount) }))
    .filter((x) => x.t && x.a !== 0);
  if (f.length < 2 || !f.some((x) => x.a > 0) || !f.some((x) => x.a < 0)) return null;
  const t0 = Math.min(...f.map((x) => x.t.getTime()));
  const yrs = f.map((x) => (x.t.getTime() - t0) / (365 * DAY_MS));
  const npv = (r) => f.reduce((s, x, i) => s + x.a / Math.pow(1 + r, yrs[i]), 0);
  let lo = -0.9999;
  let hi = 1000;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid;
    if (hi - lo < 1e-12) break;
  }
  return (lo + hi) / 2;
}

/** A "today" change only means something while the quote is a few days old at most. */
function recent(day, today) {
  const d = toDate(day);
  const t = toDate(today) || new Date();
  return !!d && (t - d) / DAY_MS <= 4;
}

function stock(it, today) {
  const lots = stockLots(it);
  let qty = num(it.qty);
  let avg = num(it.avgPrice);
  if (lots.length) {
    const t = lotTotals(lots);
    qty = t.qty;
    avg = t.avgPrice;
  }
  const price = has(it.currentPrice) ? num(it.currentPrice) : avg;
  const invested = qty * avg;
  const current = qty * price;
  let startDate = it.buyDate || null;
  let xirrValue = null;
  if (lots.length) {
    const dated = lots.filter((l) => toDate(l.date));
    if (dated.length) startDate = dated.map((l) => l.date).sort()[0];
    const end = toDate(today) || new Date();
    // Only meaningful with a date on every lot and at least a month of history.
    if (dated.length === lots.length && daysBetween(startDate, end) >= 30) {
      xirrValue = xirr(lots.map((l) => ({ date: l.date, amount: -l.qty * l.price })).concat([{ date: end, amount: current }]));
    }
  }
  // Today's move needs the previous close saved by the last live quote.
  const dayChange = has(it.currentPrice) && num(it.prevPrice) > 0 && qty > 0 && recent(it.priceDate, today) ? round2(qty * (price - num(it.prevPrice))) : null;
  return result(invested, current, { startDate, xirr: xirrValue, lotCount: lots.length, dayChange });
}

/** Purchases of a fund: [{ date, amount, units, price }] with a positive amount. */
function fundLots(it) {
  if (!it || !Array.isArray(it.lots)) return [];
  return it.lots
    .map((l) => ({
      date: (l && l.date) || null,
      amount: num(l && l.amount),
      units: has(l && l.units) ? num(l.units) : null,
      price: has(l && l.price) ? num(l.price) : null,
    }))
    .filter((l) => l.amount > 0);
}

function mutualFund(it, today) {
  const lots = fundLots(it);
  // Broker pages round the invested amount to whole rupees while each purchase has paise. When the purchases
  // agree with the saved figure to within that rounding, their exact total is the true invested amount.
  const lotsSum = round2(lots.reduce((a, l) => a + l.amount, 0));
  const invested = has(it.invested)
    ? (lots.length && Math.abs(lotsSum - num(it.invested)) <= 1.01 ? lotsSum : num(it.invested))
    : lotsSum;
  let units = has(it.units) ? num(it.units) : null;
  if (units === null && lots.length && lots.every((l) => l.units !== null)) units = lots.reduce((a, l) => a + l.units, 0);
  const current = has(it.nav) && units !== null ? units * num(it.nav) : invested;
  let startDate = it.startDate || null;
  let xirrValue = null;
  if (lots.length) {
    const dated = lots.filter((l) => toDate(l.date));
    if (dated.length) {
      const first = dated.map((l) => l.date).sort()[0];
      if (!startDate || first < startDate) startDate = first;
    }
    const end = toDate(today) || new Date();
    // Only meaningful with a date on every purchase and at least a month of history.
    if (dated.length === lots.length && daysBetween(startDate, end) >= 30) {
      xirrValue = xirr(lots.map((l) => ({ date: l.date, amount: -l.amount })).concat([{ date: end, amount: current }]));
    }
  }
  const dayChange = has(it.nav) && num(it.prevNav) > 0 && units !== null && recent(it.navDate, today) ? round2(units * (num(it.nav) - num(it.prevNav))) : null;
  return result(invested, current, { startDate, xirr: xirrValue, lotCount: lots.length, dayChange });
}

function metalRate(metal, rates) {
  const r = rates || {};
  if (metal === 'Silver') return num(r.silverRate);
  if (metal === 'Platinum') return num(r.platinumRate);
  return num(r.goldRate);
}

function metal(it, rates) {
  // Value is worked out on net (metal-only) weight. Older entries stored a single `weight`.
  const grams = has(it.netWeight) ? num(it.netWeight) : has(it.weight) ? num(it.weight) : num(it.grossWeight);
  let current = null;
  let fromRate = false;
  if (has(it.currentValue)) {
    current = num(it.currentValue);
  } else {
    const rate = metalRate(it.metal, rates);
    if (rate > 0 && grams > 0) {
      const factor = PURITY[it.purity] !== undefined ? PURITY[it.purity] : 1;
      current = grams * rate * factor;
      fromRate = true;
    }
  }
  // Purchase cost is optional. Without it there is nothing to compare against, so gain is zero.
  const costKnown = has(it.purchasePrice) && num(it.purchasePrice) > 0;
  const invested = costKnown ? num(it.purchasePrice) : (current === null ? 0 : current);
  if (current === null) current = invested;
  return result(invested, current, { startDate: it.purchaseDate || null, fromRate, costKnown });
}

function property(it) {
  const invested = num(it.purchasePrice) + num(it.otherCosts);
  const current = has(it.marketValue) ? num(it.marketValue) : invested;
  const loan = num(it.loanOutstanding);
  return result(invested, current, { startDate: it.purchaseDate || null, liability: loan, equity: current - loan });
}

function epf(it) {
  const invested = num(it.employeeShare) + num(it.employerShare);
  const current = invested + num(it.interest);
  return result(invested, current, { startDate: it.joinDate || null });
}

function other(it, today) {
  const invested = num(it.invested);
  let current = invested;
  let estimated = false;
  if (has(it.currentValue)) {
    current = num(it.currentValue);
  } else if (ESTIMABLE[it.type] && has(it.rate) && toDate(it.startDate)) {
    let end = toDate(today) || new Date();
    const maturity = toDate(it.maturityDate);
    if (maturity && maturity < end) end = maturity;
    const yrs = yearsBetween(it.startDate, end);
    if (yrs > 0) {
      current = compound(invested, num(it.rate), yrs, ESTIMABLE[it.type]);
      estimated = true;
    }
  }
  return result(invested, current, { startDate: it.startDate || null, estimated });
}

/** Value a holding of a given category id. */
function value(categoryId, item, ctx) {
  const c = ctx || {};
  switch (categoryId) {
    case 'stocks': return stock(item, c.today);
    case 'mf': return mutualFund(item, c.today);
    case 'metals': return metal(item, c.rates);
    case 'property': return property(item);
    case 'epf': return epf(item);
    case 'others': return other(item, c.today);
    default: return result(0, 0);
  }
}

/** Aggregate a list of valuation results. */
function summarize(list) {
  const s = list.reduce((acc, r) => {
    acc.invested += r.invested;
    acc.current += r.current;
    acc.liability += r.liability || 0;
    if (r.profit !== undefined) { acc.profit += r.profit; acc.loss += r.loss; }
    else if (r.invested > 0) { const g = r.current - r.invested; if (g >= 0) acc.profit += g; else acc.loss += -g; }
    if (r.dayChange !== null && r.dayChange !== undefined) { acc.day += r.dayChange; acc.dayHoldings += 1; }
    return acc;
  }, { invested: 0, current: 0, liability: 0, day: 0, dayHoldings: 0, profit: 0, loss: 0 });
  s.dayPct = s.dayHoldings && s.current - s.day > 0 ? s.day / (s.current - s.day) : null;
  s.gain = s.current - s.invested;
  s.gainPct = s.invested > 0 ? s.gain / s.invested : null;
  s.net = s.current - s.liability;
  return s;
}

module.exports = { recent, PURITY, ESTIMABLE, num, has, toDate, yearsBetween, daysBetween, cagr, compound, xirr, round2, stockLots, fundLots, lotTotals, value, summarize, metalRate };
