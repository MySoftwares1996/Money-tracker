/**
 * Customer and vendor MASTERS for the Shopkeeper tool: the optional details kept on a person (GST number, address, state,
 * credit limit, payment days, bank and UPI), checked and tidied here. Pure and free of imports, so shopCore.js, the bill
 * code and the screens can all use it and tests/suites/shop-masters.mjs can test it.
 *
 * A person is still { id, name, phone, kind: 'customer' | 'supplier', note, tags, ... }; these only ADD optional fields, so
 * people saved by an older version load unchanged (a missing field reads as "not set"):
 *   contactPerson, gstin, address, city, state (an Indian state name from STATES), creditLimit (customer), payDays
 *   (customer: days they take to pay; vendor: days "I pay within"), supplies (vendor), upi, bankAccount, ifsc (both kinds),
 *   openingBalance + openingType ('gave' = they owe me, 'got' = I owe them). The opening balance is only a mirror of what
 *   the form showed: the money itself is the person's first ledger entry (tag 'opening', see shopCore.js), so the balance
 *   is never counted twice.
 * The screens call a vendor a "Vendor"; the stored kind stays 'supplier'.
 */

const UPI_PATTERN = /^[\w.\-]{2,}@[A-Za-z]{2,}$/;
export const UPI_RE = UPI_PATTERN;
export const isUpiId = (v) => UPI_PATTERN.test(String(v || '').trim());

/** GST state codes with the state's name; the name is what is stored on a person and shown in the picker. */
export const STATES = [
  ['01', 'Jammu and Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'], ['06', 'Haryana'],
  ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'], ['12', 'Arunachal Pradesh'],
  ['13', 'Nagaland'], ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'], ['18', 'Assam'], ['19', 'West Bengal'],
  ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'], ['24', 'Gujarat'],
  ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['27', 'Maharashtra'], ['37', 'Andhra Pradesh'], ['29', 'Karnataka'], ['30', 'Goa'],
  ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'], ['35', 'Andaman and Nicobar Islands'],
  ['36', 'Telangana'], ['38', 'Ladakh'],
];
/** Old or special codes that are still valid in a GSTIN: 25 (Daman and Diu, now joined with 26), 28 (Andhra Pradesh before 2014), 97, 99. */
const EXTRA_CODES = { 25: 'Dadra and Nagar Haveli and Daman and Diu', 28: 'Andhra Pradesh', 97: 'Other Territory', 99: 'Centre Jurisdiction' };
const BY_CODE = { ...EXTRA_CODES, ...Object.fromEntries(STATES.map(([c, n]) => [c, n])) };
const BY_NAME = new Map(STATES.map(([c, n]) => [n.toLowerCase(), n]));
export const STATE_NAMES = STATES.map(([, n]) => n).sort((a, b) => a.localeCompare(b));

/** The state's name as stored, from what was typed or picked ('telangana ' -> 'Telangana'); '' when it is not a state of the list. */
export const canonicalState = (v) => BY_NAME.get(String(v || '').trim().toLowerCase().replace(/\s+/g, ' ')) || '';

/* ---------- GSTIN, IFSC, bank account ---------- */

const GSTIN_FORMAT = /^(\d{2})[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const cleanGstin = (v) => String(v || '').replace(/\s+/g, '').toUpperCase();
/** A GSTIN is 15 characters: state code, PAN (10), entity number, Z, check character; the state code must be a real one. */
export function isValidGstin(v) {
  const g = cleanGstin(v);
  const m = GSTIN_FORMAT.exec(g);
  return !!m && !!BY_CODE[m[1]] && gstinCheckChar(g) === g[14];
}
const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** The 15th character of a GSTIN: the standard mod-36 check over the first 14 (weights 1, 2, 1, 2, ...; each product split in base 36). */
export function gstinCheckChar(v) {
  const g = cleanGstin(v);
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const n = GSTIN_CHARS.indexOf(g[i]);
    if (n < 0) return '';
    const p = n * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36];
}
/** The state a GSTIN belongs to (its first two digits), or '' when it is not a valid GSTIN. */
export const gstinState = (v) => (isValidGstin(v) ? BY_CODE[cleanGstin(v).slice(0, 2)] : '');
/** 'empty' | 'valid' | 'bad', for the "✓ valid" / "check number" line under the box. */
export const gstinStatus = (v) => (!cleanGstin(v) ? 'empty' : isValidGstin(v) ? 'valid' : 'bad');

const IFSC_FORMAT = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const cleanIfsc = (v) => String(v || '').replace(/\s+/g, '').toUpperCase();
/** An IFSC is 11 characters: four letters (the bank), a zero, six letters or digits (the branch). */
export const isValidIfsc = (v) => IFSC_FORMAT.test(cleanIfsc(v));
export const cleanAccount = (v) => String(v || '').replace(/[\s-]/g, '');
/** A light check only: 9 to 18 digits. */
export const isValidAccount = (v) => /^\d{9,18}$/.test(cleanAccount(v));

/* ---------- the fields ---------- */

const TEXT_LIMITS = { contactPerson: 60, address: 200, city: 40, supplies: 100 };
const CUSTOMER_ONLY = ['creditLimit'];
const VENDOR_ONLY = ['supplies'];                 // UPI id, bank account and IFSC are kept for both kinds
/** Every optional master field a person can carry. */
export const MASTER_KEYS = ['contactPerson', 'gstin', 'address', 'city', 'state', 'creditLimit', 'payDays', 'supplies', 'upi', 'bankAccount', 'ifsc', 'openingBalance', 'openingType'];

const numberOf = (v) => { if (v == null || String(v).trim() === '') return NaN; const n = Number(String(v).replace(/[,₹\s]/g, '')); return Number.isFinite(n) ? n : NaN; };
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Applies the master fields of `patch` to `party` (a field the patch does not mention is left alone; an empty one is removed).
 * Returns { party } or { error }. Checks: GSTIN, UPI id, IFSC and account number when typed; a state must be from the list;
 * the credit limit and payment days must be numbers. Fields that belong to the other kind are dropped.
 */
export function applyMaster(party, patch = {}) {
  const next = { ...party };
  const vendor = party.kind === 'supplier';
  const put = (k, v) => { if (v === '' || v == null) delete next[k]; else next[k] = v; };
  // The other kind's fields are never kept (a customer has no "what they supply", a vendor no credit limit), nor checked.
  const other = vendor ? CUSTOMER_ONLY : VENDOR_ONLY;
  patch = Object.fromEntries(Object.entries(patch).filter(([k]) => !other.includes(k)));
  for (const k of Object.keys(TEXT_LIMITS)) {
    if (patch[k] === undefined) continue;
    put(k, String(patch[k] || '').trim().replace(/\s+/g, ' ').slice(0, TEXT_LIMITS[k]));
  }
  if (patch.gstin !== undefined) {
    const g = cleanGstin(patch.gstin);
    if (g && !isValidGstin(g)) return { error: 'The GST number does not look right. It has 15 letters and digits, like 36ABCDE1234F1Z5.' };
    put('gstin', g);
  }
  if (patch.state !== undefined) {
    const raw = String(patch.state || '').trim();
    const s = canonicalState(raw);
    if (raw && !s) return { error: 'Choose the state from the list.' };
    put('state', s);
  }
  if (patch.creditLimit !== undefined) {
    const raw = patch.creditLimit;
    const n = numberOf(raw);
    if (raw != null && String(raw).trim() !== '' && !(n >= 0)) return { error: 'Type the credit limit as an amount, or leave it empty.' };
    put('creditLimit', n > 0 ? round2(n) : '');
  }
  if (patch.payDays !== undefined) {
    const raw = patch.payDays;
    const n = numberOf(raw);
    if (raw != null && String(raw).trim() !== '' && !(n >= 0 && n <= 365)) return { error: 'Payment days must be a number from 0 to 365.' };
    put('payDays', n > 0 ? Math.round(n) : '');
  }
  if (patch.upi !== undefined) {
    const u = String(patch.upi || '').trim();
    if (u && !isUpiId(u)) return { error: 'This does not look like a UPI id. It should be like name@bank (for example 9876543210@ybl).' };
    put('upi', u);
  }
  if (patch.ifsc !== undefined) {
    const i = cleanIfsc(patch.ifsc);
    if (i && !isValidIfsc(i)) return { error: 'The IFSC code does not look right. It has 11 characters, like HDFC0001234.' };
    put('ifsc', i);
  }
  if (patch.bankAccount !== undefined) {
    const a = cleanAccount(patch.bankAccount);
    if (a && !isValidAccount(a)) return { error: 'The bank account number should be 9 to 18 digits.' };
    put('bankAccount', a);
  }
  for (const k of other) delete next[k];
  return { party: next };
}

/** The master fields of one person, for filling a form: every key present as text ('' when not set). */
export function masterDraft(p = {}) {
  const d = {};
  for (const k of MASTER_KEYS) d[k] = p[k] == null ? '' : String(p[k]);
  return d;
}

/* ---------- state and tax ---------- */

/**
 * A state's name from a record with a `state` and/or a `gstin` (the shop's settings or a person): the GSTIN's first two digits
 * win (the tax follows the state the GST number is registered in), else the state field. '' when unknown.
 */
export function stateNameOf(r = {}) {
  return gstinState(r.gstin) || canonicalState(r.state) || '';
}

/** True when a typed state and a valid GST number name different states (the form asks which one to keep). */
export function stateGstinMismatch(r = {}) {
  const s = canonicalState(r.state);
  const g = gstinState(r.gstin);
  return !!s && !!g && s !== g;
}

/**
 * Which GST applies on a bill: { known, interState, shop, party }. Same state: CGST + SGST (interState false). Another
 * state: IGST (true). known is false when the shop's or the customer's state is not on file; the bill then keeps the old
 * way (the person making it chooses).
 */
export function taxSplit(shopSettings = {}, party = {}) {
  const shop = stateNameOf(shopSettings);
  const them = stateNameOf(party);
  if (!shop || !them) return { known: false, interState: null, shop, party: them };
  return { known: true, interState: shop !== them, shop, party: them };
}

/** The customer's address on one line for a bill: "address, city, state". */
export const addressLine = (p = {}) => [p.address, p.city, p.state].map((x) => String(x || '').trim()).filter(Boolean).join(', ');

/* ---------- credit limit ---------- */

/** True when a customer's balance is above their credit limit (a limit of 0 or none means no limit). */
export const isOverLimit = (balance, limit) => Number(limit) > 0 && round2(Number(balance) || 0) > Number(limit);

/** What a bill of `add` would do to a customer's balance: { over, after, limit }. over is true when they end above the limit. Never blocks. */
export function creditCheck(balance, limit, add = 0) {
  const after = round2((Number(balance) || 0) + (Number(add) || 0));
  return { over: isOverLimit(after, limit), after, limit: Number(limit) || 0 };
}

/* ---------- list rows ---------- */

/** Does a person match what was typed in the search box: name, phone, GST number, city or group. */
export function matchesQuery(p, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  return String(p.name || '').toLowerCase().includes(q) || String(p.phone || '').includes(q) || String(p.gstin || '').toLowerCase().includes(q)
    || String(p.city || '').toLowerCase().includes(q) || (p.tags || []).some((t) => t.includes(q));
}

/** The small chips under a name in the list, as keys the screen words: [{ key: 'gst' | 'limit' | 'days' | 'over', amount?, n? }]. */
export function rowChips(row) {
  const p = row?.party || {};
  const out = [];
  if (isValidGstin(p.gstin)) out.push({ key: 'gst' });
  if (p.kind !== 'supplier' && Number(p.creditLimit) > 0) out.push({ key: 'limit', amount: Number(p.creditLimit) });
  if (Number(p.payDays) > 0) out.push({ key: 'days', n: Number(p.payDays) });
  if (p.kind !== 'supplier' && isOverLimit(row.balance, p.creditLimit)) out.push({ key: 'over' });
  return out;
}

/* ---------- the Masters screen: sorting, side of the balance, chips ---------- */

export const MASTER_SORTS = ['name', 'amount'];
/** The other sort, for the one sort chip that flips between Name and Amount. */
export const nextMasterSort = (s) => (s === 'amount' ? 'name' : 'amount');

/** Which way a balance runs, in the words under the amount: { side: 'receive' | 'pay' | 'settled', amount, caption }. Positive: they owe me. */
export function masterSide(balance) {
  const b = round2(Number(balance) || 0);
  if (b > 0) return { side: 'receive', amount: b, caption: 'to receive' };
  if (b < 0) return { side: 'pay', amount: -b, caption: 'to pay' };
  return { side: 'settled', amount: 0, caption: 'settled' };
}

/** The chips of a Masters row: rowChips (GST, Limit, days, Over limit) and, for a vendor, what they supply ({ key: 'supplies', text }). */
export function masterChips(row) {
  const p = row?.party || {};
  const out = rowChips(row);
  const supplies = String(p.supplies || '').trim();
  if (p.kind === 'supplier' && supplies) out.push({ key: 'supplies', text: supplies });
  return out;
}

/** Rows sorted for the Masters screen: 'name' is A to Z (the default); 'amount' is the largest amount first, then A to Z. A new array. */
export function sortMasterRows(rows = [], sort = 'name') {
  const byName = (a, b) => String(a.party?.name || '').localeCompare(String(b.party?.name || ''), undefined, { sensitivity: 'base' });
  const list = [...rows];
  return list.sort(sort === 'amount' ? (a, b) => (Math.abs(b.balance) - Math.abs(a.balance)) || byName(a, b) : byName);
}

/** "9876543210 · Hyderabad", whichever of the two there are. */
export const phoneCity = (p = {}) => [p.phone, p.city].map((x) => String(x || '').trim()).filter(Boolean).join(' · ');

/* ---------- restore: two copies of the same person ---------- */

/**
 * For a backup restore: of this phone's copy `c` and the backup's `a`, the one edited later wins (updatedAt), as before, and it
 * keeps every master field it has. When both were edited at the same moment, or neither has been edited since it was made,
 * a field only one copy has is kept, so nothing typed on either phone is lost.
 */
export function mergeParty(c, a) {
  const cu = c.updatedAt || 0; const au = a.updatedAt || 0;
  if (au > cu) return a;
  if (cu > au) return c;
  const out = { ...c };
  for (const k of MASTER_KEYS) if (out[k] === undefined && a[k] !== undefined) out[k] = a[k];
  if (!out.tags && a.tags) out.tags = a.tags;
  return out;
}

/* ---------- the master form: header card, sections, group chips ---------- */

/** +amount when they owe me ('gave'), -amount when I owe them ('got'); 0 for nothing typed. */
export function signedOpening(amount, type) {
  const n = numberOf(amount);
  return n > 0 ? (type === 'got' ? -round2(n) : round2(n)) : 0;
}

/**
 * The coloured card at the top of the form, live as the form is typed: { initial, name, line, owe }.
 * `base` is the balance without the opening balance (0 for a new person); the opening balance typed in the form is added,
 * so the card follows it. owe is { side: 'they' | 'you', amount } when a balance exists, else null.
 */
export function partyHeader(draft = {}, base = 0) {
  const name = String(draft.name || '').trim();
  const vendor = draft.kind === 'supplier';
  const bal = round2((Number(base) || 0) + signedOpening(draft.openingBalance, draft.openingType || (vendor ? 'got' : 'gave')));
  return {
    initial: name ? name.charAt(0).toUpperCase() : '',
    name,
    line: phoneCity(draft),
    owe: bal === 0 ? null : bal > 0 ? { side: 'they', amount: bal } : { side: 'you', amount: -bal },
    grad: vendor ? 'green' : 'violet',
  };
}

/** The wording of the balance on the header card (rupee text comes from the caller). */
export const oweWording = (side) => (side === 'you' ? 'You owe {amount}' : 'They owe {amount}');

/**
 * The form's sections and their rows, per kind, as keys the screen draws. A row with two keys sits side by side.
 * `full` is false for the quick add of a new person (name and mobile only). Vendor order: Basic, UPI and bank (the Pay button
 * uses the UPI id), Tax and address, Terms. Customer order: Basic, Tax and address, UPI and bank, Credit.
 */
export function formSections(kind, full = true) {
  const vendor = kind === 'supplier';
  if (!full) return [{ key: 'basic', rows: [['name'], ['phone']] }];
  const basic = { key: 'basic', rows: [['name'], ['phone', 'contactPerson'], ...(vendor ? [['supplies']] : []), ['note'], ['groups']] };
  const tax = { key: 'tax', rows: [['gstin'], ['address'], ['city', 'state']] };
  const bank = { key: 'bank', rows: [['upi'], ['bankAccount', 'ifsc']] };
  return vendor
    ? [basic, bank, tax, { key: 'terms', rows: [['payDays'], ['openingBalance']] }]
    : [basic, tax, bank, { key: 'credit', rows: [['creditLimit', 'payDays'], ['openingBalance']] }];
}

/** The group chips to show: the groups of this shop's people of this kind (most used first, then A to Z) plus the ones chosen now. [{ tag, on }] */
export function groupChips(parties = [], kind, selected = []) {
  const chosen = (Array.isArray(selected) ? selected : String(selected || '').split(/[,;#]/)).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
  const count = new Map();
  for (const p of parties) {
    if (p.archived || (p.kind === 'supplier') !== (kind === 'supplier')) continue;
    for (const g of p.tags || []) count.set(g, (count.get(g) || 0) + 1);
  }
  const known = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || a.localeCompare(b));
  const extra = chosen.filter((g) => !count.has(g));
  return [...known, ...extra].filter((g, i, all) => all.indexOf(g) === i).map((tag) => ({ tag, on: chosen.includes(tag) }));
}

/** The chosen groups after tapping `tag` (on or off), as the array stored on the person (at most 8, lower case). */
export function toggleGroup(selected = [], tag) {
  const t = String(tag || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 24);
  const cur = (Array.isArray(selected) ? selected : String(selected || '').split(/[,;#]/)).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
  if (!t) return cur;
  return (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]).slice(0, 8);
}

/** 'valid' | 'bad' | 'empty' for the UPI id box (the same check the save uses). */
export const upiStatus = (v) => (!String(v || '').trim() ? 'empty' : isUpiId(v) ? 'valid' : 'bad');

/** The chosen groups with `tag` added (nothing changes when it is already there or empty). */
export function addGroup(selected = [], tag) {
  const cur = toggleGroup(selected, '');
  const next = toggleGroup(cur, tag);
  return next.length >= cur.length ? next : cur;
}
