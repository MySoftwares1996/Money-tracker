import { uid } from './storeCore';
import { sameMerchant, looksLikeCardPayer, asLoneCardPayer } from './smsPairing';
import { prepareSmsRow } from './expenseSmart';

/**
 * Reconcile a payment-app statement (PhonePe, src/phonepeStatement.js) with the entries in Expenses. Pure; tested in
 * tests/suites/statement-reconcile.mjs.
 *
 * Every statement line is put in one of three lists:
 *   matched   an entry already in the app for it: the same amount, the same way (paid / received), within 3 days. A UTR or
 *             PhonePe transaction id saved on an entry (by an earlier reconcile, or in the bank message itself) is a sure match.
 *             Otherwise the closest in time wins, and the same shop name counts as a day closer. An entry under a name that shares no
 *             word with the line matches only within 2 days and is marked `loose` (the screen asks to check it). One entry answers one line.
 *   missing   no entry for it: these can be added (they wait in "Bank messages to review" for a category, like a bank message).
 *   onlyApp   entries in the statement's period, on the accounts the statement paid from (or saved as UPI), that the statement
 *             does not have: paid another way, entered twice, or the amount is wrong.
 */

const DAY = 24 * 60 * 60 * 1000;

/** The account whose number or name ends with these digits, when exactly one does (as src/smsCapture.js accountOfLast4). */
const accountOfLast4 = (accounts = [], last4 = '') => {
  const l4 = String(last4 || '').trim();
  if (l4.length < 3) return null;
  const hits = (accounts || []).filter((a) => a && (String(a.last4 || a.number || '').endsWith(l4) || String(a.name || '').includes(l4)));
  return hits.length === 1 ? hits[0].id : null;
};
export const MATCH_WINDOW_MS = 3 * DAY;

const abs = (n) => Math.abs(Number(n) || 0);
const sameAmount = (a, b) => Math.abs(abs(a) - abs(b)) < 0.005;
const time = (x) => new Date(x?.at).getTime() || 0;

export const LOOSE_WINDOW_MS = 2 * DAY;      // an entry under another name: closer in time only

const STOP = new Set(['the', 'and', 'pvt', 'ltd', 'private', 'limited', 'india', 'store', 'stores', 'general', 'shop', 'paid', 'from', 'transfer', 'upi', 'payment', 'mrs', 'mr', 'sri', 'shri']);
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));

// Words that say what kind of shop it is, not which one: "Laxmi Kirana" and "Sri Vinayaka Kirana" are two shops.
const KIND = new Set(['kirana', 'bakers', 'bakery', 'restaurant', 'hotel', 'dhaba', 'cafe', 'tea', 'coffee', 'medical', 'medicals', 'pharmacy', 'chemist',
  'mart', 'supermarket', 'traders', 'enterprises', 'foods', 'food', 'wines', 'bar', 'communications', 'mobiles', 'electronics', 'fancy', 'textiles',
  'garments', 'hospital', 'clinic', 'petrol', 'fuels', 'filling', 'station', 'center', 'centre', 'corner', 'point', 'palace', 'juice', 'juices', 'fast']);
const overlap = (xs, ys) => ys.some((w) => xs.some((v) => v === w || (v.length >= 4 && w.includes(v)) || (w.length >= 4 && v.includes(w))));

/**
 * Do two names point to the same payee? The same shop (src/smsPairing.js), or a word of three letters or more in common. When both
 * names have a word of their own (not Sri / Store / Limited, not a kind of shop like Kirana or Bakers), it is those words that must agree.
 */
export function namesAgree(a, b) {
  if (sameMerchant(a, b)) return true;
  const x = words(a); const y = words(b);
  const ox = x.filter((w) => !KIND.has(w)); const oy = y.filter((w) => !KIND.has(w));
  if (ox.length && oy.length) return overlap(ox, oy);
  return overlap(x, y);
}

/** Can this entry stand for a statement line going this way? */
export function sameWay(txn, dir) {
  if (!txn) return false;
  if (txn.type === 'transfer') return true;                                   // a card payment, an ATM withdrawal, money to your own account
  const refund = txn.type === 'spend' && Number(txn.amount) < 0;
  if (dir === 'debit') return txn.type === 'spend' && !refund;
  return txn.type === 'income' || refund;
}

/** A sure match: the UTR or the PhonePe id is saved on the entry or written in the message it came from. */
export function sureMatch(txn, row) {
  if (!txn || !row) return false;
  if (row.utr && (txn.utr === row.utr || (txn.raw && String(txn.raw).includes(row.utr)))) return true;
  if (row.txnId && (txn.stmtTxnId === row.txnId || (txn.raw && String(txn.raw).includes(row.txnId)))) return true;
  return false;
}

const local = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** The statement's first and last day: its own period, else the first and last line. */
export function statementPeriod(stmt) {
  const rows = stmt?.rows || [];
  if (stmt?.from && stmt?.to) return { from: stmt.from, to: stmt.to };
  if (!rows.length) return { from: null, to: null };
  const days = rows.map((r) => local(r.at)).sort();
  return { from: days[0], to: days[days.length - 1] };
}

/**
 * stmt { rows, from, to } and the app's entries -> { matched: [{ row, txn, sure, loose, days }], missing: [row], onlyApp: [txn], period }.
 * `days` is how many days apart the entry and the line are (0 the same day), so the screen can point out a wrong date.
 */
export function reconcileStatement(stmt, txns = [], { accounts = [] } = {}) {
  const rows = stmt?.rows || [];
  const period = statementPeriod(stmt);
  const pool = (txns || []).filter((x) => x && x.at && (x.type === 'spend' || x.type === 'income' || x.type === 'transfer'));
  const usedTxn = new Set(); const usedRow = new Set();
  const matched = [];
  const take = (row, txn, sure, loose = false) => {
    usedTxn.add(txn.id); usedRow.add(row);
    matched.push({ row, txn, sure, loose, days: Math.round(Math.abs(time(txn) - time(row)) / DAY) });
  };

  // 1. Sure matches: the UTR or the transaction id.
  for (const row of rows) {
    const hit = pool.find((x) => !usedTxn.has(x.id) && sureMatch(x, row));
    if (hit) take(row, hit, true);
  }

  // 2. The rest by amount, way and time: every possible pair, the best first, each side used once.
  const pairs = [];
  for (const row of rows) {
    if (usedRow.has(row)) continue;
    for (const x of pool) {
      if (usedTxn.has(x.id)) continue;
      if ((x.utr && row.utr && x.utr !== row.utr) || (x.stmtTxnId && row.txnId && x.stmtTxnId !== row.txnId)) continue;   // tied to another line
      if (!sameAmount(x.amount, row.amount) || !sameWay(x, row.dir)) continue;
      const gap = Math.abs(time(x) - time(row));
      const agree = !x.party || namesAgree(x.party, row.party);
      if (gap > (agree ? MATCH_WINDOW_MS : LOOSE_WINDOW_MS)) continue;
      const score = gap - (x.party && agree ? DAY : 0) + (agree ? 0 : DAY / 2);
      pairs.push({ row, x, score, loose: !agree });
    }
  }
  pairs.sort((a, b) => a.score - b.score);
  for (const p of pairs) {
    if (usedRow.has(p.row) || usedTxn.has(p.x.id)) continue;
    take(p.row, p.x, false, p.loose);
  }

  const missing = rows.filter((r) => !usedRow.has(r));

  // 3. Entries the statement does not have: in its period, on an account it paid from (or saved as UPI / from a statement).
  const tails = new Set(rows.map((r) => r.viaTail).filter((t) => t && t.length >= 4));
  const accountIds = new Set(matched.map((m) => m.txn.account).filter(Boolean));
  for (const t of tails) { const id = accountOfLast4(accounts, t); if (id) accountIds.add(id); }
  const inPeriod = (x) => period.from && period.to && local(x.at) >= period.from && local(x.at) <= period.to;
  const onlyApp = pool.filter((x) => !usedTxn.has(x.id) && x.type !== 'transfer' && inPeriod(x)
    && (accountIds.has(x.account) || /upi/i.test(x.mode || '') || x.source === 'statement' || (x.accountLast4 && tails.has(String(x.accountLast4)))))
    .sort((a, b) => time(b) - time(a));

  matched.sort((a, b) => time(b.row) - time(a.row));
  return { matched, missing, onlyApp, period };
}

/* ---------- the accounts the statement paid from ---------- */

const isCashAcc = (a) => a?.kind === 'cash' || /^cash$/i.test(a?.name || '');
const isCardAcc = (a) => /credit/i.test(a?.kind || '') || (/\bcard\b|\bcc\b/i.test(a?.name || '') && !/debit/i.test(a?.name || ''));
const digitsOf = (a) => String(a?.last4 || a?.number || '').replace(/\D/g, '');

/** A card used through UPI ("653003XXXXXXXX80": its first six digits, then the last two), or a bank account ("XXXXXXXXXX0985")? */
export const viaIsCard = (via) => /^\d{4,6}\s*[xX*•]+\s*\d{1,4}$/.test(String(via || '').trim());

/** "Card 653003 ••80" or "Bank account ••0985". */
export function viaLabel(via) {
  const v = String(via || '').trim();
  const tail = (/(\d+)\s*$/.exec(v) || [])[1] || '';
  if (viaIsCard(v)) return `Card ${v.slice(0, 6).replace(/\D/g, '')} ••${tail}`;
  return tail ? `Bank account ••${tail}` : v;
}

/** The accounts and cards a statement paid from or into: [{ via, label, card, tail, count, out, in }], the most used first. */
export function statementSources(stmt) {
  const by = new Map();
  for (const r of stmt?.rows || []) {
    if (!r.via) continue;
    const cur = by.get(r.via) || { via: r.via, label: viaLabel(r.via), card: viaIsCard(r.via), tail: r.viaTail || '', count: 0, out: 0, in: 0 };
    cur.count += 1;
    if (r.dir === 'credit') cur.in += abs(r.amount); else cur.out += abs(r.amount);
    by.set(r.via, cur);
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

/** settings.stmtAccountMap, safe to read from a backup: { "653003XXXXXXXX80": accountId }, at most 50. */
export function cleanStmtAccountMap(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
  const out = {};
  for (const [k, v] of Object.entries(map)) if (/^[0-9xX*•]{4,24}$/.test(k) && typeof v === 'string' && v && v.length <= 80) out[k] = v;
  const keys = Object.keys(out);
  return keys.length > 50 ? Object.fromEntries(keys.slice(-50).map((k) => [k, out[k]])) : out;
}

/** The map with this source's account remembered (newest last). */
export function rememberSourceAccount(map, via, accountId) {
  const cur = { ...cleanStmtAccountMap(map) };
  if (!via) return cur;
  delete cur[via];
  if (accountId) cur[via] = accountId;
  return cleanStmtAccountMap(cur);
}

/**
 * The account a statement source is: what you chose before for it, else the one account whose saved digits end with its digits (a card
 * only among card accounts, since PhonePe shows just a card's last two digits; a bank account among the others). Null when unsure.
 */
export function guessSourceAccount(src, accounts = [], map = {}) {
  const live = (accounts || []).filter((a) => a && a.id && !isCashAcc(a));
  const chosen = cleanStmtAccountMap(map)[src?.via];
  if (chosen && live.some((a) => a.id === chosen)) return chosen;
  const tail = String(src?.tail || '');
  if (!tail) return null;
  const pool = live.filter((a) => (src.card ? isCardAcc(a) : !isCardAcc(a)));
  const hits = pool.filter((a) => (digitsOf(a) && digitsOf(a).endsWith(tail)) || (tail.length >= 3 && String(a.name || '').includes(tail)));
  return hits.length === 1 ? hits[0].id : null;
}

/** { via: accountId | null } for every source of the statement. */
export function sourceAccounts(stmt, accounts = [], map = {}) {
  return Object.fromEntries(statementSources(stmt).map((src) => [src.via, guessSourceAccount(src, accounts, map)]));
}

/** Does this entry come from a statement line paid from (or into) this source? */
const fromVia = (x, via) => x?.source === 'statement' && (x.via === via || (!x.via && String(x.raw || '').includes(` ${via}`)));

/** The added statement entries from this source that are not on its account yet (waiting for review, or with no account). */
export function strayEntries(txns = [], via, accountId) {
  if (!accountId) return [];
  return (txns || []).filter((x) => fromVia(x, via) && x.type !== 'transfer' && (x.needsReview || !x.account) && x.account !== accountId);
}

/**
 * db with this source's account chosen: remembered for the next statement (settings.stmtAccountMap), and set on the entries added from
 * statements that still wait for review or have no account (an entry you already checked and saved keeps what you chose there).
 * Returns { db, changed } (changed = entries moved).
 */
export function chooseSourceAccount(db, via, accountId) {
  const ex = db.expenses || {};
  const acc = (ex.accounts || []).find((a) => a.id === accountId);
  const map = rememberSourceAccount(db.settings?.stmtAccountMap, via, accountId);
  const moves = [];
  const stray = new Set(strayEntries(ex.txns, via, accountId).map((x) => x.id));
  const txns = (ex.txns || []).map((x) => {
    if (!stray.has(x.id)) return x;
    moves.push({ id: x.id, account: x.account, accountHint: x.accountHint, mode: x.mode, via: x.via });
    return { ...x, account: accountId, accountHint: undefined, mode: viaIsCard(via) || isCardAcc(acc) ? 'Credit Card' : x.mode, via };
  });
  return { db: { ...db, expenses: { ...ex, txns }, settings: { ...db.settings, stmtAccountMap: map } }, changed: moves.length, moves };
}

/** db with the moves of chooseSourceAccount put back: only those entries, only those fields (anything else changed since stays). */
export function undoMoves(db, moves = []) {
  if (!moves.length) return db;
  const by = new Map(moves.map((m) => [m.id, m]));
  const ex = db.expenses || {};
  return { ...db, expenses: { ...ex, txns: (ex.txns || []).map((x) => (by.has(x.id) ? { ...x, account: by.get(x.id).account, accountHint: by.get(x.id).accountHint, mode: by.get(x.id).mode, via: by.get(x.id).via } : x)) } };
}

/** Matches worth a second look: under another name, or saved on another day. */
export const toCheck = (result) => (result?.matched || []).filter((m) => m.loose || m.days > 0);

/** The name an entry gets from a statement line: "Transfer to ••6484", "Requested by 4510", else the shop / person. */
export function rowParty(row) {
  if (row.kind === 'transfer') return `Transfer to ••${String(row.party).replace(/\D/g, '').slice(-4) || row.party}`;
  if (row.kind === 'request') return `Requested by ${row.party}`;
  return String(row.party || '').slice(0, 40);
}

/**
 * A missing statement line as a new entry, on the account its source is (`accountFor` { via: accountId }), filled in like a bank
 * message (a payee you named before gets its category, an ATM withdrawal
 * becomes money moved to Cash, a CRED / card bill payment is not spending) and waiting for review. It keeps the UTR and the PhonePe id,
 * so the next reconcile matches it for sure and the same statement cannot add it twice.
 */
export function entryFromRow(row, { txns = [], accounts = [], accountMap = {}, accountFor = {}, source = 'PhonePe' } = {}) {
  const type = row.dir === 'credit' ? 'income' : 'spend';
  const verb = row.dir === 'credit' ? 'Received from' : row.kind === 'transfer' ? 'Transfer to' : row.kind === 'request' ? 'Requested by' : 'Paid to';
  const base = {
    id: uid(), type, amount: abs(row.amount), party: rowParty(row), mode: 'UPI',
    accountLast4: row.viaTail && row.viaTail.length >= 4 ? row.viaTail : null,
    category: null, sub: null, isExpense: type === 'spend', source: 'statement', sender: source,
    raw: `${source} statement: ${verb} ${row.party} ₹${abs(row.amount)}${row.via ? ` · ${row.dir === 'credit' ? 'credited to' : 'paid by'} ${row.via}` : ''}${row.utr ? ` · UTR ${row.utr}` : ''}`.slice(0, 300),
    at: row.at, needsReview: true, utr: row.utr || undefined, stmtTxnId: row.txnId || undefined, via: row.via || undefined,
  };
  // The account the statement names (chosen on the reconcile screen, or found by its digits); a card used through UPI is a credit card.
  const card = viaIsCard(row.via);
  if (card) base.mode = 'Credit Card';
  const acc = row.via ? accountFor[row.via] : null;
  if (acc && (accounts || []).some((a) => a.id === acc)) base.account = acc;
  let out = prepareSmsRow(base, { txns, accounts, accountMap, refundWaiting: false });
  if (looksLikeCardPayer(out)) out = asLoneCardPayer(out);
  return { ...out, needsReview: true, utr: base.utr, stmtTxnId: base.stmtTxnId };
}

/**
 * db with the chosen missing lines added (waiting for review) and the matched entries given the line's UTR / id, so they are
 * sure matches next time. Lines already in the app under their UTR are never added twice. Returns { db, added }.
 */
export function applyReconcile(db, result, { add = [], source = 'PhonePe', accountFor = {} } = {}) {
  const ex = db.expenses || {};
  let txns = ex.txns || [];
  // Only a match by a name that agrees is stamped: one marked `loose` (another name) waits for you to check it.
  const stamp = new Map(result.matched.filter((m) => !m.sure && !m.loose && (m.row.utr || m.row.txnId)).map((m) => [m.txn.id, m.row]));
  if (stamp.size) {
    txns = txns.map((x) => {
      const r = stamp.get(x.id);
      return r && !x.utr && !x.stmtTxnId ? { ...x, utr: r.utr || undefined, stmtTxnId: r.txnId || undefined } : x;
    });
  }
  const known = new Set(txns.map((x) => x.utr).filter(Boolean));
  const fresh = [];
  for (const row of add) {
    if (row.utr && known.has(row.utr)) continue;
    const e = entryFromRow(row, { txns: [...txns, ...fresh], accounts: ex.accounts || [], accountMap: db.settings?.smsAccountMap || {}, accountFor, source });
    fresh.push(e);
    if (row.utr) known.add(row.utr);
  }
  if (!stamp.size && !fresh.length) return { db, added: 0 };
  return { db: { ...db, expenses: { ...ex, txns: [...fresh, ...txns] } }, added: fresh.length };
}

/** Totals for the summary: money out and in on the statement, and how much of it is not yet in the app. */
export function reconcileTotals(result, stmtRows = []) {
  const sum = (list, dir) => list.filter((r) => r.dir === dir).reduce((s, r) => s + abs(r.amount), 0);
  return {
    out: sum(stmtRows, 'debit'), in: sum(stmtRows, 'credit'),
    missingOut: sum(result.missing, 'debit'), missingIn: sum(result.missing, 'credit'),
    onlyAppOut: result.onlyApp.filter((x) => x.type === 'spend').reduce((s, x) => s + abs(x.amount), 0),
  };
}
