/**
 * Where the amount owed on "Milk & Water (to pay)" comes from, line by line, so the figure on the Accounts list, the account sheet, Home's dues and
 * the Milk & Water screen can be checked against the old app: the balance carried in, the Milk & Water days, anything else booked on the account,
 * and the payments, month by month. The lines add up to the balance exactly. Pure, tested in tests/suites/dues-breakdown.mjs.
 */
import { DUES_ACCOUNT } from './links';
import { accountSummaries, ALL_MONTHS } from './expenseFilter';
import { effectOn } from './accountTxnCore';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const mkOf = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : ''; };

/** { owed, opening, milk, other, paid, months: [{ mk, milk, other, paid }] } (milk and other are positive amounts added to what is owed, paid is what was paid off). */
export function duesBreakdown(db) {
  const accounts = db?.expenses?.accounts || [];
  const acct = accounts.find((a) => a.id === DUES_ACCOUNT.id);
  if (!acct) return null;
  const months = new Map();
  const at = (mk) => { if (!months.has(mk)) months.set(mk, { mk, milk: 0, other: 0, paid: 0 }); return months.get(mk); };
  let milk = 0; let other = 0; let paid = 0;
  for (const x of db?.expenses?.txns || []) {
    if (!x || x.needsReview) continue;
    const e = effectOn(x, DUES_ACCOUNT.id);
    if (!e) continue;
    const row = at(mkOf(x.at));
    if (e > 0) { paid += e; row.paid = r2(row.paid + e); }
    else if (x.link && x.link.src === 'delivery') { milk += -e; row.milk = r2(row.milk - e); }
    else { other += -e; row.other = r2(row.other - e); }
  }
  const opening = r2(Number(acct.opening) || 0);
  const sum = accountSummaries(accounts, db?.expenses?.txns || [], ALL_MONTHS).find((a) => a.id === DUES_ACCOUNT.id);
  return { owed: r2(Math.max(0, -(sum ? sum.balance : opening))), balance: sum ? sum.balance : opening, opening, milk: r2(milk), other: r2(other), paid: r2(paid), months: [...months.values()].sort((a, b) => (a.mk < b.mk ? 1 : -1)) };
}
