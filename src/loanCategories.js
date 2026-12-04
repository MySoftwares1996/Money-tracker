/**
 * Daily Expenses: an income in the category "Loan" (money you borrowed) or a spend in "Loan given" (money you lent) opens the
 * Loans tool's add form with what was typed; saving the loan there records it and, through its link (src/links.js), the money
 * arriving in or leaving the account in Daily Expenses. Pure, tested (tests/suites/loan-categories.mjs).
 */
import { SOURCES } from './optionSources';
import { withIcon } from './categoryIcons';

export const LOAN_TAKEN = 'Loan';
export const LOAN_GIVEN = 'Loan given';
const TAKEN = /^(loan|loan (taken|received)|borrowed)$/i;
const GIVEN = /^(loan given|lent|lent money)$/i;

/** 'borrowed' or 'lent' when this type and category is a loan to record in Loans, else null. */
export function loanDirFor(type, category) {
  const c = String(category || '').trim();
  if (type === 'income' && TAKEN.test(c)) return 'borrowed';
  if (type === 'spend' && GIVEN.test(c)) return 'lent';
  return null;
}

/** A category list with one more choice at the end when it is not there yet. */
const withChoice = (source, name) => ({
  ...source,
  read: (db) => {
    const list = source.read(db);
    return list.some((o) => String(o.value).toLowerCase() === name.toLowerCase()) ? list : [...list, { value: name, label: withIcon(name) }];
  },
});
/** The income categories with "Loan", the spend ones with "Loan given". */
export const incomeWithLoan = withChoice(SOURCES.incomeCategory, LOAN_TAKEN);
export const spendWithLoan = withChoice(SOURCES.spendCategory, LOAN_GIVEN);

const dayKey = (iso) => { const d = new Date(iso || Date.now()); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** The Loans add form, filled from the expense form: who, how much, the day and the account. */
export function loanDraftFrom({ dir, amount, at, account, party, note } = {}) {
  const who = String(party || '').trim();
  return {
    dir: dir === 'lent' ? 'lent' : 'borrowed', person: /^unknown$/i.test(who) ? '' : who, principal: amount ? String(amount) : '',
    start: dayKey(at), account: account || null, note: String(note || '').trim(),
  };
}
