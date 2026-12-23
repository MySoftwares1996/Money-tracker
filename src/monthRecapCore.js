/**
 * The month in one card, shown on the Dashboard for the first week of the next month (src/MonthRecapCard.js), and as text to share.
 * Pure: built on monthDetail (the same "spent" as Home), so the figures match the rest of the app.
 *
 *   recapMonth(now)              the month to recap: last month, during the first `RECAP_DAYS` days of this one; else null
 *   monthRecap(txns, mk, now)    { mk, spent, earned, saved, vsLast, top, biggest, noSpend, count, bars } or null when nothing was spent
 *   recapText(r, label)          the share text
 *   showRecap(settings, mk)      false once that month's card was hidden
 */
import { monthDetail, prevMonth } from './monthDetail';
import { inr } from './storeCore';

export const RECAP_DAYS = 7;
const pad = (n) => String(n).padStart(2, '0');
const mkOfDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export function recapMonth(now = new Date()) {
  return now.getDate() <= RECAP_DAYS ? prevMonth(mkOfDate(now)) : null;
}

export function monthRecap(txns, mk, now = new Date()) {
  if (!mk) return null;
  const d = monthDetail(txns, mk, now);
  if (!(d.spent > 0)) return null;
  const top = d.categories[0] || null;
  const big = d.biggest[0] || null;
  const prev = d.vsLastSpent.prev;
  // The spending per stretch of the month (the weeks), for the little bars on the card.
  const bars = d.weeks.map((w) => w.spent);
  return {
    mk, spent: d.spent, earned: d.earned, saved: d.earned > 0 ? Math.round(d.earned - d.spent) : null,
    vsLast: prev > 0 ? { diff: Math.round(d.spent - prev), pct: d.vsLastSpent.pct } : null,
    top: top ? { label: top.label, amount: top.amount, share: top.share } : null,
    biggest: big ? { party: big.party || big.category || '', amount: Number(big.amount) || 0 } : null,
    noSpend: d.quietDays, count: d.count, bars,
  };
}

export function vsLine(r) {
  if (!r || !r.vsLast) return '';
  const { diff } = r.vsLast;
  if (diff === 0) return 'The same as the month before';
  return diff < 0 ? `▼ ${inr(-diff)} less than the month before` : `▲ ${inr(diff)} more than the month before`;
}

export function recapText(r, label) {
  if (!r) return '';
  const lines = [
    `${label} in Money Hub`,
    `Spent ${inr(r.spent)}${r.vsLast ? ` (${vsLine(r).replace(/^[▲▼] /, '')})` : ''}`,
    r.top ? `Top category: ${r.top.label} · ${inr(r.top.amount)}` : '',
    r.biggest ? `Biggest spend: ${r.biggest.party} · ${inr(r.biggest.amount)}` : '',
    `No-spend days: ${r.noSpend}`,
    r.saved != null ? (r.saved >= 0 ? `Saved: ${inr(r.saved)}` : `Spent ${inr(-r.saved)} more than came in`) : '',
  ];
  return lines.filter(Boolean).join('\n');
}

export const showRecap = (settings, mk) => !!mk && (settings?.recapHidden || '') !== mk;
