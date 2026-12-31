/**
 * One payment split across several categories (a bulk shop, one UPI payment covering groceries, a gift and a bill).
 *
 * A split is saved as one ordinary spend entry per part, all sharing a `splitId` and the payment's details (payee,
 * time, account, tags, the bank message). Every total, budget, chart and filter in the app already works on entries,
 * so each part is counted in its own category with no special cases; the parts together add up to the payment.
 *
 * Each part carries `splitTotal` (the whole payment) and `splitIndex` / `splitCount` so a list can say "part 1 of 3",
 * and the editor can reopen the whole payment from any one part.
 */
import { uid } from './storeCore';

const round2 = (n) => Math.round(n * 100) / 100;

/** The parts' amounts as numbers; blank or invalid ones count as 0. */
const partAmount = (p, parse) => {
  const n = parse(p?.amount);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** How much of the payment is not yet given to a part (negative when the parts add up to more). */
export function splitRemaining(total, parts = [], parse = Number) {
  const used = parts.reduce((s, p) => s + partAmount(p, parse), 0);
  return round2((Number(total) || 0) - used);
}

/**
 * What is wrong with a split before it can be saved, or null when it is fine: at least two parts, every part with an
 * amount above zero, and the parts adding up to the payment exactly (to the paisa).
 */
export function splitProblem(total, parts = [], parse = Number) {
  if (!(Number(total) > 0)) return 'Enter the total amount paid first.';
  const used = parts.filter((p) => partAmount(p, parse) > 0);
  if (used.length < 2) return 'Give at least two parts an amount (or turn Split off).';
  if (used.length !== parts.length) return 'Every part needs an amount above zero - remove the empty ones.';
  const left = splitRemaining(total, parts, parse);
  if (Math.abs(left) >= 0.005) {
    return left > 0
      ? `₹${left.toLocaleString('en-IN')} of the payment is not in any part yet.`
      : `The parts add up to ₹${Math.abs(left).toLocaleString('en-IN')} more than the payment.`;
  }
  return null;
}

/**
 * The saved rows for a split: `base` is the payment as one entry (payee, time, account, tags, bank-message fields),
 * `parts` are [{ main, category, sub, tags, amount }]. The first part keeps `firstId` (the entry being edited, so its
 * place in lists and any reference to it stays), the others get new ids.
 */
export function buildSplitRows(base, parts, { total, parse = Number, splitId = uid(), firstId = base.id } = {}) {
  const n = parts.length;
  return parts.map((p, i) => ({
    ...base,
    id: i === 0 ? firstId : uid(),
    amount: round2(partAmount(p, parse)),
    // A part can have its own date (a cost spread over months, or parts paid on different days); else the payment's.
    at: p.at && Number.isFinite(Date.parse(p.at)) ? new Date(p.at).toISOString() : base.at,
    main: p.main || null,
    category: p.category || null,
    sub: p.sub || null,
    superSub: p.superSub || null,
    // Each part has its own tags; a part without its own list (an older caller) keeps the payment's.
    tags: Array.isArray(p.tags) ? p.tags : (base.tags || []),
    splitId, splitIndex: i + 1, splitCount: n, splitTotal: round2(Number(total)),
    // Receipts belong to the payment: kept once, on the first part, so deleting the split deletes them once.
    attachments: i === 0 ? (base.attachments || []) : [],
  }));
}

/** All parts of the split an entry belongs to, in order; just the entry itself when it is not split. */
export function splitGroup(txns = [], entry) {
  if (!entry?.splitId) return entry ? [entry] : [];
  return txns.filter((x) => x.splitId === entry.splitId).sort((a, b) => (a.splitIndex || 0) - (b.splitIndex || 0));
}

/** The editor's parts for an existing split (amounts as text, ready for the inputs). */
export function partsFromGroup(group = []) {
  return group.map((x, i) => ({ key: x.id, main: x.main || null, category: x.category || null, sub: x.sub || null, superSub: x.superSub || null, tags: x.tags || [], amount: String(x.amount ?? ''),
    ...(i > 0 && group[0] && x.at !== group[0].at ? { at: x.at } : {}) }));
}


/** The same day `n` months on (the 31st becomes the month's last day), at the same time. */
export function addMonthsTo(iso, n) {
  const d = new Date(iso);
  const day = d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1, d.getHours(), d.getMinutes());
  t.setDate(Math.min(day, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
  return t.toISOString();
}

/**
 * A payment spread over `months` months (an insurance premium, a yearly fee): that many parts of equal amounts (the odd paise on
 * the first ones), the first on the payment's date and each next one a month later, all with the same category. The parts add
 * up to the total exactly. [] when it cannot be spread (no total, or fewer than 2 or more than 60 months).
 */
export function spreadParts(total, months, at, { main = null, category = null, sub = null, superSub = null, tags = [] } = {}) {
  const n = Math.round(Number(months));
  const cents = Math.round((Number(total) || 0) * 100);
  if (!(cents > 0) || !(n >= 2 && n <= 60)) return [];
  const base = Math.floor(cents / n); let extra = cents - base * n;
  return Array.from({ length: n }, (_, i) => {
    const c = base + (extra > 0 ? 1 : 0); if (extra > 0) extra -= 1;
    return { key: `spread${i}`, main, category, sub, superSub, tags, amount: String(c / 100), ...(i > 0 ? { at: addMonthsTo(at, i) } : {}) };
  });
}

/* ---------- counting an entry in the next month ---------- */

/** The 1st of the month after `iso`, at 9 am. */
export const firstOfNextMonth = (iso) => { const d = new Date(iso); return new Date(d.getFullYear(), d.getMonth() + 1, 1, 9, 0, 0).toISOString(); };
/**
 * An entry moved to count in the next month (paid on the 30th for next month's rent, say): its date becomes the 1st of next month,
 * so every total, budget and report counts it there, and `paidAt` keeps the day it was really paid. Moving back undoes it.
 */
export const moveToNextMonth = (x) => (x ? { ...x, at: firstOfNextMonth(x.paidAt || x.at), paidAt: x.paidAt || x.at } : x);
export const moveBack = (x) => { if (!x?.paidAt) return x; const { paidAt, ...rest } = x; return { ...rest, at: paidAt }; };
/**
 * Count a payment in any month: `m` is 0 to 11. A later month puts its date on that month's 1st (9 am), an earlier one on that
 * month's last day, so every total, budget and report counts it there; `paidAt` keeps the day it was really paid. The month it was
 * paid in undoes it (no `paidAt`).
 */
export function countInMonth(paidIso, y, m) {
  const d = new Date(paidIso);
  if (!Number.isFinite(d.getTime())) return { at: paidIso, paidAt: null };
  if (d.getFullYear() === y && d.getMonth() === m) return { at: d.toISOString(), paidAt: null };
  const later = y * 12 + m > d.getFullYear() * 12 + d.getMonth();
  return { at: new Date(y, m, later ? 1 : new Date(y, m + 1, 0).getDate(), 9, 0, 0).toISOString(), paidAt: d.toISOString() };
}
/** The month an entry counts in, as { y, m } (m 0 to 11): its date's month. */
export const countedMonth = (at) => { const d = new Date(at); return { y: d.getFullYear(), m: d.getMonth() }; };
/** A new day for a payment counted in another month: it keeps counting in that month (or stops, if the new day falls in it). */
export const changePaidDay = (newIso, at, paidAt) => {
  if (!paidAt) return { at: newIso, paidAt: null };
  const { y, m } = countedMonth(at);
  return countInMonth(newIso, y, m);
};
/** Split rows: a part whose own date is in the month it was paid keeps no `paidAt` (it was not moved). */
export const tidyPaidAt = (rows) => rows.map((r) => {
  if (!r.paidAt) return r;
  const a = new Date(r.at); const p = new Date(r.paidAt);
  if (a.getFullYear() !== p.getFullYear() || a.getMonth() !== p.getMonth()) return r;
  const { paidAt, ...rest } = r; return rest;
});
/** True in the last `days` days of the month (when the month-end question is asked). */
export const nearMonthEnd = (now = new Date(), days = 3) => new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() < days;
