/**
 * Quick review of bank messages: each waiting entry gets up to three category choices, best first, so most can be saved
 * with one tap (src/QuickReviewCard.js) instead of opening Add transaction for each.
 *
 *   reviewChoices(row, ctx)  ->  [{ key, category, main, sub, label, best, why }]
 *   saveWithChoice(db, id, choice) -> the next db (the entry saved as a normal entry, needsReview off)
 *
 * The choices come from, in order: what the app already filled in (a remembered payee, a refund, an ATM withdrawal), the payee memory,
 * a "contains this word" rule, the words in the message, then your most used categories of the same kind lately.
 * Pure: no React, no storage.
 */
import { suggestForPayee, guessCategory, syncRefundCategories } from './expenseSmart';
import { ruleFor } from './expensePlus';

const DAY = 86400000;
const keyOf = (c) => `${c.main || ''}›${c.category || ''}›${c.sub || ''}`.toLowerCase();
export const choiceLabel = (c) => (c.main && c.main !== c.category ? `${c.main} › ${c.category}` : c.category) + (c.sub ? ` › ${c.sub}` : '');

/** Categories of this kind, most used in the last `days` first (the newest breaks a tie). */
export function usualCategories(txns = [], type = 'spend', now = Date.now(), days = 90) {
  const from = now - days * DAY;
  const count = new Map();
  for (const x of txns || []) {
    if (!x || x.needsReview || x.type !== type || !x.category || x.category === 'Unknown' || x.splitId || x.refundOf) continue;
    const at = new Date(x.at).getTime();
    if (!(at >= from)) continue;
    const c = { category: x.category, main: type === 'spend' ? x.main || null : null, sub: null };
    const k = keyOf(c);
    const was = count.get(k) || { ...c, n: 0, at: 0 };
    count.set(k, { ...was, n: was.n + 1, at: Math.max(was.at, at) });
  }
  return [...count.values()].sort((a, b) => b.n - a.n || b.at - a.at).map(({ category, main, sub }) => ({ category, main, sub }));
}

/**
 * Up to `max` choices for a waiting entry, best first. Transfers and refunds get none (they are saved as they were filled in, or opened).
 * ctx: { rules (learnPayeeRules), categoryRules, categories (your names for this kind), txns, now }
 */
export function reviewChoices(row, { rules = {}, categoryRules = [], categories = [], txns = [], now = Date.now() } = {}, max = 3) {
  if (!row || row.type === 'transfer' || row.refundOf || Number(row.amount) < 0) return [];
  const type = row.type === 'income' ? 'income' : 'spend';
  const out = [];
  const add = (c, why) => {
    if (!c || !c.category || out.length >= max) return;
    const choice = { category: c.category, main: type === 'spend' ? c.main || null : null, sub: type === 'spend' ? c.sub || null : null };
    const k = keyOf(choice);
    // The same category without a sub-category is not shown twice.
    if (out.some((o) => o.key === k || (o.category === choice.category && (o.main || null) === (choice.main || null)))) return;
    out.push({ ...choice, key: k, label: choiceLabel(choice), why });
  };
  if (row.suggested && row.category) add(row, 'filled');
  const hit = suggestForPayee(rules, row.party, type);
  if (hit) add(hit, 'payee');
  const rule = ruleFor(categoryRules, { party: row.party || '', note: row.note || '', type });
  if (rule) add(rule, 'rule');
  const word = guessCategory(`${row.party || ''} ${row.raw || ''}`, categories);
  if (word) add({ category: word }, 'words');
  for (const c of usualCategories(txns, type, now)) add(c, 'usual');
  return out.map((c, i) => ({ ...c, best: i === 0 && c.why !== 'usual' }));
}

/** The entry saved with this choice, as Add transaction would save it: the category path, needsReview off. Unchanged db when it is gone. */
export function saveWithChoice(db, id, choice) {
  const ex = db?.expenses;
  if (!ex || !(ex.txns || []).some((x) => x.id === id && x.needsReview)) return db;
  const txns = ex.txns.map((x) => {
    if (x.id !== id) return x;
    const next = { ...x, needsReview: false };
    delete next.suggested;
    if (choice && choice.category) {
      next.category = choice.category;
      if (x.type === 'spend') { next.main = choice.main || x.main || null; next.sub = choice.sub || null; next.superSub = null; }
      else { next.main = null; next.sub = null; next.superSub = null; }
    }
    return next;
  });
  return { ...db, expenses: { ...ex, txns: syncRefundCategories(txns) } };
}

/** Can this waiting entry be saved straight from the list (it has a category, or one is offered)? */
export const canQuickSave = (row, choices = []) => !!row && row.type !== 'transfer' ? !!(row.category || choices.length) : !!row?.suggested;
