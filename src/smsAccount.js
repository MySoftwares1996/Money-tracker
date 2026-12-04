/**
 * Which of the person's accounts a bank message belongs to (pure; tested in tests/suites/sms-account.mjs). In order:
 *  1. a credit card / account whose saved digits (or name) carry the message's digits ("Credit Card XX9356", "A/c *0985");
 *  2. what the person chose last time for this bank and these digits (settings.smsAccountMap: { 'hdfc|0985': accountId });
 *  3. the bank named in the message (HDFC, ICICI, Axis, SBI, RBL, Kotak...) against the account names ("HDFC Bank AC" carries no digits):
 *     exactly one account of that bank is the answer; with several, the most used one;
 *  4. otherwise nothing: the Account is left for the person to choose, never guessed as Cash.
 */
import { bankOf } from './bankName';

const MAX_MAP = 200;
const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The bank of a message as a short lowercase key ("hdfc", "axis", "yes", "sbi"), or '' when none is named. The sender id wins over the text. */
const SENDER_BANKS = [[/hdfc/i, 'hdfc'], [/icici/i, 'icici'], [/axis/i, 'axis'], [/sbi/i, 'sbi'], [/rbl/i, 'rbl'], [/kotak/i, 'kotak'], [/yes ?b(?:n)?k|yesbnk/i, 'yes'], [/idfc/i, 'idfc'], [/pnb/i, 'pnb'], [/\bbob|barodab/i, 'bob'], [/canara|cnrb/i, 'canara'], [/union|ubin/i, 'union'], [/indus/i, 'indusind'], [/\bau|aubank/i, 'au']];
export function bankKeyOf(sender, body) {
  const fromSender = (SENDER_BANKS.find(([re]) => re.test(String(sender || '').replace(/^[A-Za-z]{2}-/, ''))) || [])[1];
  if (fromSender) return fromSender;
  const pick = (s) => {
    const name = bankOf(s, '');
    return name && name !== 'Card' ? name : '';
  };
  let name = pick(sender);
  if (!name) { const n = bankOf('', body); name = n && n !== 'Card' ? n : ''; }
  if (!name) return '';
  return norm(name).replace(/\b(bank|card|first|small|finance|credit)\b/g, '').trim().split(' ')[0] || '';
}

const nameHasBank = (acc, key) => !!key && norm(`${acc.name || ''} ${acc.label || ''}`).split(' ').some((w) => w === key || (key.length >= 4 && w.startsWith(key)));
const isCash = (a) => a.kind === 'cash' || /^cash$/i.test(a.name || '');
const isCardAccount = (a) => /credit/i.test(a.kind || '') || /credit\s*card/i.test(a.name || '');
const carriesDigits = (a, l4) => !!l4 && l4.length >= 3 && (String(a.last4 || a.number || '').endsWith(l4) || String(a.name || '').includes(l4));

/** How many entries each account has (to prefer the one in use when two accounts share a bank). */
const useCounts = (txns) => {
  const n = {};
  for (const x of txns || []) { if (x && x.account) n[x.account] = (n[x.account] || 0) + 1; }
  return n;
};

/** The `settings.smsAccountMap`, safe to read from a backup: plain string keys and values only, at most MAX_MAP. */
export function cleanAccountMap(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    if (typeof k === 'string' && typeof v === 'string' && k.length <= 60 && v.length <= 80 && /^[a-z0-9 ]*\|[0-9]{0,4}$/.test(k)) out[k] = v;
  }
  const keys = Object.keys(out);
  return keys.length > MAX_MAP ? Object.fromEntries(keys.slice(-MAX_MAP).map((k) => [k, out[k]])) : out;
}

const mapKey = (bank, l4) => `${bank || ''}|${l4 || ''}`;

/** The map with this choice added (newest last; the same key moves to the end). */
export function learnAccount(map, row, accountId) {
  const bank = bankKeyOf(row?.sender, row?.raw);
  const l4 = row?.accountLast4 || '';
  if (!accountId || (!bank && !l4)) return cleanAccountMap(map);
  const cur = cleanAccountMap(map);
  delete cur[mapKey(bank, l4)];
  cur[mapKey(bank, l4)] = accountId;
  return cleanAccountMap(cur);
}

/**
 * { id, bank, hint }: `id` the account to fill in (null when none fits), `bank` the bank key named in the message, `hint` words for the
 * person when the message names a bank but no account fits ("HDFC").
 */
export function pickSmsAccount(row, { accounts = [], accountMap = {}, txns = [] } = {}) {
  const bank = bankKeyOf(row?.sender, row?.raw);
  const l4 = String(row?.accountLast4 || '').trim();
  const live = (accounts || []).filter((a) => a && a.id);
  const exists = (id) => live.some((a) => a.id === id);
  const creditMsg = row?.mode === 'Credit Card';
  // A credit-card message belongs to a card account only (never to the same bank's savings account); a bank message to a non-card, non-cash one.
  const ofKind = (list) => (creditMsg ? list.filter(isCardAccount) : list.filter((a) => !isCardAccount(a) && !isCash(a)));

  // 1. digits
  const byDigits = live.filter((a) => !isCash(a) && carriesDigits(a, l4));
  if (byDigits.length === 1) return { id: byDigits[0].id, bank, hint: '' };
  const digitsPool = byDigits.length > 1 ? (ofKind(byDigits).length ? ofKind(byDigits) : byDigits) : null;
  if (digitsPool && digitsPool.length === 1) return { id: digitsPool[0].id, bank, hint: '' };

  // 2. what the person chose before
  const map = cleanAccountMap(accountMap);
  for (const k of [mapKey(bank, l4), l4 ? mapKey('', l4) : null, bank ? mapKey(bank, '') : null]) {
    if (k && map[k] && exists(map[k])) return { id: map[k], bank, hint: '' };
  }

  // 3. the bank named in the message
  if (bank) {
    let cands = ofKind(live.filter((a) => !isCash(a) && nameHasBank(a, bank)));
    if (cands.length === 1) return { id: cands[0].id, bank, hint: '' };
    if (cands.length > 1) {
      const n = useCounts(txns);
      const ranked = cands.slice().sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0));
      if ((n[ranked[0].id] || 0) > (n[ranked[1].id] || 0)) return { id: ranked[0].id, bank, hint: '' };
    }
  }
  // 4. leave it to the person (never Cash when the message names a bank or digits)
  return { id: null, bank, hint: bank ? bank.toUpperCase() : (l4 ? `••${l4}` : '') };
}
