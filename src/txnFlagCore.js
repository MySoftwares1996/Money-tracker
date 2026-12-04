/**
 * The Transactions row's two small facts and how they are changed (pure, tested in tests/suites/txn-flag.mjs):
 *  - flagPill(x, now): the pill under a spend row: { tone: 'ok' | 'off' | 'plan' } (planned wins; income and transfers carry none)
 *  - setExpenseFlag / setEntryAccount: the entry with "counts as an expense" or its account changed (nothing else touched)
 *  - withMerchantFlag(rules, x, { isExpense, account }): the merchant rules with this name's choice remembered (an existing rule keeps its category)
 */
import { countState } from './txnWhereCore';
import { friendlyPayee } from './senderNameCore';

/** The pill a spend row carries: counted (green), not an expense (grey) or planned; null for income and transfers. */
export function flagPill(x, now = Date.now()) {
  if (!x || x.type !== 'spend') return null;
  const cs = countState(x, now);
  if (cs.state === 'planned') return { tone: 'plan' };
  if (cs.state === 'off') return { tone: 'off' };
  return { tone: 'ok' };
}

/** Does this entry count as an expense? (A spend not marked otherwise.) */
export const countsAsExpense = (x) => !!x && x.type === 'spend' && x.isExpense !== false;

const mapOne = (txns, id, fn) => (txns || []).map((x) => (x && x.id === id ? fn(x) : x));

/** The entries with one entry's "counts as an expense" set; every other entry is the same object. */
export const setExpenseFlag = (txns, id, on) => mapOne(txns, id, (x) => (x.type === 'spend' ? { ...x, isExpense: !!on } : x));

/** The entries with one entry moved to another account (a transfer keeps its own two sides). */
export const setEntryAccount = (txns, id, account) => mapOne(txns, id, (x) => (x.type === 'transfer' || !account ? x : { ...x, account }));

/** The name a merchant rule is filed under for this entry (the clean payee). */
export const flagWord = (x) => String(friendlyPayee(x) || x?.party || '').trim();

/**
 * The rules with this entry's name remembered as "always / never an expense" and/or "always this account". Needs a category on the entry
 * (a rule is a category rule first). An existing rule for the same word is updated and keeps its own category; others are untouched.
 * `make` is makeRule (passed in to keep this file free of imports from the big module).
 */
export function withMerchantFlag(rules, x, { isExpense, account } = {}, make) {
  const word = flagWord(x);
  const list = Array.isArray(rules) ? rules : [];
  if (!x || word.length < 2 || !x.category || typeof make !== 'function') return list;
  const cur = list.find((r) => r && String(r.word).toLowerCase() === word.toLowerCase() && (r.type || 'spend') === (x.type === 'income' ? 'income' : 'spend'));
  const flags = { ...(typeof isExpense === 'boolean' ? { isExpense } : {}), ...(account ? { account } : {}) };
  const next = make({ ...(cur || {}), word, category: cur ? cur.category : x.category, main: cur ? cur.main : x.main || null, type: x.type === 'income' ? 'income' : 'spend', ...flags }, cur ? cur.id : undefined);
  if (!next) return list;
  return cur ? list.map((r) => (r === cur ? next : r)) : [...list, next];
}
