/**
 * Checking a month's "Spent" figure against a total worked out by hand. The figure is simply the sum of the month's
 * saved spends that count as expenses; when it disagrees with a hand count the cause is almost always which entries
 * are in it: the same payment saved twice (typed in, then saved again from its bank SMS - the SMS importer only
 * compared bank messages with each other), an entry dated in the next or previous month, a spend marked "not
 * counted", or paise. Pure, so it is tested; the screen is the "Check this total" sheet in Expenses.
 */

const DAY = 24 * 60 * 60 * 1000;
const sameAmount = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.005;
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const similarParty = (a, b) => {
  const x = norm(a); const y = norm(b);
  if (!x || !y || x === 'unknown' || y === 'unknown') return false;
  return x === y || x.includes(y) || y.includes(x) || x.split(' ')[0] === y.split(' ')[0];
};

/** A saved entry that looks like the same payment as `row` (same type and amount, within `days`), or null. */
export function findMatchingEntry(txns = [], row, { excludeId = null, days = 3 } = {}) {
  const t = new Date(row?.at).getTime();
  let best = null;
  for (const x of txns) {
    // A split payment is one payment: it matches by its whole amount (seen once, through its first part).
    if (x.splitId && x.splitIndex !== 1) continue;
    const amt = x.splitId ? x.splitTotal : x.amount;
    if (x.id === excludeId || x.needsReview || x.type !== row.type || !sameAmount(amt, row.amount)) continue;
    const gap = Math.abs(new Date(x.paidAt || x.at).getTime() - t);   // an entry counted in another month matches by the day it was paid
    if (!(gap <= days * DAY)) continue;
    if (!best || gap < best.gap) best = { entry: x, gap };
  }
  return best ? best.entry : null;
}

/**
 * Pairs of counted spends that may be one payment saved twice: same amount within 3 days. `likely` when one came
 * from a bank SMS and the other was typed in, or the payee names match. Largest amounts first.
 */
export function possibleDoubles(spends = []) {
  const rows = [...spends].sort((a, b) => new Date(a.at) - new Date(b.at));
  const pairs = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i]; const b = rows[j];
      if (new Date(b.at) - new Date(a.at) > 3 * DAY) break;
      if (a.splitId && a.splitId === b.splitId) continue;   // two parts of one split payment are not a double payment
      if (!sameAmount(a.amount, b.amount)) continue;
      const mixed = (a.source === 'sms') !== (b.source === 'sms');
      pairs.push({ a, b, amount: Number(a.amount) || 0, likely: mixed || similarParty(a.party, b.party) });
    }
  }
  return pairs.sort((x, y) => (y.likely - x.likely) || (y.amount - x.amount));
}

const sum = (rows) => Math.round(rows.reduce((s, x) => s + (Number(x.amount) || 0), 0) * 100) / 100;

/**
 * What the month's Spent is made of, and what is left out of it: { counted, notCounted, transfers, unreviewed,
 * paise, doubles, edges } - each a { total, rows } (paise is just a number).
 */
export function spentCheck(month = []) {
  const saved = month.filter((x) => !x.needsReview);
  const counted = saved.filter((x) => x.type === 'spend' && x.isExpense !== false);
  const notCounted = saved.filter((x) => x.type === 'spend' && x.isExpense === false);
  const transfers = saved.filter((x) => x.type === 'transfer');
  const unreviewed = month.filter((x) => x.needsReview && x.type === 'spend');
  // Entries on the first or last day of the month: the ones a hand count most often puts in the other month.
  const edges = counted.filter((x) => {
    const d = new Date(x.at);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return d.getDate() === 1 || d.getDate() === last;
  });
  const paise = Math.round(counted.reduce((s, x) => s + ((Number(x.amount) || 0) % 1), 0) * 100) / 100;
  return {
    counted: { total: sum(counted), rows: counted },
    notCounted: { total: sum(notCounted), rows: notCounted },
    transfers: { total: sum(transfers), rows: transfers },
    unreviewed: { total: sum(unreviewed), rows: unreviewed },
    edges: { total: sum(edges), rows: edges },
    paise,
    doubles: possibleDoubles(counted),
  };
}

/** Counted entries that add up exactly to `gap` (one, or two together), to explain a difference. Up to 5 matches. */
export function entriesMakingUp(counted = [], gap) {
  const g = Math.round(Number(gap) * 100);
  if (!g) return [];
  const cents = counted.map((x) => ({ x, c: Math.round((Number(x.amount) || 0) * 100) }));
  const out = [];
  for (const a of cents) if (a.c === g) out.push([a.x]);
  for (let i = 0; i < cents.length && out.length < 5; i++) {
    for (let j = i + 1; j < cents.length && out.length < 5; j++) if (cents[i].c + cents[j].c === g) out.push([cents[i].x, cents[j].x]);
  }
  return out.slice(0, 5);
}
