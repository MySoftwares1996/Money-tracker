const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../../src/investments/marketPrices.js');
const { refreshPrices, applyRefresh } = require('../../src/investments/refresh.js');

const reply = (body, ok = true) => ({ ok, status: ok ? 200 : 500, text: async () => JSON.stringify(body) });
const yq = (price, extra = {}) => ({ chart: { result: [{ meta: { regularMarketPrice: price, regularMarketTime: 1764576000, chartPreviousClose: price / 1.01, ...extra } }] } });

function fakeNet(routes) {
  const seen = [];
  const fn = async (url) => {
    seen.push(url);
    for (const [re, out] of routes) if (re.test(url)) return typeof out === 'function' ? out(url) : reply(out);
    return reply({}, false);
  };
  fn.seen = seen;
  return fn;
}

test('fund names: Direct Growth beats Regular / IDCW, Mid Cap is not Large Cap', () => {
  const list = [
    { schemeCode: 1, schemeName: 'Axis Large Cap Fund - Regular Plan - Growth' },
    { schemeCode: 2, schemeName: 'Axis Large Cap Fund - Direct Plan - IDCW' },
    { schemeCode: 3, schemeName: 'Axis Large Cap Fund - Direct Plan - Growth' },
    { schemeCode: 4, schemeName: 'Axis Mid Cap Fund - Direct Plan - Growth' },
  ];
  assert.equal(M.bestFund('Axis Large Cap Fund - Direct Growth', list).schemeCode, '3');
  assert.equal(M.bestFund('Axis Mid Cap Fund Direct Growth', list).schemeCode, '4');
  assert.equal(M.bestFund('Parag Parikh Flexi Cap', list), null);
});

test('symbols', () => {
  assert.equal(M.toSymbol('infy'), 'INFY.NS');
  assert.equal(M.toSymbol('500325'), '500325.BO');
  assert.equal(M.toSymbol('NSE:ITC'), 'ITC.NS');
  assert.equal(M.toSymbol('Eternal (Zomato)'), null);
});

test('fund NAV: newest first, dd-mm-yyyy dates, change vs previous day', async () => {
  const net = fakeNet([[/mf\/120503$/, { meta: { scheme_name: 'X' }, data: [{ date: '01-12-2026', nav: '102.50' }, { date: '30-11-2026', nav: '100.00' }] }]]);
  const n = await M.fundNav('120503', net);
  assert.deepEqual([n.nav, n.date, n.prevNav, n.changePct], [102.5, '2026-12-01', 100, 2.5]);
});

test('metals: rupees per gram of pure metal with the India adjustment; fallback when a source fails', async () => {
  const net = fakeNet([
    [/INR%3DX/, yq(90)],
    [/gold-api.com\/price\/XAU/, { price: 3110.35 }],
    [/gold-api.com\/price\/XAG/, reply({}, false)],
    [/SI%3DF/, yq(31.1035)],
    [/gold-api.com\/price\/XPT/, { price: 1000 }],
  ]);
  const r = await M.metalRates({ fetchFn: net });
  assert.equal(r.gold.perGram, 9540);          // 3110.35 * 90 / 31.1035 * 1.06
  assert.equal(r.silver.perGram, 95.4);
  assert.equal(r.platinum.perGram, 2893.57);   // no adjustment
  assert.match(r.silver.source, /Yahoo/);
});

test('refresh: updates stocks, funds and rates, remembers symbols and scheme codes, reports failures', async () => {
  const net = fakeNet([
    [/finance\/search/, { quotes: [{ symbol: 'ETERNAL.NS', quoteType: 'EQUITY' }] }],
    [/chart\/ITC\.NS/, yq(420)],
    [/chart\/ETERNAL\.NS/, yq(300)],
    [/chart\/INR%3DX/, yq(90)],
    [/mf\/search/, [{ schemeCode: 77, schemeName: 'Flexi Cap Fund - Direct Plan - Growth' }]],
    [/mf\/77$/, { meta: {}, data: [{ date: '01-12-2026', nav: '55.5' }] }],
    [/gold-api.com\/price\/XAU/, { price: 3000 }], [/gold-api.com\/price\/XAG/, { price: 30 }], [/gold-api.com\/price\/XPT/, { price: 1000 }],
  ]);
  const state = {
    settings: {},
    holdings: {
      stocks: [{ id: 'a', name: 'ITC', currentPrice: 1 }, { id: 'b', name: 'Eternal (Zomato)', currentPrice: 1 }, { id: 'c', name: 'ZZZ', symbol: 'ZZZ.NS' }],
      mf: [{ id: 'f', scheme: 'Flexi Cap Fund - Direct Growth', nav: 50 }],
      metals: [{ id: 'm', metal: 'Gold' }], property: [], epf: [], others: [],
    },
    transactions: [],
  };
  const res = await refreshPrices(state, { fetchFn: net, today: '2026-12-02' });
  assert.equal(res.failed.length, 1);
  assert.equal(res.failed[0].name, 'ZZZ');
  const next = applyRefresh(state, res);
  assert.equal(next.holdings.stocks[0].currentPrice, 420);
  assert.equal(next.holdings.stocks[1].symbol, 'ETERNAL.NS');
  assert.equal(next.holdings.stocks[1].currentPrice, 300);
  assert.equal(next.holdings.stocks[2].currentPrice, undefined);       // failed: untouched
  assert.equal(next.holdings.mf[0].nav, 55.5);
  assert.equal(next.holdings.mf[0].schemeCode, '77');
  assert.equal(next.settings.goldRate > 0 && next.settings.silverRate > 0, true);
  // second time the stored code is used: no search
  net.seen.length = 0;
  await refreshPrices(next, { fetchFn: net, which: ['mf'] });
  assert.equal(net.seen.some((u) => /search/.test(u)), false);
});

test('no network: reports failures instead of throwing', async () => {
  const state = { settings: {}, holdings: { stocks: [{ id: 'a', name: 'ITC' }], mf: [], metals: [] } };
  const res = await refreshPrices(state, { fetchFn: async () => { throw new Error('offline'); } });
  assert.equal(res.updated, 0);
  assert.equal(res.failed.length, 1);
});

test('a fund saved with a screen title in its name is still found, and its name is cleaned', async () => {
  const net = fakeNet([
    [/mf\/search/, [{ schemeCode: 9, schemeName: 'HDFC Mid Cap Fund - Growth Option - Direct Plan' }]],
    [/mf\/9$/, { meta: {}, data: [{ date: '01-12-2026', nav: '200' }] }],
  ]);
  const state = { settings: {}, holdings: { stocks: [], metals: [], mf: [{ id: 'f', scheme: 'f Investment details HDFC Mid Cap Fund Direct Growth' }] } };
  const res = await refreshPrices(state, { fetchFn: net });
  assert.equal(res.failed.length, 0);
  const next = applyRefresh(state, res);
  assert.equal(next.holdings.mf[0].scheme, 'HDFC Mid Cap Fund Direct Growth');
  assert.equal(next.holdings.mf[0].nav, 200);
});

test('broker names are searched in several forms and the listing must match the name', async () => {
  const seen = [];
  const net = fakeNet([[/finance\/search\?q=([^&]*)/, (url) => {
    const q = decodeURIComponent(/q=([^&]*)/.exec(url)[1]); seen.push(q);
    if (q === 'Zomato') return reply({ quotes: [{ symbol: 'ETERNAL.NS', quoteType: 'EQUITY', longname: 'Eternal Limited' }, { symbol: 'FOO.NS', quoteType: 'EQUITY', longname: 'Foo Ltd' }] });
    if (q === 'Shradha AI Tech') return reply({ quotes: [{ symbol: 'SHRADHA.BO', quoteType: 'EQUITY', longname: 'Shradha AI Technologies Limited' }] });
    return reply({ quotes: [{ symbol: 'ZZZ.NS', quoteType: 'EQUITY', longname: 'Unrelated Ltd' }] });
  }]]);
  assert.equal((await M.findStock('Eternal (Zomato)', net)).symbol, 'ETERNAL.NS');
  assert.equal((await M.findStock('Shradha AI Tech.', net)).symbol, 'SHRADHA.BO');
  assert.equal(await M.findStock('Nothing Matches', net), null);
});

test('Large Cap is not Large & Mid Cap, and a former name in brackets is ignored', () => {
  const list = [
    { schemeCode: 1, schemeName: 'ICICI Prudential Large & Mid Cap Fund - Direct Plan - Growth' },
    { schemeCode: 2, schemeName: 'ICICI Prudential Large Cap Fund (erstwhile Bluechip Fund) - Direct Plan - Growth' },
  ];
  assert.equal(M.bestFund('ICICI Prudential Large Cap Fund Direct Growth', list).schemeCode, '2');
  assert.equal(M.bestFund('ICICI Prudential Large Cap Fund Direct Growth', [list[0]]), null);
});

test('a wrongly saved scheme code is dropped when its NAV does not fit the purchases, and the right fund is used', async () => {
  const net = fakeNet([
    [/mf\/search/, [{ schemeCode: 1, schemeName: 'ICICI Prudential Large & Mid Cap Fund - Direct Plan - Growth' }, { schemeCode: 2, schemeName: 'ICICI Prudential Large Cap Fund (erstwhile Bluechip Fund) - Direct Plan - Growth' }]],
    [/mf\/1$/, { meta: {}, data: [{ date: '01-12-2026', nav: '1149.31' }] }],
    [/mf\/2$/, { meta: {}, data: [{ date: '01-12-2026', nav: '127.03' }] }],
  ]);
  const state = { settings: {}, holdings: { stocks: [], metals: [], mf: [{ id: 'f', scheme: 'ICICI Prudential Large Cap Fund Direct Growth', schemeCode: '1', nav: 1149.31, lots: [{ amount: 100, units: 1, price: 112.85 }, { amount: 100, units: 1, price: 117.9 }, { amount: 100, units: 1, price: 128.05 }] }] } };
  const res = await refreshPrices(state, { fetchFn: net });
  assert.equal(res.failed.length, 0);
  const next = applyRefresh(state, res);
  assert.equal(next.holdings.mf[0].nav, 127.03);
  assert.equal(next.holdings.mf[0].schemeCode, '2');
});

test('a stock price far from the saved one is not applied; another listing that fits is used instead', async () => {
  const net = fakeNet([
    [/finance\/search/, { quotes: [{ symbol: 'SHRADHA.BO', quoteType: 'EQUITY', longname: 'Shradha AI Technologies Limited' }, { symbol: 'SHRADHA.NS', quoteType: 'EQUITY', longname: 'Shradha AI Technologies Limited' }] }],
    [/chart\/SHRADHA\.BO/, yq(24.66)],
    [/chart\/SHRADHA\.NS/, yq(18.57)],
  ]);
  const today = '2026-12-03';
  const state = { settings: {}, holdings: { stocks: [{ id: 's', name: 'Shradha AI Tech.', symbol: 'SHRADHA.BO', symbolAuto: true, currentPrice: 18.57, updatedAt: '2026-12-02T10:00:00Z' }], mf: [], metals: [] } };
  const res = await refreshPrices(state, { fetchFn: net, today });
  assert.equal(res.failed.length, 0);
  assert.equal(applyRefresh(state, res).holdings.stocks[0].currentPrice, 18.57);
  assert.equal(applyRefresh(state, res).holdings.stocks[0].symbol, 'SHRADHA.NS');
  // nothing fits: keep the saved price and say why
  const only = fakeNet([[/finance\/search/, { quotes: [{ symbol: 'SHRADHA.BO', quoteType: 'EQUITY', longname: 'Shradha AI Technologies Limited' }] }], [/chart\/SHRADHA\.BO/, yq(24.66)]]);
  const res2 = await refreshPrices(state, { fetchFn: only, today });
  assert.equal(res2.updated, 0);
  assert.match(res2.failed[0].why, /far from your saved/);
});

test('a ticker typed by the user is trusted even when the saved price was wrong', async () => {
  const net = fakeNet([[/chart\/SHRADHA\.NS/, yq(18.57)]]);
  const state = { settings: {}, holdings: { stocks: [{ id: 's', name: 'Shradha AI Tech.', symbol: 'SHRADHA', currentPrice: 24.66, updatedAt: '2026-12-02T10:00:00Z' }], mf: [], metals: [] } };
  const res = await refreshPrices(state, { fetchFn: net, today: '2026-12-03' });
  assert.equal(res.failed.length, 0);
  const h = applyRefresh(state, res).holdings.stocks[0];
  assert.equal(h.currentPrice, 18.57);
  assert.equal(h.symbol, 'SHRADHA.NS');
  assert.equal(h.symbolAuto, undefined);
});

test('a stock set to Manual only is never touched by the refresh', async () => {
  const net = fakeNet([[/chart\/SHRADHA\.NS/, yq(24.66)]]);
  const state = { settings: {}, holdings: { stocks: [{ id: 's', name: 'Shradha AI Tech.', symbol: 'SHRADHA.NS', priceMode: 'Manual only', currentPrice: 18.57 }], mf: [], metals: [] } };
  const res = await refreshPrices(state, { fetchFn: net });
  assert.deepEqual([res.updated, res.failed.length, res.patches.length], [0, 0, 0]);
  assert.equal(net.seen.length, 0);
});

test('a bare ticker on a BSE stock is read as the BSE listing', async () => {
  const net = fakeNet([[/chart\/SHRAITECH\.BO/, yq(18.57)]]);
  const state = { settings: {}, holdings: { stocks: [{ id: 's', name: 'Shradha AI Tech.', exchange: 'BSE', symbol: 'SHRAITECH', currentPrice: 24.66 }], mf: [], metals: [] } };
  const res = await refreshPrices(state, { fetchFn: net });
  const h = applyRefresh(state, res).holdings.stocks[0];
  assert.equal(h.currentPrice, 18.57);
  assert.equal(h.symbol, 'SHRAITECH.BO');
});

test('a 404 for a typed symbol says what to try', async () => {
  const net = fakeNet([]);
  const state = { settings: {}, holdings: { stocks: [{ id: 's', name: 'X', symbol: 'ABC.BO', priceMode: 'Automatic' }], mf: [], metals: [] } };
  const res = await refreshPrices(state, { fetchFn: async () => reply({}, false) });
  assert.equal(res.updated, 0);
  assert.match(res.failed[0].why, /6-digit BSE code|answered 500/);
});

test('BSE own price service is used when Yahoo has no quote for a 6-digit BSE code', async () => {
  const net = fakeNet([[/api\.bseindia\.com.*scripcode=543976/, { CurrRate: { LTP: '18.57' } }]]);
  const q = await M.stockQuote('543976.BO', net);
  assert.equal(q.price, 18.57);
  assert.equal(q.symbol, '543976.BO');
  await assert.rejects(() => M.stockQuote('ABC.BO', fakeNet([])));
});

test('a list of candidate symbols is tried in order', async () => {
  const net = fakeNet([[/chart\/SHRAAITECH\.BO/, yq(18.57)]]);
  const state = { settings: {}, holdings: { stocks: [{ id: 's', name: 'Shradha AI Tech.', symbol: '543976.BO, SHRAAITECH.BO', currentPrice: 18.57 }], mf: [], metals: [] } };
  const res = await refreshPrices(state, { fetchFn: net });
  assert.equal(res.failed.length, 0);
  assert.equal(applyRefresh(state, res).holdings.stocks[0].symbol, 'SHRAAITECH.BO');
});

test('the plan type follows the held name: no "Direct" means the Regular plan', async () => {
  const list = [
    { schemeCode: 1, schemeName: 'WhiteOak Capital Mid Cap Fund - Direct Plan - Growth' },
    { schemeCode: 2, schemeName: 'WhiteOak Capital Mid Cap Fund - Regular Plan - Growth' },
  ];
  assert.equal(M.bestFund('WhiteOak Capital Mid Cap Fund Growth', list).schemeCode, '2');
  assert.equal(M.bestFund('WhiteOak Capital Mid Cap Fund Direct Growth', list).schemeCode, '1');
  // a saved Direct code is replaced when the held name is not Direct
  const net = fakeNet([
    [/mf\/search/, list],
    [/mf\/1$/, { meta: {}, data: [{ date: '02-12-2026', nav: '23.65' }] }],
    [/mf\/2$/, { meta: {}, data: [{ date: '02-12-2026', nav: '22.18' }] }],
  ]);
  const state = { settings: {}, holdings: { stocks: [], metals: [], mf: [{ id: 'w', scheme: 'WhiteOak Capital Mid Cap Fund Growth', schemeCode: '1', schemeName: list[0].schemeName, nav: 23.65 }] } };
  const res = await refreshPrices(state, { fetchFn: net });
  const h = applyRefresh(state, res).holdings.mf[0];
  assert.equal(h.nav, 22.18);
  assert.equal(h.schemeCode, '2');
});

test('refresh saves the previous close / NAV for "today", flags what failed, and a hand-entered price clears them', async () => {
  const meta = (price, prev) => ({ chart: { result: [{ meta: { regularMarketPrice: price, chartPreviousClose: prev, regularMarketTime: 1764720000 } }] } });
  const net = fakeNet([
    [/chart\/ITC\.NS/, meta(420, 410)],
    [/mf\/search/, [{ schemeCode: 5, schemeName: 'Flexi Cap Fund - Direct Plan - Growth' }]],
    [/mf\/5$/, { meta: {}, data: [{ date: '02-12-2026', nav: '55' }, { date: '01-12-2026', nav: '54' }] }],
  ]);
  const state = { settings: {}, holdings: { stocks: [{ id: 'a', name: 'ITC' }, { id: 'z', name: 'ZZZ', symbol: 'ZZZ.NS' }], mf: [{ id: 'f', scheme: 'Flexi Cap Fund - Direct Growth', nav: 50 }], metals: [] } };
  const res = await refreshPrices(state, { fetchFn: net, today: '2026-12-03' });
  const next = applyRefresh(state, res, '2026-12-03T09:20:00.000Z');
  assert.equal(next.holdings.stocks[0].prevPrice, 410);
  assert.equal(next.holdings.mf[0].prevNav, 54);
  assert.equal(next.holdings.stocks[1].priceIssue, true);
  assert.equal(next.settings.pricesUpdated, '2026-12-03T09:20:00.000Z');
});

test('metal refresh uses the India premium from settings and records the source', async () => {
  const { refreshPrices } = require('../../src/investments/refresh');
  const fetchFn = async (url) => {
    const ok = (b) => reply(b);
    if (/gold-api\.com\/price\/XAU/.test(url)) return ok({ price: 4000 });
    if (/gold-api\.com\/price\/XAG/.test(url)) return ok({ price: 50 });
    if (/gold-api\.com\/price\/XPT/.test(url)) return ok({ price: 1500 });
    if (/INR%3DX/.test(url)) return ok({ chart: { result: [{ meta: { regularMarketPrice: 90 } }] } });
    return reply({}, false);
  };
  const base = { holdings: { stocks: [], mf: [], metals: [{ id: 'm', metal: 'Gold' }] }, settings: { goldAdjust: 0 } };
  const a = await refreshPrices(base, { which: ['metals'], fetchFn });
  const b = await refreshPrices({ ...base, settings: { goldAdjust: 10 } }, { which: ['metals'], fetchFn });
  assert.ok(a.settings.goldRate > 0);
  assert.ok(Math.abs(b.settings.goldRate / a.settings.goldRate - 1.1) < 0.001);
  assert.match(a.settings.ratesSource, /gold-api/);
});
