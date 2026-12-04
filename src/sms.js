import { uid } from './storeCore';
import { dateIn, bankOf } from './bankName';

/**
 * "Paste a message": reads the text of a bank SMS that you copy and paste on the Expenses screen, and turns it into an
 * entry for you to check and save. The app never reads the SMS inbox and has no SMS permission (automatic bank-SMS
 * reading was removed); this only parses text you paste. Pure, so it is tested directly.
 *
 * Timestamps come from the message ("on 19-09-26"), not from the moment it was pasted.
 */

/**
 * Loan offers and marketing. Checked before anything else, because an advert
 * routinely contains "credited" in a line like "amount will be credited within
 * 24 hours" and would otherwise be recorded as income.
 */
const PROMO_HINTS = /\b(pre-?\s?approved|loan (approved|offer)|personal loan|instant loan|eligible for|apply now|offer (expires|valid)|credit card limit|limit upgrade|increase your limit|cashback offer|lowest interest|interest rate starting|emi starting|click here|t&c apply|terms and conditions apply|unsubscribe|refer and earn|win upto|claim your|you have won|download the app|sale is live|book now)\b/i;

/**
 * Bills, dues and payment requests: they quote an amount and often say "paid"
 * ("Ignore if already paid"), but nothing has moved. An Airtel "your bill of Rs.
 * 1636.16 is overdue, please pay" reminder arriving every day was being
 * recorded as a fresh expense each time.
 */
const REMINDER_HINTS = /\b(overdue|over due|is due|are due|was due|falls due|due (on|by|date|for|in)|payment due|amount due|bill due|min(imum)? (amt|amount) due|total (amt|amount) due|outstanding|please pay|kindly pay|pay (now|before|by|via|using|at|your)|to avoid|will be (discontinued|disconnected|suspended|blocked|deactivated|barred)|(already|been|are|is) suspended|ignore if (already )?paid|if already paid|reminder|bill (of|for|amount|generated|is|has|date)|statement (is )?(ready|generated)|recharge (now|before|today)|last date|collect request|requested? (money|payment|rs)|approve (the |this )?request|(will|would|shall) be (auto[- ]?)?(debited|credited|deducted|charged)|to be (debited|deducted|charged)|upcoming|e-?mandate|pre-?debit|scheduled (on|for)|will be processed|due for (debit|processing))\b/i;
/** A payment that did not happen. */
const FAILED_HINTS = /\b(failed|unsuccessful|declined|could not be processed|not (been )?processed|transaction (cancelled|canceled))\b/i;
/** The message says money has actually moved. */
const MOVED_HINTS = /\b(?:has been |was |been |is )?(debited|credited|deducted)\b|\b(received|paid|sent|spent)\s+(rs\.?|inr|₹)/i;
const FUTURE_HINTS = /\b(will|would|shall) be\b|\bto be (debited|deducted|charged)\b|\bupcoming\b|\bnext (debit|instal+ment)\b|\bpre-?debit\b|\bscheduled (on|for)\b/i;

/**
 * True for a bill, due notice, failed payment or payment request - not a
 * transaction. A reminder that also says "debited" is only kept when it is
 * in the past tense ("Rs 500 debited ... bill payment"); "will be debited on
 * the due date" is a reminder.
 */
export function isReminderSms(text) {
  const t = String(text || '');
  if (FAILED_HINTS.test(t)) return true;
  if (!REMINDER_HINTS.test(t)) return false;
  return !(MOVED_HINTS.test(t) && !FUTURE_HINTS.test(t));
}

/**
 * An OTP message carries a code: "123456 is your OTP" or "OTP is 123456".
 *
 * The old rule rejected any message that merely contained the word OTP, and
 * banks routinely append "Never share your OTP, PIN or CVV" to genuine
 * credit and debit alerts - so real transactions, salary included, were
 * silently discarded.
 */
const OTP_MESSAGE = /\b\d{4,8}\b\s+is\s+(?:your|the)\s+(?:otp|one[\s-]?time[\s-]?password|verification\s+code)|\b(?:otp|one[\s-]?time[\s-]?password|verification\s+code)\s*(?:is|:|-)\s*\d{4,8}\b/i;

/* Two-letter 'cr'/'dr' are deliberately absent: they collide with the
   "Avl Bal ... Cr" line that appears in nearly every Indian bank SMS. */
const DEBIT_HINTS = /\b(debited|spent|paid|payment of|purchase|withdrawn|sent|deducted|txn of|txn (?:rs|inr)\b)\b|\busing (?:your|the) [a-z ]{0,30}card\b/i;
const CREDIT_HINTS = /\b(credited|received|deposited|refund(?:ed)?|salary)\b/i;

/**
 * The card issuer's half of a card payment: "Payment of Rs.2,027.00 received towards your RBL Bank Credit Card XX8691". It is not spending:
 * money arrived on the card from a bank account. Refunds and card purchase alerts are excluded.
 */
const CARD_WORD = /\b(?:credit\s*)?card\b/i;
const CARD_PAYMENT_IN = [
  /\bpayment\b[^.]{0,60}\b(?:received|credited|posted)\b/i,
  /\b(?:received|credited|posted)\b[^.]{0,40}\b(?:towards|to|in|on|against)\b[^.]{0,40}\b(?:credit\s*)?card\b/i,
  /\bthank(?:s| you)\b[^.]{0,30}\bpayment\b/i,
];
export function isCardPaymentReceived(text) {
  const t = String(text || '');
  if (/\brefund/i.test(t) || !CARD_WORD.test(t)) return false;
  if (/\b(?:spent|purchase|txn of|transaction of)\b/i.test(t) && !/\bpayment\b[^.]{0,40}\breceived\b/i.test(t)) return false;
  return CARD_PAYMENT_IN.some((re) => re.test(t));
}

/* Balance phrases, so we never mistake the balance for the transaction. */
const BALANCE_RE = /\b(?:avl|available|avbl|a\/c|clear|ledger)?\s*(?:bal|balance)\b[^0-9]{0,15}(?:rs\.?|inr|₹)?\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;
const AMOUNT_RE = /(?:rs\.?|inr|₹)\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;

/* SBI's UPI template carries no currency marker at all: "debited by 250.0".
   Used only when no rupee-prefixed figure is present. */
const VERB_AMOUNT_RE = /\b(?:debited|credited|spent|paid|sent|received|withdrawn|transferred)\s+(?:by|for|with|of)?\s*(?:rs\.?|inr|₹)?\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/i;

const ACCOUNT_RE = /(?:a\/c|ac|account|card)\s*(?:no\.?|number)?\s*[xX*]*\s*(\d{3,4})/i;
/* Payee extraction. See payeeOf() below. */
const STOP_WORDS = new Set([
  'on', 'ref', 'refno', 'upi', 'avl', 'avbl', 'via', 'dated', 'date', 'not', 'if', 'call', 'sms',
  'info', 'by', 'for', 'with', 'is', 'has', 'was', 'bal', 'balance', 'txn', 'and', 'from', 'to',
  'at', 'your', 'a/c', 'ac', 'acct', 'the', 'of', 'in', 'you', 'thank', 'thanks', '-',
]);
/* "on 19-09-26", "on 19/09/2026", "on 19 Sep 26" */
const DATE_RE = /\bon\s+(\d{1,2})[-/ ](\d{1,2}|[A-Za-z]{3})[-/ ](\d{2,4})/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function parseSmsDate(text, fallback) {
  const m = text.match(DATE_RE);
  if (!m) return fallback;
  const day = Number(m[1]);
  const mon = /^\d+$/.test(m[2]) ? Number(m[2]) - 1 : MONTHS.indexOf(m[2].toLowerCase().slice(0, 3));
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  if (mon < 0 || mon > 11 || !day || day > 31) return fallback;
  const base = new Date(fallback);
  const d = new Date(year, mon, day, base.getHours(), base.getMinutes(), base.getSeconds());
  // 31-09 would silently become 1 October.
  if (Number.isNaN(d.getTime()) || d.getMonth() !== mon || d.getDate() !== day) return fallback;
  return d;
}

/** Reads a name forward from a keyword, stopping at the first stop word. */
function takeName(rest) {
  const out = [];
  for (const tok of rest.split(/\s+/)) {
    const clean = tok.replace(/^[("'[]+/, '').replace(/[.,;:!?)"'\]]+$/, '');
    if (!clean || STOP_WORDS.has(clean.toLowerCase())) break;
    if (/^\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?$/.test(clean)) break;          // a date after the name ("PocketFM 25/11/26") is not part of it
    out.push(clean);
    if (out.length >= 4 || /[.,;:]$/.test(tok)) break;       // sentence ended
  }
  // "WWW PHONEPE COM" is the shop PhonePe: the web address's own parts are not its name.
  return out.join(' ').replace(/^www[.\s]+/i, '').replace(/\s+(?:com|co\.in|in)$/i, '');
}

/** A web link ("https://www.sihub.in/managesi/axisbank", "www.hdfc.bank.in", "bit.ly/x1"): never a payee. */
export const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|net|org|co|io|ly|me|app|bank)\/\S*/gi;
export const looksLikeUrl = (s) => /(?:https?:\/\/|www\.)|\.(?:com|in|net|org|co|io|ly|me|app|bank)(?:\/|$|\s)/i.test(String(s || ''));

/** Rejects things that are clearly not a counterparty. */
function plausiblePayee(name) {
  if (!name || name.length < 2) return false;
  if (/^www\.?$/i.test(name)) return false;
  if (/^(?:dispute|block|report|know|avoid|stop|unsubscribe|opt|call|check|view|manage|activate|register|visit|download|get|click|contact|enquire|inquire|verify|ignore)\b/i.test(name)) return false;     // "To dispute call ...", "To know more ...": an instruction, not a payee
  if (looksLikeUrl(name)) return false;                                // a link such as https://www.sihub.in/managesi/axisbank
  if (/\b(a\/?c|acct|account|card|bank)\b/i.test(name)) return false;   // "HDFC Bank A/C"
  if (/^[x*]+\d+/i.test(name)) return false;                           // "XX1234", "*1234"
  if (/^\+?\d[\d\s-]*$/.test(name)) return false;                      // phone numbers, refs
  if (/^(rs\.?|inr|₹)\s?\d/i.test(name)) return false;                  // an amount
  return true;
}

/**
 * A merchant given as a handle: "@UPI_BLINKIT", "@PAYTM_ZOMATO", "@PYU*SWIGGY" -> "Blinkit", "Zomato", "Swiggy". The gateway prefix goes,
 * underscores and stars become spaces, and the name is title-cased. '' when nothing usable is left. Pure.
 */
const HANDLE_PREFIX = /^(?:upi|paytm|pytm|pyu|payu|pay|bharatpe|phonepe|ppsl|gpay|razorpay|rzp|billdesk|ccavenue|cashfree|ibibo|vpa|merchant|mps|mob)[_*\-.]+/i;
export function cleanMerchant(raw) {
  let s = String(raw || '').trim();
  for (let i = 0; i < 2 && HANDLE_PREFIX.test(s); i += 1) s = s.replace(HANDLE_PREFIX, '');
  s = s.replace(/[_*]+/g, ' ').replace(/\s+/g, ' ').replace(/[.\-]+$/, '').trim();
  if (s.length < 2 || !/[A-Za-z]/.test(s)) return '';
  if (/^\d+$/.test(s.replace(/\s/g, ''))) return '';
  return s.split(' ').map((w) => (w === w.toUpperCase() || w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w)).join(' ').slice(0, 40);
}

/** The merchant a message names with a bare "@HANDLE" (no name before the @ sign, so it is not a VPA like name@bank). */
export function handleMerchant(text) {
  const m = String(text || '').match(/(?:^|[\s(])@([A-Za-z0-9_*.&-]{3,40})/);
  return m ? cleanMerchant(m[1]) : '';
}

/**
 * Finds the other party, taking direction into account.
 *
 * The old version grabbed the first "to|from|vpa" in the message. Banks often
 * name the SENDING account first ("From HDFC Bank A/C *1234 To ZOMATO"), so the
 * bank itself was recorded as the merchant. Spends now look for the payee and
 * incomes for the payer, strongest signal first.
 */
function payeeOf(fullText, type) {
  // Links in a message ("To manage SI visit https://www.sihub.in/...") are never the payee: they go before any name is read.
  const text = String(fullText || '').replace(URL_RE, ' ').replace(/\s+/g, ' ');
  const firstValid = (re) => {
    for (const m of text.matchAll(re)) {
      const name = takeName(text.slice(m.index + m[0].length));
      if (plausiblePayee(name)) return name;
    }
    return null;
  };

  // A VPA is unambiguous wherever it appears.
  const vpa = (text.match(/\b([a-z0-9._-]{2,}@[a-z]{2,})\b/i) || [])[1];

  if (type === 'spend') {
    // Axis: "UPI/P2M/123456789012/SWIGGY"
    const upiPath = (text.match(/UPI\/(?:P2M|P2A|P2P|DR|CR)\/\d+\/([A-Za-z0-9@&._' -]{2,40}?)(?=\/|\s|$)/i) || [])[1];
    if (plausiblePayee(upiPath)) return upiPath.trim();

    // Axis card: "Spent Rs.1262.20 On PAY*BLINKIT With Axis Bank Card XX9356"
    const axisCard = (text.match(/\bOn\s+([A-Za-z0-9*&._' -]{2,40}?)\s+With\s+(?:[A-Za-z]+\s+){0,3}Card\b/i) || [])[1];
    if (plausiblePayee(axisCard)) return axisCard.trim();

    // ICICI: "debited for Rs 1,250.00 ...; AMAZON credited"
    const iciciStyle = (text.match(/;\s*([A-Za-z0-9&._' -]{2,40}?)\s+credited\b/i) || [])[1];
    if (plausiblePayee(iciciStyle)) return iciciStyle.trim();

    // ICICI: "Acc XX723 debited Rs. 5,068.70 on 29-Nov-26 InfoBIL*ONL*00126.Avl Bal Rs. ..." - the merchant stands between the date and "Avl Bal".
    const iciciDate = (text.match(/\bon\s+\d{1,2}[-/ ][A-Za-z]{3}[-/ ]\d{2,4}\s+(?!(?:at|to|from|via|ref|by|for|with|on|upi|neft|imps)\b)([A-Za-z0-9*&'_ -]{2,40}?)\s*[.,]?\s*(?:Avl|Avbl|Available)\b/i) || [])[1];
    const iciciMerchant = iciciDate ? cleanMerchant(iciciDate.replace(/[*_\s-]*\d+\s*$/, '')) : '';
    if (iciciMerchant && plausiblePayee(iciciMerchant)) return iciciMerchant;

    // Card spends: "spent on YES BANK Card X6909 @UPI_BLINKIT ..." - the merchant after the @ sign is the payee, never the card or bank.
    const handle = handleMerchant(text);
    if (handle) return handle;

    if (vpa) return vpa;
    const named = firstValid(/\b(?:trf\s+to|paid\s+to|sent\s+to|to|at|towards)\s+/gi);
    if (named) return named;
    // "Spent Rs 250 on SWIGGY using ...": a name after "on" (a date or a card after it is rejected).
    for (const m of text.matchAll(/\b(?:spent|paid|purchase|txn)\b[^.]{0,40}?\bon\s+(?=[A-Za-z])/gi)) {
      const name = takeName(text.slice(m.index + m[0].length));
      if (plausiblePayee(name) && !/^(?:your|the|my|a|an|date)\b/i.test(name)) return name;
    }
    return null;
  }

  if (vpa) return vpa;
  return firstValid(/\b(?:from|by)\s+(?:(?:neft|imps|rtgs|upi)\s+)?(?:from\s+)?/gi);
}

/**
 * @param body    the pasted message text
 * @param sender  the sender id, used as a fallback counterparty
 * @param receivedAt  fallback Date when the message names no date. Defaults to now.
 */
export function parseFinancialSms(body, sender = '', receivedAt = new Date()) {
  if (!body) return null;
  const text = String(body).replace(/\s+/g, ' ').trim();

  if (OTP_MESSAGE.test(text)) return null;
  if (PROMO_HINTS.test(text)) return null;
  if (isReminderSms(text)) return null;

  const isDebit = DEBIT_HINTS.test(text);
  const isCredit = CREDIT_HINTS.test(text);
  if (!isDebit && !isCredit) return null;

  // Collect every rupee figure, then drop the ones that are balances - by where they sit, not by
  // value: "Rs 500 debited ... Avl Bal Rs 500" has a transaction equal to the balance, and dropping
  // every "500" lost the transaction itself.
  const balanceAt = new Set();
  for (const m of text.matchAll(BALANCE_RE)) balanceAt.add(m.index + m[0].length - m[1].length);
  const candidates = [...text.matchAll(AMOUNT_RE)].filter((m) => !balanceAt.has(m.index + m[0].length - m[1].length)).map((m) => m[1]);
  const raw = candidates[0] || (text.match(VERB_AMOUNT_RE) || [])[1];
  if (!raw) return null;

  const amount = Number(String(raw).replace(/,/g, ''));
  if (!amount || Number.isNaN(amount)) return null;

  const last4Early = (text.match(ACCOUNT_RE) || [])[1] || null;
  if (isCardPaymentReceived(text)) {
    const cardRow = {
      id: uid(), type: 'transfer', kind: 'cardpay', amount, party: `${bankOf(sender, text)} Credit Card`, mode: 'Credit Card', accountLast4: last4Early,
      category: 'Transfer', sub: null, main: null, tags: ['card payment'], isExpense: false, source: 'sms', sender: String(sender || '').slice(0, 20),
      raw: text.slice(0, 300), at: parseSmsDate(text, new Date(receivedAt)).toISOString(), needsReview: true,
    };
    cardRow.smsKey = smsKey(cardRow);
    return cardRow;
  }

  // "debited" wins only if "credited" is absent - a refund SMS often says both.
  const type = isCredit && !isDebit ? 'income' : isDebit && !isCredit ? 'spend' : (text.search(CREDIT_HINTS) < text.search(DEBIT_HINTS) ? 'income' : 'spend');

  const last4 = (text.match(ACCOUNT_RE) || [])[1] || null;
  const party = payeeOf(text, type) || sender || 'Unknown';
  const at = parseSmsDate(text, new Date(receivedAt));

  let mode = 'Bank';
  if (/\bblock cc\b|\bbank card\s*[xX*]*\d{4}/i.test(text)) mode = 'Credit Card';     // HDFC "Txn Rs. ... On HDFC Bank Card 8691 ... by UPI"
  else if (/upi/i.test(text)) mode = 'UPI';
  else if (/credit card/i.test(text)) mode = 'Credit Card';
  else if (/debit card/i.test(text)) mode = 'Debit Card';
  else if (/neft|imps|rtgs/i.test(text)) mode = 'Bank Transfer';
  else if (/\batm\b|\bcash\b/i.test(text)) mode = 'Cash';

  const row = {
    id: uid(),
    type,
    amount,
    party: String(party).trim().slice(0, 40),
    mode,
    accountLast4: last4,
    category: null,               // no default: you choose it when reviewing
    sub: null,
    isExpense: type === 'spend',
    source: 'sms',
    sender: String(sender || '').slice(0, 20),
    raw: text.slice(0, 300),
    at: at.toISOString(),
    needsReview: true,
  };
  row.smsKey = smsKey(row);
  return row;
}

/**
 * A fingerprint of the message a row came from: when it arrived, how much, which way, who it was with and the card.
 * The same message always parses to the same key, however its category or party is edited afterwards, so pasting it
 * again is recognised. Rows saved before this existed fall back to their current values.
 */
export function smsKey(row) {
  const at = new Date(row?.at).getTime() || 0;
  const party = String(row?.party || '').trim().toLowerCase().slice(0, 20);
  return `${at}|${Number(row?.amount) || 0}|${row?.type === 'income' ? 'i' : row?.type === 'transfer' ? 't' : 's'}|${party}|${row?.accountLast4 || ''}`;
}

const MAX_DELETED_SMS = 1500;

/** Was this message deleted before? `deleted` is db.expenses.deletedSms. */
export function wasDeleted(deleted, row) {
  if (!deleted || !deleted.length) return false;
  const key = row.smsKey || smsKey(row);
  return deleted.includes(key);
}

/** The new `deletedSms` list: the old one plus every SMS-sourced row in `removed`, newest kept, capped. */
export function rememberDeleted(deleted = [], removed = []) {
  const add = removed.filter((x) => x && x.source === 'sms').flatMap((x) => [x.smsKey || smsKey(x), ...(x.smsKeys || [])]);
  if (!add.length) return deleted;
  return [...new Set([...deleted, ...add])].slice(-MAX_DELETED_SMS);
}

/** db with the rows `removedIds` taken out of expenses.txns; a bank-SMS entry is remembered so a rescan cannot bring it back. */
export function deleteExpenseTxns(db, removedIds) {
  const gone = new Set(removedIds);
  const all = db.expenses?.txns || [];
  const removed = all.filter((x) => gone.has(x.id));
  return {
    ...db,
    expenses: {
      ...db.expenses,
      txns: all.filter((x) => !gone.has(x.id)),
      ...(removed.some((x) => x.source === 'sms') ? { deletedSms: rememberDeleted(db.expenses?.deletedSms, removed) } : {}),
    },
  };
}

/** Undo of deleteExpenseTxns: the rows go back (any already there are kept as they are) and are no longer remembered as deleted. */
export function restoreExpenseTxns(db, rows = []) {
  const all = db.expenses?.txns || [];
  const have = new Set(all.map((x) => x.id));
  const back = rows.filter((x) => x && !have.has(x.id));
  if (!back.length) return db;
  const keys = new Set(back.filter((x) => x.source === 'sms').flatMap((x) => [x.smsKey || smsKey(x), ...(x.smsKeys || [])]));
  return {
    ...db,
    expenses: { ...db.expenses, txns: [...all, ...back], ...(keys.size ? { deletedSms: (db.expenses?.deletedSms || []).filter((k) => !keys.has(k)) } : {}) },
  };
}

/**
 * Same amount + same direction + same counterparty (or same card when one
 * payee is unknown) inside a short window. The old 6-hour amount-only window collapsed two genuine
 * payments of the same value on the same day into one.
 */
export function isDuplicate(txns, candidate, windowMs = 15 * 60 * 1000) {
  const t = new Date(candidate.at).getTime();
  return (txns || []).some((x) => {
    if (x.source !== 'sms') return false;
    // A bank message that was split into categories is matched by the whole payment, not one part of it.
    if (Number(x.splitId ? x.splitTotal : x.amount) !== Number(candidate.amount)) return false;
    if (x.type !== candidate.type) return false;
    const px = (x.party || '').trim().toLowerCase();
    const pc = (candidate.party || '').trim().toLowerCase();
    const sameParty = px === pc;
    // The same card only counts when one side does not know the payee: two UPI payments of the same
    // amount from one account to different people are two payments. (The same message pasted again is caught by smsKey.)
    const partyUnknown = !px || px === 'unknown' || !pc || pc === 'unknown';
    const sameCard = x.accountLast4 && candidate.accountLast4 && x.accountLast4 === candidate.accountLast4;
    if (!sameParty && !(sameCard && partyUnknown)) return false;
    return Math.abs(new Date(x.at).getTime() - t) < windowMs;
  });
}

/**
 * True when this pasted message is already among the transactions: the same
 * fingerprint (which survives editing the row's party or amount), or the same
 * amount, direction and party / card within a few minutes.
 */
export function isAlreadyImported(txns, row) {
  if (row?.smsKey && (txns || []).some((x) => x.smsKey === row.smsKey || (x.smsKeys && x.smsKeys.includes(row.smsKey)))) return true;
  return isDuplicate(txns, row);
}

/* ---------- a bank account's balance from a pasted message (used by the balance update) ---------- */

const NOT_A_DATE = '(?![\\d]|[-/]\\d|[-/ ]?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\b)';
const CARD_DIGITS = `(\\d[\\d,]*(?:\\.\\d{1,2})?)${NOT_A_DATE}`;
const CARD_CURRENCY = '(?:rs\\.?|inr|₹)\\s*';
// Looking for a figure after a label: first one marked with Rs / INR / ₹ a little further on (never across a full stop), then a bare figure right after it.
const AFTER_MARKED = `[^₹]{0,40}?${CARD_CURRENCY}${CARD_DIGITS}`;
const AFTER_BARE = `[\\s:\\-=]{0,4}(?:is\\s+)?${CARD_DIGITS}`;
const cardNum = (s) => { const n = Number(String(s || '').replace(/,/g, '')); return Number.isFinite(n) ? n : null; };

/** The first rupee figure written after any of the labels (regex sources, most trusted first). */
function figureAfter(text, labels) {
  for (const l of labels) {
    for (const tail of [AFTER_MARKED, AFTER_BARE]) {
      for (const m of text.matchAll(new RegExp(`(?:${l})${tail}`, 'gi'))) {
        const between = m[0].slice(0, m[0].length - m[1].length);
        if (/\.\s+[A-Z]/.test(between.replace(/(?:rs|inr)\.\s*$/i, ''))) continue;   // crossed into another sentence
        return cardNum(m[1]);
      }
    }
  }
  return null;
}
/** "Rs 12,345 is your total amount due": the figure comes first. */
function figureBefore(text, labels) {
  for (const l of labels) {
    const m = new RegExp(`${CARD_CURRENCY}(\\d[\\d,]*(?:\\.\\d{1,2})?)\\s*(?:is|being|as|was)\\s+(?:your\\s+|the\\s+)?(?:${l})`, 'i').exec(text);
    if (m) return cardNum(m[1]);
  }
  return null;
}
const pad2 = (n) => String(n).padStart(2, '0');
const dayText = (d) => (d ? `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` : '');
/** The date written right after a label, as YYYY-MM-DD ('' when none). The label's own text is not used up, so labels may sit close together. */
function dateAfterLabel(text, labelSrc, now) {
  for (const m of text.matchAll(new RegExp(`(?:${labelSrc})(?=\\s*(?:is\\s*|on\\s*|by\\s*|before\\s*)?[:\\-]?\\s*(.{0,24}))`, 'gi'))) {
    const rest = m[1];
    const d = /^(?:\d|[A-Za-z]{3})/.test(rest) ? dateIn(rest, now) : null;
    if (d) return dayText(d);
  }
  return '';
}

const MIN_LABELS = [
  'min(?:imum)?\\.?\\s*(?:amt|amount|payment|pay)\\.?\\s*(?:due|payable)?',
  'min(?:imum)?\\.?\\s*dues?',
  '\\bMAD\\b',
];
const TOTAL_LABELS = [
  'total\\s*(?:amt|amount|payment)\\.?\\s*(?:due|payable)',
  'total\\s*dues?',
  '\\bTAD\\b',
  'tot\\.?\\s*(?:amt\\.?\\s*)?due',
  '(?:statement|closing)\\s*balance',
  '(?:total\\s*)?outstanding(?:\\s*(?:balance|amount|amt|bal|dues?))?',
  '(?<!min\\s)(?<!min\\.\\s)(?<!minimum\\s)(?<!total\\s)(?:amount|amt|payment)\\s*due',
  'bill\\s*(?:amount|amt)?\\s*(?:of|is|:)',
];
const AVAIL_LIMIT_LABELS = [
  '(?:avl|avbl|avail(?:able)?)\\.?\\s*(?:credit\\s*)?limit',
  'available\\s*credit',
  'credit\\s*available',
  'available\\s*to\\s*spend',
];
const CREDIT_LIMIT_LABELS = ['(?<!available\\s)(?<!avl\\s)(?<!avl\\.\\s)(?<!avbl\\s)(?:total\\s*)?credit\\s*limit', '(?<!available\\s)(?<!avl\\s)card\\s*limit'];
const AVAIL_BAL_LABELS = [
  '(?:avl|avbl|avail(?:able)?|clear|ledger|closing|current|acct|a\\/c)\\.?\\s*(?:bal(?:ance)?|amt)',
  '(?<!outstanding\\s)(?<!statement\\s)(?<!previous\\s)(?<!opening\\s)(?<!unbilled\\s)(?<!total\\s)(?<!closing\\s)\\bbal(?:ance)?\\b',
];

/**
 * A card's money position out of a bank SMS or e-mail that was pasted in (the app never reads SMS; this only parses text):
 *   credit statement / due notice: total amount due (= outstanding), minimum due, due date;
 *   credit alert: outstanding, available limit, credit limit;
 *   debit / account alert: available balance.
 * Returns { kind: 'credit' | 'debit', outstanding, minDue, dueDate: 'YYYY-MM-DD' | '', available, availableLimit, creditLimit,
 * asOf: 'YYYY-MM-DD' | '', last4, bank } with null / '' for what the message does not say, or null when it holds no figure at all.
 * Pure. The outstanding is worked out from the limit and the available limit when only those two are given.
 */
export function parseCardBalanceSms(body, now = new Date()) {
  if (!body) return null;
  const text = String(body).replace(/\s+/g, ' ').trim();
  if (!text || OTP_MESSAGE.test(text)) return null;

  let outstanding = figureBefore(text, ['total\\s*(?:amt|amount)?\\s*due', 'outstanding(?:\\s*(?:balance|amount))?']) ?? figureAfter(text, TOTAL_LABELS);
  let minDue = figureBefore(text, ['min(?:imum)?\\s*(?:amt|amount|payment)?\\s*due']) ?? figureAfter(text, MIN_LABELS);
  const availableLimit = figureAfter(text, AVAIL_LIMIT_LABELS);
  const creditLimit = figureAfter(text, CREDIT_LIMIT_LABELS);
  const availBal = figureAfter(text, AVAIL_BAL_LABELS);
  // "Minimum due" read as the total when the message only has the minimum.
  if (outstanding != null && minDue != null && outstanding === minDue && !/total|outstanding|statement/i.test(text)) outstanding = null;
  if (outstanding == null && creditLimit != null && availableLimit != null && creditLimit >= availableLimit) outstanding = Math.round((creditLimit - availableLimit) * 100) / 100;

  const dueDate = dateAfterLabel(text, 'due\\s*(?:date)?|pay(?:ment)?\\s*(?:by|before|on)|payable\\s*(?:by|on)|on\\s*or\\s*before|last\\s*date(?:\\s*to\\s*pay)?|\\bby\\b|\\bbefore\\b', now);
  const asOf = dateAfterLabel(text, '(?:as\\s*(?:of|on|at)|dated|statement\\s*dated?|bill\\s*dated?|(?<!due\\s)(?<!pay\\s)(?<!by\\s)\\bon)', now);

  const credit = /credit\s*card|\bcc\b|total\s*(?:amt|amount)\s*due|min(?:imum)?\s*(?:amt|amount)\s*due|available\s*(?:credit\s*)?limit|\bavl\.?\s*(?:credit\s*)?limit|\bTAD\b|\bMAD\b/i.test(text)
    || outstanding != null || minDue != null || availableLimit != null;
  if (outstanding == null && minDue == null && availableLimit == null && availBal == null && !dueDate) return null;
  if (!credit && availBal == null) return null;

  const l4 = (text.match(/(?:ending(?:\s+with)?|\b(?:xx|x{2,}|\*{2,})|card\s*(?:no\.?|number)?|a\/c(?:\s*no\.?)?|acct?)\s*[xX*]*\s*(\d{4})\b/i) || [])[1] || '';
  const bank = bankOf('', text);
  return {
    kind: credit ? 'credit' : 'debit',
    outstanding: credit ? outstanding : null, minDue: credit ? minDue : null, dueDate: credit ? dueDate : '',
    available: credit ? null : availBal, availableLimit: credit ? availableLimit : null, creditLimit: credit ? creditLimit : null,
    asOf, last4: l4, bank: bank === 'Card' ? '' : bank,
  };
}
