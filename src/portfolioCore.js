/**
 * The Investments portfolio inside a Money Hub backup (the backup file's `local.portfolio`). Pure, so it is tested
 * (tests/suites/portfolio-backup.mjs); the phone side is src/portfolioBackup.js.
 *
 * Restore "Add what is missing" merges by id (the newer edit of a holding wins, nothing is deleted); "Replace everything"
 * makes the portfolio match the backup.
 */

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const later = (a, b) => String(a?.updatedAt || a?.createdAt || '') >= String(b?.updatedAt || b?.createdAt || '');

/** What goes in the backup: the portfolio's data, or null when there is none (an untouched, empty portfolio is not kept). */
export function packPortfolio(state) {
  if (!isObj(state) || !isObj(state.holdings)) return null;
  const held = Object.values(state.holdings).some((l) => Array.isArray(l) && l.length);
  const txs = Array.isArray(state.transactions) && state.transactions.length;
  return held || txs ? { version: state.version || 1, settings: state.settings || {}, holdings: state.holdings, transactions: state.transactions || [] } : null;
}

const mergeById = (have, incoming) => {
  const out = Array.isArray(have) ? have.slice() : [];
  const at = new Map(out.map((x, i) => [x?.id, i]));
  for (const x of Array.isArray(incoming) ? incoming : []) {
    if (!isObj(x)) continue;
    if (x.id === undefined || !at.has(x.id)) { out.push(x); if (x.id !== undefined) at.set(x.id, out.length - 1); continue; }
    const i = at.get(x.id);
    if (!later(out[i], x)) out[i] = x;   // the backup's copy is the newer edit
  }
  return out;
};

/** The portfolio after "Add what is missing": everything here, plus what only the backup has. */
export function mergePortfolio(have, incoming) {
  if (!isObj(incoming)) return have;
  if (!isObj(have)) return incoming;
  const cats = new Set([...Object.keys(have.holdings || {}), ...Object.keys(incoming.holdings || {})]);
  const holdings = {};
  for (const c of cats) holdings[c] = mergeById(have.holdings?.[c], incoming.holdings?.[c]);
  const a = Array.isArray(have.settings?.accounts) ? have.settings.accounts : [];
  const b = Array.isArray(incoming.settings?.accounts) ? incoming.settings.accounts : [];
  const settings = { ...(incoming.settings || {}) };
  for (const [k, v] of Object.entries(have.settings || {})) if (v !== '' && v !== null && v !== undefined) settings[k] = v;   // the rates and the like here win unless empty
  settings.accounts = [...a, ...b.filter((x) => !a.includes(x))];
  return { ...have, settings, holdings, transactions: mergeById(have.transactions, incoming.transactions) };
}

/** Whether a parsed file is an Investment Tracker backup (the old app's own file: holdings at the top, no Money Hub `data`). */
export const isInvestmentTrackerBackup = (x) => isObj(x) && isObj(x.holdings) && !isObj(x.data) && !x.app;

/** An old Investment Tracker file as a Money Hub backup that holds only the portfolio, so Settings > Restore opens it too. */
export const fromInvestmentTracker = (x) => ({ app: 'Monthly_Expenses', schema: 1, exportedAt: String(x.exportedAt || ''), data: {}, local: { portfolio: x }, portfolioOnly: true });

/** How many holdings a portfolio has. */
export const holdingCount = (p) => (isObj(p) && isObj(p.holdings) ? Object.values(p.holdings).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0) : 0);
