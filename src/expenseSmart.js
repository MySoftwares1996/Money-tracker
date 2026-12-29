/**
 * The "less typing" parts of Daily Expenses, kept pure so they are tested:
 *  - payee memory: the category, main category, sub-category and tags last chosen for a payee, applied to the next
 *    bank message or typed entry for the same payee;
 *  - refunds: a credit that is a refund is linked to the payment it refunds and reduces that category (saved as a
 *    negative spend in it), instead of counting as income;
 *  - ATM withdrawals: money moved from the bank to the Cash wallet (a transfer), not spending;
 *  - category guesses from words ("tea", "petrol", "paracetamol") for typed / spoken entries and scanned bills;
 *  - reading a typed or spoken entry: "200 for tea at office", "spent 1.5k on petrol", "received 5000 salary";
 *  - each day's spending (the calendar) and the daily limit;
 *  - money lent and borrowed: what is still owed.
 */
import { pickSmsAccount } from './smsAccount';

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const DAY = 24 * 60 * 60 * 1000;
const round2 = (n) => Math.round(n * 100) / 100;

/* ---------- payee memory ---------- */

// Words that differ between messages from the same payee and say nothing about who it is.
const PAYEE_NOISE = /\b(pvt|private|ltd|limited|llp|inc|india|upi|payment|payments|paid|to|from|via|ref|no|txn|the|and|co|com|www|in)\b/g;

/** The payee reduced to what identifies it: "SWIGGY LIMITED" and "Swiggy" are the same payee. */
export function payeeKey(party) {
  // A UPI id keeps its name part: "swiggy@axisbank" is Swiggy.
  return norm(String(party ?? '').replace(/@[a-z0-9.\-_]+/gi, ' ')).replace(PAYEE_NOISE, ' ').replace(/\b\d+\b/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * What was last chosen for each payee: { [payeeKey]: { type, main, category, sub, tags, at } }, from saved entries
 * (not bank messages still to review, transfers, refunds or the parts of a split, which are one payee in many
 * categories). The newest choice wins, so changing a payee's category once changes it from then on.
 */
export function learnPayeeRules(txns = []) {
  const rules = {};
  const rows = txns
    .filter((x) => !x.needsReview && x.type !== 'transfer' && !x.splitId && !x.refundOf && x.category && x.category !== 'Unknown')
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  for (const x of rows) {
    const key = payeeKey(x.party);
    if (!key || key === 'unknown') continue;
    rules[key] = { type: x.type, main: x.main || null, category: x.category, sub: x.sub || null, tags: x.tags || [], at: x.at };
  }
  return rules;
}

/**
 * learnPayeeRules for this exact list, remembered: the store keeps the same array until an entry changes, so Add transaction and the review
 * sheet share one build instead of going through every entry on each open (about 60 ms per 20,000 entries).
 */
const rulesMemo = new WeakMap();
export function payeeRulesOf(txns) {
  if (!Array.isArray(txns)) return {};
  let r = rulesMemo.get(txns);
  if (!r) { r = learnPayeeRules(txns); rulesMemo.set(txns, r); }
  return r;
}

/* ---------- names behind UPI ids ---------- */

/**
 * Many money-in messages (and some payments) carry only the other side's UPI id ("r381@ybl"), never a name. The first UPI id in a message
 * is the one the reader takes as the payee (src/sms.js), so it is the one remembered here: the name you gave an entry from that id.
 */
const VPA_IN_TEXT = /\b([a-z0-9._-]{2,}@[a-z][a-z0-9]{1,})\b/i;
export const vpaOf = (row) => { const m = String(row?.raw || '').match(VPA_IN_TEXT); return m ? m[1].toLowerCase() : null; };
/** True when a payee is just a UPI id ("93-5@axl"): the message gave no name. */
/**
 * A payee that is only a machine id, not a name: a UPI id whose part before @ is a long code ("129b25e73f4a46eaba94d506d@ybl"), or a bare
 * code of 16+ letters and digits. Shown as "Unnamed UPI payee" with the id shortened; the id itself is kept so the name you give it is remembered.
 */
export function idLikeParty(party) {
  const s = String(party ?? '').trim();
  const local = s.includes('@') ? s.split('@')[0] : s;
  if (!/^[a-z0-9._-]+$/i.test(local)) return false;
  const digits = (local.match(/\d/g) || []).length;
  const letters = (local.match(/[a-z]/gi) || []).length;
  if (s.includes('@')) return local.length >= 12 && digits >= 4 && letters >= 2;
  return local.length >= 16 && digits >= 4 && letters >= 2;
}
/** "129b25…506d" */
export const shortId = (party) => { const s = String(party ?? '').trim().split('@')[0]; return s.length > 12 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s; };

export const isVpaParty = (party) => /^[a-z0-9._-]{2,}@[a-z][a-z0-9]{1,}$/i.test(String(party ?? '').trim());

/** { [upi id]: name } from saved entries made from bank messages, where the name was typed or fixed by you (newest wins). */
export function learnVpaNames(txns = []) {
  const names = {};
  const rows = (txns || [])
    .filter((x) => x && !x.needsReview && x.source === 'sms' && x.party && !isVpaParty(x.party) && String(x.party).toLowerCase() !== 'unknown' && x.party !== x.sender)
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  for (const x of rows) {
    const id = vpaOf(x);
    if (id) names[id] = String(x.party).trim();
  }
  return names;
}

/** The UPI id a waiting bank row is about: found in its message, else its payee when that is only the id. */
export const waitingVpa = (x) => vpaOf(x) || (isVpaParty(x?.party) ? String(x.party).trim().toLowerCase() : null);

/** Gives `name` to every waiting bank row (not yet saved) whose payee is only that UPI id; the same array when none changes. */
export function nameWaitingRows(txns = [], id, name) {
  const clean = String(name ?? '').trim();
  const key = String(id ?? '').toLowerCase();
  if (!clean || !key) return txns;
  let changed = false;
  const out = (txns || []).map((x) => {
    if (!x || !x.needsReview || !isVpaParty(x.party) || waitingVpa(x) !== key) return x;
    changed = true;
    return { ...x, party: clean };
  });
  return changed ? out : txns;
}

/** The row with its payee name filled in from what you called that UPI id before, when its payee is only the id. */
export function withKnownName(row, names = {}) {
  if (!row || !isVpaParty(row.party)) return row;
  const name = names[String(row.party).trim().toLowerCase()];
  return name ? { ...row, party: name, nameFromMemory: true } : row;
}

/** The waiting rows named from memory; the same array when none changes. */
export function fillKnownNames(txns = [], names = learnVpaNames(txns)) {
  let changed = false;
  const out = (txns || []).map((x) => {
    if (!x || !x.needsReview) return x;
    const y = withKnownName(x, names);
    if (y !== x) changed = true;
    return y;
  });
  return changed ? out : txns;
}

/** The remembered choice for a payee and direction, or null. Matches the whole name, else its first word (4+ letters). */
export function suggestForPayee(rules = {}, party, type = 'spend') {
  const key = payeeKey(party);
  if (!key) return null;
  const hit = rules[key];
  if (hit && hit.type === type) return hit;
  const first = key.split(' ')[0];
  if (first.length < 4) return null;
  const matches = Object.entries(rules).filter(([k, r]) => r.type === type && k.split(' ')[0] === first);
  // Only when every payee starting with that word was given the same category: "Amazon Pay" vs "Amazon Prime"
  // can differ, and a guess between them would be wrong half the time.
  if (!matches.length || new Set(matches.map(([, r]) => r.category)).size > 1) return null;
  return matches.sort((a, b) => new Date(b[1].at) - new Date(a[1].at))[0][1];
}

/* ---------- refunds ---------- */

const REFUND_TEXT = /\brefund(?:ed)?\b|\breversal\b|\breversed\b|\bcashback\b/i;
const similarParty = (a, b) => {
  const x = payeeKey(a); const y = payeeKey(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x) || x.split(' ')[0] === y.split(' ')[0];
};

/** Is this credit a refund (by its category or its bank message)? Cashback is money back too, but not a refund. */
export const isRefundCredit = (row) => row?.type === 'income'
  && (row.category === 'Refund' || (REFUND_TEXT.test(row.raw || '') && !/\bcashback\b/i.test(row.raw || '')));

/**
 * The payment a refund most likely gives back: a counted spend at least as large, in the 90 days before it, the
 * same payee preferred, then the same amount, then the nearest in time. Null when none fits. With `waiting`, a payment
 * still waiting for review counts too (an out-of-stock refund often arrives before the purchase has been checked).
 */
export function findRefundTarget(txns = [], refund, { waiting = false } = {}) {
  const at = new Date(refund?.at).getTime();
  const amt = Math.abs(Number(refund?.amount) || 0);
  if (!at || !amt) return null;
  const refunded = new Map();
  for (const x of txns) if (x.refundOf) refunded.set(x.refundOf, (refunded.get(x.refundOf) || 0) + Math.abs(Number(x.amount) || 0));
  const cands = txns.filter((x) => {
    if (x.type !== 'spend' || (x.needsReview && !waiting) || x.refundOf || !(Number(x.amount) > 0) || x.isExpense === false) return false;
    if (refund.id && x.id === refund.id) return false;
    const t = new Date(x.at).getTime();
    if (!(t <= at + 60000 && at - t <= 90 * DAY)) return false;
    return Number(x.amount) - (refunded.get(x.id) || 0) + 0.005 >= amt;   // not already refunded in full
  });
  if (!cands.length) return null;
  const score = (x) => (similarParty(x.party, refund.party) ? 4 : 0) + (Math.abs(Number(x.amount) - amt) < 0.005 ? 2 : 0) - (at - new Date(x.at).getTime()) / (90 * DAY);
  const best = cands.sort((a, b) => score(b) - score(a))[0];
  // Without the payee or the exact amount to go on, the nearest larger payment is a guess: leave it unlinked.
  return similarParty(best.party, refund.party) || Math.abs(Number(best.amount) - amt) < 0.005 ? best : null;
}

/**
 * The payments a refund could be for, to choose from by hand: counted spends (not refunds) up to a year before it, best guess first
 * (same payee, same amount, then nearest in time), each with how much of it is still un-refunded. At most `limit`.
 */
export function refundCandidates(txns = [], refund, limit = 30) {
  const at = new Date(refund?.at).getTime() || Date.now();
  const amt = Math.abs(Number(refund?.amount) || 0);
  const refunded = new Map();
  for (const x of txns) if (x.refundOf) refunded.set(x.refundOf, (refunded.get(x.refundOf) || 0) + Math.abs(Number(x.amount) || 0));
  const rows = txns.filter((x) => x.type === 'spend' && !x.refundOf && Number(x.amount) > 0 && x.isExpense !== false && !(refund && refund.id && x.id === refund.id)
    && new Date(x.at).getTime() <= at + 60000 && at - new Date(x.at).getTime() <= 365 * DAY)
    .map((x) => ({ txn: x, left: Math.round((Number(x.amount) - (refunded.get(x.id) || 0)) * 100) / 100 }))
    .filter((r) => r.left > 0.004);
  const score = (r) => (similarParty(r.txn.party, refund?.party) ? 4 : 0) + (Math.abs(r.txn.amount - amt) < 0.005 ? 2 : 0) + (r.left + 0.005 >= amt ? 1 : 0) - (at - new Date(r.txn.at).getTime()) / (365 * DAY);
  return rows.sort((a, b) => score(b) - score(a)).slice(0, limit);
}

/** A refund as a negative spend in the refunded payment's category, so that category (and Spent) goes down. */
export function asRefundOf(refund, target) {
  return {
    ...refund,
    type: 'spend', amount: -Math.abs(Number(refund.amount) || 0), isExpense: true,
    main: target.main || null, category: target.category || null, sub: target.sub || null, tags: target.tags || [],
    refundOf: target.id, party: `Refund · ${target.party || 'payment'}`.slice(0, 60),
  };
}

/**
 * Refund credits still standing alone (money in) whose payment is there now, waiting or saved: linked to it as a negative spend. Run after
 * a batch of messages is read (the refund may have been read before its purchase) and when the review list opens. Same array when none.
 */
export function linkRefunds(txns = []) {
  let out = null;
  for (const x of txns) {
    if (!x || x.refundOf || !x.needsReview || !isRefundCredit(x)) continue;
    const list = out || txns;
    const target = findRefundTarget(list, x, { waiting: true });
    if (!target) continue;
    out = list.map((y) => (y.id === x.id ? { ...asRefundOf(x, target), suggested: true } : y));
  }
  return out || txns;
}

/**
 * A refund takes its payment's category, part and tags once the payment has them (it was linked while the payment was still waiting for
 * review, with no category yet), so that category's spending goes down by the refund. A refund given its own category is left alone.
 * Same array when nothing changes.
 */
export function syncRefundCategories(txns = []) {
  const byId = new Map(txns.map((x) => [x && x.id, x]));
  let changed = false;
  const out = txns.map((x) => {
    if (!x || !x.refundOf || x.category) return x;
    const t = byId.get(x.refundOf);
    if (!t || !t.category) return x;
    changed = true;
    return { ...x, main: t.main || null, category: t.category, sub: t.sub || null, tags: t.tags || [] };
  });
  return changed ? out : txns;
}

/* ---------- ATM withdrawals ---------- */

const ATM_TEXT = /\batm\b.*\b(withdrawn|withdrawal|wdl|cash)\b|\b(withdrawn|withdrawal|wdl|cash withdrawal)\b.*\batm\b|\bcash withdrawal\b|\batm wdl\b/i;
export const isAtmWithdrawal = (row) => row?.type === 'spend' && ATM_TEXT.test(row.raw || row.party || '');

/** The Cash wallet account's id: the account of kind 'cash', else one named Cash. */
export const cashAccountId = (accounts = []) => (accounts.find((a) => a.kind === 'cash') || accounts.find((a) => /^cash$/i.test(a.name || '')))?.id || null;

/** An ATM withdrawal as money moved into the Cash wallet. From the bank account whose card digits match, if any. */
export function asCashWithdrawal(row, accounts = []) {
  const cash = cashAccountId(accounts);
  if (!cash) return row;
  const from = (row.accountLast4 && accounts.find((a) => a.id !== cash && (String(a.last4 || a.number || '').endsWith(row.accountLast4) || String(a.name || '').includes(row.accountLast4))))
    || accounts.find((a) => a.id !== cash && a.kind !== 'cash');
  return {
    ...row, type: 'transfer', account: from?.id || null, toAccount: cash, isExpense: false,
    category: 'Transfer', main: null, sub: null, party: 'ATM cash withdrawal → Cash',
  };
}

/** What "Paste a message" does to a pasted bank message before the entry form opens. */
export function prepareSmsRow(row, { txns = [], accounts = [], rules = learnPayeeRules(txns), names = learnVpaNames(txns), accountMap = {}, refundWaiting = true } = {}) {
  row = withKnownName(row, names);                // a payee that is only a UPI id gets the name you gave that id before
  if (isAtmWithdrawal(row)) return { ...asCashWithdrawal(row, accounts), suggested: true };
  // The Account from the message itself: its digits, what was chosen before, or the bank named in it (src/smsAccount.js); never Cash by default.
  if (!row.account && (row.type === 'spend' || row.type === 'income')) {
    const pick = pickSmsAccount(row, { accounts, accountMap, txns });
    row = pick.id ? { ...row, account: pick.id } : (pick.hint ? { ...row, accountHint: pick.hint } : row);
  }
  if (isRefundCredit({ ...row, category: row.category })) {
    const target = findRefundTarget(txns, row, { waiting: refundWaiting });
    if (target) return { ...asRefundOf(row, target), suggested: true };
  }
  const hit = row.category ? null : suggestForPayee(rules, row.party, row.type);
  if (!hit) return row;
  return { ...row, main: hit.main, category: hit.category, sub: hit.sub, tags: hit.tags || [], suggested: true };
}

/* ---------- categories from words ---------- */

// Each idea, the words that point to it, and the category names it may be called in your own list (first found wins).
const CONCEPTS = [
  { names: ['Groceries', 'Grocery', 'Food', 'Food & Dining'], words: 'rice atta wheat flour maida dal daal toor moong chana rajma milk curd dahi paneer butter ghee cheese bread bun egg eggs oil sugar salt jaggery tea chai coffee biscuit biscuits cookies snacks namkeen chips fruit fruits apple banana mango orange grapes vegetable vegetables veg sabzi onion potato tomato garlic ginger chilli coriander masala spices haldi jeera poha suji rava oats cornflakes noodles maggi pasta sauce ketchup jam honey juice cold drink soda chocolate sweets mithai icecream ice cream meat chicken mutton fish prawn groceries grocery kirana' },
  { names: ['Food', 'Eating out', 'Dining', 'Restaurant', 'Food & Dining'], words: 'lunch dinner breakfast meal tiffin restaurant hotel dhaba cafe canteen swiggy zomato pizza burger biryani dosa idli thali snack' },
  { names: ['Travel', 'Transport', 'Fuel', 'Petrol'], words: 'petrol diesel fuel cng toll parking cab taxi auto rickshaw uber ola rapido metro bus train flight ticket fastag' },
  { names: ['Health', 'Medical', 'Medicine', 'Medicines'], words: 'medicine medicines tablet tablets tab cap capsule syrup paracetamol dolo crocin bandage ointment pharmacy chemist doctor hospital clinic test lab consultation' },
  { names: ['Household', 'Home', 'Shopping'], words: 'soap detergent surf ariel tide vim harpic lizol phenyl cleaner broom mop bucket tissue napkin foil garbage bag bulb battery candle matchbox agarbatti' },
  { names: ['Personal care', 'Shopping'], words: 'shampoo conditioner toothpaste toothbrush brush colgate razor shaving cream lotion moisturiser sunscreen deodorant perfume facewash face wash hair oil comb sanitary pads' },
  { names: ['Bills', 'Utilities'], words: 'electricity power bill water bill gas cylinder lpg recharge mobile broadband wifi internet dth rent maintenance' },
  { names: ['Shopping', 'Clothes'], words: 'shirt tshirt t-shirt jeans trouser saree kurta dress shoes slippers chappal clothes clothing bag watch' },
];

const WORDS = CONCEPTS.map((c) => ({ ...c, set: c.words.split(/\s+/) }));

/** The category in your own list that a piece of text (an item, a note) points to, or null. */
export function guessCategory(text, categories = []) {
  const t = ` ${norm(text)} `;
  if (!t.trim()) return null;
  const mine = new Map(categories.map((c) => [String(c).trim().toLowerCase(), c]));
  // Your own category named in the text wins ("200 for groceries").
  for (const [low, c] of mine) if (low && t.includes(` ${low} `)) return c;
  for (const c of WORDS) {
    if (!c.set.some((w) => t.includes(` ${w} `))) continue;
    for (const n of c.names) if (mine.has(n.toLowerCase())) return mine.get(n.toLowerCase());
  }
  return null;
}

/* ---------- typed or spoken entries ---------- */

const NUM_WORDS = { hundred: 100, thousand: 1000, lakh: 100000, lac: 100000 };

/**
 * "200 for tea at office" -> { type: 'spend', amount: 200, party: 'office', what: 'tea', category: 'Food' }.
 * Also "spent 1.5k on petrol", "paid rs 450 to ravi for vegetables", "received 5000 salary", "₹1,200 groceries dmart".
 * Null when there is no amount.
 */
const ACCOUNT_FILLER = new Set(['bank', 'account', 'card', 'credit', 'debit', 'savings', 'current', 'wallet', 'the', 'and']);
export function parseQuickEntry(text, { categories = [], incomeCategories = [], rules = {}, accounts = [] } = {}) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  let s = raw.toLowerCase().replace(/₹|\brs\.?|\brupees?\b|\binr\b/g, ' ').replace(/(\d),(\d)/g, '$1$2');
  const m = s.match(/(\d+(?:\.\d+)?)\s*(k|thousand|hundred|lakh|lac)?\b/);
  if (!m) return null;
  let amount = Number(m[1]);
  if (m[2]) amount *= m[2] === 'k' ? 1000 : NUM_WORDS[m[2]];
  if (!(amount > 0)) return null;
  s = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();

  // A day word ("yesterday", "day before yesterday", "3 days ago") and one of the person's accounts named by a word of its name ("hdfc", "cash").
  let daysAgo = 0;
  const dm = s.match(/\b(day before yesterday|yesterday|(\d{1,2}) days? ago)\b/);
  if (dm) { daysAgo = dm[1] === 'yesterday' ? 1 : dm[1] === 'day before yesterday' ? 2 : Number(dm[2]); s = s.replace(dm[0], ' ').replace(/\s+/g, ' ').trim(); }
  let account = null;
  let best = 0;
  for (const a of accounts || []) {
    const hits = String(a?.name || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !ACCOUNT_FILLER.has(w) && new RegExp(`\\b${w}\\b`).test(s));
    if (hits.length > best) { best = hits.length; account = { id: a.id, name: a.name, words: hits }; }
  }
  if (account) { for (const w of account.words) s = s.replace(new RegExp(`\\b${w}\\b`, 'g'), ' '); s = s.replace(/\s+/g, ' ').trim(); }

  const type = /\b(received|got|credited|salary|income|refund)\b/.test(s) && !/\b(spent|paid|bought|gave)\b/.test(s) ? 'income' : 'spend';
  // "at X" / "to X" / "from X" is the payee; "for X" / "on X" is what it was for. Either may come first.
  const grab = (re) => { const g = s.match(re); return g ? g[1].replace(/\b(for|on|at|to|from)\b.*$/, '').trim() : ''; };
  const party = grab(/\b(?:at|to|from)\s+(.+)/);
  let what = grab(/\b(?:for|on)\s+(.+)/);
  if (!what) {
    // "200 groceries dmart": the words left over, less filler and the payee.
    what = s.replace(/\b(spent|paid|bought|gave|received|got|credited|i|my|the|a|an|for|on|at|to|from)\b/g, ' ')
      .replace(party, ' ').replace(/\s+/g, ' ').trim();
  }
  const list = type === 'income' ? incomeCategories : categories;
  const fromPayee = party ? suggestForPayee(rules, party, type) : null;
  const category = guessCategory(`${what} ${party}`, list) || fromPayee?.category || null;
  const title = (t) => t.replace(/\b\w/g, (c) => c.toUpperCase());
  return {
    type, amount: round2(amount),
    party: party ? title(party) : '',
    // With no "at/to/from" payee, what it was for names the entry ("250 tea hdfc yesterday" -> "Tea"), so "Paid to" is not left empty.
    label: !party && what && what.split(' ').length <= 4 ? title(what) : '',
    what, category,
    main: fromPayee && fromPayee.category === category ? fromPayee.main : null,
    tags: fromPayee && fromPayee.category === category ? fromPayee.tags || [] : [],
    daysAgo,
    account: account ? account.id : null,
    accountName: account ? account.name : '',
  };
}

/* ---------- each day's spending ---------- */

const localDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Counted spending per local day, refunds taken off: { 'YYYY-MM-DD': amount }, never below zero. */
export function dailySpend(txns = []) {
  const out = {};
  for (const x of txns) {
    if (x.type !== 'spend' || x.needsReview || x.isExpense === false) continue;
    const k = localDay(x.at);
    out[k] = (out[k] || 0) + (Number(x.amount) || 0);
  }
  for (const k of Object.keys(out)) out[k] = Math.max(0, round2(out[k]));
  return out;
}

/** The weeks of a month for a calendar, Monday first: [[null, null, { day, key, amount }, ...], ...]. */
export function monthCalendar(mk, perDay = {}) {
  const [y, mo] = mk.split('-').map(Number);
  const first = new Date(y, mo - 1, 1);
  const days = new Date(y, mo, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) {
    const key = `${mk}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, key, amount: perDay[key] || 0 });
  }
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const max = Math.max(0, ...Object.entries(perDay).filter(([k]) => k.startsWith(mk)).map(([, v]) => v));
  return { weeks, max };
}

/**
 * Today against the daily limit: { spent, limit, left, over, alert } - `alert` is true once a day, the first time the
 * limit is crossed (`alertedDay` is the day an alert was last given).
 */
export function dailyLimitStatus(txns = [], limit, now = new Date(), alertedDay = null, { countPlanned = false } = {}) {
  const today = localDay(now.toISOString());
  // Rent from a repeating expense, a paid bill or an EMI kept by another tool are planned, not today's spending: left out unless asked.
  const planned = (x) => x.source === 'recurring' || x.source === 'bill' || !!x.link;
  const spent = dailySpend(txns.filter((x) => localDay(x.at) === today && (countPlanned || !planned(x))))[today] || 0;
  const lim = Number(limit) || 0;
  const over = lim > 0 && spent > lim;
  return { today, spent, limit: lim, left: lim > 0 ? round2(lim - spent) : null, over, alert: over && alertedDay !== today };
}

/* ---------- money lent and borrowed ---------- */

/**
 * A loan is { id, person, direction: 'lent' | 'borrowed', amount, at, dueAt?, note?, repayments: [{ amount, at }] }.
 * Outstanding = amount - repayments; settled when nothing is left.
 */
export function loanOutstanding(loan) {
  const paid = (loan?.repayments || []).reduce((s, r) => s + (Number(r.amount) || 0), 0);
  return Math.max(0, round2((Number(loan?.amount) || 0) - paid));
}

/** Totals and lists: what others owe you, what you owe, open loans first (soonest due first), settled after. */
export function loansSummary(loans = [], now = new Date()) {
  const rows = loans.map((l) => {
    const left = loanOutstanding(l);
    const due = l.dueAt ? new Date(l.dueAt) : null;
    return { ...l, left, settled: left <= 0, overdue: left > 0 && !!due && due < now };
  });
  const open = rows.filter((r) => !r.settled).sort((a, b) => (a.dueAt ? new Date(a.dueAt) : Infinity) - (b.dueAt ? new Date(b.dueAt) : Infinity) || new Date(b.at) - new Date(a.at));
  const settled = rows.filter((r) => r.settled).sort((a, b) => new Date(b.at) - new Date(a.at));
  const sum = (dir) => round2(open.filter((r) => r.direction === dir).reduce((s, r) => s + r.left, 0));
  return { owedToYou: sum('lent'), youOwe: sum('borrowed'), open, settled };
}
