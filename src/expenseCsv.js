/**
 * Daily Expenses <-> CSV. Pure, so it runs under node tests.
 *
 * Export writes one row per transaction with account names (not internal
 * ids), so the file reads cleanly in Excel / Sheets. Import accepts that same
 * file back, and is forgiving about files made elsewhere: header names are
 * matched case-insensitively with common aliases, dates may be YYYY-MM-DD or
 * DD/MM/YYYY, and a bank-style "Debit"/"Credit" type or a negative amount is
 * understood.
 *
 * Reports exported by other expense apps (e.g. axio) are read too: their
 * title / name / date-range lines above the header and the "Powered by" line
 * below the data are skipped, PLACE is the party, DR/CR is the type,
 * "#a, #b" tag lists are split on commas, and Python-style escapes such as
 * \U0001f425 in category names are turned back into the emoji.
 */
import { uid } from './storeCore';
import { quiet } from './errorLog';
import { parseCsvRows } from './csv';
import { inferKind } from './accountSetupCore';

export const EXPENSE_CSV_COLUMNS = [
  'Date', 'Time', 'Type', 'Amount', 'Party', 'Main category', 'Category', 'Sub-category',
  'Payment mode', 'Account', 'To account', 'Tags', 'Counts as expense', 'Note', 'Id',
];

const p2 = (n) => String(n).padStart(2, '0');

export function expensesToCsvRows(txns = [], accounts = []) {
  const nameOf = (id) => accounts.find((a) => a.id === id)?.name || '';
  return [...txns]
    .filter((x) => !x.needsReview)
    .sort((a, b) => new Date(a.at) - new Date(b.at))
    .map((x) => {
      const d = new Date(x.at);
      const ok = !Number.isNaN(d.getTime());
      return {
        Date: ok ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` : '',
        Time: ok ? `${p2(d.getHours())}:${p2(d.getMinutes())}` : '',
        Type: x.type || 'spend',
        Amount: Number(x.amount) || 0,
        Party: x.type === 'transfer' ? '' : (x.party || ''),
        'Main category': x.main || '',
        Category: x.type === 'transfer' ? '' : (x.category || ''),
        'Sub-category': x.sub || '',
        'Payment mode': x.mode || '',
        Account: nameOf(x.account),
        'To account': x.type === 'transfer' ? nameOf(x.toAccount) : '',
        Tags: (x.tags || []).join('; '),
        'Counts as expense': x.type === 'spend' ? (x.isExpense === false ? 'No' : 'Yes') : '',
        Note: x.note || '',
        Id: x.id || '',
      };
    });
}

const ALIASES = {
  date: ['date', 'txn date', 'transaction date', 'value date'],
  time: ['time'],
  type: ['type', 'txn type', 'transaction type', 'dr/cr', 'cr/dr'],
  amount: ['amount', 'amt', 'value', 'amount (inr)', 'amount(inr)'],
  debit: ['debit', 'withdrawal', 'withdrawal amt', 'debit amount'],
  credit: ['credit', 'deposit', 'deposit amt', 'credit amount'],
  party: ['party', 'payee', 'merchant', 'place', 'description', 'narration', 'details', 'name'],
  main: ['main category', 'main', 'group'],
  category: ['category'],
  sub: ['sub-category', 'sub category', 'subcategory', 'sub'],
  mode: ['payment mode', 'mode', 'method', 'payment method'],
  account: ['account', 'from account', 'account name'],
  toAccount: ['to account'],
  tags: ['tags', 'tag', 'labels'],
  isExpense: ['counts as expense', 'is expense', 'expense'],
  note: ['note', 'notes', 'remarks', 'memo', 'comment'],
  id: ['id'],
};

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** \U0001f425 / \u2615 (as written by Python-made exports) -> the real character. */
const unescapeUnicode = (s) => String(s)
  .replace(/\\U([0-9a-fA-F]{8})/g, (m, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { quiet('expenseCsv')(e); return m; } })
  .replace(/\\u([0-9a-fA-F]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));

/**
 * A cell as the user meant it: escapes decoded, the leading apostrophe that
 * spreadsheets use to force text ('+91..., '-) dropped, and a lone "-" read
 * as empty.
 */
const cleanCell = (c) => {
  const v = unescapeUnicode(c).trim().replace(/^'/, '').trim();
  return v === '-' ? '' : v;
};

const DATE_NAMES = new Set(ALIASES.date);
const AMOUNT_NAMES = new Set([...ALIASES.amount, ...ALIASES.debit, ...ALIASES.credit]);

/**
 * CSV text -> row objects keyed by header. The header is the first line that
 * has both a date column and an amount (or debit/credit) column, so report
 * titles and summary lines above it are ignored. Falls back to the first line.
 */
export function expenseRowsFromCsv(text) {
  const rows = parseCsvRows(text).map((r) => r.map(cleanCell));
  if (!rows.length) return [];
  let h = rows.findIndex((r) => r.some((c) => DATE_NAMES.has(norm(c))) && r.some((c) => AMOUNT_NAMES.has(norm(c))));
  if (h < 0) h = 0;
  const head = rows[h];
  return rows.slice(h + 1).map((cells) => Object.fromEntries(head.map((k, i) => [k, cells[i] ?? ''])));
}

/** Maps a row with arbitrary header names onto our field names. */
function pick(row) {
  const byNorm = {};
  for (const [k, v] of Object.entries(row)) byNorm[norm(k)] = v;
  const out = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    for (const n of names) {
      const v = byNorm[n] === undefined ? '' : cleanCell(byNorm[n]);
      if (v !== '') { out[field] = v; break; }
    }
  }
  return out;
}

const parseAmount = (s) => {
  if (s == null || s === '') return NaN;
  const neg = /^\(.*\)$/.test(String(s).trim()) || /^-/.test(String(s).trim());
  const n = Number(String(s).replace(/[₹,\s()]|rs\.?|inr/gi, '').replace(/^-/, ''));
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
};

/** YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, or a full ISO timestamp. Local time. */
export function parseCsvDate(dateStr, timeStr) {
  const s = String(dateStr || '').trim();
  if (!s) return null;
  let y; let m; let d; let hh = 12; let mm = 0;
  let r;
  if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/))) {
    [y, m, d] = [r[1], r[2], r[3]].map(Number);
    if (r[4] !== undefined) { hh = Number(r[4]); mm = Number(r[5]); }
    if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) && r[4] !== undefined) {
      const iso = new Date(s);
      return Number.isNaN(iso.getTime()) ? null : iso;
    }
  } else if ((r = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/))) {
    // Indian day-first order.
    [d, m, y] = [r[1], r[2], r[3]].map(Number);
    if (y < 100) y += 2000;
    if (r[4] !== undefined) { hh = Number(r[4]); mm = Number(r[5]); }
  } else {
    return null;
  }
  const t = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i);
  if (t) {
    hh = Number(t[1]) % (t[3] ? 12 : 24);
    if (t[3] && t[3].toLowerCase() === 'pm') hh += 12;
    mm = Number(t[2]);
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return null;
  const out = new Date(y, m - 1, d, hh, mm, 0, 0);
  // Rejects 31/02 and the like, which Date would silently roll over.
  if (out.getMonth() !== m - 1 || out.getDate() !== d) return null;
  return out;
}

function parseType(s) {
  const v = norm(s);
  if (!v) return null;
  if (['spend', 'expense', 'debit', 'dr', 'withdrawal', 'paid', 'out'].includes(v)) return 'spend';
  if (['income', 'credit', 'cr', 'deposit', 'received', 'in'].includes(v)) return 'income';
  if (['transfer', 'self transfer'].includes(v)) return 'transfer';
  return undefined;               // present but unknown
}

const sameTxn = (a, b) => a.type === b.type
  && Math.abs(Number(a.amount) - Number(b.amount)) < 0.005
  && Math.abs(new Date(a.at).getTime() - new Date(b.at).getTime()) < 60 * 1000
  && norm(a.party) === norm(b.party);

// Within one file the parts of a split share payee, time and often amount; a different category makes them different rows.
const sameSplitPart = (a, b) => norm(a.category) === norm(b.category) && norm(a.sub) === norm(b.sub);

/**
 * Turns parsed CSV rows into transactions ready to add.
 * Returns { txns, accounts (the full list, with any newly named ones added),
 * duplicates, skipped: [{ line, reason }] }. Rows already on the phone (same
 * id, or same type + amount + minute + party) are counted as duplicates and
 * left out, so importing the same file twice adds nothing the second time.
 */
export function csvRowsToExpenses(rows = [], { accounts = [], existing = [] } = {}) {
  const accts = [...accounts];
  const accountByName = (name) => {
    if (!name) return null;
    const hit = accts.find((a) => norm(a.name) === norm(name) || a.id === name);
    if (hit) return hit.id;
    const acct = { id: uid(), name: String(name).trim().replace(/\s+/g, ' '), kind: inferKind(name), opening: 0 };
    accts.push(acct);
    return acct.id;
  };
  const existingIds = new Set(existing.map((x) => x.id));
  // Ids taken so far, the file's own rows included: two rows copied with the same Id but edited apart
  // were both imported under that one id.
  const taken = new Set(existingIds);
  const txns = [];
  const skipped = [];
  let duplicates = 0;
  // A bank statement with one signed Amount column and no Type: minus is money out, plus is money in. Every row
  // used to become a spend, so deposits and salary were added to the expenses.
  const signedFile = rows.some((raw) => { const r = pick(raw); return !r.type && parseAmount(r.amount) < 0; });
  // A minus spend is a refund only in this app's own export (it has the Id / Counts as expense columns) or in a file
  // that also has plus spends. Other apps (e.g. Spendee) write every expense as Type=Expense with a minus amount.
  const headers = new Set(rows.flatMap((raw) => Object.keys(raw || {}).map(norm)));
  const ownExport = headers.has('id') && headers.has('counts as expense');
  const plusSpends = rows.some((raw) => { const r = pick(raw); return ['spend', 'expense'].includes(norm(r.type)) && parseAmount(r.amount) > 0; });

  rows.forEach((raw, i) => {
    const line = i + 2;                                   // +1 header, +1 one-based
    const r = pick(raw);
    if (!Object.keys(r).length) return;                   // blank row
    // Footer / summary lines ("Powered by ...", totals) carry neither a date
    // nor an amount: not a transaction, so not worth reporting as skipped.
    if (!r.date && !r.amount && !r.debit && !r.credit) return;

    let amount = parseAmount(r.amount);
    let type = parseType(r.type);
    if (type === undefined) { skipped.push({ line, reason: `unknown type "${r.type}"` }); return; }
    if (Number.isNaN(amount)) {
      const dr = parseAmount(r.debit); const cr = parseAmount(r.credit);
      if (!Number.isNaN(dr) && dr !== 0) { amount = Math.abs(dr); type = type || 'spend'; }
      else if (!Number.isNaN(cr) && cr !== 0) { amount = Math.abs(cr); type = type || 'income'; }
    }
    if (Number.isNaN(amount) || amount === 0) { skipped.push({ line, reason: 'no amount' }); return; }
    if (!type) type = signedFile && amount > 0 ? 'income' : 'spend';   // no type: by sign in a signed file, else money out
    // A refund is exported as Type=spend with a minus amount (it lowers that category): keep it negative.
    // A bank's Dr / debit with a minus sign, or a file whose spends are all minus, is still plain money out.
    const refund = type === 'spend' && ['spend', 'expense'].includes(norm(r.type)) && amount < 0 && (ownExport || plusSpends);
    if (!refund) amount = Math.abs(amount);

    const at = parseCsvDate(r.date, r.time);
    if (!at) { skipped.push({ line, reason: r.date ? `unreadable date "${r.date}"` : 'no date' }); return; }

    const tags = r.tags ? r.tags.split(/[;|,]/).map((x) => x.trim().replace(/^#/, '')).filter(Boolean) : [];
    let txn;
    if (type === 'transfer') {
      const account = accountByName(r.account);
      const toAccount = accountByName(r.toAccount);
      if (!account || !toAccount) { skipped.push({ line, reason: 'transfer needs both Account and To account' }); return; }
      const nameOf = (id) => accts.find((a) => a.id === id)?.name;
      txn = {
        id: r.id || uid(), type, amount, at: at.toISOString(), account, toAccount, mode: r.mode || null,
        note: r.note || '', party: `${nameOf(account)} → ${nameOf(toAccount)}`,
        isExpense: false, category: 'Transfer', sub: null, tags, source: 'csv', needsReview: false,
      };
    } else {
      txn = {
        id: r.id || uid(), type, amount, at: at.toISOString(), party: r.party || 'Unknown', mode: r.mode || null,
        account: accountByName(r.account) || accts[0]?.id || null,
        isExpense: type === 'spend' ? !/^(no|n|false|0)$/i.test(r.isExpense || '') : false,
        main: r.main || null, category: r.category || null, sub: r.sub || null, tags, note: r.note || '',
        source: 'csv', needsReview: false,
      };
    }

    if ((r.id && existingIds.has(r.id)) || existing.some((x) => sameTxn(x, txn)) || txns.some((x) => sameTxn(x, txn) && sameSplitPart(x, txn))) {
      duplicates++;
      return;
    }
    if (taken.has(txn.id)) txn.id = uid();
    taken.add(txn.id);
    txns.push(txn);
  });

  return { txns, accounts: accts, duplicates, skipped };
}
