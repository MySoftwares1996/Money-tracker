/**
 * Subscription finder: payments that repeat in your history (same payee, a similar amount, on a steady rhythm: every week, month or year).
 * Pure (no React), so it is tested. `findSubscriptions` returns what looks like a subscription; the sheet (SubscriptionsSheet.js) turns one
 * into a repeating expense (moneyBudget.makeRecurring) or hides it.
 */
const DAY = 86400000;
const p2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const dayNo = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
export const nameKey = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const median = (xs) => { const a = [...xs].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

const RHYTHMS = [
  { frequency: 'weekly', min: 4, lo: 6, hi: 8, near: [5, 9], perYear: 52, maxAge: 21 },
  { frequency: 'monthly', min: 3, lo: 25, hi: 35, near: [24, 37], perYear: 12, maxAge: 50 },
  { frequency: 'yearly', min: 2, lo: 350, hi: 380, near: [345, 385], perYear: 1, maxAge: 420 },
];

function nextAfter(frequency, last, now) {
  const d = new Date(last.getFullYear(), last.getMonth(), last.getDate(), 12);
  const step = () => {
    if (frequency === 'weekly') d.setDate(d.getDate() + 7);
    else if (frequency === 'yearly') d.setFullYear(d.getFullYear() + 1);
    else { const day = last.getDate(); d.setDate(1); d.setMonth(d.getMonth() + 1); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
  };
  step();
  let guard = 0;
  while (dayNo(d) <= dayNo(now) && guard++ < 400) step();
  return ymd(d);
}

/**
 * @param txns      the saved entries (expenses.txns)
 * @param recurring the repeating expenses already set up (their titles mark a subscription as done)
 * @param hidden    name keys the owner said are not subscriptions
 * @returns [{ key, name, amount, frequency, count, last, next, category, main, yearly, known }] biggest yearly cost first
 */
export function findSubscriptions(txns, { recurring = [], hidden = [], now = new Date() } = {}) {
  const groups = new Map();
  for (const x of txns || []) {
    if (!x || x.type !== 'spend' || x.needsReview || x.isExpense === false || x.splitId || x.link) continue;
    const key = nameKey(x.party);
    const when = new Date(x.at);
    const amount = Math.abs(Number(x.amount) || 0);
    if (!key || !Number.isFinite(when.getTime()) || !(amount > 0) || when.getTime() > now.getTime()) continue;
    const g = groups.get(key) || [];
    g.push({ when, amount, x });
    groups.set(key, g);
  }
  const known = new Set((recurring || []).map((r) => nameKey(r.title)));
  const gone = new Set((hidden || []).map(nameKey));
  const out = [];
  for (const [key, rows] of groups) {
    if (gone.has(key)) continue;
    rows.sort((a, b) => a.when - b.when);
    const typical = median(rows.map((r) => r.amount));
    // One entry per day, and only amounts near the usual one (a one-off big payment to the same shop is not the subscription).
    const seen = new Set();
    const near = rows.filter((r) => Math.abs(r.amount - typical) <= typical * 0.2 && !seen.has(ymd(r.when)) && seen.add(ymd(r.when)));
    if (near.length < 2) continue;
    const gaps = near.slice(1).map((r, i) => dayNo(r.when) - dayNo(near[i].when));
    const gap = median(gaps);
    const rhythm = RHYTHMS.find((h) => near.length >= h.min && gap >= h.lo && gap <= h.hi && gaps.filter((g) => g >= h.near[0] && g <= h.near[1]).length >= Math.ceil(gaps.length * 0.7));
    if (!rhythm) continue;
    const last = near[near.length - 1];
    if (dayNo(now) - dayNo(last.when) > rhythm.maxAge) continue;   // stopped paying: not a live subscription
    const amount = Math.round(last.amount * 100) / 100;
    out.push({
      key, name: String(last.x.party).trim(), amount, frequency: rhythm.frequency, count: near.length,
      last: ymd(last.when), next: nextAfter(rhythm.frequency, last.when, now), category: last.x.category || null, main: last.x.main || null,
      yearly: Math.round(amount * rhythm.perYear), known: known.has(key),
    });
  }
  return out.sort((a, b) => b.yearly - a.yearly || a.name.localeCompare(b.name));
}

/** What the not-yet-set-up subscriptions cost in a year, and how many there are. */
/**
 * Rent, EMIs, loans, school fees, trips: payments that repeat but are not "quiet" subscriptions. The sheet lists them apart, and the
 * "You pay quietly" total leaves them out (it counted the rent and the yearly trip as if they were Netflix). Looks at the payee and the
 * category names.
 */
const BILL = /\brent\b|\bemi\b|\bloans?\b|mortgage|house ?owner|landlord|maintenance|society|school|tuition|college|\bfees?\b|travel|\btrips?\b|holiday|vacation|tour\b|salary|\bmaid\b|\bcook\b|\bdriver\b|chit|\bsip\b|mutual fund|investment|\brd\b|recurring deposit|insurance premium|tax/i;
export const isBill = (s) => BILL.test([s?.name, s?.category, s?.main].filter(Boolean).join(' '));

/** The totals of the subscriptions only (bills and rent left out): { yearly, count, todo }. */
export function subscriptionTotals(list) {
  const rows = (list || []).filter((r) => !isBill(r));
  return { yearly: rows.reduce((s, r) => s + r.yearly, 0), count: rows.length, todo: rows.filter((r) => !r.known).length };
}
