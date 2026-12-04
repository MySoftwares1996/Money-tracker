/**
 * Updating an account's balance from the bank itself, without the app reading any message:
 *   SMS banking   the app opens Messages with the bank's number and text filled in (the user presses send);
 *   missed call   the app opens the dialler with the bank's balance number;
 *   the reply     the user copies or pastes the bank's reply and the balance is read out of it (src/sms.js, parse only).
 * A bank's numbers are saved once per account (`balanceHelp`), pre-filled here for the banks whose numbers are well known.
 * The balance is set by moving the account's opening figure, so the entries stay as they are. Pure functions.
 */
import { parseCardBalanceSms } from './sms';

const r2 = (n) => Math.round(n * 100) / 100;
const lc = (s) => String(s ?? '').toLowerCase();

/** Well-known balance enquiry numbers (a bank can change them: the user may edit every one). `match` is part of the account's name. */
export const BANK_HELP = [
  { match: ['hdfc'], name: 'HDFC Bank', smsNumber: '7308080808', smsText: 'Balance', callNumber: '18002703333', register: 'Register <last 4 digits of Customer ID> <last 4 digits of A/c no.>', registerNumber: '7308080808' },
  { match: ['icici'], name: 'ICICI Bank', callNumber: '9594612612' },
  { match: ['state bank', 'sbi'], name: 'State Bank of India', callNumber: '09223766666' },
  { match: ['axis'], name: 'Axis Bank', callNumber: '18004195959' },
  { match: ['kotak'], name: 'Kotak Mahindra Bank', callNumber: '18002740110' },
  { match: ['punjab national', 'pnb'], name: 'Punjab National Bank', callNumber: '18001802223' },
  { match: ['baroda', 'bob'], name: 'Bank of Baroda', callNumber: '8468001111' },
  { match: ['canara'], name: 'Canara Bank', callNumber: '09015483483' },
];

/** The saved numbers of an account, else the well-known ones for its bank: { smsNumber, smsText, callNumber, register, registerNumber }. */
export function helpFor(account) {
  const own = account?.balanceHelp || {};
  const name = lc(account?.name);
  const known = BANK_HELP.find((b) => b.match.some((m) => name.includes(m))) || {};
  const pick = (k) => String(own[k] ?? known[k] ?? '').trim();
  return { smsNumber: pick('smsNumber'), smsText: pick('smsText') || 'Balance', callNumber: pick('callNumber'), register: known.register || '', registerNumber: known.registerNumber || '' };
}

/** `sms:NUMBER?body=TEXT` and `tel:NUMBER` (digits and a leading + only). */
export const smsUrl = (number, text) => `sms:${String(number).replace(/[^\d+]/g, '')}?body=${encodeURIComponent(text || 'Balance')}`;
export const telUrl = (number) => `tel:${String(number).replace(/[^\d+]/g, '')}`;

/**
 * The balance in a bank's reply: { amount, asOf, last4, kind } or null. For a credit card the amount is what is owed (outstanding).
 * Only text is read; a one-time-password message gives nothing.
 */
export function balanceFromReply(text, now = new Date()) {
  const p = parseCardBalanceSms(text, now);
  if (!p) return null;
  const amount = p.kind === 'credit' ? p.outstanding : p.available;
  if (amount == null || !Number.isFinite(Number(amount))) return null;
  return { amount: r2(Number(amount)), asOf: p.asOf || '', last4: p.last4 || '', kind: p.kind };
}

/** A typed figure ("18,642.55", "₹ 1200") as a number, or null. */
export function typedAmount(v) {
  const s = String(v ?? '').replace(/[,₹\s]/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  return r2(Number(s));
}

/** The figure the account should show: a credit card account holds what is owed as a minus number. */
export const targetFor = (account, amount) => (/credit/i.test(account?.kind || '') ? -Math.abs(amount) : amount);

/**
 * The account with its opening figure moved so that its balance (`current`, from the entries) becomes `target`; the entries stay.
 * Marks when and how it was set: balanceAt (ISO), balanceFrom ('sms' | 'call' | 'message' | 'typed').
 */
export function withBalance(db, accountId, current, target, from, at = new Date()) {
  const ex = db?.expenses;
  if (!ex || !Array.isArray(ex.accounts) || !Number.isFinite(target) || !Number.isFinite(current)) return db;
  const accounts = ex.accounts.map((a) => (a.id === accountId ? { ...a, opening: r2((Number(a.opening) || 0) + (target - current)), balanceAt: new Date(at).toISOString(), balanceFrom: from } : a));
  return { ...db, expenses: { ...ex, accounts } };
}

/** Saves the numbers an account uses (kept per account). */
export function withHelp(db, accountId, help) {
  const ex = db?.expenses;
  if (!ex || !Array.isArray(ex.accounts)) return db;
  const clean = {};
  for (const k of ['smsNumber', 'smsText', 'callNumber']) if (String(help?.[k] ?? '').trim()) clean[k] = String(help[k]).trim();
  return { ...db, expenses: { ...ex, accounts: ex.accounts.map((a) => (a.id === accountId ? { ...a, balanceHelp: clean } : a)) } };
}

/** "Updated today · from message" style words: { text, stale } ('Never updated' when not set; stale after 14 days). */
export function updatedWords(account, now = new Date()) {
  if (!account?.balanceAt) return { text: 'Never updated', stale: false, never: true };
  const days = Math.floor((new Date(now) - new Date(account.balanceAt)) / 86400000);
  return { days: Math.max(0, days), stale: days >= 14, never: false };
}
