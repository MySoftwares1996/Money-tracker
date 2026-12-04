/**
 * "Pay with UPI" in Add transaction. The app only builds a upi://pay link (payee's UPI id, amount, note) and gives it to Android, which
 * shows its own chooser of every UPI app installed on the phone. The app cannot see whether the payment went through, so the entry is
 * saved only after the person answers "Did the payment go through?". The UPI id of a payee is remembered by name
 * (settings.payeeUpi) and read from the Shopkeeper customers and vendors when the name matches one. Pure; tested in tests/suites/txn-upi.mjs.
 */
import { upiLink, isValidUpi } from './shopCore';

export const PAID_BY_UPI = 'Paid by UPI';
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
/** A payee's name as a key: lower case, single spaces. */
export const payeeKey = (name) => clean(name).toLowerCase();

/** The UPI id known for this payee name: remembered ones first, then the Shopkeeper's people. '' when none. */
export function findPayeeUpi(db, name) {
  const key = payeeKey(name);
  if (!key) return '';
  const own = db?.settings?.payeeUpi?.[key];
  if (isValidUpi(own)) return String(own).trim();
  for (const p of db?.shop?.parties || []) {
    if (p && !p.archived && payeeKey(p.name) === key && isValidUpi(p.upi)) return String(p.upi).trim();
  }
  return '';
}

/** The db with this payee's UPI id remembered (at most 200 names; the oldest are dropped). */
export function rememberPayeeUpi(db, name, upi) {
  const key = payeeKey(name);
  const id = String(upi || '').trim();
  if (!key || !isValidUpi(id)) return db;
  const prev = { ...(db?.settings?.payeeUpi || {}) };
  delete prev[key];
  const entries = Object.entries({ ...prev, [key]: id }).slice(-200);
  return { ...db, settings: { ...(db.settings || {}), payeeUpi: Object.fromEntries(entries) } };
}

/**
 * What would be paid, without opening anything: { link, amount, upi } or { error, code }.
 * code: 'type' (only a spend can be paid), 'amount', 'name' (no payee typed), 'no-upi' (the id is missing or looks wrong).
 */
export function planTxnUpi({ type, amount, name, upi, note = '' } = {}) {
  if (type !== 'spend') return { error: 'Only a spend can be paid with UPI.', code: 'type' };
  const a = Math.round(Number(amount) * 100) / 100;
  if (!(a > 0)) return { error: 'Enter an amount first', code: 'amount' };
  if (!clean(name)) return { error: 'Type who you are paying in "Paid to" first.', code: 'name' };
  if (!isValidUpi(upi)) return { error: upi ? 'That UPI id looks wrong. It looks like name@bank.' : 'This payee has no UPI id yet.', code: 'no-upi' };
  const link = upiLink({ upi: String(upi).trim(), name: clean(name), amount: a, note: clean(note) });
  return link ? { link, amount: a, upi: String(upi).trim() } : { error: 'That UPI id looks wrong. It looks like name@bank.', code: 'no-upi' };
}

/** The UPI apps a person may use, with the handle their phone-number id usually ends in. `other` asks for the whole id. */
export const PHONE_HANDLES = [
  { key: 'phonepe', label: 'PhonePe', handle: 'ybl' },
  { key: 'gpay', label: 'Google Pay', handle: 'okaxis' },
  { key: 'paytm', label: 'Paytm', handle: 'paytm' },
  { key: 'bhim', label: 'BHIM', handle: 'upi' },
];

/** A mobile number as 10 digits (a +91 or 0 in front is dropped), or '' when it is not one. */
export function cleanMobile(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : '';
}

/** The UPI id for a mobile number and a handle ("ybl"), or '' when either is wrong. */
export function phoneToUpi(mobile, handle) {
  const m = cleanMobile(mobile);
  const h = String(handle ?? '').trim().replace(/^@/, '').toLowerCase();
  if (!m || !/^[a-z][a-z0-9.-]{1,30}$/.test(h)) return '';
  const id = `${m}@${h}`;
  return isValidUpi(id) ? id : '';
}

/**
 * What a payment QR holds: { upi, name, amount, note } or null. Reads upi://pay?pa=...&pn=...&am=...&tn=... (a QR from a shop or a UPI app);
 * a plain "name@bank" text is taken as the id. Anything else (a web link, a different QR) gives null.
 */
export function parseUpiQr(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  if (isValidUpi(raw) && !/[\s/:?]/.test(raw)) return { upi: raw, name: '', amount: 0, note: '' };
  const m = /^upi:\/\/pay\?(.+)$/i.exec(raw);
  if (!m) return null;
  const q = {};
  for (const part of m[1].split('&')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    let v = part.slice(i + 1);
    try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch { /* keep as typed */ }
    q[part.slice(0, i).toLowerCase()] = v;
  }
  const upi = String(q.pa || '').trim();
  if (!isValidUpi(upi)) return null;
  const amount = Math.round(Number(q.am) * 100) / 100;
  return { upi, name: clean(q.pn || '').slice(0, 40), amount: amount > 0 ? amount : 0, note: clean(q.tn || '').slice(0, 60) };
}
