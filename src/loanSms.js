/**
 * A bank message that is a loan repayment. The messages the app reads become entries to check; when one names a person you lent to (money in)
 * or borrowed from (money out), or its amount is exactly what is owed, the review sheet offers to match it to that loan in one tap
 * (src/repayMatch.js adoptEntry): the loan's balance, the Loans screens, Home's dues and the account all follow. Pure, tested in tests/suites/loan-sms.mjs.
 */
import { repaymentTargets } from './repayMatch';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const words = (s) => norm(s).split(' ').filter((w) => w.length >= 3);

/** True when the payee text carries the person's name (a whole word of it, 3+ letters). */
export function namesPerson(party, person) {
  const p = new Set(words(party));
  return words(person).some((w) => p.has(w));
}

/** The loan or person an entry most likely repays: { target, reason: 'name' | 'amount' }, or null when nothing fits well enough. */
export function loanSuggestion(db, txn, now = new Date()) {
  const targets = repaymentTargets(db, txn, now).filter((x) => x.kind === 'loan');
  if (!targets.length) return null;
  const amt = Math.round((Number(txn.amount) || 0) * 100) / 100;
  const byName = targets.filter((x) => namesPerson(txn.party, x.person));
  if (byName.length) {
    // Several loans with the person: the one the amount settles, else the one nearest to it (repaymentTargets lists the closest first).
    return { target: byName.find((x) => Math.abs(x.owed - amt) < 0.005) || byName[0], reason: 'name' };
  }
  const exact = targets.filter((x) => Math.abs(x.owed - amt) < 0.005);
  return exact.length === 1 ? { target: exact[0], reason: 'amount' } : null;
}

/** [{ txn, target, reason }] for the entries that look like a loan payment, in the order given. */
export function loanSuggestions(db, entries, now = new Date()) {
  const out = [];
  for (const x of entries || []) {
    if (!x || x.type === 'transfer') continue;
    const s = loanSuggestion(db, x, now);
    if (s) out.push({ txn: x, ...s });
  }
  return out;
}
