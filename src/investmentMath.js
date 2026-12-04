/**
 * Portfolio maths for the Investments tool, kept pure so every figure is tested.
 *
 * What a modern tracker (Zerodha Console, INDmoney, Kuvera, ET Money) shows,
 * and what the old screen did not:
 *  - cost basis of what is still held (FIFO), not "money in minus money out",
 *    which was wrong after any sale at a profit or a loss
 *  - realised gains per sale, split short / long term
 *  - XIRR: the annualised, money-weighted return, for the portfolio and each holding
 *  - allocation by asset class, weights, top gainers / losers
 *  - an estimate of the capital-gains tax for a financial year
 */
export const isBuy = (x) => x.txnType === 'Buy' || x.txnType === 'SIP';
/**
 * Money moved in or out of a broker account, and its charges (from a broker's funds ledger). Shown in the
 * ledger, but not buying or selling anything: no holding, invested figure or gain counts them.
 */
export const CASH_TYPES = ['Deposit', 'Withdrawal', 'Charges'];
/** Shown with a minus: money leaving (a sale's proceeds leave the holding; a withdrawal or charge leaves the account). */
export const isOutflow = (x) => x.txnType === 'Sell' || x.txnType === 'Withdrawal' || x.txnType === 'Charges';
/**
 * Corporate actions: no money moves. A Split multiplies the units held (cost unchanged); a Bonus adds new units at no cost,
 * dated the allotment (as the tax rules count them). `ratio` is "from:to": a 1:5 split turns 1 unit into 5; a 1:1 bonus gives
 * 1 new unit for every 1 held. The factor is the units after for each unit before.
 */
export const ACTION_TYPES = ['Split', 'Bonus'];
export const isAction = (x) => ACTION_TYPES.includes(x?.txnType);
export function actionFactor(x) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)\s*$/.exec(String(x?.ratio || ''));
  const a = m ? Number(m[1]) : 0; const b = m ? Number(m[2]) : 0;
  if (!(a > 0) || !(b > 0)) return null;
  return x.txnType === 'Bonus' ? (a + b) / a : b / a;
}

/* ---------- interest-bearing deposits (FD, RD, PPF, EPF) ---------- */

/** How often interest is added a year: an FD quarterly (as Indian banks do), PPF and EPF once a year. */
export const compoundsPerYear = (type) => (type === 'Fixed Deposit' ? 4 : 1);
/**
 * Official rates (% a year) from the date each took effect. PPF changes by quarter, EPF by financial year; the last one is
 * used until a newer one is added here. Used when no rate was typed for a PPF or EPF entry.
 */
export const PPF_RATES = [['2013-04-01', 8.7], ['2016-04-01', 8.1], ['2016-07-01', 8.0], ['2017-04-01', 7.9], ['2017-07-01', 7.8], ['2018-01-01', 7.6], ['2018-10-01', 8.0], ['2019-07-01', 7.9], ['2020-04-01', 7.1]];
export const EPF_RATES = [['2013-04-01', 8.75], ['2015-04-01', 8.8], ['2016-04-01', 8.65], ['2017-04-01', 8.55], ['2018-04-01', 8.65], ['2019-04-01', 8.5], ['2021-04-01', 8.1], ['2022-04-01', 8.15], ['2023-04-01', 8.25]];
const isoDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const YEAR_MS = 365.25 * 86400000;

/** PPF / EPF: simple interest through the year at the rate of each part of it, added to the balance on 31 March (as they are credited). */
function creditedYearly(cost, from, end, rates) {
  let bal = cost; let pending = 0; let t = from;
  const marks = new Set();
  for (const [d] of rates) { const x = isoDay(d); if (x > from && x < end) marks.add(x); }
  for (let y = new Date(from).getFullYear(); y <= new Date(end).getFullYear() + 1; y++) { const x = new Date(y, 3, 1).getTime(); if (x > from && x <= end) marks.add(x); }
  const rateAt = (time) => { let r = rates[0][1]; for (const [d, v] of rates) if (isoDay(d) <= time) r = v; return r / 100; };
  for (const mark of [...marks].sort((a, b) => a - b).concat(end)) {
    if (mark <= t) continue;
    pending += bal * rateAt(t) * ((mark - t) / YEAR_MS);
    t = mark;
    if (new Date(mark).getMonth() === 3 && new Date(mark).getDate() === 1 && mark < end) { bal += pending; pending = 0; }   // credited on 1 April for the year just ended
  }
  return bal + pending;
}

/**
 * A deposit's value on `now` (or at maturity, if that came first) from its amount, rate (%) and start date.
 *  - FD: compounded every quarter up to its maturity date; one that pays its interest out (`payout`) stays at its amount.
 *  - PPF / EPF: credited once a year, at the typed rate, or the official rates of each period when `official`.
 */
export function accruedValue(cost, ratePct, from, type, now = new Date(), { maturity = null, payout = false, official = false } = {}) {
  const c = Number(cost) || 0;
  const start = new Date(from).getTime();
  const end = Math.min(new Date(now).getTime(), maturity ? new Date(maturity).getTime() || Infinity : Infinity);
  if (!(end > start)) return c;
  const r = Number(ratePct) / 100;
  if (type === 'PPF' || type === 'EPF') {
    if (!(r > 0) && !official) return c;
    const rates = r > 0 ? [['1970-01-01', r * 100]] : type === 'PPF' ? PPF_RATES : EPF_RATES;
    return creditedYearly(c, start, end, rates);
  }
  if (!(r > 0) || payout) return c;
  const n = compoundsPerYear(type);
  return c * (1 + r / n) ** (n * ((end - start) / YEAR_MS));
}

/**
 * Entries made by "Match with broker" before it kept dates: a Sell at cost and a Buy a second later, both marked
 * `adjustment`. Read as one restatement (Adjust) of units and cost, so the old buy dates stay and no sale is counted.
 */
export function asRestatements(list = []) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    const next = list[i + 1];
    if (x?.adjustment && x.txnType === 'Sell' && next?.adjustment && next.txnType === 'Buy' && next.assetName === x.assetName && ms(next.at) - ms(x.at) <= 60000) {
      out.push({ ...next, txnType: 'Adjust', at: x.at }); i++; continue;
    }
    if (x?.adjustment && x.txnType === 'Sell') { out.push({ ...x, txnType: 'Adjust', units: 0, amount: 0 }); continue; }   // not at the broker: removed, not sold
    out.push(x);
  }
  return out;
}
const num = (v) => Number(v) || 0;
const ms = (d) => new Date(d).getTime();
const DAY = 86400000;

/* ---------- XIRR ---------- */

/**
 * Annualised return (as a fraction, 0.12 = 12%) of dated cash flows: money you
 * put in is negative, money you got back / the value today is positive.
 * Null when it cannot be defined (needs both signs) or the span is under a day.
 */
export function xirr(flows = []) {
  const f = flows.map((x) => ({ t: ms(x.at), v: num(x.amount) })).filter((x) => x.t && x.v);
  if (f.length < 2 || !f.some((x) => x.v < 0) || !f.some((x) => x.v > 0)) return null;
  const t0 = Math.min(...f.map((x) => x.t));
  if (Math.max(...f.map((x) => x.t)) - t0 < DAY) return null;
  const npv = (r) => f.reduce((s, x) => s + x.v / ((1 + r) ** ((x.t - t0) / (365 * DAY))), 0);
  // npv is monotonic in r for a normal investment pattern, so bisect; it is slower than Newton but cannot diverge.
  let lo = -0.9999; let hi = 100;
  let fLo = npv(lo); let fHi = npv(hi);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-7 || (hi - lo) < 1e-10) return mid;
    if (fLo * fMid < 0) { hi = mid; fHi = fMid; } else { lo = mid; fLo = fMid; }
  }
  return (lo + hi) / 2;
}

/* ---------- asset classes and capital-gains classification ---------- */

const DEBT_NAME = /\b(debt|liquid|gilt|bond|overnight|money market|credit risk|banking (&|and) psu|short (term|duration)|ultra short|low duration|floater|treasury|corporate bond|dynamic bond|fixed maturity|target maturity|income fund|fmp)\b/i;
const GOLD_NAME = /\b(gold|silver)\b/i;
const NO_GAIN_TYPES = ['Fixed Deposit', 'PPF', 'EPF'];

/** 'equity' | 'debt' | 'gold' | 'none' (interest-bearing, no capital gains) - a best guess from the asset type and name. */
export function taxClassOf(assetType, name = '') {
  if (NO_GAIN_TYPES.includes(assetType)) return 'none';
  if (assetType === 'Gold') return 'gold';
  if (GOLD_NAME.test(name)) return 'gold';
  if (DEBT_NAME.test(name)) return 'debt';
  return 'equity';          // Stock, ETF, and equity / hybrid mutual funds
}

const dayStart = (d) => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate()); };
/** `n` months after a date, kept inside a shorter month (29 Feb 2024 + 12 months = 28 Feb 2025), at the start of that day. */
const plusMonths = (d, n) => {
  const x = dayStart(d);
  const first = new Date(x.getFullYear(), x.getMonth() + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(x.getDate(), last));
};
/** Held "for more than" `months`: counted in calendar days, so a sale on the same date a year later (any hour) is still within 12 months. */
const heldMoreThan = (boughtAt, soldAt, months) => dayStart(soldAt) > plusMonths(boughtAt, months);

/** Equity bought before this date keeps the gain up to its 31 Jan 2018 price tax-free (grandfathering, s.112A). */
const GRANDFATHER_DATE = new Date(2018, 1, 1);
/** Budget 2024 (Finance (No.2) Act 2024): holding periods and rates changed for transfers on or after this date. */
const RULES_CHANGE = new Date(2024, 6, 23);
/** Section 50AA (Finance Act 2023): debt funds bought on or after this date are taxed at the slab rate whatever the holding. */
const DEBT_SLAB_FROM = new Date(2023, 3, 1);

/** A listed unit or share (traded on an exchange): a stock or an ETF. A fund-of-funds / mutual fund is not, whatever its name. */
const isListed = (assetType, name = '') => assetType === 'Stock' || assetType === 'ETF' || (/\betf\b/i.test(name) && !/fof|fund of fund/i.test(name));

/**
 * 'long' | 'short' | 'slab' for a sale, by the holding-period rules in force on the sale date.
 *  - Equity (shares, equity funds): more than 12 months.
 *  - Gold: from 23 Jul 2024, more than 12 months if listed (a gold ETF), else 24 (physical gold, gold fund-of-funds);
 *    before it, more than 36 months.
 *  - Debt funds: bought on/after 1 Apr 2023 - always the slab rate (s.50AA). Bought earlier - more than 24 months
 *    from 23 Jul 2024 (36 before), else short term at the slab rate.
 */
export function termOf(taxClass, boughtAt, soldAt, assetType, name = '') {
  const modern = new Date(soldAt) >= RULES_CHANGE;
  if (taxClass === 'debt') {
    if (dayStart(boughtAt) >= DEBT_SLAB_FROM) return 'slab';
    return heldMoreThan(boughtAt, soldAt, modern ? 24 : 36) ? 'long' : 'short';
  }
  let months = 12;
  if (taxClass === 'gold') months = !modern ? 36 : isListed(assetType, name) ? 12 : 24;
  return heldMoreThan(boughtAt, soldAt, months) ? 'long' : 'short';
}

/** Financial year (starting calendar year) a date falls in: 3 Oct 2026 -> 2026, 10 Feb 2027 -> 2026. */
export const fyOf = (d) => { const x = new Date(d); return x.getMonth() >= 3 ? x.getFullYear() : x.getFullYear() - 1; };
export const fyLabel = (y) => `FY ${y}-${String(y + 1).slice(-2)}`;

/* ---------- positions: FIFO lots ---------- */

/**
 * Walks every transaction in date order, per asset, keeping FIFO lots.
 * Returns the holdings still open, every realised sale, and portfolio totals.
 *
 * prices: { [assetName]: { price, updatedAt } }. With no price, an asset is
 * valued at cost (`priced: false`) so the totals stay sensible.
 */
export function buildPositions(txns = [], prices = {}, now = new Date()) {
  const byAsset = new Map();
  for (const x of txns) {
    if (!x || !x.assetName) continue;
    if (!byAsset.has(x.assetName)) byAsset.set(x.assetName, []);
    byAsset.get(x.assetName).push(x);
  }

  const holdings = [];
  const realized = [];
  const portfolioFlows = [];
  let dividends = 0;

  for (const [name, list] of byAsset) {
    // Same moment: buys first, so a sale logged with the same time as its buy finds the units to sell.
    list.sort((a, b) => ms(a.at) - ms(b.at) || (isBuy(b) ? 1 : 0) - (isBuy(a) ? 1 : 0));
    const steps = asRestatements(list);
    const type = list[0].assetType;
    const m0 = prices[name];
    const taxClass = taxClassOf(type, name);
    const lots = [];                       // { at, units, cost }
    const flows = [];
    let realizedGain = 0; let approx = false; let dividend = 0;

    for (const x of steps) {
      const amt = num(x.amount); const qty = num(x.units);
      if (isBuy(x)) {
        lots.push({ at: x.at, units: qty, cost: amt, unitless: !(qty > 0), rate: Number(x.rate) > 0 ? Number(x.rate) : 0, official: !!x.officialRate, maturity: x.maturity || null, payout: !!x.payout });
        flows.push({ at: x.at, amount: -amt });
      } else if (x.txnType === 'Sell') {
        flows.push({ at: x.at, amount: amt });
        // A sale with units, when no buy has units (SIPs saved as amounts only), is taken off proportionally below.
        if (qty > 0 && lots.some((l) => l.units > 1e-9)) {
          let left = qty;
          while (left > 1e-9) {
            // An amount-only buy has no units to match a sale against, so it is passed over and kept:
            // dropping it took its whole cost out of the holding, as if it had been sold for nothing.
            const lot = lots.find((l) => l.units > 1e-9);
            if (!lot) break;
            const take = Math.min(left, lot.units);
            const cost = lot.cost * (take / lot.units);
            const proceeds = amt * (take / qty);
            // Shares and equity funds bought before 1 Feb 2018: the cost for tax is the higher of the real cost and the 31 Jan 2018
            // price (capped at the sale price), s.112A. Without that price the row says it is missing.
            const old = taxClass === 'equity' && new Date(lot.at) < GRANDFATHER_DATE;
            const fmv = num(m0?.fmv2018);
            const taxCost = old && fmv > 0 ? Math.max(cost, Math.min(fmv * take, proceeds)) : cost;
            realized.push({
              name, assetType: type, taxClass, boughtAt: lot.at, soldAt: x.at, units: take, cost, proceeds, gain: proceeds - cost,
              term: termOf(taxClass, lot.at, x.at, type, name),
              ...(old ? { taxGain: proceeds - taxCost, grandfather: fmv > 0 ? 'applied' : 'missing' } : {}),
            });
            realizedGain += proceeds - cost;
            lot.units -= take; lot.cost -= cost; left -= take;
            if (lot.units <= 1e-9) lots.splice(lots.indexOf(lot), 1);
          }
          if (left > 1e-9) approx = true;                            // sold more than the log shows bought: no cost, so no gain recorded
        } else {
          // No units on the sale (or none on the buys): take off the share of the holding's VALUE that was sold, and say the
          // figures are approximate. Scaling by proceeds / cost mixed market value with cost, so selling half of a holding that had
          // doubled took all of it. The value at the sale is units held x the sale's price (its own price or NAV, else today's).
          // With no units held (or no price), the value cannot be known: the cost is cut by the share of the cost sold
          // (1 - amount / cost, kept between 0 and 1), approximate - keeping the whole cost showed a sold holding as still held.
          approx = true;
          // A broker ledger's "trades" holding is money in and out, not one asset: a sale there returns its amount.
          const total = lots.reduce((s, l) => s + l.cost, 0);
          if (/ trades \(from ledger\)$/.test(name)) {
            if (total > 0) { const f = Math.max(0, 1 - amt / total); lots.forEach((l) => { l.cost *= f; l.units *= f; }); }
            continue;
          }
          const heldUnits = lots.reduce((s, l) => s + (l.units > 0 ? l.units : 0), 0);
          const unitPrice = num(x.price) || num(x.nav) || num(prices[name]?.price);
          const valueAtSale = lots.every((l) => l.units > 1e-9) && heldUnits > 0 && unitPrice > 0 ? heldUnits * unitPrice : 0;
          if (valueAtSale > 0 && amt > 0) {
            const sold = Math.min(1, amt / valueAtSale);
            for (const lot of lots) {
              const cost = lot.cost * sold;
              const proceeds = amt * (lot.units / heldUnits);
              realized.push({
                name, assetType: type, taxClass, boughtAt: lot.at, soldAt: x.at, units: lot.units * sold, cost, proceeds, gain: proceeds - cost,
                term: termOf(taxClass, lot.at, x.at, type, name), approx: true,
              });
              realizedGain += proceeds - cost;
              lot.cost -= cost; lot.units -= lot.units * sold;
            }
            for (let i = lots.length - 1; i >= 0; i--) if (lots[i].units <= 1e-9) lots.splice(i, 1);
          } else if (amt > 0 && total > 0) {
            const f = Math.min(1, Math.max(0, 1 - amt / total));
            lots.forEach((l) => { l.cost *= f; l.units *= f; });
            if (f <= 0) lots.length = 0;
          }
        }
      } else if (x.txnType === 'Dividend') {
        dividend += amt; flows.push({ at: x.at, amount: amt });
      } else if (x.txnType === 'Adjust') {
        // The broker's figures: units and cost restated, the buy dates kept, no sale. The change in cost is money in or out.
        const heldU = lots.reduce((s2, l) => s2 + (l.units > 0 ? l.units : 0), 0);
        const heldC = lots.reduce((s2, l) => s2 + l.cost, 0);
        if (!(qty > 0) && !(amt > 0)) lots.length = 0;
        else if (lots.length && heldC > 0) {
          const uf = heldU > 0 && qty > 0 ? qty / heldU : 1;
          lots.forEach((l) => { if (l.units > 0) l.units *= uf; l.cost *= amt / heldC; });
        } else lots.push({ at: x.at, units: qty, cost: amt, unitless: !(qty > 0), rate: 0 });
        if (Math.abs(amt - heldC) > 0.005) flows.push({ at: x.at, amount: -(amt - heldC) });
      } else if (isAction(x)) {
        const f = actionFactor(x);
        const held = lots.reduce((s2, l) => s2 + (l.units > 0 ? l.units : 0), 0);
        if (f && held > 0) {
          if (x.txnType === 'Split') lots.forEach((l) => { if (l.units > 0) l.units *= f; });
          else lots.push({ at: x.at, units: held * (f - 1), cost: 0, unitless: false, rate: 0 });   // bonus units: cost nil, held from allotment
        }
      }
    }

    dividends += dividend;
    // Amount-only buys alongside ones with units: the value and average cost cannot both be exact.
    if (lots.some((l) => l.unitless) && lots.some((l) => !l.unitless)) approx = true;
    const units = lots.reduce((s, l) => s + (l.units > 0 ? l.units : 0), 0);
    const invested = lots.reduce((s, l) => s + l.cost, 0);
    const m = prices[name];
    const price = num(m?.price);
    // An FD / PPF / EPF with its interest rate is valued with the interest earned so far (it has no market price).
    // A deposit earns from its typed rate, or (PPF / EPF) the official rates when chosen on its entry. Without either it stays at
    // its amount: entries copied from a passbook may already hold the interest.
    const accrues = !(price > 0) && NO_GAIN_TYPES.includes(type) && lots.some((l) => l.cost > 0 && (l.rate > 0 || l.official));
    const priced = (units > 0 && price > 0) || accrues;
    const value = units > 0 && price > 0 ? units * price : accrues ? lots.reduce((s2, l) => s2 + accruedValue(l.cost, l.rate, l.at, type, now, l), 0) : invested;
    // An FD's next maturity: its date, what it pays then, and whether it has come.
    const nextMat = type === 'Fixed Deposit' ? lots.filter((l) => l.maturity).sort((a, b) => ms(a.maturity) - ms(b.maturity))[0] : null;
    const maturity = nextMat ? { at: nextMat.maturity, value: accruedValue(nextMat.cost, nextMat.rate, nextMat.at, type, new Date(nextMat.maturity), nextMat), matured: ms(nextMat.maturity) <= ms(now) } : null;
    const firstBuy = list.find(isBuy)?.at || null;

    // Still held: money in it, or units (bonus units cost nothing, so a holding of only those has no cost).
    const open = invested > 0.5 || units > 1e-9;
    const allFlows = [...flows, ...(value > 0 && open ? [{ at: now, amount: value }] : [])];
    // The portfolio's XIRR takes only holdings with a value (a price, or interest) and ones fully sold: a holding valued at
    // cost would count as earning nothing and pull the figure towards 0.
    if (priced || !open) {
      flows.forEach((f) => portfolioFlows.push(f));
      if (value > 0 && open) portfolioFlows.push({ at: now, amount: value });
    }

    // The day's change: units held x (latest price - the previous close / previous NAV), when the feed gave both.
    const prev = num(m?.prevPrice);
    const dayChange = priced && prev > 0 ? units * (price - prev) : null;
    if (open) {
      holdings.push({
        name, type, taxClass, units, invested, avgCost: units > 0 ? invested / units : null, accrues, maturity,
        free: !(invested > 0.5) && units > 1e-9,          // only bonus units: they cost nothing, so there is no % return
        price: priced && !accrues ? price : null, priceAt: m?.updatedAt || null, priced, value,
        pnl: value - invested, pnlPct: invested > 0 ? ((value - invested) / invested) * 100 : 0,
        realized: realizedGain, dividends: dividend, approx, firstBuy,
        heldDays: firstBuy ? Math.max(0, Math.floor((now - ms(firstBuy)) / DAY)) : 0,
        xirr: priced ? xirr(allFlows) : null,
        dayChange, dayBase: dayChange == null ? null : units * prev,
      });
    }
  }

  const invested = holdings.reduce((s, h) => s + h.invested, 0);
  const value = holdings.reduce((s, h) => s + h.value, 0);
  const realizedTotal = realized.reduce((s, r) => s + r.gain, 0);
  const pricedAll = holdings.length > 0 && holdings.every((h) => h.priced);
  for (const h of holdings) h.weight = value > 0 ? (h.value / value) * 100 : 0;
  const daily = holdings.filter((h) => h.dayChange != null);
  const dayChange = daily.length ? daily.reduce((s, h) => s + h.dayChange, 0) : null;
  const dayBase = daily.reduce((s, h) => s + h.dayBase, 0);

  return {
    holdings: holdings.sort((a, b) => b.value - a.value),
    realized: realized.sort((a, b) => ms(b.soldAt) - ms(a.soldAt)),
    totals: {
      invested, value, unrealized: value - invested,
      unrealizedPct: invested > 0 ? ((value - invested) / invested) * 100 : 0,
      realized: realizedTotal, dividends,
      totalReturn: value - invested + realizedTotal + dividends,
      xirr: xirr(portfolioFlows),
      pricedAll, unpriced: holdings.filter((h) => !h.priced).length,
      // Null until a price refresh has brought a previous close / NAV for at least one holding.
      dayChange, dayChangePct: dayChange != null && dayBase > 0 ? (dayChange / dayBase) * 100 : null,
      dayCovered: daily.length,
    },
  };
}

/** Value by asset type, biggest first: [{ label, value, pct }]. */
export function allocationByType(holdings = []) {
  const map = new Map();
  for (const h of holdings) map.set(h.type, (map.get(h.type) || 0) + h.value);
  const total = [...map.values()].reduce((s, v) => s + v, 0);
  return [...map.entries()].map(([label, value]) => ({ label, value, pct: total > 0 ? (value / total) * 100 : 0 })).sort((a, b) => b.value - a.value);
}

/** Best and worst priced holdings by return %. */
export function topMovers(holdings = [], n = 3) {
  const priced = holdings.filter((h) => h.priced && h.invested > 0);
  const sorted = [...priced].sort((a, b) => b.pnlPct - a.pnlPct);
  return { gainers: sorted.filter((h) => h.pnl > 0).slice(0, n), losers: [...sorted].reverse().filter((h) => h.pnl < 0).slice(0, n) };
}

/* ---------- capital gains for a financial year ---------- */

const EQUITY_LTCG_EXEMPT = 125000;
// Before FY 2024-25 the long-term exemption was Rs 1 lakh.
const OLD_EQUITY_LTCG_EXEMPT = 100000;
const ltcgExemptionFor = (fy) => (fy >= 2024 ? EQUITY_LTCG_EXEMPT : OLD_EQUITY_LTCG_EXEMPT);
const EQUITY_STCG_RATE = 0.20;
const LTCG_RATE = 0.125;
const CESS_RATE = 0.04;

// Budget 2024 changed the rates for sales on or after 23 July 2024. Before that: equity short term 15%,
// equity long term 10% (above Rs 1 lakh, not 1.25 lakh), and gold was taxed under older rules.
const RATE_CHANGE = RULES_CHANGE.getTime();
const OLD_EQUITY_STCG_RATE = 0.15;
const OLD_LTCG_RATE = 0.10;
const isOld = (r) => new Date(r.soldAt).getTime() < RATE_CHANGE;

/** FYs (start years) that have a sale, newest first. */
export const fyChoices = (realized = []) => [...new Set(realized.map((r) => fyOf(r.soldAt)))].sort((a, b) => b - a);

/**
 * Gains for one FY by bucket, and an estimated tax for the parts with a flat
 * rate: equity short term 20% (15% before 23 Jul 2024), equity long term 12.5%
 * (10% before) above the Rs 1.25 lakh exemption, gold and old debt-fund long term 12.5%, then 4% cess. A
 * short-term loss is set off against the long-term gain first. Debt, short-term
 * gold and gold sold before 23 Jul 2024 follow other rules, so they are shown
 * but not priced. An estimate, not tax advice.
 */
export function capitalGainsSummary(realized = [], fy) {
  const rows = realized.filter((r) => fyOf(r.soldAt) === fy && r.taxClass !== 'none');
  // The gain for tax: after grandfathering where it applies (taxGain), else the gain itself.
  const sum = (f) => rows.filter(f).reduce((s, r) => s + (r.taxGain != null ? r.taxGain : r.gain), 0);
  const eq = (term, old) => sum((r) => r.taxClass === 'equity' && r.term === term && isOld(r) === old);
  const equityST = sum((r) => r.taxClass === 'equity' && r.term === 'short');
  const equityLT = sum((r) => r.taxClass === 'equity' && r.term === 'long');
  const goldST = sum((r) => r.taxClass === 'gold' && r.term === 'short');
  const goldLT = sum((r) => r.taxClass === 'gold' && r.term === 'long');
  const goldLTnew = sum((r) => r.taxClass === 'gold' && r.term === 'long' && !isOld(r));
  const debt = sum((r) => r.taxClass === 'debt');
  // Debt funds bought before 1 Apr 2023 and held over 24 months, sold from 23 Jul 2024: long term, 12.5% with no indexation.
  const debtLTnew = sum((r) => r.taxClass === 'debt' && r.term === 'long' && !isOld(r));

  // Short-term equity: old and new rate parts, after any loss is used against long-term gains.
  let stOld = eq('short', true); let stNew = eq('short', false);
  let ltOld = eq('long', true); let ltNew = eq('long', false);
  // A short-term loss on one side of the 23 Jul 2024 rate change first nets the short-term gain on the
  // other side - taxing the gain in full while the loss sat unused overstated the tax.
  if (stOld < 0 && stNew > 0) { const u = Math.min(-stOld, stNew); stOld += u; stNew -= u; }
  if (stNew < 0 && stOld > 0) { const u = Math.min(-stNew, stOld); stNew += u; stOld -= u; }
  let st = stOld + stNew; let lt = ltOld + ltNew;
  if (st < 0 && lt > 0) {
    const used = Math.min(-st, lt);
    const take = (v) => (lt > 0 ? (v / lt) * used : 0);
    ltOld -= take(ltOld); ltNew -= take(ltNew); lt -= used; st += used; stOld = Math.min(0, stOld); stNew = Math.min(0, stNew);
  }
  const exempt = ltcgExemptionFor(fy);
  const exemptionUsed = Math.min(Math.max(0, lt), exempt);
  const taxableLT = Math.max(0, Math.max(0, lt) - exempt);
  const ltTotal = Math.max(0, ltOld) + Math.max(0, ltNew);
  const oldShare = ltTotal > 0 ? Math.max(0, ltOld) / ltTotal : 0;
  const taxEquityST = Math.max(0, stOld) * OLD_EQUITY_STCG_RATE + Math.max(0, stNew) * EQUITY_STCG_RATE;
  const taxEquityLT = taxableLT * (oldShare * OLD_LTCG_RATE + (1 - oldShare) * LTCG_RATE);
  // A loss left after the equity set-off is set against the other gains taxed at a flat rate (s.70 / s.74): a short-term loss
  // against any capital gain, a long-term loss against long-term gains only.
  let lossLeft = Math.max(0, -Math.min(0, st)) + Math.max(0, -Math.min(0, lt));
  const useLoss = (gain) => { const u = Math.min(lossLeft, Math.max(0, gain)); lossLeft -= u; return Math.max(0, gain) - u; };
  const goldLTleft = useLoss(goldLTnew);
  const debtLTleft = useLoss(debtLTnew);
  const taxGoldLT = Math.max(0, goldLTleft) * LTCG_RATE;
  const taxDebtLT = Math.max(0, debtLTleft) * LTCG_RATE;

  return {
    rows, equityST, equityLT, goldST, goldLT, debt,
    total: rows.reduce((s, r) => s + r.gain, 0),
    exemptionUsed, exemptionLeft: exempt - exemptionUsed, exemption: exempt,
    tax: taxEquityST + taxEquityLT + taxGoldLT + taxDebtLT,
    taxParts: { equityST: taxEquityST, equityLT: taxEquityLT, goldLT: taxGoldLT, debtLT: taxDebtLT },
    // Health & Education Cess of 4% is charged on top of the tax; surcharge depends on your total income, so is not included.
    cess: (taxEquityST + taxEquityLT + taxGoldLT + taxDebtLT) * CESS_RATE,
    taxWithCess: (taxEquityST + taxEquityLT + taxGoldLT + taxDebtLT) * (1 + CESS_RATE),
    debtSlab: debt - debtLTnew,
    hasOldRates: rows.some((r) => r.taxClass === 'equity' && isOld(r)),
  };
}
