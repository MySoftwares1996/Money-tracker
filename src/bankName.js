/**
 * Reading a bank's name and a date out of a bank message (used by the pasted-message reader, src/sms.js). Pure logic.
 */
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

const BANKS = [
  [/hdfc/i, 'HDFC'], [/icici/i, 'ICICI'], [/\bsbi\b|sbicrd|sbicard/i, 'SBI Card'], [/axis/i, 'Axis'], [/kotak/i, 'Kotak'],
  [/amex|american express/i, 'Amex'], [/yes ?bank|yesbnk/i, 'YES Bank'], [/idfc/i, 'IDFC FIRST'], [/indusind/i, 'IndusInd'],
  [/\brbl\b/i, 'RBL'], [/\bau (small|bank)|aubank/i, 'AU'], [/federal/i, 'Federal'], [/bob ?card|bobcard|bank of baroda/i, 'BoB'],
  [/\bpnb\b/i, 'PNB'], [/canara/i, 'Canara'], [/onecard|one card/i, 'OneCard'], [/\bslice\b/i, 'Slice'],
  [/standard chartered|stanchart/i, 'Standard Chartered'], [/\bciti/i, 'Citi'], [/hsbc/i, 'HSBC'], [/idbi/i, 'IDBI'], [/union bank/i, 'Union Bank'],
  [/bank of india|\bboi\b/i, 'Bank of India'], [/indian bank/i, 'Indian Bank'], [/\buco\b/i, 'UCO'], [/south indian/i, 'South Indian Bank'],
  [/karnataka bank|\bktk\b/i, 'Karnataka Bank'], [/\bpaytm\b/i, 'Paytm'], [/\bscapia\b/i, 'Scapia'], [/\bjupiter\b/i, 'Jupiter'],
  [/tata neu|\bneucard\b/i, 'Tata Neu'], [/\bfi money|\bfi\b money/i, 'Fi'], [/\buni ?card\b/i, 'Uni'], [/dbs/i, 'DBS'], [/deutsche/i, 'Deutsche'],
  [/bank of maharashtra|\bbom\b/i, 'Bank of Maharashtra'], [/central bank/i, 'Central Bank'], [/jammu|j&k bank/i, 'J&K Bank'],
  [/dhanlaxmi/i, 'Dhanlaxmi'], [/\bcsb\b/i, 'CSB'], [/equitas/i, 'Equitas'], [/ujjivan/i, 'Ujjivan'], [/\bsaraswat\b/i, 'Saraswat'],
];

export function bankOf(sender, body) {
  const hay = `${sender || ''} ${body || ''}`;
  for (const [re, name] of BANKS) if (re.test(hay)) return name;
  // A bank not in the list: the name just before "Bank" / "Credit Card" in the message ("Foo Bank Credit Card ...").
  const m = String(body || '').match(/\b([A-Z][A-Za-z&]{2,}(?: [A-Z][A-Za-z&]{2,})?) (?:Bank )?(?:Credit )?Card\b/);
  const word = m && m[1].replace(/^(?:Your|The|Dear|Total|Minimum)\s+/i, '');
  return word && !/^(?:Credit|Debit|Card|Your|The)$/i.test(word) ? word : 'Card';
}

/** A day written in a bill message: 15-Oct-2026, 15/10/2026, 15-10-26, 15 Oct 26, Oct 15, 2026, or just "15 Oct" (the next one). */
export function dateIn(text, from = new Date()) {
  const s = String(text || '');
  let m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]+([A-Za-z]{3,9})[\s\-/.,]+(\d{4}|\d{2})\b/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()] != null) return mk(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  m = s.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/);
  if (m) return mk(+m[3], +m[2] - 1, +m[1]);
  m = s.match(/\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()] != null) return mk(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
  m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-/]+([A-Za-z]{3,9})\b/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()] != null) {
    const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
    let d = mk(from.getFullYear(), mon, +m[1]);
    if (d && d.getTime() < new Date(from.getFullYear(), from.getMonth(), from.getDate() - 20).getTime()) d = mk(from.getFullYear() + 1, mon, +m[1]);
    return d;
  }
  return null;
}
function mk(y, mon, d) {
  if (y < 100) y += 2000;
  const x = new Date(y, mon, d);
  return x.getFullYear() === y && x.getMonth() === mon && x.getDate() === d ? x : null;
}
