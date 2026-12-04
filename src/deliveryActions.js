/**
 * What the Milk & Water screen does to db.deliveries, as pure functions (so they are tested). The daily marks are in src/deliveryCore.js
 * (setMark, clearMark, skipRange); the entries the tool makes (each delivered day, a month's payment) are src/links.js deliveryEntries.
 *
 * db.deliveries: { items, marks, paid: { 'YYYY-MM': { [itemId]: { amount, at, account } } }, duesFrom: 'YYYY-MM' }
 */
import { makeItem } from './deliveryCore';
import { ensureDuesAccount, DUES_ACCOUNT } from './links';
import { effectOn } from './accountTxnCore';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const emptyDeliveries = () => ({ items: [], marks: {}, paid: {} });

/** deliveries with a new item made from `input` ({ error } when it is not complete). */
export function addItem(deliveries, input, now = new Date()) {
  const made = makeItem(input, now);
  if (made.error) return { error: made.error };
  const d = deliveries || emptyDeliveries();
  return { deliveries: { ...d, items: [...(d.items || []), made.item] }, item: made.item };
}

/** deliveries with the item changed (its id, marks and payments stay). */
export function updateItem(deliveries, id, input, now = new Date()) {
  const d = deliveries || emptyDeliveries();
  const cur = (d.items || []).find((x) => x.id === id);
  if (!cur) return { error: 'That item no longer exists.' };
  const made = makeItem({ ...cur, ...input }, now, id);
  if (made.error) return { error: made.error };
  return { deliveries: { ...d, items: d.items.map((x) => (x.id === id ? made.item : x)) }, item: made.item };
}

/** deliveries without the item: its marks and its payments go with it (and so do the entries the tool made for it). */
export function removeItem(deliveries, id) {
  const d = deliveries || emptyDeliveries();
  const marks = {};
  for (const [day, row] of Object.entries(d.marks || {})) {
    const left = { ...row }; delete left[id];
    if (Object.keys(left).length) marks[day] = left;
  }
  const paid = {};
  for (const [mk, row] of Object.entries(d.paid || {})) {
    const left = { ...row }; delete left[id];
    if (Object.keys(left).length) paid[mk] = left;
  }
  return { ...d, items: (d.items || []).filter((x) => x.id !== id), marks, paid };
}

/** The payment recorded for that month and item: { amount, at, account } or null. */
export const paymentOf = (deliveries, mk, itemId) => { const p = deliveries && deliveries.paid && deliveries.paid[mk] && deliveries.paid[mk][itemId]; return p && Number(p.amount) > 0 ? p : null; };

/**
 * deliveries with that month marked paid: `amount` (what was paid), `account` (the account it came out of; null = from outside the app's
 * accounts), `at` (when). It moves the money from that account into "Milk & Water (to pay)" and clears what is owed.
 */
export function markPaid(deliveries, mk, itemId, amount, account = null, at = new Date()) {
  const a = r2(amount);
  if (!/^\d{4}-\d{2}$/.test(String(mk)) || !itemId || !(a > 0)) return { error: 'Enter the amount paid.' };
  const d = deliveries || emptyDeliveries();
  return { deliveries: { ...d, paid: { ...(d.paid || {}), [mk]: { ...((d.paid || {})[mk] || {}), [itemId]: { amount: a, at: new Date(at).toISOString(), account: account || null } } } } };
}

/** deliveries with that month's payment taken back (the entry it made goes, and the month is owed again). */
export function unmarkPaid(deliveries, mk, itemId) {
  const d = deliveries || emptyDeliveries();
  const row = { ...((d.paid || {})[mk] || {}) };
  delete row[itemId];
  const paid = { ...(d.paid || {}) };
  if (Object.keys(row).length) paid[mk] = row; else delete paid[mk];
  return { ...d, paid };
}

/**
 * Where a new item starts counting: today, or the first of next month when this month's Milk & Water already came in as ordinary entries
 * (from the older app), so nothing is counted twice. { start: 'YYYY-MM-DD', carried: true when the month is already there }.
 */
export function startFor(db, now = new Date()) {
  const p2 = (n) => String(n).padStart(2, '0');
  const mk = `${now.getFullYear()}-${p2(now.getMonth() + 1)}`;
  const carried = (db?.expenses?.txns || []).some((x) => {
    if (!x || x.link || x.type !== 'spend') return false;
    const a = (db.expenses.accounts || []).find((y) => y.id === x.account);
    if (!a || String(a.name || '').trim().toLowerCase() !== 'milk & water (to pay)') return false;
    const d = new Date(x.at);
    return Number.isFinite(d.getTime()) && `${d.getFullYear()}-${p2(d.getMonth() + 1)}` === mk;
  });
  if (!carried) return { start: `${mk}-${p2(now.getDate())}`, carried: false };
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return { start: `${next.getFullYear()}-${p2(next.getMonth() + 1)}-01`, carried: true };
}

const dayKeyOfIso = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''; };
/** The day before a 'YYYY-MM-DD' key (the default "outstanding as on" date of an item that counts from `start`). */
export function dayBefore(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, +m[3] - 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * db with "Milk & Water (to pay)" showing that you owed `amount` AS ON `asOf` ('YYYY-MM-DD'): the account's opening figure is moved so that the
 * entries up to that day plus the opening make exactly -amount. Entries after that day (the tool's days from 1 December, a payment) then move it
 * on. The entries themselves are not touched. Returns { db } or { error }.
 */
export function withOutstandingAsOf(db, asOf, amount, now = new Date()) {
  const a = r2(amount);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(asOf)) || !(a >= 0)) return { error: 'Enter the amount you owe, and the date.' };
  const fixed = ensureDuesAccount(db, now);
  const accounts = (fixed.expenses && fixed.expenses.accounts) || [];
  const acct = accounts.find((x) => x.id === DUES_ACCOUNT.id);
  if (!acct) return { error: 'Add Milk & Water first.' };
  let upTo = 0;
  for (const x of fixed.expenses.txns || []) {
    if (!x || x.needsReview) continue;
    const e = effectOn(x, acct.id);
    if (e && dayKeyOfIso(x.at) && dayKeyOfIso(x.at) <= asOf) upTo += e;
  }
  const opening = r2(-a - upTo);
  return {
    db: {
      ...fixed,
      expenses: { ...fixed.expenses, accounts: accounts.map((x) => (x.id === acct.id ? { ...x, opening, balanceAt: new Date(now).toISOString(), balanceFrom: 'typed' } : x)) },
      deliveries: { ...fixed.deliveries, outstanding: { asOf, amount: a } },
    },
  };
}

/**
 * A payment for a month the tool did not count (before its counting date, or the "outstanding as on" amount): an ordinary transfer from
 * `account` (null = from outside the app's accounts) into "Milk & Water (to pay)". The month stays as it is; only what is owed goes down.
 */
export function recordPayment(db, amount, account = null, at = new Date(), label = 'Milk & Water', now = new Date()) {
  const a = r2(amount);
  if (!(a > 0)) return { error: 'Enter the amount paid.' };
  const fixed = ensureDuesAccount(db, now);
  const accounts = (fixed.expenses && fixed.expenses.accounts) || [];
  if (!accounts.some((x) => x.id === DUES_ACCOUNT.id)) return { error: 'Add Milk & Water first.' };
  const from = account && accounts.some((x) => x.id === account) ? account : null;
  const txn = {
    id: `pay_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, type: 'transfer', amount: a, at: new Date(at).toISOString(), account: from, toAccount: DUES_ACCOUNT.id,
    mode: 'Bank Transfer', party: `Paid: ${label}`, note: '', isExpense: false, category: 'Transfer', sub: null, tags: [], attachments: [], source: 'manual', needsReview: false,
  };
  return { db: { ...fixed, expenses: { ...fixed.expenses, txns: [txn, ...(fixed.expenses.txns || [])] } } };
}
