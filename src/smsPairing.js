import { handleMerchant, looksLikeUrl } from './sms';
import { bankOf } from './bankName';
import { applyRules } from './expensePlus';
/**
 * One real-world event, one entry (pure; tested in tests/suites/sms-dedupe.mjs).
 *
 * A bank-SMS capture sees several messages for ONE event:
 *   - a card purchase: the card issuer's alert ("Spent Rs.1262.20 On PAY*BLINKIT With Axis Bank Card XX9356") and a bank / gateway alert
 *     for the same purchase ("BLINKIT ... debited"): two spends of the same amount, a little apart, the same shop under two spellings;
 *   - a recurring charge on a card (Google Play, Netflix ...): the card alert and the bank's standing-instruction / autopay notice for the
 *     same charge ("... debited towards SI. To manage SI visit https://www.sihub.in/managesi/axisbank"), which names no shop of its own;
 *   - paying a credit card from a bank account (CRED, UPI, NEFT, a funds transfer): the bank's debit ("Rs.2027 debited ... UPI to CRED
 *     Club") and the card issuer's "Payment of Rs.2,027.00 received towards your RBL Bank Credit Card XX8691"; the issuer often sends a
 *     second note of its own about the same payment (from the same sender, naming no shop): that one is folded into the card payment too.
 * The second is not spending at all: it is money moving from the bank account to the card (a transfer tagged "card payment", so it is not counted as
 * spending). These rules keep one entry per event, never merge two genuinely different purchases,
 * and never throw away what the person already filled in.
 */

const MIN = 60000;
export const PURCHASE_WINDOW_MS = 36 * 60 * MIN;     // the same purchase, told twice, within a day and a half
export const CARD_PAY_WINDOW_MS = 3 * 24 * 60 * MIN; // a card payment: the debit and the "received" message can be days apart

const sameAmount = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.005;
const at = (x) => new Date(x?.at).getTime() || 0;
const lower = (v) => String(v || '').trim().toLowerCase();

/** The shop name without gateway prefixes, punctuation and company words: "PAY*BLINKIT" and "Blinkit" both become "blinkit". */
export function merchantKey(name) {
  let s = lower(name).replace(/^(?:pay|pyu|raz|rzp|paytm|pp|bd|ib|ccav|ccavenue|razorpay|cashfree|payu|billdesk|upi|zomato\s*pay)\s*[*/-]\s*/, '');
  s = s.replace(/[^a-z0-9]+/g, '');
  s = s.replace(/(?:pvtltd|privatelimited|pvt|ltd|limited|india|online|services|technologies|tech)$/g, '');
  return s;
}

/** Does this name stand for a real shop (not a sender id like "AD-RBLBNK-S", nor empty / unknown)? */
const hasMerchant = (row) => {
  if (looksLikeUrl(row?.party)) return false;                        // a link read as a name by an older version
  const k = merchantKey(row?.party);
  if (k.length < 3 || k === 'unknown') return false;
  if (/^[a-z]{2}-[a-z0-9]{3,10}(?:-[a-z])?$/i.test(String(row?.party || '').trim())) return false;   // a sender id like AD-RBLBNK-S
  return true;
};

/** Two names that point to the same shop: equal, or one holds the other (at least four letters). */
export function sameMerchant(a, b) {
  const x = merchantKey(a); const y = merchantKey(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 4 && long.includes(short);
}

const last4Agree = (a, b) => !a?.accountLast4 || !b?.accountLast4 || String(a.accountLast4) === String(b.accountLast4);

/** A message that says money was SPENT at a shop (a purchase on a card is never a card payment, even when it says "credit card"). */
const PURCHASE_WORDS = /\b(?:spent|purchase[ds]?|pos|txn at|transaction at|used at|swiped)\b/i;

/** A debit that pays a credit card: CRED, a card bill or payment (a plain "credit card" in a purchase message is NOT one). */
export const looksLikeCardPayer = (row) => !!row && row.type === 'spend' && /\b(?:cred(?:\s*club)?|credit\s*card\s*(?:bill|payment|pay|dues?)|cc\s*(?:bill|payment)|card\s*(?:bill|payment|pay)|cardpay)\b/i.test(`${row.party || ''} ${row.raw || ''}`) && !PURCHASE_WORDS.test(String(row.raw || ''));

export const isCardSide = (row) => !!row && row.kind === 'cardpay';
/** A card payment in any form: the card's message still waiting for its debit, or a transfer already tagged as paying a card. */
export const isCardPayment = (row) => isCardSide(row) || (!!row && row.type === 'transfer' && (row.cardPay === true || (row.tags || []).includes('card payment')));
/** The bank a card payment is for ("SBI Card", "HDFC"), from its title ("Payment to SBI Card Credit Card", "HDFC Bank AC → SBI Card"); null when unknown. */
export function cardIssuer(row) {
  const side = String(row?.party || '').split('→').pop().replace(/^\s*payment to\s+/i, '');
  const b = bankOf('', side);
  return b && b !== 'Card' ? b : null;
}
/** The bank that SENT a message naming no shop (its sender id, e.g. VM-SBICRD-S -> "SBI Card"); null when it cannot tell. */
function senderIssuer(row) {
  const id = row?.sender || (/^[A-Z]{2}-[A-Z0-9]{3,}(?:-[A-Z])?$/.test(String(row?.party || '').trim()) ? row.party : '');
  if (!id) return null;
  const b = bankOf(id, '');
  return b && b !== 'Card' ? b : null;
}
const isReviewSms = (x) => !!x && x.needsReview === true && x.source === 'sms';
const isEdited = (x) => !!(x && (x.category || x.main || x.sub || (x.tags && x.tags.length && !(x.tags.length === 1 && x.tags[0] === 'card payment')) || x.note));

/**
 * The bank's note about a recurring card charge: a standing instruction (SI, the SI hub), an autopay or an e-mandate. It tells about a charge
 * the card alert also tells about, so it pairs with that alert even when it names no shop.
 */
const MANDATE_TEXT = /\bsihub\b|\bstanding\s+instruction\b|\be-?mandate\b|\bauto-?\s?pay\b|\bauto[\s-]?debit\b|\brecurring\s+(?:payment|transaction|charge|mandate)\b|\bsi\s+(?:hub|txn|transaction|debit|registered|on\s+card)\b/i;
export const isMandateNotice = (row) => !!row && row.type === 'spend' && (MANDATE_TEXT.test(String(row.raw || '')) || /\bSI\b/.test(String(row.raw || '')));

/** What links two rows: 'cardpay' (a bank debit and the card's "payment received"), 'purchase' (one purchase told twice), or null. */
export function relation(a, b) {
  if (!a || !b || !sameAmount(a.amount, b.amount)) return null;
  const gap = Math.abs(at(a) - at(b));
  // A card payment (the card's "payment received", or one already made into a bank -> card transfer) and another message of that amount:
  //   'cardpay'  the bank's debit for it, to be joined with a card message still waiting for its debit;
  //   'cardnote' one more message about the same payment: the issuer's own extra note (no shop named, from the card's sender) or, once the
  //              debit is already joined, the debit told again. It is folded into the card payment (its message is remembered, not added).
  const [cp, msg] = isCardPayment(a) && !isCardPayment(b) ? [a, b] : isCardPayment(b) && !isCardPayment(a) ? [b, a] : [null, null];
  if (cp) {
    if (gap > CARD_PAY_WINDOW_MS) return null;
    const issuer = cardIssuer(cp);
    if (issuer && (msg.type === 'spend' || msg.type === 'income') && !hasMerchant(msg) && senderIssuer(msg) === issuer) return 'cardnote';
    if (msg.type !== 'spend') return null;
    if (!(looksLikeCardPayer(msg) || bankMentionsCard(msg, cp))) return null;
    return isCardSide(cp) ? 'cardpay' : 'cardnote';
  }
  if (isCardPayment(a) || isCardPayment(b)) return null;
  if (a.type !== 'spend' || b.type !== 'spend' || gap > PURCHASE_WINDOW_MS) return null;
  if (!last4Agree(a, b)) return null;
  // A standing-instruction / autopay notice and the card alert of one recurring charge: the notice's shop, when it names one, must agree.
  const [notice, other] = isMandateNotice(a) && !isMandateNotice(b) ? [a, b] : isMandateNotice(b) && !isMandateNotice(a) ? [b, a] : [null, null];
  if (notice) return !hasMerchant(notice) || sameMerchant(notice.party, other.party) ? 'purchase' : null;
  // Two messages of one channel (same sender and same mode) are two purchases; the same event comes by two routes.
  const bothSms = a.source === 'sms' && b.source === 'sms';
  if (bothSms && a.sender && a.sender === b.sender && lower(a.mode) === lower(b.mode)) return null;
  if (hasMerchant(a) && hasMerchant(b)) return sameMerchant(a.party, b.party) ? 'purchase' : null;
  // One side names no shop (a sender id): the same card digits are the link.
  return a.accountLast4 && b.accountLast4 && String(a.accountLast4) === String(b.accountLast4) && (a.mode !== b.mode || !bothSms) ? 'purchase' : null;
}

/** The bank row names the card's bank or digits ("... to RBL CREDIT CARD", "... card XX8691"). */
function bankMentionsCard(bank, card) {
  const raw = `${bank.party || ''} ${bank.raw || ''}`;
  if (PURCHASE_WORDS.test(String(bank.raw || ''))) return false;      // a purchase made ON the card ("Spent ... on your SBI Card at Amazon") never pays it
  const l4 = card.accountLast4 || card.cardLast4;
  if (l4 && raw.includes(String(l4))) return true;
  // The card's bank named with "card" right after it: "To SBI Cards", "HDFC Credit Card", "RBL Bank Credit Card" (never "... Debit Card").
  const issuer = cardIssuer(card);
  const word = issuer ? issuer.split(' ')[0] : '';
  if (word.length >= 2 && new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s+(?:bank|credit))*\\s*cards?\\b`, 'i').test(raw)) return true;
  const name = String(card.party || '').replace(/\bcredit card\b/i, '').trim();
  return name.length >= 3 && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(raw) && /card/i.test(raw);
}

/* ---------- accounts ---------- */

const accountMatching = (accounts, last4) => {
  const l4 = String(last4 || '').trim();
  if (l4.length < 3) return null;
  const hits = (accounts || []).filter((a) => a && (String(a.last4 || a.number || '').endsWith(l4) || String(a.name || '').includes(l4)));
  return hits.length === 1 ? hits[0] : null;
};
const nameOf = (accounts, id) => ((accounts || []).find((a) => a && a.id === id) || {}).name || '';

const uniq = (list) => [...new Set(list.filter(Boolean))];
const keysOf = (x) => uniq([...(x?.smsKeys || []), x?.smsKey]);
const SPECIFIC_MODE = /^(?:credit card|debit card|upi|cash|bank transfer)$/i;
const betterMode = (a, b) => (SPECIFIC_MODE.test(a || '') ? a : SPECIFIC_MODE.test(b || '') ? b : a || b);

/**
 * The money of a card payment as ONE transfer entry: from the bank account (the one whose digits the debit names) into the card's account
 * (the one whose digits the card message names). `bank` may be missing (only the card's message was seen).
 */
export function cardPaymentRow(card, bank, accounts = []) {
  const from = bank ? (bank.account ? (accounts || []).find((a) => a.id === bank.account) : accountMatching(accounts, bank.accountLast4)) : null;
  const to = accountMatching(accounts, card.accountLast4);
  const toName = to?.name || String(card.party || 'Credit card').split('→').pop().replace(/^\s*payment to\s+/i, '').trim() || 'Credit card';   // never "Payment to Payment to ..."
  const base = bank || card;
  return {
    ...base,
    id: base.id,
    type: 'transfer', kind: bank ? undefined : 'cardpay', cardPay: true,       // a card message still waiting for its bank debit keeps kind 'cardpay' so it can be paired later
    account: from?.id || null, toAccount: to?.id || null,
    party: bank ? `${from?.name || 'Bank'} → ${toName}` : `Payment to ${toName}`,
    mode: betterMode(bank?.mode, card.mode),
    accountLast4: bank?.accountLast4 || null, cardLast4: card.accountLast4 || null,
    category: 'Transfer', main: null, sub: null, isExpense: false,
    tags: uniq([...(base.tags || []), 'card payment']),
    at: (bank || card).at,
    smsKeys: uniq([...keysOf(bank), ...keysOf(card)]),
    suggested: true, needsReview: true, source: 'sms',
  };
}

/** One purchase told twice → one row: the person's edits win, then the richer message; blanks are filled from the other. */
export function mergePurchase(a, b) {
  const [keep, other] = (isEdited(a) && !isEdited(b)) ? [a, b] : (isEdited(b) && !isEdited(a)) ? [b, a] : (richness(b) > richness(a) ? [b, a] : [a, b]);
  return {
    ...keep,
    party: hasMerchant(keep) || !hasMerchant(other) ? keep.party : other.party,      // the shop's name, never a link or a sender id
    mode: betterMode(keep.mode, other.mode),
    account: keep.account || other.account || null,
    accountLast4: keep.accountLast4 || other.accountLast4 || null,
    category: keep.category ?? other.category ?? null, main: keep.main ?? other.main ?? null, sub: keep.sub ?? other.sub ?? null,
    tags: keep.tags && keep.tags.length ? keep.tags : (other.tags || []),
    smsKeys: uniq([...keysOf(keep), ...keysOf(other)]),
    ...(keep.suggested || other.suggested ? { suggested: !!(keep.suggested || (!keep.category && other.suggested)) } : {}),
  };
}
const richness = (x) => (x.category ? 3 : 0) + (x.account ? 2 : 0) + (x.main ? 1 : 0) + (x.suggested ? 1 : 0) + (x.mode === 'Credit Card' || x.mode === 'Debit Card' ? 1 : 0);

/** A bank debit that pays a card, with no card message seen: not an expense (the card's purchases already counted). */
export const asLoneCardPayer = (row) => ({ ...row, isExpense: false, tags: uniq([...(row.tags || []), 'card payment']) });

/**
 * Candidates (parsed rows) against the entries already there. Returns { rows, patches, drops }:
 *  rows    - the new rows to add (merged where two messages told one event);
 *  patches - { id: fields } for rows already waiting for review that absorbed a candidate (their edits are kept);
 *  drops   - ids of waiting rows that were replaced by a merged row.
 * A candidate that repeats an entry already SAVED (typed or from a message) is skipped, so nothing is counted twice.
 */
export function reconcile(candidates, existing = [], { accounts = [] } = {}) {
  const rows = [];
  const patches = {};
  const drops = new Set();
  const waiting = () => (existing || []).filter((x) => isReviewSms(x) && !drops.has(x.id));
  const saved = (existing || []).filter((x) => x && !x.needsReview);

  for (const c of candidates || []) {
    // 1. already saved? (a typed or older entry takes in one message, remembered by its key)
    let done = false;
    for (const x of saved) {
      const rel = relation(c, x) || savedCardPayment(c, x, accounts);
      if (!rel) continue;
      if (x.source !== 'sms') {
        const ks = x.smsKeys || [];
        if (ks.length && !ks.includes(c.smsKey)) continue;
        patches[x.id] = { smsKeys: uniq([...ks, c.smsKey]) };
      }
      done = true;
      break;
    }
    if (done) continue;

    // 2. one event with a row waiting, or with one in this batch
    const poolW = waiting().find((x) => relation(c, x));
    const poolF = rows.findIndex((x) => relation(c, x));
    const partner = poolF >= 0 ? rows[poolF] : poolW;
    if (partner) {
      const rel = relation(c, partner);
      if (rel === 'cardnote') {
        if (isCardPayment(partner)) {
          // One more message about a payment already here: remembered on it, not added.
          if (poolF >= 0) rows[poolF] = foldNote(rows[poolF], c);
          else patches[partner.id] = { ...(patches[partner.id] || {}), smsKeys: uniq([...keysOf({ ...partner, ...(patches[partner.id] || {}) }), ...keysOf(c)]) };
        } else {
          // The payment arrives after a stray note about it: the payment replaces the note, keeping its message.
          const payment = foldNote(isCardSide(c) ? cardPaymentRow(c, null, accounts) : c, partner);
          if (poolF >= 0) rows[poolF] = { ...payment, id: partner.id };
          else { drops.add(partner.id); rows.push(payment); }
        }
        continue;
      }
      if (rel === 'cardpay') {
        const [card, bank] = isCardSide(c) ? [c, partner] : [partner, c];
        const merged = cardPaymentRow(card, bank, accounts);
        if (poolF >= 0) rows[poolF] = { ...merged, id: partner.id };
        else { patches[partner.id] = { ...(patches[partner.id] || {}), ...stripId(cardPaymentRow(card, bank, accounts), partner) }; }
      } else {
        const merged = mergePurchase(partner, c);
        if (poolF >= 0) rows[poolF] = { ...merged, id: partner.id };
        else patches[partner.id] = { ...(patches[partner.id] || {}), ...stripId(merged, partner) };
      }
      continue;
    }

    // 3. alone
    if (isCardSide(c)) rows.push(cardPaymentRow(c, null, accounts));
    else if (looksLikeCardPayer(c)) rows.push(asLoneCardPayer(c));
    else rows.push(c);
  }
  return { rows, patches, drops };
}

/** Fields of a merged row to write onto a waiting row (everything but its identity). */
function stripId(merged, base) {
  const { id, ...rest } = merged;
  const out = {};
  for (const k of Object.keys(rest)) if (JSON.stringify(rest[k]) !== JSON.stringify(base[k])) out[k] = rest[k];
  if (merged.kind === undefined && 'kind' in base) out.kind = undefined;
  return out;
}

/** A card-side candidate when a saved transfer into the card's account (or a saved card-payer debit) of that amount is already there. */
function savedCardPayment(c, x, accounts) {
  if (!isCardSide(c) || !sameAmount(c.amount, x.amount)) return null;
  if (Math.abs(at(c) - at(x)) > CARD_PAY_WINDOW_MS) return null;
  if (x.type === 'transfer') {
    const to = accountMatching(accounts, c.accountLast4);
    return to && x.toAccount === to.id ? 'cardpay' : (x.tags || []).includes('card payment') ? 'cardpay' : null;
  }
  return looksLikeCardPayer(x) ? 'cardpay' : null;
}

/**
 * Tidies the rows already waiting for review: pairs that were added before these rules existed are merged (the older row stays, with
 * the person's edits). Returns { txns, changed }; the same array when nothing needed merging.
 */
export function tidyReview(txns = [], accounts = []) {
  // A payment told three times (the bank's debit, the card's "received", the card's own extra note) needs more than one pass.
  let cur = txns; let changed = false;
  for (let pass = 0; pass < 3; pass += 1) {
    const r = tidyOnce(cur, accounts);
    if (!r.changed) break;
    cur = r.txns; changed = true;
  }
  return { txns: cur, changed };
}

/** The card payment with one more message folded in: the payment stays as it is, the message is remembered on it. */
const foldNote = (payment, note) => ({ ...payment, smsKeys: uniq([...keysOf(payment), ...keysOf(note)]) });

function tidyOnce(txns = [], accounts = []) {
  const wait = txns.filter(isReviewSms).slice().sort((a, b) => at(a) - at(b));
  if (wait.length < 2) return { txns, changed: false };
  const kept = [];
  const gone = new Set();
  const changes = new Map();
  for (const r of wait) {
    const i = kept.findIndex((k) => relation(k, r));
    if (i < 0) { kept.push(r); continue; }
    const k = kept[i];
    const rel = relation(k, r);
    const merged = rel === 'cardnote'
      ? (isCardPayment(k) ? foldNote(k, r) : foldNote(r, k))
      : rel === 'cardpay'
        ? (isCardSide(r) ? cardPaymentRow(r, k, accounts) : cardPaymentRow(k, r, accounts))
        : mergePurchase(k, r);
    kept[i] = { ...merged, id: k.id };
    changes.set(k.id, kept[i]);
    gone.add(r.id);
  }
  if (!gone.size) return { txns, changed: false };
  const out = txns.filter((x) => !gone.has(x.id)).map((x) => (changes.has(x.id) ? changes.get(x.id) : x));
  return { txns: out, changed: true };
}

/**
 * One-time repair of entries the earlier rule wrongly set aside: a message-made spend that is marked not-an-expense only because it was
 * tagged 'card payment', while nothing about it looks like paying a card. Counted again, tag taken off. Returns the same array when
 * nothing needs fixing.
 */
export function repairWrongCardPayments(txns) {
  const list = Array.isArray(txns) ? txns : [];
  let changed = false;
  const out = list.map((x) => {
    if (!x || x.type !== 'spend' || x.source !== 'sms' || x.isExpense !== false || !Array.isArray(x.tags) || !x.tags.some((t) => String(t).toLowerCase() === 'card payment')) return x;
    if (looksLikeCardPayer({ ...x, raw: `${x.raw || ''} ${x.note || ''}` })) return x;
    changed = true;
    const tags = x.tags.filter((t) => String(t).toLowerCase() !== 'card payment');
    const { isExpense, ...rest } = x;
    return { ...rest, isExpense: true, tags };
  });
  return changed ? out : list;
}

/**
 * One-time repair of message-made entries whose payee is only the bank or card ("Yes Bank · Card", a sender id like "AX-YESBNK-S") while
 * the saved message names the merchant after an @ sign ("... @UPI_BLINKIT ..."). The merchant becomes the payee, and the category rules fill an
 * empty category. Only entries still carrying the placeholder payee are touched (a payee you typed never matches), so it is safe to run
 * on every open. Returns the same array when nothing needs fixing.
 */
const PLACEHOLDER_PAYEE = /^(?:[A-Z]{2}-[A-Z0-9]{3,}(?:-[A-Z])?|[A-Za-z&. ]{2,30}? (?:Bank|Card)(?: · (?:Card|UPI|ATM))?|[A-Za-z&. ]{2,30} · (?:Card|UPI|ATM))$/;
export function repairBankPayees(txns, rules = []) {
  const list = Array.isArray(txns) ? txns : [];
  let changed = false;
  const out = list.map((x) => {
    if (!x || x.source !== 'sms' || x.type !== 'spend' || x.edited) return x;
    const party = String(x.party || '').trim();
    if (!party || !PLACEHOLDER_PAYEE.test(party)) return x;
    const merchant = handleMerchant(x.raw);
    if (!merchant || merchant.toLowerCase() === party.toLowerCase()) return x;
    changed = true;
    const y = { ...x, party: merchant };
    return rules && rules.length ? applyRules([y], rules)[0] : y;
  });
  return changed ? out : list;
}
