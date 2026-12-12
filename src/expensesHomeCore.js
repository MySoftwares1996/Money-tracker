/**
 * The new Daily Expenses (iOS style): the pure parts, tested in tests/suites/expenses-new-ui.mjs.
 *  - tab names: Home | History | + | Insights | Accounts, and how the old names (dashboard, all, insights, manage) map onto them
 *  - the Home month card, today's entries
 *  - the quick-add keypad, the category chips (the person's most used first), the account that is picked for them
 *  - the entry a quick add saves (the same shape AddTransaction saves) and the category ring's arcs
 */

import { ownAmount } from './ownShare';
import { friendlyPayee } from './senderNameCore';
export const NEW_TABS = [['home', 'Home'], ['all', 'Transactions'], ['manage', 'Accounts'], ['insights', 'Insights'], ['settings', 'Settings']];

/** The tab a name (or route param) opens: the old 'dashboard' is the new Home; unknown names open Home. */
export function tabFor(name) {
  if (name === 'dashboard' || !name) return 'home';
  return ['home', 'all', 'insights', 'manage', 'settings'].includes(name) ? name : 'home';
}

/** Which bar item is lit for a tab ('dashboard', the month overview behind Home, lights Home). */
export const barTabOf = (tab) => (tab === 'dashboard' ? 'home' : tab);

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * The Home month card. Given the month's spend, its budget, the days left and what can still be spent a day:
 * { pct (0-1, 0 without a budget), left, line } - line is { kind: 'left' | 'over' | 'none', left, over, perDay, days }.
 */
export function monthCard({ spent = 0, budget = 0, daysLeft = 1, perDay = null } = {}) {
  const s = round2(spent); const b = round2(budget);
  if (!(b > 0)) return { pct: 0, left: 0, line: { kind: 'none', left: 0, over: 0, perDay: 0, days: daysLeft } };
  const left = Math.max(0, round2(b - s));
  const days = Math.max(1, Math.round(daysLeft));
  const per = perDay == null ? Math.floor(left / days) : Math.max(0, Math.floor(perDay));
  if (s > b) return { pct: 1, left: 0, line: { kind: 'over', left: 0, over: round2(s - b), perDay: 0, days } };
  return { pct: Math.min(1, s / b), left, line: { kind: 'left', left, over: 0, perDay: per, days } };
}

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

/** Today's saved entries (not the ones waiting for review), the newest first. */
export function todayEntries(txns = [], now = new Date()) {
  return (txns || []).filter((x) => x && !x.needsReview && sameDay(x.at, now)).sort((a, b) => new Date(b.at) - new Date(a.at));
}

/** What was spent today: the counted spends among `rows` (refunds take off), whole paise kept: the figure after "TODAY ·". */
export function todayTotal(rows = []) {
  let sum = 0;
  for (const x of rows || []) if (x && x.type === 'spend' && x.isExpense !== false && !x.needsReview && Number.isFinite(ownAmount(x))) sum += ownAmount(x);
  return Math.round(sum * 100) / 100;
}

/** The month figure on the card: whole rupees (the paise are noise on a big number). */
export const wholeRupees = (n) => Math.round(Number(n) || 0);

/* ---------- the keypad ---------- */

export const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];
export const MAX_INT_DIGITS = 9;
export const MAX_DECIMALS = 2;

/** The amount typed so far (a string) after one key: digits, one '.', two decimals, no leading zeros, ⌫ takes one off. */
export function keypad(cur = '', key) {
  const v = String(cur || '');
  if (key === '⌫') return v.slice(0, -1);
  if (key === '.') return v.includes('.') ? v : `${v || '0'}.`;
  if (!/^[0-9]$/.test(String(key))) return v;
  const [int, dec] = v.split('.');
  if (v.includes('.')) return (dec || '').length >= MAX_DECIMALS ? v : `${v}${key}`;
  if (int === '0') return key === '0' ? v : key;
  return int.length >= MAX_INT_DIGITS ? v : `${v}${key}`;
}

/** The typed amount as a number (0 for nothing). */
export const amountOf = (typed) => { const n = Number(typed); return Number.isFinite(n) && n > 0 ? round2(n) : 0; };

/** The typed amount with the rupee sign for the big display; nothing typed shows ₹0. */
export function shown(typed) {
  const v = String(typed || '');
  if (!v) return '₹0';
  const [int, dec] = v.split('.');
  const withCommas = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');   // 1,234 (the app's inr() groups the Indian way for the saved figures)
  return `₹${withCommas}${v.includes('.') ? `.${dec || ''}` : ''}`;
}

/* ---------- categories and account ---------- */

const DAY = 86400000;

/**
 * The category chips: the categories used most in the last 120 days for this type (spend | income) first, each with the main and
 * sub-category it was last filed under, then the saved list's own categories not yet shown, up to `limit`.
 * Returns [{ category, main, sub }].
 */
export function chipCategories(txns = [], type = 'spend', defaults = [], { now = Date.now(), limit = 6 } = {}) {
  const from = new Date(now).getTime() - 120 * DAY;
  const uses = new Map();
  for (const x of txns || []) {
    if (!x || x.needsReview || x.type !== type || !x.category || x.category === 'Transfer' || x.category === 'Unknown') continue;
    const at = new Date(x.at).getTime();
    if (!(at >= from)) continue;
    const e = uses.get(x.category) || { n: 0, last: 0, main: null, sub: null };
    e.n += 1;
    if (at >= e.last) { e.last = at; e.main = x.main || null; e.sub = x.sub || null; }
    uses.set(x.category, e);
  }
  const out = [...uses.entries()].sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last).map(([category, e]) => ({ category, main: e.main, sub: e.sub }));
  for (const c of defaults || []) if (c && c !== 'Unknown' && !out.some((o) => o.category === c)) out.push({ category: c, main: null, sub: null });
  return out.slice(0, limit);
}

/**
 * The account a quick add starts with: the one last used for that category (db.expenses.categoryAccounts), else the one used
 * most in the last 120 days for this type, else Cash, else the first account; null with no accounts.
 */
export function defaultAccount({ categoryAccounts = {}, category = null, txns = [], type = 'spend', accounts = [], cashId = null, now = Date.now() } = {}) {
  const ids = new Set((accounts || []).map((a) => a.id));
  const mapped = category ? (categoryAccounts || {})[category]?.account : null;
  if (mapped && ids.has(mapped)) return mapped;
  const from = new Date(now).getTime() - 120 * DAY;
  const count = {};
  for (const x of txns || []) {
    if (!x || x.needsReview || x.type !== type || !x.account || !ids.has(x.account) || !(new Date(x.at).getTime() >= from)) continue;
    count[x.account] = (count[x.account] || 0) + 1;
  }
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  if (best) return best[0];
  if (cashId && ids.has(cashId)) return cashId;
  return (accounts || [])[0]?.id || null;
}

/* ---------- the saved entry ---------- */

/** Why a quick add cannot be saved yet, in words ('' when it can). */
export function problemOf({ typed = '', type = 'spend', account = null } = {}) {
  if (!amountOf(typed)) return 'Type an amount first.';
  if (type !== 'transfer' && !account) return 'Choose an account.';
  return '';
}

/**
 * The entry a quick add saves: the same shape AddTransaction saves for a spend or income (id, type, amount, at, party, mode,
 * account, isExpense, main/sub/tags/repeats for a spend, category, note, attachments, the card id and label, source 'manual').
 */
export function buildEntry({ id, type = 'spend', typed = '', party = '', category = null, main = null, sub = null, account = null, at = new Date().toISOString() } = {}) {
  const amount = amountOf(typed);
  return {
    id, type, amount, at, party: String(party || '').trim() || 'Unknown', mode: null, account,
    isExpense: type === 'spend',
    ...(type === 'spend' ? { main: main || null, sub: sub || null, tags: [], repeats: false } : { main: null, sub: null, tags: [], repeats: false }),
    category: category || null, note: '', attachments: [],
    source: 'manual', needsReview: false,
  };
}

/* ---------- the category ring ---------- */

export const RING_SLOTS = 5;

/**
 * The ring's segments from the month's category totals ([{ label, value }]): the biggest RING_SLOTS - 1 and the rest as 'Other'.
 * Returns [{ label, value, pct, start, end, slot }] (start/end are 0-1 positions round the ring); [] with nothing spent.
 */
export function ringSegments(rows = [], slots = RING_SLOTS) {
  const list = (rows || []).filter((r) => r && Number(r.value) > 0.004).sort((a, b) => Number(b.value) - Number(a.value));
  const total = list.reduce((s, r) => s + Number(r.value), 0);
  if (!(total > 0)) return [];
  const head = list.slice(0, slots - 1);
  const rest = list.slice(slots - 1);
  const parts = rest.length ? [...head, { label: 'Other', value: rest.reduce((s, r) => s + Number(r.value), 0), other: true }] : head;
  let at = 0;
  return parts.map((r, slot) => {
    const pct = Number(r.value) / total;
    const seg = { label: r.label, value: round2(r.value), pct, start: at, end: Math.min(1, at + pct), slot, other: !!r.other };
    at += pct;
    return seg;
  });
}

/** An SVG arc path between two positions (0-1, clockwise from 12 o'clock) of a circle. A full circle is drawn as two halves. */
export function arcPath(cx, cy, r, start, end) {
  const a = Math.max(0, Math.min(1, start)); const b = Math.max(a, Math.min(1, end));
  if (b - a <= 0.0001) return '';
  const at = (p) => { const ang = 2 * Math.PI * p - Math.PI / 2; return [cx + r * Math.cos(ang), cy + r * Math.sin(ang)]; };
  if (b - a >= 0.9999) { const [x1, y1] = at(a); const [x2, y2] = at(a + 0.5); return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 1 1 ${x2.toFixed(2)} ${y2.toFixed(2)} A ${r} ${r} 0 1 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; }
  const [x1, y1] = at(a); const [x2, y2] = at(b);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${b - a > 0.5 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/* ---------- the new look: gauge, merchants, trends, account cards ---------- */

/** The Insights sub-tabs. */
export const INSIGHT_TABS = [['categories', 'Categories'], ['merchants', 'Merchants'], ['trends', 'Trends'], ['calendar', 'Calendar'], ['budgets', 'Budgets'], ['filters', 'Filters']];

/** The gauge of the Home: fraction (0..1) of the ring filled, the whole percent of the budget (may pass 100), over, and whether there is a budget. */
export function gaugeModel({ spent = 0, budget = 0 } = {}) {
  const s = Math.max(0, Number(spent) || 0); const b = Number(budget) || 0;
  if (!(b > 0)) return { hasBudget: false, fraction: 0, pct: 0, over: false };
  return { hasBudget: true, fraction: Math.min(1, s / b), pct: Math.round((s / b) * 100), over: s > b };
}

const mkOf = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const counted = (x) => x && x.type === 'spend' && x.isExpense !== false && !x.needsReview && Number.isFinite(Number(x.amount));

/** Merchants of a month ranked by what was spent: [{ name, count, total }] (the bank-code names made friendly). */
export function merchantsRanking(txns = [], mk, limit = 50) {
  const by = new Map();
  for (const x of txns || []) {
    if (!counted(x) || (mk && mkOf(x.at) !== mk)) continue;
    const name = friendlyPayee(x) || 'Unknown';
    const key = name.trim().toLowerCase();
    const cur = by.get(key) || { name, count: 0, total: 0 };
    cur.count += 1; cur.total += ownAmount(x);
    by.set(key, cur);
  }
  return [...by.values()].map((m) => ({ ...m, total: Math.round(m.total * 100) / 100 })).sort((a, b) => b.total - a.total).slice(0, limit);
}

/** The last `n` months ending at `mk`, oldest first: [{ mk, spend, income }]. */
export function monthSeries(txns = [], mk, n = 6) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(mk || ''));
  const end = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : new Date();
  const keys = [];
  for (let i = n - 1; i >= 0; i -= 1) { const d = new Date(end.getFullYear(), end.getMonth() - i, 1); keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
  const out = Object.fromEntries(keys.map((k) => [k, { mk: k, spend: 0, income: 0 }]));
  for (const x of txns || []) {
    if (!x || x.needsReview || !Number.isFinite(Number(x.amount))) continue;
    const k = mkOf(x.at);
    if (!out[k]) continue;
    if (counted(x)) out[k].spend += ownAmount(x);
    else if (x.type === 'income') out[k].income += Number(x.amount);
  }
  return keys.map((k) => ({ mk: k, spend: Math.round(out[k].spend * 100) / 100, income: Math.round(out[k].income * 100) / 100 }));
}

/** Bar heights (0..1) for a series of months, the tallest being 1. */
export function barHeights(series = [], key = 'spend') {
  const max = Math.max(0, ...series.map((x) => Number(x[key]) || 0));
  return series.map((x) => (max > 0 ? (Number(x[key]) || 0) / max : 0));
}

/** Which of the eight tints an account card wears: from the bank in its name (a neutral one when unknown). */
export function bankTint(name) {
  const n = String(name || '').toLowerCase();
  const map = [[/hdfc/, 0], [/icici/, 1], [/axis/, 2], [/cash|wallet/, 3], [/\bsbi\b|state bank/, 4], [/yes/, 5], [/rbl/, 6]];
  const hit = map.find(([re]) => re.test(n));
  return hit ? hit[1] : 7;
}

/** The figures of an account card: what was spent from it in the month, and its tint. */
export function accountCardFigures(account, txns = [], mk) {
  let spent = 0;
  for (const x of txns || []) if (counted(x) && x.account === account?.id && (!mk || mkOf(x.at) === mk)) spent += Number(x.amount);
  return { id: account?.id, name: account?.name || '', spent: Math.round(spent * 100) / 100, tint: bankTint(account?.name), isCash: /cash/i.test(String(account?.name || '')) };
}

/** The first letter shown on an account card's panel. */
export const initialOf = (name) => (String(name || '').trim()[0] || '₹').toUpperCase();

/**
 * The Categories tab's selection: the rows picked (any number of them, by name), their sum and their count. Nothing picked (or
 * only names that are no longer listed) means all rows. Pure.
 */
export function selectedBreakdown(rows = [], selected = []) {
  const all = (rows || []).filter((r) => r && Number(r.value) > 0.004);
  const picked = all.filter((r) => (selected || []).includes(r.label));
  const use = picked.length ? picked : all;
  return { rows: use, count: picked.length, total: round2(use.reduce((s, r) => s + Number(r.value), 0)) };
}

/** Tick or untick a category name. */
export const toggleLabel = (list = [], label) => (list.includes(label) ? list.filter((x) => x !== label) : [...list, label]);

/* ---------- pace against the plan, new rows, swipe actions (Daily Expenses live motion) ---------- */

/** Days in the month of `d` (a Date or anything Date takes). */
export const daysInMonthOf = (d = new Date()) => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); };

/**
 * Where the month's spending stands against an even pace through the month. `limit` is the budget (Needs + Wants); `day` is how many
 * days of the month have passed (today's date) out of `daysInMonth`. No limit or no days: { hasPlan: false } (the card is not shown).
 * { hasPlan, expected (0-1: the share of the month gone), actual (0-1+: the share of the limit spent), status, tone }:
 *   'under'    clearly below the pace            tone 'good'  "under plan"
 *   'ontrack'  within 5 points of the pace       tone 'good'  "on track"
 *   'ahead'    5 to 15 points above the pace     tone 'warn'  "slightly ahead of plan"
 *   'over'     more than 15 points above, or the whole limit passed   tone 'bad'  "over plan"
 */
export function paceStatus({ spent = 0, limit = 0, day = 1, daysInMonth = 30 } = {}) {
  const lim = Number(limit) || 0; const dim = Math.round(Number(daysInMonth) || 0);
  if (!(lim > 0) || !(dim > 0)) return { hasPlan: false, expected: 0, actual: 0, status: 'none', tone: 'good' };
  const expected = Math.max(0, Math.min(1, (Number(day) || 0) / dim));
  const actual = Math.max(0, Number(spent) || 0) / lim;
  const diff = actual - expected;
  let status = 'ontrack';
  if (actual > 1 || diff > 0.15) status = 'over';
  else if (diff > 0.05) status = 'ahead';
  else if (diff < -0.05) status = 'under';
  const tone = status === 'over' ? 'bad' : status === 'ahead' ? 'warn' : 'good';
  return { hasPlan: true, expected, actual, status, tone };
}

/** The words of a pace status (English; the screen translates them). */
export const PACE_WORDS = { under: 'under plan', ontrack: 'on track', ahead: 'slightly ahead of plan', over: 'over plan' };

/** The ids in `rows` that were not in `prevIds` (a Set or array); none when there was no earlier look (the first show is not "new"). */
export function newRowIds(prevIds, rows = []) {
  if (prevIds == null) return [];
  const had = prevIds instanceof Set ? prevIds : new Set(prevIds);
  return (rows || []).filter((x) => x && x.id != null && !had.has(x.id)).map((x) => x.id);
}

/**
 * What a swipe on a Transactions row offers. `notExpense`: a spend can be flipped between counted and not counted (the word says which way
 * it goes); `canDelete`: an entry another tool keeps (a loan, a goal ...) is changed in that tool, so it is not deleted here.
 */
export function rowSwipeActions(x) {
  const spend = !!x && x.type === 'spend';
  const off = spend && x.isExpense === false;
  return {
    notExpense: spend,
    notExpenseWord: off ? 'Count as expense' : 'Not expense',
    notExpenseNext: spend ? off : null,                      // the isExpense value the action sets
    canDelete: !!x && !x.link,
    canSplit: spend && !x.splitId && !x.refundOf && !x.link && (Number(x.amount) || 0) > 0,   // "Split into categories" from the list
  };
}

/** A copy of an entry for Add to open (the list's "Duplicate" swipe): dated now, a new entry (no id, link, split, SMS or recurring ties). Pure. */
export function duplicateDraft(x, now = new Date()) {
  if (!x) return null;
  const { id, link, splitId, recurringId, recurringOn, smsKey, raw, needsReview, paidAt, ...rest } = x;
  return { ...rest, at: now.toISOString(), attachments: [], source: 'manual' };
}

/** A day's heading for the sticky header: the label, the counted spend and how many entries. Pure. */
export function dayHeaderText(day) {
  if (!day) return '';
  const n = (day.data || []).length;
  return `${n} ${n === 1 ? 'entry' : 'entries'}`;
}

/**
 * The last seven days of spending, oldest first, today last: [{ key: 'YYYY-MM-DD', label: 'Mon', total, today }]. Counted spends only (as
 * the ring and the category sparklines count them: not "Not counted", not still waiting for review); a refund (a negative spend) takes
 * its amount off its day. Pure.
 */
export function weekSpend(txns = [], now = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12);
    days.push({ key: keyOf(d), label: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()], total: 0, today: i === 0 });
  }
  const at = new Map(days.map((d, i) => [d.key, i]));
  const nowMs = now.getTime();
  for (const x of txns || []) {
    if (!x || x.type !== 'spend' || x.isExpense === false || x.needsReview) continue;
    const when = new Date(x.at);
    if (!Number.isFinite(when.getTime()) || when.getTime() > nowMs) continue;
    const i = at.get(keyOf(when));
    if (i === undefined) continue;
    days[i].total += ownAmount(x) || 0;
  }
  return days.map((d) => ({ ...d, total: Math.max(0, Math.round(d.total * 100) / 100) }));
}


/**
 * How a category's spending runs against its monthly budget on day `now` of the month: { tone: 'good' | 'warn' | 'over', text }.
 * Over the budget already: "Over by ₹X". Spending faster than the budget allows: "Over pace · runs out on day N". Otherwise "On track · ₹X/day left".
 * null with no budget. Pure, tested.
 */
export function paceTag(spent, cap, now = new Date()) {
  const s = Number(spent) || 0; const c = Number(cap) || 0;
  if (!(c > 0)) return null;
  const day = Math.max(1, now.getDate());
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const fmt = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
  if (s > c) return { tone: 'over', text: `Over by ${fmt(s - c)}` };
  const perDay = s / day;
  if (perDay * days > c && day < days) return { tone: 'warn', text: `Over pace · runs out on day ${Math.max(day, Math.floor(c / perDay))}` };
  return { tone: 'good', text: `On track · ${fmt((c - s) / Math.max(1, days - day))}/day left` };
}

/** Where the month ends at today's rate: the whole-rupee total, or null on day 1 / nothing spent. */
export function monthEndGuess(spent, now = new Date()) {
  const s = Number(spent) || 0;
  if (!(s > 0)) return null;
  const day = Math.max(1, now.getDate());
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Math.round((s / day) * days);
}

/**
 * Categories this month against last month (Insights → Categories): `rows` and `lastRows` are [{ label, value }] (groupSum).
 * Returns { by: { label: { last, diff } }, now, last, diff, pct, jump } where `jump` is the category that rose the most
 * ({ label, diff }, or null when nothing rose). Pure.
 */
export function categoryDeltas(rows = [], lastRows = []) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const lastBy = {};
  for (const r of lastRows || []) lastBy[r.label] = (lastBy[r.label] || 0) + (Number(r.value) || 0);
  const by = {};
  let now = 0; let jump = null;
  for (const r of rows || []) {
    const v = Number(r.value) || 0; now += v;
    const last = lastBy[r.label] || 0;
    const diff = r2(v - last);
    by[r.label] = { last: r2(last), diff };
    if (diff > 0 && (!jump || diff > jump.diff)) jump = { label: r.label, diff };
  }
  const last = Object.values(lastBy).reduce((s, n) => s + n, 0);
  const diff = r2(now - last);
  return { by, now: r2(now), last: r2(last), diff, pct: last > 0 ? Math.round((diff / last) * 100) : null, jump };
}

/** The small ▲ / ▼ tag for one category: { text, tone } ('bad' when it rose, 'good' when it fell), or null when unchanged. `inr` formats. Pure. */
export function deltaTag(d, inr = (n) => String(n)) {
  if (!d || !d.diff) return null;
  if (!d.last) return { text: 'new', tone: 'bad' };
  return d.diff > 0 ? { text: `▲ ${inr(d.diff)}`, tone: 'bad' } : { text: `▼ ${inr(-d.diff)}`, tone: 'good' };
}

/** Whether an entry's date falls on day 1..`upTo` of its month (`upTo` 0 = any day): last month "to the same date". Pure. */
export function sameDaysSoFar(at, upTo = 0) {
  if (!upTo) return true;
  const d = new Date(at);
  return !Number.isNaN(d.getTime()) && d.getDate() <= upTo;
}

/** "November" for a whole month, or "1–12 Nov" for last month up to today's date (`upTo`, clamped to the month's length). Pure. */
export function vsMonthLabel(mk, upTo = 0) {
  const y = Number(String(mk).slice(0, 4)); const m = Number(String(mk).slice(5, 7)) - 1;
  const first = new Date(y, m, 1);
  if (!upTo) return first.toLocaleDateString('en-GB', { month: 'long' });
  const last = new Date(y, m + 1, 0).getDate();
  return `1–${Math.min(upTo, last)} ${first.toLocaleDateString('en-GB', { month: 'short' })}`;
}
