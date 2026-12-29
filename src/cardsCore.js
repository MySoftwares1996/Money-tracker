/**
 * Cards (debit and credit), pure: tidying and checking what was typed, the number's Luhn check, hiding the number, the expiry and the
 * small helpers for the list. Nothing else: no amounts, no limits, no reminders (only the two day numbers of a credit card, for src/cardPlanCore.js).
 * Tested in tests/suites/cards-core.mjs.
 * src/cards.js keeps the cards in the phone's encrypted store; screens/Cards.js draws them.
 *
 * A card is: { id, bank, type: 'debit' | 'credit', network, number (digits only), name, expiry: 'MM/YY', cvv ('' or 3-4 digits),
 *   helpline, link, notes, statementDay, dueDay (credit cards: 1 to 31, 0 = not set) }. Nothing leaves the encrypted store: no other tool reads a card, and no entry carries one.
 * There is NO card PIN anywhere, by design.
 */
import { cleanLink, linkIsBad } from './vaultCore';
import { cleanDay } from './cardPlanCore';

export const NETWORKS = ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'];

const pad = (n) => String(n).padStart(2, '0');
const startOfDay = (d) => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate()); };
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();           // m is 0-11
export const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* ---------- the number ---------- */

export const digitsOf = (s) => String(s ?? '').replace(/\D/g, '');

/** The Luhn check every real card number passes. A typo usually fails it. */
export function luhnOk(number) {
  const d = digitsOf(number);
  if (d.length < 12) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i += 1) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

/** The network a number starts like, or '' when it is not recognised. */
export function detectNetwork(number) {
  const d = digitsOf(number);
  if (/^3[47]/.test(d)) return 'Amex';
  if (/^(60|65|81|82|508|353|356)/.test(d)) return 'RuPay';
  if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard';
  if (/^4/.test(d)) return 'Visa';
  return '';
}

export const last4Of = (number) => digitsOf(number).slice(-4);

/** The number in groups: 4-4-4-4, and 4-6-5 for an Amex. Unfinished numbers are grouped as far as they go. */
export function groupNumber(number) {
  const d = digitsOf(number);
  if (/^3[47]/.test(d) && d.length <= 15) return [d.slice(0, 4), d.slice(4, 10), d.slice(10, 15)].filter(Boolean).join(' ');
  return (d.match(/.{1,4}/g) || []).join(' ');
}

/** The expiry as it is typed: digits only, a "/" after the month ("1229" -> "12/29"), at most MM/YY. */
export function typingExpiry(text) {
  const d = String(text ?? '').replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

/** "•••• •••• •••• 4821", never more than the last four digits. */
export function maskNumber(number) {
  const d = digitsOf(number);
  if (!d) return '';
  const l4 = d.slice(-4);
  if (/^3[47]/.test(d) && d.length === 15) return `•••• •••••• •${l4}`;
  return `•••• •••• •••• ${l4}`;
}

/** "HDFC ••4821": how a card is named on the screen (never more than the bank and the last four digits). */
export const cardLabel = (card) => {
  const bank = String(card?.bank ?? '').trim();
  const l4 = last4Of(card?.number ?? card?.last4);
  return [bank, l4 ? `••${l4}` : ''].filter(Boolean).join(' ') || 'Card';
};
export const typeWord = (type) => (type === 'credit' ? 'Credit' : 'Debit');

/* ---------- expiry ---------- */

/** { month, year } for "MM/YY", "MMYY", "M/YY" or "MM/YYYY"; null when it is not a month and a year. */
export function parseExpiry(text) {
  const t = String(text ?? '').trim();
  // MM/YY, M/YY, MM/YYYY (any of / - . or a space between), or MMYY as four digits. Three digits are ambiguous and refused.
  const m = /^(\d{1,2})\s*[/\-.\s]\s*(\d{2}|\d{4})$/.exec(t) || /^(\d{2})(\d{2})$/.exec(t);
  if (!m) return null;
  const month = Number(m[1]);
  let year = Number(m[2]);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12) return null;
  return { month, year };
}
export const normalExpiry = (text) => { const e = parseExpiry(text); return e ? `${pad(e.month)}/${pad(e.year % 100)}` : ''; };
/** A card is good through the last day of the month printed on it. */
export function expiryEnd(text) {
  const e = parseExpiry(text);
  return e ? new Date(e.year, e.month - 1, daysIn(e.year, e.month - 1)) : null;
}
export function expiryDaysLeft(text, today = new Date()) {
  const end = expiryEnd(text);
  return end ? Math.round((end - startOfDay(today)) / 86400000) : null;
}
/** Shown as "MM/YY". */
export const expiryState = (text, today = new Date()) => {
  const n = expiryDaysLeft(text, today);
  return n === null ? 'none' : n < 0 ? 'expired' : n <= 31 ? 'soon' : 'ok';
};

/* ---------- tidying and checking ---------- */

const cleanPhone = (v) => String(v ?? '').replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
const phoneBad = (v) => { const raw = String(v ?? '').trim(); if (!raw) return false; if (!/^[+\d][\d\s\-()]*$/.test(raw)) return true; const n = cleanPhone(raw).replace('+', '').length; return n < 4 || n > 15; };

/** What was typed, tidied. The number keeps digits only. A credit card also keeps its statement day and due day (1 to 31, or 0 when not set). Fields from older versions (limit, balance, payments, reminders, add-on link, extras) are dropped. */
export function cleanCard(input = {}) {
  const type = input.type === 'credit' ? 'credit' : 'debit';
  const number = digitsOf(input.number);
  return {
    bank: String(input.bank ?? '').trim().replace(/\s+/g, ' ').slice(0, 40),
    type,
    network: NETWORKS.includes(input.network) ? input.network : (detectNetwork(number) || 'Other'),
    number,
    name: String(input.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 40),
    expiry: normalExpiry(input.expiry),
    cvv: digitsOf(input.cvv).slice(0, 4),
    helpline: cleanPhone(input.helpline),
    link: cleanLink(input.link),
    notes: String(input.notes ?? '').trim().slice(0, 500),
    statementDay: type === 'credit' ? cleanDay(input.statementDay) : 0,
    dueDay: type === 'credit' ? cleanDay(input.dueDay) : 0,
  };
}

/**
 * The first thing wrong with a card, or '' when it can be saved. `prev` is the saved card being edited: an expiry that has
 * since passed is accepted when it is the one already saved (so a note can still be changed on an old card).
 */
export function checkCard(input, now = new Date(), prev = null) {
  const c = cleanCard(input);
  if (!c.bank) return 'Enter the bank name';
  if (c.number.length < 12 || c.number.length > 19) return 'The card number should have 12 to 19 digits';
  if (!c.expiry && /^\d{3}$/.test(digitsOf(input?.expiry))) return 'The expiry needs 4 digits: MM/YY';
  if (!c.expiry) return 'Enter the expiry as MM/YY';
  const same = prev && normalExpiry(prev.expiry) === c.expiry;
  if (!same && expiryDaysLeft(c.expiry, now) < 0) return 'This card has already expired';
  if (String(input?.cvv ?? '').trim() && !/^\d{3,4}$/.test(String(input.cvv).trim())) return 'The CVV has 3 or 4 digits';
  if (phoneBad(input?.helpline)) return 'That helpline number does not look right';
  if (linkIsBad(input?.link)) return 'That portal link does not look right';
  if (c.type === 'credit' && [input?.statementDay, input?.dueDay].some((v) => String(v ?? '').trim() && String(v) !== '0' && !cleanDay(v))) return 'A bill day is a number from 1 to 31';
  return '';
}

/** Gentle notes that do not stop a save: a number failing the Luhn check, a network that does not match the number. */
export function cardWarnings(input) {
  const out = [];
  const d = digitsOf(input?.number);
  if (d.length >= 12 && !luhnOk(d)) out.push('This number does not pass the usual card-number check. Look it over once more.');
  const n = detectNetwork(d);
  if (n && input?.network && input.network !== 'Other' && input.network !== n) out.push('The first digits look like a different card network.');
  return out;
}

/** Which of the opened cards to add: those whose number is not saved yet, each once. */
export function mergeCards(existing, incoming) {
  const have = new Set((existing || []).map((c) => digitsOf(c.number)));
  const add = []; let skipped = 0;
  for (const c of incoming || []) {
    const n = digitsOf(c?.number);
    if (!n || have.has(n)) { skipped += 1; continue; }
    have.add(n); add.push(c);
  }
  return { add, skipped };
}

/** The same number is saved already (another card than `ignoreId`), or undefined. */
export const findSameNumber = (cards, number, ignoreId) => (cards || []).find((c) => c.id !== ignoreId && digitsOf(c.number) === digitsOf(number));

/** Cards, newest first by bank name A-Z then last digits; those matching the search text (bank, last four, type, network, name on card). */
export function filterCards(cards, query) {
  const q = String(query ?? '').trim().toLowerCase();
  const cmp = (a, b) => String(a.bank).localeCompare(String(b.bank), undefined, { sensitivity: 'base' }) || last4Of(a.number).localeCompare(last4Of(b.number));
  const all = (cards || []).filter(Boolean);
  const list = [...all].sort(cmp);
  if (!q) return list;
  return list.filter((c) => q.split(/\s+/).every((w) => [c.bank, last4Of(c.number), c.type, typeWord(c.type), c.network, c.name].some((f) => String(f ?? '').toLowerCase().includes(w))));
}
