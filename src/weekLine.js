/**
 * Home's one-line weekly summary: "You spent ₹4,200 in the last 7 days, ₹300 less than the 7 days before". Pure (no React), so it is tested.
 * Counts spends that are expenses and not waiting for review; whole rupees.
 */
const DAY = 86400000;

export function weekTotals(txns, now = new Date()) {
  const end = now.getTime();
  let thisWeek = 0;
  let before = 0;
  for (const x of txns || []) {
    if (!x || x.type !== 'spend' || x.isExpense === false || x.needsReview) continue;
    const at = new Date(x.at).getTime();
    if (!Number.isFinite(at) || at > end) continue;
    const amt = Number(x.ownAmount ?? x.amount) || 0;
    if (at > end - 7 * DAY) thisWeek += amt;
    else if (at > end - 14 * DAY) before += amt;
  }
  return { thisWeek: Math.round(thisWeek), before: Math.round(before) };
}

/** { thisWeek, before, diff, kind: 'none' | 'first' | 'less' | 'more' | 'same' } */
export function weekLine(txns, now = new Date()) {
  const { thisWeek, before } = weekTotals(txns, now);
  const diff = thisWeek - before;
  const kind = thisWeek === 0 && before === 0 ? 'none' : before === 0 ? 'first' : diff < 0 ? 'less' : diff > 0 ? 'more' : 'same';
  return { thisWeek, before, diff: Math.abs(diff), kind };
}
