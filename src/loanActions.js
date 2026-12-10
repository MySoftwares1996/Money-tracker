/** What the Loans screens do to db.loans, as pure functions (tested). The entries they make in Daily Expenses are src/links.js loanEntries. */
import { makeLoan, loanProblems, paymentsWithIds } from './loanCore';
import { uid } from './storeCore';
import { defaultLoanAccount } from './links';
import { loanDirFor } from './loanCategories';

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

/* ---------- entries in "Loan given" / "Loan" that are not in Loans yet ---------- */

const dayOf = (iso) => { const d = new Date(iso || Date.now()); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const isPlainEntry = (x) => !!x && !x.link && !x.splitId && (x.type === 'spend' || x.type === 'income');

/** 'lent' | 'borrowed' when this entry is an ordinary spend in "Loan given" or income in "Loan", else null. */
export const entryLoanDir = (x) => (isPlainEntry(x) ? loanDirFor(x.type, x.category) : null);

/** Is there already a loan for this entry (same person, amount and day)? Then it is not offered again. */
const hasLoanFor = (db, x) => (db.loans?.items || []).some((l) => same(l.person, x.party) && r2(l.principal) === r2(x.amount) && String(l.start) === dayOf(x.at));

/** The entries that look like a loan but are not in Loans (reviewed ones only; a bank message waits for its review). */
export function unlinkedLoanEntries(db) {
  return (db.expenses?.txns || []).filter((x) => entryLoanDir(x) && !x.needsReview && String(x.party || '').trim() && !/^unknown$/i.test(String(x.party).trim()) && !hasLoanFor(db, x));
}

/**
 * db with the entry turned into a loan: the entry leaves Daily Expenses and a loan with the same person, amount, day and account is made;
 * the loan's own entry (src/links.js) puts the same money back in the same account, so balances do not change. { error } with the reason when it cannot.
 */
export function loanFromEntry(db, txnId) {
  const x = (db.expenses?.txns || []).find((t) => t.id === txnId);
  const dir = entryLoanDir(x);
  if (!dir) return { error: 'This entry is not a loan.' };
  const who = String(x.party || '').trim();
  if (!who || /^unknown$/i.test(who)) return { error: 'Write who the money was with first (Paid to / Received from).' };
  if (hasLoanFor(db, x)) return { error: 'This is already in Loans.' };
  const without = { ...db, expenses: { ...db.expenses, txns: db.expenses.txns.filter((t) => t.id !== txnId) } };
  const made = saveLoan(without, { dir, person: who, principal: x.amount, rate: '0', unit: 'month', type: 'simple', start: dayOf(x.at), due: '', account: x.account || x.toAccount || undefined, note: x.note || '' });
  return made.error ? { error: made.error } : { db: made.db, loan: made.loan };
}

/** db with every unlinked entry turned into a loan; { db, made, skipped }. */
export function loansFromEntries(db) {
  let cur = db; let made = 0; let skipped = 0;
  for (const x of unlinkedLoanEntries(db)) {
    const r = loanFromEntry(cur, x.id);
    if (r.db) { cur = r.db; made += 1; } else skipped += 1;
  }
  return { db: cur, made, skipped };
}
