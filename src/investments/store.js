import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CATEGORIES } from './categories';
import { applyEntry, DEFAULT_ACCOUNTS } from './entry';
import { applyRefresh, LINK_KEYS, refreshPrices } from './refresh';
import Calc from './calc';
import { isoDate, today } from './format';

const STORAGE_KEY = 'investment-tracker:data:v1';
const PREFS_KEY = 'investment-tracker:prefs:v1';
export const DATA_VERSION = 1;

/** Lets the Money Hub backup read and replace the live portfolio (src/portfolioBackup.js); set while the store is on screen. */
export const bridge = { get: null, set: null };

export function uid() {
  return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function emptyState() {
  const holdings = {};
  CATEGORIES.forEach((c) => { holdings[c.id] = []; });
  return { version: DATA_VERSION, settings: { goldRate: '', silverRate: '', platinumRate: '', ratesUpdated: null, accounts: DEFAULT_ACCOUNTS.slice() }, holdings, transactions: [] };
}

/** Coerce anything (old saves, imported backups) into a valid state object. */
export function normalize(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  base.settings = { ...base.settings, ...(raw.settings || {}) };
  if (!Array.isArray(base.settings.accounts) || !base.settings.accounts.length) base.settings.accounts = DEFAULT_ACCOUNTS.slice();
  base.transactions = Array.isArray(raw.transactions) ? raw.transactions.filter((x) => x && typeof x === 'object') : [];
  CATEGORIES.forEach((c) => {
    const list = raw.holdings && raw.holdings[c.id];
    base.holdings[c.id] = Array.isArray(list)
      ? list.filter((x) => x && typeof x === 'object').map((x) => ({ id: uid(), ...x }))
      : [];
  });
  return base;
}

export function countHoldings(state) {
  return CATEGORIES.reduce((a, c) => a + state.holdings[c.id].length, 0);
}

export function valuate(state, catId, item) {
  return Calc.value(catId, item, { rates: state.settings });
}

/** Valued rows for one category: { item, v, cagr, gainPct }. */
export function rowsFor(state, cat) {
  return state.holdings[cat.id].map((item) => {
    const v = valuate(state, cat.id, item);
    // With several purchases a single-date CAGR is misleading; those holdings show XIRR instead.
    const hasLots = Array.isArray(item.lots) && item.lots.length > 0;
    const cagr = cat.cagr && cat.cagr(item) && !hasLots ? Calc.cagr(v.invested, v.current, Calc.yearsBetween(v.startDate)) : null;
    return { item, v, cagr, xirr: v.xirr, gainPct: v.invested > 0 ? v.gain / v.invested : null };
  });
}

export function sampleData() {
  const y = (n) => { const d = new Date(); d.setFullYear(d.getFullYear() - n); return isoDate(d); };
  const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDate(d); };
  const s = emptyState();
  s.settings = { goldRate: 13000, silverRate: 175, platinumRate: 4200, ratesUpdated: today() };
  const add = (cat, items) => { s.holdings[cat] = items.map((x) => ({ id: uid(), ...x })); };
  add('stocks', [
    { name: 'HDFCBANK', exchange: 'NSE', qty: 120, avgPrice: 1479.17, currentPrice: 1925, sector: 'Banking', buyDate: y(3), broker: 'Zerodha', lots: [{ qty: 70, price: 1450, date: y(3) }, { qty: 50, price: 1520, date: y(2) }] },
    { name: 'INFY', exchange: 'NSE', qty: 80, avgPrice: 1620, currentPrice: 1540, sector: 'IT', buyDate: y(2), broker: 'Zerodha' },
    { name: 'TATAMOTORS', exchange: 'NSE', qty: 200, avgPrice: 410, currentPrice: 720, sector: 'Auto', buyDate: y(4), broker: 'Groww' },
    { name: 'ITC', exchange: 'BSE', qty: 300, avgPrice: 265, currentPrice: 418, sector: 'FMCG', buyDate: y(5), broker: 'Groww' },
  ]);
  add('mf', [
    { scheme: 'Flexi Cap Fund – Direct Growth', amc: 'Sample AMC', fundType: 'Equity – Flexi / Multi cap', mode: 'SIP', invested: 360000, units: 5210.4, nav: 92.35, sipAmount: 10000, sipDay: 5, startDate: y(3),
      lots: [{ amount: 120000, units: 1800, price: 66.67, date: y(3) }, { amount: 120000, units: 1700.4, price: 70.57, date: y(2) }, { amount: 120000, units: 1710, price: 70.18, date: y(1) }] },
    { scheme: 'Nifty 50 Index Fund – Direct', amc: 'Sample AMC', fundType: 'Index fund / ETF', mode: 'SIP + Lump sum', invested: 250000, units: 11420, nav: 26.1, sipAmount: 5000, sipDay: 10, startDate: y(2) },
    { scheme: 'Tax Saver (ELSS) – Direct', amc: 'Sample AMC', fundType: 'ELSS (tax saver)', mode: 'Lump sum', invested: 150000, units: 1650, nav: 118.4, startDate: y(4) },
  ]);
  add('metals', [
    { description: 'Wedding jewellery', metal: 'Gold', form: 'Jewellery', purity: '22K (916)', grossWeight: 86, netWeight: 80, purchasePrice: 360000, purchaseDate: y(8), location: 'Bank locker' },
    { description: 'SGB 2021-22 Series V', metal: 'Gold', form: 'Sovereign Gold Bond (SGB)', purity: 'Fine (24K / 999)', netWeight: 20, purchasePrice: 96000, purchaseDate: y(4), location: 'RBI Retail Direct' },
    { description: 'Silver coins', metal: 'Silver', form: 'Coin / Bar', purity: 'Fine (24K / 999)', netWeight: 500 },
  ]);
  add('property', [
    { name: '2BHK apartment', propType: 'Residential – Flat', location: 'Pune', purchasePrice: 6500000, otherCosts: 450000, marketValue: 9200000, loanOutstanding: 3100000, emi: 42000, rent: 22000, purchaseDate: y(6) },
    { name: 'Residential plot', propType: 'Plot / Land', location: 'Hometown', purchasePrice: 1200000, otherCosts: 80000, marketValue: 2000000, purchaseDate: y(7) },
  ]);
  add('epf', [
    { employer: 'Current employer', uan: '100XXXXXXX01', employeeShare: 520000, employerShare: 160000, interest: 185000, epsBalance: 125000, monthlyEmployee: 7200, monthlyEmployer: 2200, rate: 8.25, joinDate: y(5), asOn: today(), status: 'Active' },
    { employer: 'Previous employer', uan: '100XXXXXXX01', employeeShare: 140000, employerShare: 43000, interest: 52000, epsBalance: 60000, rate: 8.25, joinDate: y(9), status: 'Previous employer – not transferred' },
  ]);
  add('others', [
    { name: 'PPF account', type: 'PPF', institution: 'SBI', invested: 600000, currentValue: 812000, rate: 7.1, startDate: y(6), maturityDate: inDays(365 * 9), monthly: 12500 },
    { name: 'NPS Tier I', type: 'NPS', institution: 'NSDL', invested: 300000, currentValue: 382000, startDate: y(4), monthly: 5000 },
    { name: 'Bank FD', type: 'Fixed Deposit (FD)', institution: 'HDFC Bank', invested: 200000, rate: 7.25, startDate: y(1), maturityDate: inDays(45) },
    { name: 'NSC VIII', type: 'NSC', institution: 'Post Office', invested: 100000, rate: 7.7, startDate: y(2), maturityDate: inDays(365 * 3) },
    { name: 'Bitcoin', type: 'Crypto', institution: 'Exchange', invested: 50000, currentValue: 41000, startDate: y(1) },
    { name: 'Emergency fund', type: 'Savings / Cash', institution: 'Savings a/c', invested: 300000, currentValue: 300000 },
  ]);
  return s;
}

// ------------------------------------------------------------------ context --

const StoreContext = createContext(null);
export const useStore = () => useContext(StoreContext);

export function StoreProvider({ children }) {
  const [state, setState] = useState(emptyState);
  const [prefs, setPrefs] = useState({ theme: null });
  const [ready, setReady] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const loaded = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const [[, data], [, p]] = await AsyncStorage.multiGet([STORAGE_KEY, PREFS_KEY]);
        if (data) setState(normalize(JSON.parse(data)));
        if (p) setPrefs({ theme: null, ...JSON.parse(p) });
      } catch (e) {
        setSaveError('Could not read saved data: ' + e.message);
      } finally {
        loaded.current = true;
        setReady(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state))
      .then(() => setSaveError(null))
      .catch((e) => setSaveError('Could not save: ' + e.message));
  }, [state]);

  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs)).catch(() => {});
  }, [prefs]);

  const saveItem = useCallback((catId, data, id) => {
    setState((s) => {
      const list = s.holdings[catId].slice();
      const now = new Date().toISOString();
      if (id) {
        const idx = list.findIndex((x) => x.id === id);
        if (idx < 0) return s;
        const kept = {};
        LINK_KEYS.forEach((k) => { if (list[idx][k] !== undefined) kept[k] = list[idx][k]; });   // symbol / scheme code survive an edit
        const old = list[idx];
        const priceTouched = (data.currentPrice !== undefined && Number(data.currentPrice) !== Number(old.currentPrice)) || (data.nav !== undefined && Number(data.nav) !== Number(old.nav));
        if (priceTouched) { delete kept.prevPrice; delete kept.prevNav; delete kept.priceDate; delete kept.navDate; }   // typed by hand: no longer a live quote
        if (data.symbol !== undefined && String(data.symbol).trim() !== String(list[idx].symbol || '').trim()) delete kept.symbolAuto;   // a ticker typed in the form is trusted
        list[idx] = { id, createdAt: list[idx].createdAt, ...kept, ...data, updatedAt: now };
      } else {
        list.push({ id: uid(), createdAt: now, ...data });
      }
      return { ...s, holdings: { ...s.holdings, [catId]: list } };
    });
  }, []);

  const patchItem = useCallback((catId, id, patch) => {
    setState((s) => {
      const list = s.holdings[catId].map((x) => {
        if (x.id !== id) return x;
        const next = { ...x, ...patch, updatedAt: new Date().toISOString() };
        if ('currentPrice' in patch || 'nav' in patch) { delete next.prevPrice; delete next.prevNav; delete next.priceDate; delete next.navDate; }   // a hand-entered price is not a live quote
        Object.keys(patch).forEach((k) => { if (patch[k] === undefined) delete next[k]; });
        return next;
      });
      return { ...s, holdings: { ...s.holdings, [catId]: list } };
    });
  }, []);

  const deleteItem = useCallback((catId, id) => {
    setState((s) => ({ ...s, holdings: { ...s.holdings, [catId]: s.holdings[catId].filter((x) => x.id !== id) } }));
  }, []);

  const setRate = useCallback((key, value) => {
    setState((s) => ({ ...s, settings: { ...s.settings, [key]: value, ratesUpdated: today() } }));
  }, []);

  // A plain setting (e.g. allocation targets): no "rates updated" stamp.
  const setSetting = useCallback((key, value) => {
    setState((s) => ({ ...s, settings: { ...s.settings, [key]: value } }));
  }, []);

  const replaceAll = useCallback((next) => setState(normalize(next)), []);

  // Record a buy / SIP / sell and apply it to the holding. Returns { error } or { transaction }.
  const stateRef = useRef(state);
  stateRef.current = state;
  const addEntry = useCallback((entry) => {
    const r = applyEntry(stateRef.current, entry);
    if (!r.error) setState(r.state);
    return r;
  }, []);

  // Fetch live prices for stocks / funds / metals and apply them. Resolves to { updated, failed }.
  const refresh = useCallback(async (which) => {
    const res = await refreshPrices(stateRef.current, { which });
    if (res.patches.length || res.settings) setState((s) => applyRefresh(s, res));
    return { updated: res.updated, failed: res.failed, stale: res.stale };
  }, []);

  useEffect(() => {
    bridge.get = () => stateRef.current;
    bridge.set = (next) => replaceAll(next);
    return () => { bridge.get = null; bridge.set = null; };
  }, [replaceAll]);

  const value = useMemo(() => ({
    state, prefs, ready, saveError, setPrefs, saveItem, patchItem, deleteItem, setRate, setSetting, replaceAll, addEntry, refresh,
  }), [state, prefs, ready, saveError, saveItem, patchItem, deleteItem, setRate, setSetting, replaceAll, addEntry, refresh]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
