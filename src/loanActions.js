/** What the Loans screens do to db.loans, as pure functions (tested). The entries they make in Daily Expenses are src/links.js loanEntries. */
import { makeLoan, loanProblems, paymentsWithIds } from './loanCore';
import { uid } from './storeCore';
import { defaultLoanAccount } from './links';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const emptyLoans = () => ({ items: [] });

/** The loan to save from the form's text fields, or { error } with the first problem in words. The money goes through `account` (default: the usual account). */
export function buildLoan(db, f, id) {
  const l = makeLoan({ ...f, account: f.account || defaultLoanAccount(db) || undefined }, id || uid());
  const problems = loanProblems(l);
  return problems.length ? { error: problems[0] } : { loan: l };
}

/** db with the loan added (or, with `id`, the same loan changed: its payments stay). */
export function saveLoan(db, f, id = null) {
  const cur = id ? (db.loans?.items || []).find((x) => x.id === id) : null;
  const built = buildLoan(db, { ...f, payments: cur ? cur.payments : [] }, id);
  if (built.error) return { error: built.error };
  const items = db.loans?.items || [];
  const next = cur ? items.map((x) => (x.id === id ? { ...built.loan, closed: cur.closed && f.closed !== false } : x)) : [...items, built.loan];
  return { db: { ...db, loans: { ...(db.loans || {}), items: next } }, loan: built.loan };
}

/** db without the loan (its entries go with it). */
export const deleteLoan = (db, id) => ({ ...db, loans: { ...(db.loans || {}), items: (db.loans?.items || []).filter((x) => x.id !== id) } });

/** db with a payment on the loan: `date` 'YYYY-MM-DD', `account` the account the money moved through (default: the loan's). */
export function addPayment(db, id, { amount, date, account = '', note = '' }) {
  const a = r2(amount);
  if (!(a > 0)) return { error: 'Enter the amount.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return { error: 'Pick the date.' };
  const items = db.loans?.items || [];
  if (!items.some((x) => x.id === id)) return { error: 'That loan no longer exists.' };
  const pay = { id: uid(), date, amount: a, note: String(note || '').trim(), ...(account ? { account } : {}) };
  return { db: { ...db, loans: { ...(db.loans || {}), items: items.map((x) => (x.id === id ? { ...x, payments: [...paymentsWithIds(x), pay] } : x)) } } };
}

/** db with one payment taken off the loan. */
export function dropPayment(db, id, paymentId) {
  const items = db.loans?.items || [];
  return { ...db, loans: { ...(db.loans || {}), items: items.map((x) => (x.id === id ? { ...x, payments: paymentsWithIds(x).filter((p) => p.id !== paymentId) } : x)) } };
}

/** db with the loan marked settled (or open again). */
export const setClosed = (db, id, closed) => ({ ...db, loans: { ...(db.loans || {}), items: (db.loans?.items || []).map((x) => (x.id === id ? { ...x, closed: !!closed } : x)) } });

/** Notes that a reminder was sent to the person of loan `id` now. */
export const markReminded = (db, id, at = new Date().toISOString()) => ({ ...db, loans: { ...(db.loans || {}), items: (db.loans?.items || []).map((x) => (x.id === id ? { ...x, remindedAt: at } : x)) } });
