/**
 * The mark of an account in the Accounts list: a bank's own colours with its short name (HDFC, ICICI, AXIS, SBI...), a wallet or app's colours, or a
 * symbol for cash, a wallet and a bill you pay later. The symbols are simple drawings made here (src/BankLogo.js), not the banks' official artwork. A bank the app does not
 * know gets its first letter in a neutral colour. Pure, tested in tests/suites/bank-marks.mjs.
 */
const BANKS = [
  // [pattern, short name, background, text]
  [/hdfc/i, 'HDFC', '#004C8F', '#FFFFFF', 'hdfc', '#ED1C24'],
  [/icici/i, 'ICICI', '#F37E20', '#FFFFFF', 'icici'],
  [/axis/i, 'AXIS', '#97144D', '#FFFFFF', 'axis'],
  [/\bsbi\b|state bank/i, 'SBI', '#1C5AA6', '#FFFFFF', 'sbi'],
  [/yes ?bank|\byes\b/i, 'YES', '#0066B3', '#FFFFFF', 'yes'],
  [/\brbl\b/i, 'RBL', '#21409A', '#FFFFFF', 'rbl'],
  [/federal/i, 'FED', '#F9C800', '#13294B', 'fed'],
  [/kotak/i, 'KOTAK', '#ED1C24', '#FFFFFF'],
  [/idfc/i, 'IDFC', '#9C1D26', '#FFFFFF'],
  [/indusind/i, 'IND', '#8B1538', '#FFFFFF'],
  [/\bpnb\b|punjab national/i, 'PNB', '#A20E37', '#FFFFFF'],
  [/bank of baroda|\bbob\b/i, 'BOB', '#F26522', '#FFFFFF'],
  [/canara/i, 'CAN', '#00A3E0', '#10264A'],
  [/union bank/i, 'UBI', '#D62027', '#FFFFFF'],
  [/bank of india|\bboi\b/i, 'BOI', '#0A6EBD', '#FFFFFF'],
  [/indian bank/i, 'IB', '#1B4F9C', '#FFFFFF'],
  [/au small|\bau bank/i, 'AU', '#E55B13', '#FFFFFF'],
  [/paytm/i, 'PAYTM', '#00B9F1', '#10264A'],
  [/phonepe/i, 'PE', '#5F259F', '#FFFFFF'],
  [/amazon/i, 'AMZ', '#232F3E', '#FF9900'],
  [/google ?pay|gpay/i, 'GPAY', '#4285F4', '#FFFFFF'],
  [/postal|india post/i, 'IPPB', '#C8102E', '#FFFFFF'],
];

/** { text, bg, fg, logo, accent, emoji }: `logo` names the drawn symbol (src/BankLogo.js) for the banks that have one; `emoji` is set instead of text for cash, a wallet and a bill you pay later (and `bg` is then null: the row's own chip colour). */
export function bankMark(name, kind = '') {
  const n = String(name || '').trim();
  const k = String(kind || '').toLowerCase();
  if (k === 'cash' || /^cash\b|\bcash in hand\b/i.test(n)) return { text: '', emoji: '💵', bg: null, fg: null };
  if (/milk|water/i.test(n) && /payable|pay/.test(k + n.toLowerCase())) return { text: '', emoji: '🥛', bg: null, fg: null };
  if (k === 'payable' || /to pay/.test(k)) return { text: '', emoji: '🧾', bg: null, fg: null };
  for (const [re, text, bg, fg, logo, accent] of BANKS) if (re.test(n)) return { text, emoji: '', bg, fg, logo: logo || '', accent: accent || fg };
  if (k === 'wallet' || /wallet/i.test(n)) return { text: '', emoji: '👛', bg: null, fg: null };
  if (/credit card|card/i.test(k + n)) return { text: '', emoji: '💳', bg: null, fg: null };
  const first = (n[0] || '₹').toUpperCase();
  return { text: first, emoji: '', bg: null, fg: null };
}

/** The point size for a mark's letters inside a square of `box` points: 1-2 letters as they are, 3 smaller, 4-5 (PAYTM, GPAY, IPPB) smaller still, so they stay inside. */
export const markTextSize = (text, box = 28) => { const n = String(text || '').length; return Math.round(box * (n <= 2 ? 0.46 : n === 3 ? 0.36 : 0.27) * 10) / 10; };

/** One emoji for an account in a plain list: 🏦 a bank, 💳 a card, 💵 cash, 👛 a wallet, 🥛 / 🧾 a bill you pay later. */
export function accountEmoji(name, kind = '') {
  const m = bankMark(name, kind);
  if (m.emoji) return m.emoji;
  return /credit|card/i.test(`${kind} ${name}`) ? '💳' : '🏦';
}
