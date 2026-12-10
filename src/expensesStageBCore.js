/**
 * Daily Expenses, stage B: the pure figures behind the merchant page, the Split screen (people and groups), the account
 * last digits and the Reminders page. No React, no storage: the screens pass the data in and draw what comes back.
 */
import { ownAmount } from './ownShare';
import { friendlyPayee } from './senderNameCore';
import { balances, balanceTotals, settleEntry } from './billSplit';
import { makeRule } from './expensePlus';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const key = (s) => String(s || '').trim().toLowerCase();
const mkOf = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const counted = (x) => x && x.type === 'spend' && x.isExpense !== false && !x.needsReview && Number.isFinite(Number(x.amount));

/* ---------- account last digits ---------- */

/** Only the digits, at most four (what is typed into the "last digits" box). */
export const cleanLast4 = (v) => String(v == null ? '' : v).replace(/\D/g, '').slice(0, 4);

/** "••0985" for an account card, '' when no digits are saved. */
export const last4Label = (a) => { const d = cleanLast4(a && a.last4); return d ? `••${d}` : ''; };

/** The card's second line: "Bank ••0985". */
export const accountSubtitle = (kindLabel, a) => [kindLabel, last4Label(a)].filter(Boolean).join(' ');

/* ---------- merchants ---------- */

/** The middle amount of a list (the "usual" payment); 0 for none. */
export function median(values = []) {
  const v = values.map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!v.length) return 0;
  const m = Math.floor(v.length / 2);
  return round2(v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2);
}

/** The entries of one merchant (same friendly name, any case), newest first. */
export function merchantEntries(txns = [], name) {
  const k = key(name);
  return (txns || []).filter((x) => counted(x) && key(friendlyPayee(x) || 'Unknown') === k).sort((a, b) => new Date(b.at) - new Date(a.at));
}

/**
 * What the merchant page shows: { yearTotal, count, usual, category, months: [{ mk, total, count }] (newest first), rows }.
 * `yearTotal` is for the calendar year of `now`; `count` and `usual` are over every entry; `category` is the one used most.
 */
export function merchantStats(txns = [], name, now = new Date()) {
  const rows = merchantEntries(txns, name);
  const year = now.getFullYear();
  let yearTotal = 0;
  const byMonth = new Map();
  const cats = new Map();
  for (const x of rows) {
    const amt = ownAmount(x);
    if (new Date(x.at).getFullYear() === year) yearTotal += amt;
    const mk = mkOf(x.at);
    const cur = byMonth.get(mk) || { mk, total: 0, count: 0 };
    cur.total += amt; cur.count += 1; byMonth.set(mk, cur);
    if (x.category) cats.set(x.category, (cats.get(x.category) || 0) + 1);
  }
  const top = [...cats.entries()].sort((a, b) => b[1] - a[1])[0];
  const main = top ? (rows.find((x) => x.category === top[0] && x.main) || {}).main || null : null;
  return {
    yearTotal: round2(yearTotal), count: rows.length, usual: median(rows.map((x) => x.amount)),
    category: top ? top[0] : null, main,
    months: [...byMonth.values()].map((m) => ({ ...m, total: round2(m.total) })).sort((a, b) => (a.mk < b.mk ? 1 : -1)),
    rows,
  };
}

/** The rule that files this merchant under a category already, or null. */
export function merchantRule(rules = [], name) {
  const k = key(name);
  return (rules || []).find((r) => r && key(r.word) === k && (r.type || 'spend') === 'spend') || null;
}

/**
 * The rules after "Always file {merchant} under {category}": the merchant's own rule is changed, or a new one added.
 * Returns { rules, changed } - `changed` is false when the same rule already existed or the name is too short.
 */
export function fileMerchantUnder(rules = [], name, category, main = null) {
  const cur = merchantRule(rules, name);
  if (cur && cur.category === category) return { rules, changed: false };
  const next = makeRule({ word: String(name || '').trim(), category, main, type: 'spend' }, cur ? cur.id : undefined);
  if (!next) return { rules, changed: false };
  return { rules: cur ? rules.map((r) => (r.id === cur.id ? next : r)) : [...rules, next], changed: true };
}

/** Entries of the merchant that do not have `category` yet (what "apply to existing" would change). */
export function entriesToRefile(txns = [], name, category) {
  return merchantEntries(txns, name).filter((x) => x.category !== category);
}

/** Moves those entries to the category (and main category, when known). */
export function refileEntries(txns = [], ids = [], category, main = null) {
  const set = new Set(ids);
  return (txns || []).map((x) => (set.has(x.id) ? { ...x, category, main: main || x.main || null } : x));
}

/* ---------- split with people ---------- */

/** "You are owed / You owe / net" and a row per person: { rows, owedToYou, youOwe, net }. */
export function splitOverview(txns = [], settlements = []) {
  const rows = balances(txns, settlements);
  const tot = balanceTotals(rows);
  return { rows, owedToYou: tot.owedToYou, youOwe: tot.youOwe, net: round2(tot.owedToYou - tot.youOwe) };
}

/** The shared entries that involve one person (they were with you, or they paid), newest first. */
export function personEntries(txns = [], person) {
  const k = key(person);
  return (txns || []).filter((x) => {
    const s = x && x.shared;
    if (!s || !Array.isArray(s.with)) return false;
    return key(s.paidBy) === k || s.with.some((p) => key(p) === k);
  }).sort((a, b) => new Date(b.at) - new Date(a.at));
}

/** What one shared entry means for one person: positive they owe you, negative you owe them, 0 when not involved. */
export function entryEffect(x, person) {
  const s = x && x.shared;
  if (!s || !s.shares) return 0;
  const k = key(person);
  if (s.paidBy === 'me') {
    const name = (s.with || []).find((p) => key(p) === k);
    return name ? round2(Number(s.shares[name]) || 0) : 0;
  }
  return key(s.paidBy) === k ? -round2(Number(s.shares.me) || 0) : 0;
}

/** The settlement entry that clears one person, ready to save (id from the caller), or null when already even. */
export function settleFor(rows = [], person, id) {
  const row = rows.find((r) => key(r.person) === key(person));
  return settleEntry(row, { id });
}

/** The transfer-free settlement line shown in a person's history. */
export function personSettlements(settlements = [], person) {
  const k = key(person);
  return (settlements || []).filter((s) => key(s.person) === k).sort((a, b) => new Date(b.at) - new Date(a.at));
}

/* ---------- groups ---------- */

/** Names typed as "Ravi, Asha" -> a clean list with no empties or repeats. */
export function cleanMembers(input) {
  const list = Array.isArray(input) ? input : String(input || '').split(/[,\n]/);
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const n = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!n || key(n) === 'me' || seen.has(key(n))) continue;
    seen.add(key(n)); out.push(n);
  }
  return out;
}

/** A clean group { id, name, members } or null (a name and at least one other person are needed). */
export function makeGroup(input = {}, id) {
  const name = String(input.name || '').trim().replace(/\s+/g, ' ');
  const members = cleanMembers(input.members);
  if (!name || !members.length) return null;
  return { id: id || input.id || `grp${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name, members };
}

/** The groups kept in the data, cleaned (a damaged restore never breaks the screen). */
export function cleanGroups(list) {
  return (Array.isArray(list) ? list : []).map((g) => (g && typeof g === 'object' ? makeGroup(g, g.id) : null)).filter(Boolean);
}

/** One row per group: { id, name, members, count, total } where total is what the group's shared entries cost altogether. */
export function groupRows(groups = [], txns = []) {
  return cleanGroups(groups).map((g) => {
    const mine = (txns || []).filter((x) => x && x.shared && x.shared.group === g.id);
    return { ...g, count: mine.length, total: round2(mine.reduce((s, x) => s + (Number(x.shared.total) || Number(x.amount) || 0), 0)) };
  });
}

/** The group's own entries, newest first. */
export function groupEntries(txns = [], groupId) {
  return (txns || []).filter((x) => x && x.shared && x.shared.group === groupId).sort((a, b) => new Date(b.at) - new Date(a.at));
}

/** Deleting a group keeps its entries and the money owed; only the label goes. */
export function withoutGroupLabel(txns = [], groupId) {
  return (txns || []).map((x) => {
    if (!x || !x.shared || x.shared.group !== groupId) return x;
    const { group, ...rest } = x.shared; // eslint-disable-line no-unused-vars
    return { ...x, shared: rest };
  });
}

/* ---------- reminders ---------- */

/** The Reminders page's facts: the daily-review line, how many bank messages wait, and how many repeating expenses are set up. */
export function reminderFacts({ review = {}, unreviewed = 0, repeatCount = 0 } = {}) {
  const r = { enabled: true, time: '21:00', ...review };
  return {
    reviewOn: !!r.enabled, reviewTime: r.time,
    smsWaiting: Math.max(0, Number(unreviewed) || 0),
    repeatCount: Math.max(0, Number(repeatCount) || 0),
  };
}

/** "9:00 PM" for a stored "21:00". */
export function timeWords(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return String(hhmm || '');
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
}

/* ---------- bank messages: the day they are read from ---------- */

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The quick choices for the start date: [{ key, ymd }] (this month's 1st, the standard 1 Nov 2026, three months ago). */
export function smsFromChoices(now = new Date(), standard = '2026-11-01') {
  return [
    { key: 'month', ymd: ymd(new Date(now.getFullYear(), now.getMonth(), 1)) },
    { key: 'standard', ymd: standard },
    { key: 'months3', ymd: ymd(new Date(now.getFullYear(), now.getMonth() - 3, 1)) },
  ];
}

/* ---------- reset Daily Expenses ---------- */

/** What the reset page lists. */
export const RESET_GOES = ['All entries', 'Accounts and balances', 'Budgets and the savings plan', 'Your own categories, tags and merchant rules', 'Repeating expenses, split groups and people'];
export const RESET_STAYS = ['Your saved cards (they are only in Cards) and the loans you lent or borrowed', 'App settings other than the Expenses ones', 'The bank-message switch and its start date'];

/** The word to type before the reset runs. */
export const RESET_WORD = 'RESET';
export const resetWordOk = (typed) => String(typed || '').trim() === RESET_WORD;

/**
 * db with Daily Expenses back to what a fresh install has: `defaults` is DEFAULT_DB.expenses (default categories, accounts and budget
 * percentages). Bank-message memory (read ids, deleted messages, learned account choices) is cleared so the messages can be read again.
 * Only db.expenses, settings.smsAccountMap, settings.stmtAccountMap and settings.expenseReview change: loans, the vault and every other tool,
 * the app settings, the bank-message switch and smsFrom stay. Resetting twice gives the same db.
 */
export function resetExpenses(db, defaults) {
  const fresh = JSON.parse(JSON.stringify(defaults || {}));
  const old = (db && db.expenses) || {};
  const settings = { ...(db && db.settings) };
  if ('smsAccountMap' in settings) settings.smsAccountMap = {};
  if ('stmtAccountMap' in settings) settings.stmtAccountMap = {};      // the accounts chosen for statement sources (src/statementReconcile.js)
  const expenses = { ...fresh, deletedSms: [] };
  // Lent / borrowed money belongs to the Loans tool and stays.
  if (Array.isArray(old.loans)) expenses.loans = old.loans;
  return { ...db, expenses, settings };
}
