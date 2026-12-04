/**
 * Shopkeeper: a customer and supplier ledger (udhar / jama) for a small shop. Pure, so it is tested; screens/Shopkeeper.js draws it.
 *
 * data.shop = {
 *   parties:  [{ id, name, phone, kind: 'customer' | 'supplier', note, at, updatedAt?, archived?, dueAt?, tags?, ...master fields }],   // master fields: shopMasterCore.js
 *   entries:  [{ id, partyId, type: 'gave' | 'got', amount, at, note, bill, voidedAt, voidReason?, unvoidedAt?, lastVoidedAt?, tag?, invoice? }],   // its own storage key (see SLICES)
 *   settings: { shopName, upi, lang, gstin?, address?, state?, hideBalances?, interest?: { on, rate, after }, invoiceSeq? },
 *   items:    the item catalogue (shopItemsCore.js), cash: the daily cash book (shopCashCore.js), accounts: shopBalanceCore.js
 * }
 * Every field added later is optional: data saved by an older version loads unchanged, and a missing field reads as its
 * default (no due date, no tags, interest off, balances shown).
 *
 * The ledger only ever grows. An entry is never changed or removed: a mistake is voided (kept, struck through, left out of
 * the balance) and entered again. A person's balance is not stored; it is the sum of their entries:
 *   balance = gave - got
 * so a customer's positive balance is money to receive, and a supplier's negative balance is money to pay. "Gave" is money
 * (or goods) that went out from the shop; "got" is money (or goods on credit) that came in.
 *
 * `tag` marks an entry the app wrote for you: 'opening' (the opening balance of a new person), 'discount' (the rest of a
 * bill let go), 'interest' (interest the shopkeeper chose to add) and 'invoice' (a bill made in the app).
 */
import { UPI_RE, applyMaster, mergeParty, matchesQuery } from './shopMasterCore';

export const KINDS = ['customer', 'supplier'];
export const EMPTY = { parties: [], entries: [], settings: { shopName: '', upi: '', lang: '' } };

export const newId = (p = 's') => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const num = (v) => { if (v == null || String(v).trim() === '') return NaN; const n = Number(String(v).replace(/[,₹\s]|rs\.?/gi, '')); return Number.isFinite(n) ? n : NaN; };
export const round2 = (n) => Math.round(n * 100) / 100;
const ms = (v) => { const t = new Date(v).getTime(); return Number.isFinite(t) ? t : NaN; };
const pad = (n) => String(n).padStart(2, '0');
export const dmy = (at) => { const d = new Date(at); return Number.isFinite(d.getTime()) ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : ''; };
export const rupees = (n) => `₹${Math.abs(round2(Number(n) || 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const endOfDay = (t) => { const d = new Date(t); d.setHours(23, 59, 59, 999); return d.getTime(); };

/** data.shop with every list present (it is undefined until the first person is added). */
export const normalize = (s) => ({ parties: [], entries: [], ...(s || {}), settings: { ...EMPTY.settings, ...(s?.settings || {}) } });

/** "regular, wholesale,  Regular" -> ['regular', 'wholesale']: short lower-case words, each once. */
export function cleanTags(v) {
  const list = Array.isArray(v) ? v : String(v || '').split(/[,;#]/);
  const out = [];
  for (const x of list) {
    const t = String(x || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 24);
    if (t && !out.includes(t)) out.push(t);
  }
  return out.slice(0, 8);
}

function makeParty({ name, phone = '', kind = 'customer', note = '', tags, ...rest } = {}, now = Date.now()) {
  const n = String(name || '').trim().replace(/\s+/g, ' ');
  if (!n) return { error: 'Type the name.' };
  const digits = String(phone || '').replace(/[^\d+]/g, '');
  if (digits && digits.replace(/\D/g, '').length < 7) return { error: 'The mobile number looks too short.' };
  const party = { id: newId('p'), name: n, phone: digits, kind: kind === 'supplier' ? 'supplier' : 'customer', note: String(note || '').trim(), at: now };
  const t = cleanTags(tags);
  if (t.length) party.tags = t;
  const m = applyMaster(party, rest);          // GST number, address, state, credit limit, UPI... (all optional)
  if (m.error) return m;
  return { party: m.party };
}

/**
 * The opening balance typed when a person is added: { amount, type } where type 'gave' means they already owe the shop
 * (the usual case for a customer) and 'got' that the shop already owes them. Empty or zero means none.
 */
function openingOf(input = {}) {
  const raw = input.opening !== undefined ? input.opening : (input.openingBalance !== undefined ? { amount: input.openingBalance, type: input.openingType } : undefined);
  const amt = raw && typeof raw === 'object' ? raw.amount : raw;
  if (amt == null || String(amt).trim() === '') return { none: true };
  const amount = round2(num(amt));
  if (amount === 0) return { none: true };
  if (!(amount > 0)) return { error: 'Type the opening balance as an amount above zero, or leave it empty.' };
  return { amount, type: raw && typeof raw === 'object' && raw.type === 'got' ? 'got' : 'gave' };
}

/** The opening balance is the person's first entry, noted 'Opening balance', dated when they were added. */
function withOpening(r, opening, now) {
  if (opening.none) return r;
  const e = addEntry(r.state, { partyId: r.party.id, type: opening.type, amount: opening.amount, at: now, note: 'Opening balance', tag: 'opening' }, now);
  if (e.error) return e;
  // The person keeps a note of what was typed (to fill the form again); the money itself is only the entry above.
  const party = { ...r.party, openingBalance: opening.amount, openingType: opening.type };
  return { ...r, party, state: { ...e.state, parties: e.state.parties.map((p) => (p.id === party.id ? party : p)) }, opening: e.entry };
}

/**
 * Adds a person (checked against a same-name person of the same kind). Returns { state, party } or { error }. A person archived
 * earlier comes back instead (with their old entries), so their history is kept: { state, party, restored: true }.
 * `input.opening` ({ amount, type }) adds an opening balance as their first entry.
 */
export function addParty(state, input, now = Date.now()) {
  const s = normalize(state);
  const made = makeParty(input, now);
  if (made.error) return made;
  const opening = openingOf(input);
  if (opening.error) return opening;
  const dup = s.parties.find((p) => p.kind === made.party.kind && p.name.toLowerCase() === made.party.name.toLowerCase());
  if (dup && dup.archived) {
    const back = { ...dup, archived: false, phone: dup.phone || made.party.phone, note: dup.note || made.party.note, updatedAt: now };
    for (const k of Object.keys(made.party)) if (back[k] === undefined) back[k] = made.party[k];     // master details typed this time fill the gaps
    return withOpening({ state: { ...s, parties: s.parties.map((p) => (p.id === dup.id ? back : p)) }, party: back, restored: true }, opening, now);
  }
  if (dup) return { error: `${dup.name} is already in your ${dup.kind} list.` };
  return withOpening({ state: { ...s, parties: [...s.parties, made.party] }, party: made.party }, opening, now);
}

/**
 * The name, mobile number, note, due date, tags and master details (GST number, address, credit limit, UPI...) can be
 * corrected (the money cannot: see the entries; the opening balance is the one exception, see changeOpening). The new name is
 * checked against the others in the same list, as when adding. `updatedAt` records the edit, so a restore keeps the newer copy.
 * A field the patch does not mention is left as it is, so a call that only sets a due date keeps everything else.
 */
export function editParty(state, id, patch = {}, now = Date.now()) {
  const s = normalize(state);
  const cur = s.parties.find((p) => p.id === id);
  if (!cur) return { error: 'That person is not in the list.' };
  const made = makeParty({ name: patch.name ?? cur.name, phone: patch.phone ?? cur.phone, kind: cur.kind, note: patch.note ?? cur.note }, cur.at);
  if (made.error) return made;
  const dup = s.parties.find((p) => p.id !== id && p.kind === cur.kind && !p.archived && p.name.toLowerCase() === made.party.name.toLowerCase());
  if (dup) return { error: `${dup.name} is already in your ${dup.kind} list.` };
  let next = { ...cur, name: made.party.name, phone: made.party.phone, note: made.party.note, updatedAt: now };
  if (patch.tags !== undefined) { const t = cleanTags(patch.tags); if (t.length) next.tags = t; else delete next.tags; }
  if (patch.dueAt !== undefined) { const d = patch.dueAt == null || patch.dueAt === '' ? NaN : ms(patch.dueAt); if (Number.isFinite(d)) next.dueAt = startOfDay(d); else delete next.dueAt; }
  const m = applyMaster(next, patch);
  if (m.error) return m;
  next = m.party;
  let out = { ...s, parties: s.parties.map((p) => (p.id === id ? next : p)) };
  const opening = openingOf(patch);
  if (opening.error) return opening;
  if (patch.opening !== undefined || patch.openingBalance !== undefined) {
    const c = changeOpening(out, next, opening, now);
    if (c.error) return c;
    out = c.state;
    next = out.parties.find((p) => p.id === id);
  }
  return { state: out, party: next };
}

/** What the person's opening-balance entries come to now: { amount, type } ('gave' = they owe me, 'got' = I owe them), or null when there is none. */
export function openingOfParty(state, partyId) {
  let net = 0; let any = false;
  for (const e of normalize(state).entries) if (e.partyId === partyId && e.tag === 'opening' && counted(e)) { any = true; net += e.type === 'gave' ? e.amount : -e.amount; }
  net = round2(net);
  return any && net !== 0 ? { amount: Math.abs(net), type: net > 0 ? 'gave' : 'got' } : null;
}

/**
 * Changes a person's opening balance after they were added. The balance is the sum of the entries, so the old opening entry
 * is crossed out (it stays in the ledger) and the new one written in its place, dated as the old one was: the opening
 * balance is counted once, never on top of the old one. The same amount and side changes nothing in the ledger. `opening` is
 * what openingOf read: { none: true } to clear it, or { amount, type }.
 */
function changeOpening(state, party, opening, now) {
  const have = openingOfParty(state, party.id);
  const want = opening.none ? null : { amount: opening.amount, type: opening.type };
  let out = state;
  if (!(have && want && have.amount === want.amount && have.type === want.type) && (have || want)) {
    const old = state.entries.filter((e) => e.partyId === party.id && e.tag === 'opening' && counted(e));
    for (const e of old) { const v = voidEntry(out, e.id, now, 'Opening balance changed'); if (v.error) return v; out = v.state; }
    if (want) {
      const e = addEntry(out, { partyId: party.id, type: want.type, amount: want.amount, at: old.length ? Math.min(...old.map((x) => x.at)) : party.at, note: 'Opening balance', tag: 'opening' }, now);
      if (e.error) return e;
      out = e.state;
    }
  }
  const mirror = { ...party };
  if (want) { mirror.openingBalance = want.amount; mirror.openingType = want.type; } else { delete mirror.openingBalance; delete mirror.openingType; }
  return { state: { ...out, parties: out.parties.map((p) => (p.id === party.id ? mirror : p)) } };
}

/** The day this customer said they would pay (null clears it). Kept as the start of that day. */
export const setDueDate = (state, id, dueAt, now = Date.now()) => editParty(state, id, { dueAt: dueAt == null ? null : dueAt }, now);

/** A person leaves the lists only when their balance is settled; their entries stay in the ledger. */
export function archiveParty(state, id, now = Date.now()) {
  const s = normalize(state);
  if (Math.abs(balanceOf(s, id)) > 0.004) return { error: 'The balance is not settled yet.' };
  return { state: { ...s, parties: s.parties.map((p) => (p.id === id ? { ...p, archived: true, updatedAt: now } : p)) } };
}

/** Brings an archived person back to the lists, with their history. */
export function unarchiveParty(state, id, now = Date.now()) {
  const s = normalize(state);
  const cur = s.parties.find((p) => p.id === id);
  if (!cur) return { error: 'That person is not in the list.' };
  const dup = s.parties.find((p) => p.id !== id && p.kind === cur.kind && !p.archived && p.name.toLowerCase() === cur.name.toLowerCase());
  if (dup) return { error: `${dup.name} is already in your ${dup.kind} list.` };
  return { state: { ...s, parties: s.parties.map((p) => (p.id === id ? { ...p, archived: false, updatedAt: now } : p)) }, party: { ...cur, archived: false } };
}

const ENTRY_TAGS = ['opening', 'discount', 'interest', 'invoice'];

/** Adds one entry; the amount must be a positive number. Returns { state, entry } or { error }. */
export function addEntry(state, { partyId, type, amount, at, note = '', bill = null, tag = null, invoice = null } = {}, now = Date.now()) {
  const s = normalize(state);
  if (!s.parties.some((p) => p.id === partyId)) return { error: 'Choose a person first.' };
  if (type !== 'gave' && type !== 'got') return { error: 'Choose "You gave" or "You got".' };
  const a = round2(num(amount));
  if (!(a > 0)) return { error: 'Type an amount above zero.' };
  if (a > 1e9) return { error: 'That amount is too large.' };
  const when = at == null || at === '' ? now : ms(at);
  if (!Number.isFinite(when)) return { error: 'The date is not valid.' };
  const entry = { id: newId('e'), partyId, type, amount: a, at: when, note: String(note || '').trim().slice(0, 200), bill: bill || null, madeAt: now };
  if (ENTRY_TAGS.includes(tag)) entry.tag = tag;
  if (invoice) entry.invoice = invoice;
  return { state: { ...s, entries: [...s.entries, entry] }, entry };
}

/** Marks an entry as a mistake: it stays, struck through, and no longer counts. Voiding twice changes nothing. */
export function voidEntry(state, id, now = Date.now(), reason = '') {
  const s = normalize(state);
  const cur = s.entries.find((e) => e.id === id);
  if (!cur) return { error: 'That entry is not there.' };
  if (cur.voidedAt) return { state: s, entry: cur };
  const entry = { ...cur, voidedAt: now };
  const why = String(reason || '').trim().slice(0, 120);
  if (why) entry.voidReason = why; else delete entry.voidReason;
  return { state: { ...s, entries: s.entries.map((e) => (e.id === id ? entry : e)) }, entry };
}

const UNDO_VOID_MS = 24 * 3600 * 1000;

/** A cross-out can be taken back for a day after it was made. */
export const canUndoVoid = (e, now = Date.now()) => !!e?.voidedAt && now - e.voidedAt <= UNDO_VOID_MS;

/**
 * Takes back a cross-out made in the last 24 hours: the entry counts again. When it was crossed out and taken back stays
 * on the entry (lastVoidedAt, unvoidedAt), so the record still shows that it happened.
 */
export function unvoidEntry(state, id, now = Date.now()) {
  const s = normalize(state);
  const cur = s.entries.find((e) => e.id === id);
  if (!cur) return { error: 'That entry is not there.' };
  if (!cur.voidedAt) return { error: 'That entry is not crossed out.' };
  if (!canUndoVoid(cur, now)) return { error: 'A cross-out can only be undone within 24 hours.' };
  const { voidedAt, voidReason, ...rest } = cur;
  const entry = { ...rest, unvoidedAt: now, lastVoidedAt: voidedAt };
  if (voidReason) entry.lastVoidReason = voidReason;
  return { state: { ...s, entries: s.entries.map((e) => (e.id === id ? entry : e)) }, entry };
}

export const counted = (e) => !e.voidedAt;

/** A person's entries, newest first; voided ones only when asked for. */
export function entriesOf(state, partyId, { voided = false } = {}) {
  return normalize(state).entries.filter((e) => e.partyId === partyId && (voided || counted(e))).sort((a, b) => (b.at - a.at) || (b.madeAt || 0) - (a.madeAt || 0));
}

/** gave - got, over the entries that count. */
export function balanceOf(state, partyId) {
  let b = 0;
  for (const e of normalize(state).entries) if (e.partyId === partyId && counted(e)) b += e.type === 'gave' ? e.amount : -e.amount;
  return round2(b);
}

/** What a balance means for the shop: { dir: 'receive' | 'pay' | 'settled', amount }. */
export function stateOf(balance) {
  const b = round2(balance);
  if (b > 0) return { dir: 'receive', amount: b };
  if (b < 0) return { dir: 'pay', amount: -b };
  return { dir: 'settled', amount: 0 };
}

/**
 * "Received ₹X, let the rest go as a discount": one tap settles a balance. Posts the money received (when above zero) and
 * a second entry for the rest, noted 'Discount', so the balance becomes zero. Works both ways: for a supplier the shop
 * owes, the payment and the discount the supplier allows are both on the "You gave" side.
 */
export function settleWithDiscount(state, partyId, received, now = Date.now()) {
  const s = normalize(state);
  if (!s.parties.some((p) => p.id === partyId)) return { error: 'Choose a person first.' };
  const st = stateOf(balanceOf(s, partyId));
  if (st.dir === 'settled') return { error: 'The balance is already settled.' };
  const r = received == null || String(received).trim() === '' ? 0 : round2(num(received));
  if (!(r >= 0)) return { error: 'Type the amount received.' };
  if (r >= st.amount) return { error: 'That is the full balance or more: add it as a normal entry.' };
  const type = st.dir === 'receive' ? 'got' : 'gave';
  let out = s;
  const posted = [];
  if (r > 0) { const a = addEntry(out, { partyId, type, amount: r, at: now }, now); if (a.error) return a; out = a.state; posted.push(a.entry); }
  const d = addEntry(out, { partyId, type, amount: round2(st.amount - r), at: now, note: 'Discount', tag: 'discount' }, now + 1);
  if (d.error) return d;
  posted.push(d.entry);
  return { state: d.state, entries: posted, discount: d.entry.amount };
}

/**
 * When the money now owed started to be late, for the "Overdue" mark and the interest suggestion: the later of
 *   - the last payment ('got'), and
 *   - the first 'gave' after the balance was last zero or less (a full settlement, or the very start).
 * So a customer who keeps buying without paying does not look "recent": a new purchase leaves the clock where it was,
 * and any payment starts it again. null when nothing is owed. `entries` are one person's entries, in any order.
 */
export function dueSince(entries = []) {
  const list = entries.filter(counted).sort((a, b) => (a.at - b.at) || (a.madeAt || 0) - (b.madeAt || 0));
  let bal = 0; let start = null; let paid = null;
  for (const e of list) {
    if (e.type === 'gave') { if (bal <= 0.004) start = e.at; bal = round2(bal + e.amount); } else { bal = round2(bal - e.amount); paid = e.at; if (bal <= 0.004) start = null; }
  }
  if (bal <= 0.004) return null;
  return Math.max(start ?? -Infinity, paid ?? -Infinity);
}

/**
 * The interest already charged on what is owed now (entries tagged 'interest' since the balance last came to nothing):
 * { at: the newest such entry's date or null, total: their sum }. A suggestion counts from `at` and on the rest only.
 */
export function interestCharged(entries = []) {
  const list = entries.filter(counted).sort((a, b) => (a.at - b.at) || (a.madeAt || 0) - (b.madeAt || 0));
  let bal = 0; let at = null; let total = 0;
  for (const e of list) {
    bal = round2(bal + (e.type === 'gave' ? e.amount : -e.amount));
    if (e.type === 'gave' && e.tag === 'interest') { at = e.at; total = round2(total + e.amount); }
    if (bal <= 0.004) { at = null; total = 0; }
  }
  return { at, total };
}

/**
 * The people of one kind with their balance, last entry and `since` (see dueSince), the largest balance first; `query`
 * matches name, number, GST number, city or tag. kind null lists both kinds; `archived: true` lists the archived people instead.
 */
export function partyRows(state, kind, query = '', { archived = false } = {}) {
  const s = normalize(state);
  const q = String(query || '').trim().toLowerCase();
  const last = {};
  const bal = {};
  const mine = {};
  for (const e of s.entries) {
    if (!counted(e)) continue;
    bal[e.partyId] = (bal[e.partyId] || 0) + (e.type === 'gave' ? e.amount : -e.amount);
    if (!(last[e.partyId] >= e.at)) last[e.partyId] = e.at;
    (mine[e.partyId] = mine[e.partyId] || []).push(e);
  }
  return s.parties
    .filter((p) => (kind == null || p.kind === kind) && !!p.archived === !!archived && matchesQuery(p, q))
    .map((p) => { const ic = interestCharged(mine[p.id] || []); return { party: p, balance: round2(bal[p.id] || 0), lastAt: last[p.id] || p.at, since: dueSince(mine[p.id] || []), interestAt: ic.at, interestTotal: ic.total }; })
    .sort((a, b) => (Math.abs(b.balance) - Math.abs(a.balance)) || (b.lastAt - a.lastAt) || a.party.name.localeCompare(b.party.name));
}

/** The totals at the top: money customers owe the shop, money the shop owes suppliers (and the other way round, where a balance runs the other way). */
export function totals(state) {
  const s = normalize(state);
  let toReceive = 0; let toPay = 0;
  for (const kind of KINDS) {
    for (const r of partyRows(s, kind)) {
      if (r.balance > 0) toReceive += r.balance; else toPay += -r.balance;
    }
  }
  return { toReceive: round2(toReceive), toPay: round2(toPay) };
}

/* ---------- reminders and payment links ---------- */

/** A UPI id looks like name@bank: letters, numbers, dots or dashes, then @ and the bank's handle (okhdfc, ybl, paytm...). */
export const isValidUpi = (v) => UPI_RE.test(String(v || '').trim());

/** A UPI payment link: the app opens with the receiver, the exact amount and a note filled in. Needs the shop's UPI id. */
export function upiLink({ upi, name = '', amount, note = '' } = {}) {
  const pa = String(upi || '').trim();
  if (!UPI_RE.test(pa)) return '';
  const a = round2(Number(amount));
  const q = [`pa=${encodeURIComponent(pa)}`];
  if (name) q.push(`pn=${encodeURIComponent(String(name).slice(0, 40))}`);
  if (a > 0) q.push(`am=${a.toFixed(2)}`);
  q.push('cu=INR');
  if (note) q.push(`tn=${encodeURIComponent(String(note).slice(0, 60))}`);
  return `upi://pay?${q.join('&')}`;
}

export const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['te', 'తెలుగు']];

/**
 * The reminder sent to a customer: the pending amount, the shop's name and, when the shop has a UPI id, a payment link
 * with the amount already in it. Written in the language chosen for the customer.
 */
export function reminderText({ lang = 'en', name = '', amount, shop = '', link = '' } = {}) {
  const who = String(name || '').trim();
  const amt = rupees(amount);
  const from = String(shop || '').trim();
  const tail = link ? { en: `\nPay here: ${link}`, hi: `\nयहाँ भुगतान करें: ${link}`, te: `\nఇక్కడ చెల్లించండి: ${link}` } : { en: '', hi: '', te: '' };
  const body = {
    en: `Hello ${who}, a gentle reminder: ${amt} is pending${from ? ` at ${from}` : ''}. Please pay when you can. Thank you.`,
    hi: `नमस्ते ${who}, याद दिलाना था: ${from ? `${from} में ` : ''}${amt} बाकी है। कृपया जब हो सके भुगतान करें। धन्यवाद।`,
    te: `నమస్తే ${who}, గుర్తు చేస్తున్నాను: ${from ? `${from} లో ` : ''}${amt} బాకీ ఉంది. వీలైనప్పుడు చెల్లించండి. ధన్యవాదాలు.`,
  };
  const l = body[lang] ? lang : 'en';
  return body[l] + tail[l];
}

/** The reminder for one person as the screen sends it: { text, link, amount } or null when they owe nothing. */
export function reminderFor(state, partyId) {
  const s = normalize(state);
  const p = s.parties.find((x) => x.id === partyId);
  if (!p) return null;
  const st = stateOf(balanceOf(s, partyId));
  if (st.dir !== 'receive') return null;
  const link = upiLink({ upi: s.settings.upi, name: s.settings.shopName, amount: st.amount, note: `${s.settings.shopName || 'Dues'}` });
  return { text: reminderText({ lang: s.settings.lang || 'en', name: p.name, amount: st.amount, shop: s.settings.shopName, link }), link, amount: st.amount, party: p };
}

/** What was just written, said back in words: "₹500 added to Ramesh's account (you gave)". */
export function spokenLine({ name, amount, type } = {}) {
  return type === 'got' ? `${rupees(amount)} received from ${name}` : `${rupees(amount)} added to ${name}'s account`;
}

/* ---------- statement ---------- */

/** Every counted entry, oldest first, with the running balance after it. */
export function runningRows(state, partyId) {
  let bal = 0;
  return normalize(state).entries
    .filter((e) => e.partyId === partyId && counted(e))
    .sort((a, b) => (a.at - b.at) || (a.madeAt || 0) - (b.madeAt || 0))
    .map((e) => { bal = round2(bal + (e.type === 'gave' ? e.amount : -e.amount)); return { ...e, balance: bal }; });
}

/** "₹1,200 Dr" (the person owes the shop), "₹300 Cr" (the shop owes them) or "₹0". */
export const drCr = (balance) => `${rupees(balance)}${balance < 0 ? ' Cr' : balance > 0 ? ' Dr' : ''}`;

/**
 * The entries between two days (whole days, both included), with the balance brought forward from before `from` as the
 * opening balance and the running balance carried on from it. No `from`: from the first entry; no `to`: up to now.
 * Returns { opening, rows, closing, gave, got }.
 */
export function statementRows(state, partyId, { from = null, to = null } = {}) {
  const all = runningRows(state, partyId);
  const f = from == null || from === '' ? -Infinity : startOfDay(ms(from));
  const t = to == null || to === '' ? Infinity : endOfDay(ms(to));
  const before = all.filter((r) => r.at < f);
  const opening = before.length ? before[before.length - 1].balance : 0;
  const rows = all.filter((r) => r.at >= f && r.at <= t);
  const closing = rows.length ? rows[rows.length - 1].balance : opening;
  const sum = (type) => round2(rows.filter((r) => r.type === type).reduce((n, r) => n + r.amount, 0));
  return { opening, rows, closing, gave: sum('gave'), got: sum('got') };
}

/**
 * The layout for the statement PDF (see simplePdf.js). opts: { from, to } for a date range (the balance before it is
 * carried forward as the opening balance), `interest` (a suggestion from shopView.interestSuggestion, printed as a line,
 * never added) and `qr: true` to print a UPI QR code for the amount owed when the shop has a UPI id.
 */
export function statementSpec(state, partyId, now = Date.now(), opts = {}) {
  const s = normalize(state);
  const p = s.parties.find((x) => x.id === partyId);
  if (!p) return null;
  const ranged = opts.from != null && opts.from !== '';
  const { opening, rows, closing, gave, got } = statementRows(s, partyId, { from: opts.from, to: opts.to });
  const st = stateOf(closing);
  const shop = s.settings.shopName || 'Shop ledger';
  const period = ranged ? `${dmy(ms(opts.from))} to ${dmy(opts.to != null && opts.to !== '' ? ms(opts.to) : now)}` : `as on ${dmy(opts.to != null && opts.to !== '' ? ms(opts.to) : now)}`;
  const table = rows.map((r) => [dmy(r.at), r.note || '-', r.type === 'gave' ? rupees(r.amount) : '', r.type === 'got' ? rupees(r.amount) : '', drCr(r.balance)]);
  if (ranged) table.unshift([dmy(ms(opts.from)), 'Opening balance (brought forward)', '', '', drCr(opening)]);
  const sections = [{ heading: 'Entries', table: { head: ['Date', 'Note', 'You gave', 'You got', 'Balance'], rows: table, widths: [0.15, 0.37, 0.16, 0.16, 0.16], align: ['l', 'l', 'r', 'r', 'r'] } }];
  if (opts.interest && opts.interest.amount > 0) {
    sections.push({ heading: 'Interest (suggested, not added)', lines: [`${rupees(opts.interest.amount)} at ${opts.interest.rate}% a month on ${rupees(opts.interest.balance)} for ${opts.interest.days - opts.interest.after} days after the first ${opts.interest.after} days. It is not part of the balance unless the shop adds it.`] });
  }
  const spec = {
    title: `Account statement: ${p.name}`,
    subtitle: `${shop} · ${period}`,
    tiles: [['You gave', rupees(gave), 'bad'], ['You got', rupees(got), 'good'], [st.dir === 'pay' ? 'You owe' : st.dir === 'receive' ? 'To receive' : 'Settled', rupees(st.amount), st.dir === 'receive' ? 'bad' : st.dir === 'pay' ? undefined : 'good']],
    sections,
    footer: 'Dr: the person owes the shop. Cr: the shop owes the person. Corrected mistakes are left out of this statement. Both sides should check it and tell the shop about any difference.',
  };
  if (opts.qr && st.dir === 'receive' && p.kind === 'customer') {
    const link = upiLink({ upi: s.settings.upi, name: s.settings.shopName, amount: st.amount, note: shop });
    if (link) spec.qr = { text: link, caption: `Scan with any UPI app to pay ${rupees(st.amount)}` };
  }
  return spec;
}

/* ---------- restore: merging a backup into this phone's ledger ---------- */

const byIdMap = (list) => new Map((Array.isArray(list) ? list : []).filter((x) => x && x.id != null).map((x) => [x.id, x]));

/**
 * The cross-out state of one entry from two copies. The latest "taken back" (unvoidedAt) cancels every cross-out made
 * before it; of the cross-outs left, the earliest is kept with its reason. So a correction made on either phone survives.
 */
function mergeVoid(c, a) {
  const undone = Math.max(c.unvoidedAt || 0, a.unvoidedAt || 0);
  const voids = [c, a].filter((x) => x.voidedAt && x.voidedAt > undone).sort((x, y) => x.voidedAt - y.voidedAt);
  const out = { ...c };
  if (!c.bill && a.bill) out.bill = a.bill;
  if (undone) out.unvoidedAt = undone;
  const lastVoided = Math.max(c.lastVoidedAt || 0, a.lastVoidedAt || 0);
  if (lastVoided) out.lastVoidedAt = lastVoided;
  if (voids.length) {
    out.voidedAt = voids[0].voidedAt;
    if (voids[0].voidReason) out.voidReason = voids[0].voidReason; else delete out.voidReason;
  } else { delete out.voidedAt; delete out.voidReason; }
  return out;
}

const newer = (c, a) => ((a.updatedAt || 0) > (c.updatedAt || 0) ? a : c);

/** Union of two lists by id; `pick(cur, add)` decides when both have the same id. Order: this phone's first. */
function unionBy(cur, add, pick) {
  const a = byIdMap(add);
  const out = (Array.isArray(cur) ? cur : []).map((c) => (c && a.has(c.id) ? pick(c, a.get(c.id)) : c));
  const have = new Set(out.map((x) => x?.id));
  for (const x of Array.isArray(add) ? add : []) if (x && x.id != null && !have.has(x.id)) { out.push(x); have.add(x.id); }
  return out;
}

/**
 * Merges a backup's shop (`add`) into this phone's (`cur`) without losing corrections:
 *   - entries: every entry from both, matched by id; a cross-out on either copy is kept (see mergeVoid)
 *   - parties, items: both lists; for the same person or item the newer edit wins (updatedAt), else this phone's
 *   - cash book rows: both lists; a cross-out on either copy is kept
 *   - accounts: both lists, this phone's version of the same item wins
 *   - settings: this phone's values, gaps filled from the backup; the invoice number keeps counting from the higher one
 */
export function mergeShop(cur, add) {
  if (!add || typeof add !== 'object') return cur;
  if (!cur || typeof cur !== 'object') return add;
  const out = { ...add, ...cur };
  out.entries = unionBy(cur.entries, add.entries, mergeVoid);
  out.parties = unionBy(cur.parties, add.parties, mergeParty);
  if (cur.items || add.items) out.items = unionBy(cur.items, add.items, newer);
  if (cur.cash || add.cash) out.cash = unionBy(cur.cash, add.cash, (c, a) => ({ ...c, ...(!c.voidedAt && a.voidedAt ? { voidedAt: a.voidedAt } : null) }));
  if (cur.accounts || add.accounts) out.accounts = unionBy(cur.accounts, add.accounts, (c) => c);
  const cs = cur.settings || {}; const as = add.settings || {};
  const settings = { ...cs };
  for (const k of Object.keys(as)) if (settings[k] === undefined || settings[k] === null || settings[k] === '') settings[k] = as[k];
  if (Number(as.invoiceSeq) > Number(cs.invoiceSeq || 0)) settings.invoiceSeq = as.invoiceSeq;
  out.settings = settings;
  return out;
}

/* ---------- quick entry: a sentence in, a drafted entry out ---------- */

const GAVE_WORDS = ['udhar', 'diya', 'diye', 'di', 'dena', 'gave', 'give', 'lent', 'lend', 'credit', 'ఇచ్చాను', 'ఇచ్చా', 'అప్పు', 'ఉధార్', 'दिया', 'दिए', 'उधार', 'दी'];
const GOT_WORDS = ['mila', 'mile', 'mili', 'liya', 'liye', 'received', 'receive', 'got', 'paid me', 'jama', 'payment', 'wapas', 'వచ్చాయి', 'వచ్చింది', 'తీసుకున్నాను', 'తీసుకున్నా', 'जमा', 'मिला', 'मिले', 'लिया', 'वापस'];
const BOUGHT_WORDS = ['kharida', 'bought', 'purchase', 'khareeda', 'खरीदा'];

/**
 * Reads a sentence such as "Ramesh ko 500 rupaye udhar diya", "Ramesh se 200 mile" or "got 300 from Suresh" into a draft
 * { type, amount, partyId, name, found, kind }: the person is picked from the list when the name matches (`kind` is the
 * list they are in). Pass both lists, so a supplier typed on the Customers tab is found rather than added twice; with
 * `prefer` ('customer' | 'supplier'), the same name in both lists goes to that one. Nothing is saved: the screen shows the
 * draft for one tap to approve. null when no amount can be found.
 */
export function parseQuick(text, parties = [], { prefer = null } = {}) {
  const raw = String(text || '').replace(/[,]/g, '').trim();
  if (!raw) return null;
  const amt = raw.match(/(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:₹|rs\b|rupees?|rupaye|rupaiye|rupayal|రూపాయలు|रुपये|रुपए)?/i);
  const amount = amt ? Number(amt[1] || amt[2]) : NaN;
  if (!(amount > 0)) return null;
  const lower = ` ${raw.toLowerCase().replace(/[.,!?;:()"'।]/g, ' ')} `;
  // A word must stand alone, so "दी" is not read inside "दीपक"; a Telugu word may carry endings, so it only has to start a word.
  const has = (w) => (/[ఀ-౿]/.test(w) ? lower.includes(` ${w.trim()}`) : lower.includes(` ${w.trim()} `));
  const hit = (list) => list.some(has);
  let type = null;
  // "Ramesh se 200" means money came in and "Ramesh ko 200" that it went out, whatever other words follow ("ko ... wapas diya").
  if (['se', 'से', 'నుండి', 'నుంచి'].some(has)) type = 'got';
  else if (['ko', 'को'].some(has) || / [^ ]*(కి|కు) /.test(lower)) type = 'gave';
  else if (hit(GOT_WORDS)) type = 'got';
  else if (hit(GAVE_WORDS)) type = 'gave';
  else if (hit(BOUGHT_WORDS)) type = 'got';           // goods bought on credit: the supplier gave, so the shop "got"
  else if (has('from')) type = 'got';
  else if (has('to')) type = 'gave';
  // The person: a whole name in the sentence beats one word of a name, and a longer name beats a shorter one ("Ramesh" is not "Ram").
  const score = (p) => {
    const n = p.name.toLowerCase();
    if (has(n)) return 1000 + n.length;
    return Math.max(0, ...n.split(' ').filter((w) => w.length > 1 && has(w)).map((w) => w.length));
  };
  const people = parties.filter((p) => !p.archived);
  const found = people.map((p) => [p, score(p) + (prefer && p.kind === prefer ? 0.5 : 0)]).filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1])[0]?.[0];
  let name = found?.name || '';
  if (!name) {
    const m = raw.match(/([A-Za-zऀ-ॿఀ-౿]{2,}(?:\s[A-Za-zऀ-ॿఀ-౿]{2,})?)\s+(?:ko|se|ne|to|from|కి|కు|को|से|ने)(?![A-Za-zऀ-ॿఀ-౿])/i) || raw.match(/\b(?:to|from)\s+([A-Za-z]{2,})/i);
    name = m ? m[1].trim() : '';
  }
  return { type, amount, partyId: found?.id || '', name, found: !!found, kind: found?.kind || null };
}
