/** The figures on the Settings "at a glance" tiles (pure, tested): what the app holds, the credit cards, the reminders. */
export function dataGlance(data) {
  const ex = (data && data.expenses) || {};
  return {
    entries: (ex.txns || []).filter((x) => x && !x.needsReview).length,
    accounts: (ex.accounts || []).length,
    loans: ((data && data.loans && data.loans.items) || []).filter(Boolean).length,
  };
}

/** { count, withLimit }: the credit cards and how many have a limit set. */
export function cardsGlance(data) {
  const cards = ((data && data.expenses && data.expenses.accounts) || []).filter((a) => a && a.kind === 'credit card');
  return { count: cards.length, withLimit: cards.filter((a) => Number(a.creditLimit) > 0).length };
}

/** { repeating, review }: the repeating expenses and the daily review (its time when on). */
export function remindersGlance(data, review) {
  return { repeating: ((data && data.expenses && data.expenses.recurring) || []).length, review: review && review.enabled ? review.time : null };
}
