/**
 * The Home card for bank messages that wait for review (pure, no React). It shows the newest one with Save / Review / Not an expense,
 * or, when several wait, a count with Save all / Review. Saving here does exactly what the review sheet in Expenses does
 * (`needsReview` off, then refunds are linked), and every save can be undone with the txn rows as they were.
 */
import { syncRefundCategories } from './expenseSmart';

/** The rows waiting for review, newest first. */
export function waitingRows(txns = []) {
  return (txns || []).filter((x) => x && x.needsReview).sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0));
}

/** What the card says: null when nothing waits. `total` is the signed money of all waiting rows (money in is plus). */
export function bankCardPlan(txns = []) {
  const rows = waitingRows(txns);
  if (!rows.length) return null;
  const signed = (x) => (x.type === 'income' ? 1 : -1) * Math.abs(Number(x.amount) || 0);
  return { count: rows.length, latest: rows[0], total: rows.reduce((s, x) => s + signed(x), 0), many: rows.length > 1 };
}

const mapTxns = (db, fn) => ({ ...db, expenses: { ...db.expenses, txns: syncRefundCategories(db.expenses.txns.map(fn)) } });

/** db with these rows saved (`ids` null = every waiting row). Their category stays empty until you choose one, as in the review sheet. */
export function saveWaiting(db, ids = null) {
  const want = ids ? new Set(ids) : null;
  return mapTxns(db, (x) => (x.needsReview && (!want || want.has(x.id)) ? { ...x, needsReview: false } : x));
}

/** db with this row saved but not counted as an expense (a transfer between your own accounts, say). */
export function saveNotExpense(db, id) {
  return mapTxns(db, (x) => (x.needsReview && x.id === id ? { ...x, needsReview: false, isExpense: false } : x));
}

/** db with the given rows put back as they were (`before` is the array of original rows). Rows are matched by id. */
export function restoreRows(db, before = []) {
  const byId = new Map(before.map((x) => [x.id, x]));
  return { ...db, expenses: { ...db.expenses, txns: db.expenses.txns.map((x) => byId.get(x.id) || x) } };
}
