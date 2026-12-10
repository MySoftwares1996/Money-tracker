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

/** The name an entry gets from a statement line: "Transfer to ••6484", "Requested by 4510", else the shop / person. */
export function rowParty(row) {
  if (row.kind === 'transfer') return `Transfer to ••${String(row.party).replace(/\D/g, '').slice(-4) || row.party}`;
  if (row.kind === 'request') return `Requested by ${row.party}`;
  return String(row.party || '').slice(0, 40);
}

/**
 * A missing statement line as a new entry, filled in like a bank message (a payee you named before gets its category, an ATM withdrawal
 * becomes money moved to Cash, a CRED / card bill payment is not spending) and waiting for review. It keeps the UTR and the PhonePe id,
 * so the next reconcile matches it for sure and the same statement cannot add it twice.
 */
export function entryFromRow(row, { txns = [], accounts = [], accountMap = {}, source = 'PhonePe' } = {}) {
  const type = row.dir === 'credit' ? 'income' : 'spend';
  const verb = row.dir === 'credit' ? 'Received from' : row.kind === 'transfer' ? 'Transfer to' : row.kind === 'request' ? 'Requested by' : 'Paid to';
  const base = {
    id: uid(), type, amount: abs(row.amount), party: rowParty(row), mode: 'UPI',
    accountLast4: row.viaTail && row.viaTail.length >= 4 ? row.viaTail : null,
    category: null, sub: null, isExpense: type === 'spend', source: 'statement', sender: source,
    raw: `${source} statement: ${verb} ${row.party} ₹${abs(row.amount)}${row.via ? ` · ${row.dir === 'credit' ? 'credited to' : 'paid by'} ${row.via}` : ''}${row.utr ? ` · UTR ${row.utr}` : ''}`.slice(0, 300),
    at: row.at, needsReview: true, utr: row.utr || undefined, stmtTxnId: row.txnId || undefined,
  };
  let out = prepareSmsRow(base, { txns, accounts, accountMap, refundWaiting: false });
  if (looksLikeCardPayer(out)) out = asLoneCardPayer(out);
  return { ...out, needsReview: true, utr: base.utr, stmtTxnId: base.stmtTxnId };
}

/**
 * db with the chosen missing lines added (waiting for review) and the matched entries given the line's UTR / id, so they are
 * sure matches next time. Lines already in the app under their UTR are never added twice. Returns { db, added }.
 */
export function applyReconcile(db, result, { add = [], source = 'PhonePe' } = {}) {
  const ex = db.expenses || {};
  let txns = ex.txns || [];
  const stamp = new Map(result.matched.filter((m) => !m.sure && (m.row.utr || m.row.txnId)).map((m) => [m.txn.id, m.row]));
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
    const e = entryFromRow(row, { txns: [...txns, ...fresh], accounts: ex.accounts || [], accountMap: db.settings?.smsAccountMap || {}, source });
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
