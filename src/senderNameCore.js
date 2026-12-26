/**
 * A bank SMS arrives from a sender id such as "AX-YESBNK-S" or "JD-HDFCBK-S". When such an id ends up as an entry's payee, the lists
 * show the bank's own name instead ("Yes Bank · UPI"). Pure; tested in tests/suites/expenses-clean.mjs.
 */
import { idLikeParty, shortId } from './expenseSmart';
const SENDER = /^[A-Z]{2}-[A-Z0-9]{3,}(-[A-Z])?$/;

/** The id's bank code (the part after the two-letter prefix, without a trailing -S / -T / -P / -G), or ''. */
export const senderCode = (s) => {
  const m = String(s || '').trim().match(/^[A-Z]{2}-([A-Z0-9]{3,})(?:-[A-Z])?$/);
  return m ? m[1] : '';
};

export const isSenderId = (s) => SENDER.test(String(s || '').trim());

// Ordered: the first pattern that matches the code wins.
const BANKS = [
  [/^YES/, 'Yes Bank'], [/^HDFC/, 'HDFC Bank'], [/^RBL/, 'RBL Bank'], [/^ICIC/, 'ICICI Bank'], [/^AXIS/, 'Axis Bank'], [/^(SBI|SBM|CBSSBI)/, 'SBI'],
  [/^KOTAK|^KMBL/, 'Kotak'], [/^IDFC/, 'IDFC First'], [/^PNB/, 'PNB'], [/^BOB|^BARODA/, 'Bank of Baroda'], [/^CANBNK|^CANARA/, 'Canara Bank'],
  [/^UNIONB|^UBIN/, 'Union Bank'], [/^INDBNK/, 'Indian Bank'], [/^INDUS/, 'IndusInd'], [/^AUBANK|^AUSF/, 'AU Bank'], [/^FEDBNK|^FEDERAL/, 'Federal Bank'],
  [/^BOI/, 'Bank of India'], [/^PAYTM/, 'Paytm Bank'], [/^AIRBNK|^AIRTEL/, 'Airtel Payments Bank'], [/^SC(B|N)/, 'Standard Chartered'], [/^CITI/, 'Citi'],
  [/^HSBC/, 'HSBC'], [/^IDBI/, 'IDBI'], [/^DCB/, 'DCB Bank'], [/^BANDHN/, 'Bandhan Bank'], [/^IOB/, 'IOB'], [/^CBI|^CENTRAL/, 'Central Bank'],
  [/^SIB|^SOUTHI/, 'South Indian Bank'], [/^KARUR|^KVB/, 'Karur Vysya'], [/^TMB/, 'TMB'], [/^UCO/, 'UCO Bank'], [/^JKB|^JNKBNK/, 'J&K Bank'],
];

/** The bank's name for a sender id, or '' when the id is not a bank sender or is not known. */
export function bankFromSender(s) {
  const code = senderCode(s);
  if (!code) return '';
  for (const [re, name] of BANKS) if (re.test(code)) return name;
  const m = code.match(/^([A-Z]{3,})(BNK|BANK|BK)$/);                      // an unknown bank: XYZBNK -> Xyz Bank
  return m ? `${m[1][0]}${m[1].slice(1).toLowerCase()} Bank` : '';
}

/** How the money moved, from the entry's mode: ' · UPI', ' · Card', ' · ATM' or ''. */
export function modeSuffix(mode) {
  const m = String(mode || '');
  if (/upi/i.test(m)) return ' · UPI';
  if (/atm/i.test(m)) return ' · ATM';
  if (/card/i.test(m)) return ' · Card';
  return '';
}

/** The title a list shows for an entry: the payee as it is, unless it is a bank's sender id ("Yes Bank · UPI"). */
export function friendlyPayee(x) {
  const party = String(x?.party || '').trim();
  if (idLikeParty(party)) return `UPI payee ${shortId(party)}`;     // only a UPI code: readable in lists, the code kept for its remembered name
  if (!isSenderId(party)) return party;
  const bank = bankFromSender(party);
  return bank ? `${bank}${modeSuffix(x?.mode)}` : party;
}

/** The 'Paid to' value an entry opens with: a bank's sender id becomes its friendly name ('Yes Bank · UPI'); a real payee stays as it is. */
export function partyPrefill(seed) {
  const party = String(seed?.party || '');
  return isSenderId(party) ? friendlyPayee({ party, mode: seed?.mode }) : party;
}
