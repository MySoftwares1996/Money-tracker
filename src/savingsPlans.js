/**
 * Savings goals by kind (pure, so it is tested): a gold purchase, an emergency fund, an annuity (a monthly saving over some years) or any
 * other goal. The goal itself (name, target, date, saved) is src/goalsCore.js; this file has the kind list and the sums behind each kind.
 */
const r2 = (n) => Math.round(n * 100) / 100;
const num = (v) => { const n = Number(String(v ?? '').replace(/[, ₹%]/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const GOAL_KINDS = [
  { key: 'gold', icon: '🪙', label: 'Gold purchase', hint: 'Save up to buy gold, jewellery or a coin' },
  { key: 'emergency', icon: '🛟', label: 'Emergency fund', hint: 'Months of your spending kept aside' },
  { key: 'annuity', icon: '📈', label: 'Annuity plan', hint: 'A fixed amount every month for some years' },
  { key: 'other', icon: '🎯', label: 'Other goal', hint: 'A phone, a trip, a fee' },
];
export const kindOf = (goal) => GOAL_KINDS.find((k) => k.key === goal?.kind) || GOAL_KINDS[3];
export const HORIZONS = [6, 12, 24, 36, 60];          // months to reach a goal
export const ANNUITY_YEARS = [5, 10, 15, 20, 25];
export const EMERGENCY_MONTHS = [3, 6, 9, 12];

/** The date `months` from `now`, as YYYY-MM-DD (a 31st becomes the month's last day). */
export function dateAfterMonths(months, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth() + Math.max(0, Math.round(months)), 1, 12);
  d.setDate(Math.min(now.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return ymd(d);
}

/** What `monthly` saved for `years` at `ratePct` a year grows to (a saving made at the end of each month). 0% is just the sum. */
export function annuityValue(monthly, years, ratePct = 0) {
  const p = num(monthly); const n = Math.round(num(years) * 12); const r = num(ratePct) / 1200;
  if (!p || !n) return 0;
  return Math.round(r > 0 ? p * ((1 + r) ** n - 1) / r : p * n);
}

/** What was put in over the years: the monthly amount times the months. */
export const annuityContributions = (monthly, years) => Math.round(num(monthly) * Math.round(num(years) * 12));

/** The monthly saving that reaches `target` in `years` at `ratePct`. */
export function monthlyForTarget(target, years, ratePct = 0) {
  const t = num(target); const n = Math.round(num(years) * 12); const r = num(ratePct) / 1200;
  if (!t || !n) return 0;
  return Math.ceil(r > 0 ? t * r / ((1 + r) ** n - 1) : t / n);
}

/**
 * Your usual spending a month: the average of the last `months` whole months that have entries (expenses only; money moved into
 * savings and linked entries are left out). 0 when there is nothing to go on.
 */
export function monthlySpend(txns, now = new Date(), months = 3) {
  const totals = new Map();
  const thisMonth = now.getFullYear() * 12 + now.getMonth();
  for (const x of txns || []) {
    if (!x || x.type !== 'spend' || x.needsReview || x.isExpense === false || x.link) continue;
    const d = new Date(x.at);
    if (!Number.isFinite(d.getTime())) continue;
    const m = d.getFullYear() * 12 + d.getMonth();
    if (m >= thisMonth || m < thisMonth - months) continue;
    totals.set(m, (totals.get(m) || 0) + (num(x.ownAmount ?? x.amount)));
  }
  if (!totals.size) return 0;
  return Math.round([...totals.values()].reduce((s, v) => s + v, 0) / totals.size);
}

/** The emergency fund for `months` of spending, rounded up to the next 1,000. */
export const emergencyTarget = (txns, months, now = new Date()) => {
  const spend = monthlySpend(txns, now);
  return spend ? Math.ceil((spend * num(months)) / 1000) * 1000 : 0;
};

export { r2 };
