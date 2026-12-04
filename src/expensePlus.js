import { isAhead } from './dayAhead';
/**
 * Daily Expenses, QA round, all pure (tested in tests/suites/expenses-plus.mjs):
 *  - planned payments (rent from a repeating expense, a paid bill, an EMI or other entry kept by another tool) and entries dated
 *    ahead, so the daily limit and "spent so far" count only what you actually spent;
 *  - duplicate and unusually large amounts, checked before saving; sums typed in the amount box;
 *  - category rules ("payee or note contains petrol -> Fuel");
 *  - this month against the same point last month, when you spend (weekday, time of day), no-spend days;
 *  - weekly budget, budgets for a tag (a trip, a wedding), cash envelopes, what is left over for a goal;
 *  - a money health score, a payment screenshot read into an entry, and a monthly summary to share with family.
 */
import { ownAmount } from './ownShare';
import { scopeToMonth } from './expenseFilter';

const pad = (n) => String(n).padStart(2, '0');
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n) => Math.round(n * 100) / 100;
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthKeyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const counted = (x) => x && x.type === 'spend' && x.isExpense !== false && !x.needsReview;
const lower = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/* ---------- planned and future entries ---------- */

/** A payment you planned rather than chose today: a repeating expense, a paid bill, or an entry kept by another tool (an EMI ...). */
export const isPlanned = (x) => !!x && (x.source === 'recurring' || x.source === 'bill' || !!x.link);
/** An entry dated after `now` (typed ahead): not spent yet. */
export const isFuture = (x, now = new Date()) => isAhead(x?.at, now);     // by day: an entry dated today is spent today (src/dayAhead.js)

/** Rows split into what has happened and what is still ahead: { done, ahead, aheadTotal } (aheadTotal: counted spends only). */
export function splitAhead(rows = [], now = new Date()) {
  const done = []; const ahead = [];
  for (const x of rows) (isFuture(x, now) ? ahead : done).push(x);
  return { done, ahead, aheadTotal: round2(ahead.filter(counted).reduce((s, x) => s + ownAmount(x), 0)) };
}

/* ---------- checks before saving ---------- */

/** An entry already saved that looks the same (same type and amount, same payee or both without one, within `minutes`), or null. */
export function findDuplicate(txns = [], row = {}, { editingId = null, minutes = 10 } = {}) {
  const at = new Date(row.at).getTime();
  if (!at) return null;
  return (txns || []).find((x) => x && x.id !== editingId && x.type === row.type && Math.abs(num(x.amount) - num(row.amount)) < 0.005
    && lower(x.party) === lower(row.party) && Math.abs(new Date(x.at).getTime() - at) <= minutes * 60000) || null;
}

/**
 * Whether `amount` looks like a typing slip: 10 times or more the usual (middle) amount of this category's last 30 spends, and
 * at least ₹1,000. With fewer than 3 earlier spends, only ₹1,00,000 or more is asked about. Returns { usual, times } or null.
 */
export function unusualAmount(txns = [], { category, amount } = {}) {
  const a = num(amount);
  if (!(a >= 1000)) return null;
  const past = (txns || []).filter((x) => counted(x) && num(x.amount) > 0 && (!category || x.category === category))
    .sort((p, q) => new Date(q.at) - new Date(p.at)).slice(0, 30).map((x) => num(x.amount)).sort((p, q) => p - q);
  if (past.length < 3) return a >= 100000 ? { usual: 0, times: 0 } : null;
  const usual = past[Math.floor(past.length / 2)];
  const times = usual > 0 ? a / usual : 0;
  return times >= 10 ? { usual, times: Math.round(times) } : null;
}

/** "120+45+30" (or "500-50") -> 195; a plain amount as it is; NaN when it is not a sum of amounts. Commas and ₹ are allowed. */
export function parseAmountExpr(s) {
  if (typeof s === 'number') return s;
  const clean = String(s ?? '').replace(/₹|rs\.?|inr/gi, '').replace(/[,\s]/g, '');
  if (!clean) return NaN;
  if (!/^-?\d*\.?\d+([+-]\d*\.?\d+)*$/.test(clean)) return NaN;
  const parts = clean.match(/[+-]?\d*\.?\d+/g) || [];
  return round2(parts.reduce((t, p) => t + Number(p), 0));
}
/** True when the text is a sum to work out ("120+45"), not one amount. */
export const isAmountSum = (s) => /\d\s*[+-]\s*\d/.test(String(s || '').replace(/^-/, ''));

/* ---------- remembered account, category rules ---------- */

/** The account (and mode) last used for each category: { [category]: { account, mode } }, updated after a save. */
export function rememberAccount(map = {}, category, account, mode = null) {
  if (!category || !account) return map || {};
  const cur = (map || {})[category];
  if (cur && cur.account === account && cur.mode === mode) return map;
  return { ...(map || {}), [category]: { account, mode: mode || null } };
}

/** A clean category rule, or null: { id, word, category, main? }. The word is matched without case in the payee or the note. */
export function makeRule(input = {}, id = input.id) {
  const word = String(input.word || '').trim();
  if (word.length < 2 || !input.category) return null;
  return { id: id || `cr${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, word, category: input.category, main: input.main || null, type: input.type === 'income' ? 'income' : 'spend',
    ...(typeof input.isExpense === 'boolean' ? { isExpense: input.isExpense } : {}), ...(input.account ? { account: input.account } : {}) };
}

/** The first rule whose word is in the payee or the note (the longest word first, so "petrol pump" beats "pump"), or null. */
export function ruleFor(rules = [], { party = '', note = '', type = 'spend' } = {}) {
  const text = ` ${lower(party)} ${lower(note)} `;
  return [...(rules || [])].filter((r) => r && r.word && (r.type || 'spend') === type).sort((a, b) => b.word.length - a.word.length)
    .find((r) => text.includes(lower(r.word))) || null;
}

/** Rows (imported, pasted) given a category by the rules where they have none; a rule that remembers "not an expense" or an account
 *  also sets those where the row has none of its own. */
export function applyRules(rows = [], rules = []) {
  if (!rules?.length) return rows;
  return rows.map((x) => {
    if (!x || x.type === 'transfer') return x;
    const r = ruleFor(rules, x);
    if (!r) return x;
    const noCat = !x.category || x.category === 'Unknown';
    let y = noCat ? { ...x, category: r.category, main: x.main || r.main || null } : x;
    if (r.isExpense === false && y.type === 'spend' && y.isExpense === undefined) y = { ...y, isExpense: false };
    if (r.account && !y.account) y = { ...y, account: r.account };
    return y;
  });
}

/* ---------- views of the month ---------- */

/** Counted spends of the month `mk` that are not planned, by day of month, up to `uptoDay`. */
const spentUpTo = (txns, mk, uptoDay) => scopeToMonth(txns, mk).filter((x) => counted(x) && new Date(x.at).getDate() <= uptoDay).reduce((s, x) => s + ownAmount(x), 0);

/** This month so far against the same day last month: { day, now, before, change } (change null when last month had nothing by then). */
export function samePoint(txns = [], now = new Date()) {
  const mk = monthKeyOf(now);
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastDays = new Date(prev.getFullYear(), prev.getMonth() + 1, 0).getDate();
  const day = now.getDate();
  const live = (txns || []).filter((x) => !isFuture(x, now));
  const cur = round2(spentUpTo(live, mk, day));
  const before = round2(spentUpTo(txns, monthKeyOf(prev), Math.min(day, lastDays)));
  return { day, now: cur, before, change: before > 0 ? (cur - before) / before : null };
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_PARTS = [['Morning', 5, 12], ['Afternoon', 12, 17], ['Evening', 17, 22], ['Night', 22, 29]];

/** When the money goes: totals by weekday (Mon first) and part of the day, the weekend's share, and of Wants. Planned payments are left out. */
export function spendPattern(rows = []) {
  const week = [0, 0, 0, 0, 0, 0, 0]; const parts = [0, 0, 0, 0];
  let total = 0; let wants = 0; let wantsWeekend = 0;
  for (const x of rows) {
    if (!counted(x) || isPlanned(x)) continue;
    const a = num(x.amount); const d = new Date(x.at);
    const wd = (d.getDay() + 6) % 7;
    week[wd] += a; total += a;
    const h = d.getHours() < 5 ? d.getHours() + 24 : d.getHours();
    const pi = DAY_PARTS.findIndex(([, from, to]) => h >= from && h < to);
    parts[pi < 0 ? 3 : pi] += a;
    if (/want/i.test(x.main || '')) { wants += a; if (wd >= 5) wantsWeekend += a; }
  }
  const weekend = week[5] + week[6];
  const top = total > 0 ? week.indexOf(Math.max(...week)) : -1;
  return {
    week: week.map(round2), parts: parts.map(round2), total: round2(total), weekendShare: total > 0 ? weekend / total : 0,
    wantsWeekendShare: wants > 0 ? wantsWeekend / wants : null, topDay: top >= 0 ? WEEKDAYS[top] : null,
  };
}

/** No-spend days of the month `mk` up to today (a day with no counted spend you chose; planned payments do not break it) and the streak up to today. */
export function noSpendDays(txns = [], mk, now = new Date()) {
  const [y, m] = mk.split('-').map(Number);
  const cur = monthKeyOf(now);
  if (mk > cur) return { days: 0, streak: 0, of: 0, list: [] };
  const last = mk === cur ? now.getDate() : new Date(y, m, 0).getDate();
  const spentOn = new Set(scopeToMonth(txns, mk).filter((x) => counted(x) && !isPlanned(x) && num(x.amount) > 0).map((x) => dayKey(new Date(x.at))));
  const list = [];
  for (let d = 1; d <= last; d++) if (!spentOn.has(`${mk}-${pad(d)}`)) list.push(d);
  let streak = 0;
  if (mk === cur) for (let d = last; d >= 1 && !spentOn.has(`${mk}-${pad(d)}`); d--) streak++;
  return { days: list.length, streak, of: last, list };
}

/** The month's spends with no category (or "Unknown"), newest first. */
export const uncategorised = (rows = []) => rows.filter((x) => counted(x) && (!x.category || x.category === 'Unknown')).sort((a, b) => new Date(b.at) - new Date(a.at));

/* ---------- budgets: week, tags, envelopes, leftover, rollover ---------- */

/** Monday 00:00 of the week of `now`. */
export const weekStart = (now = new Date()) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };

/** This week (Monday to now) against a weekly budget: { start, spent, limit, left, over, pct, key } (key names the week for its one notice). */
export function weekStatus(txns = [], limit, now = new Date()) {
  const start = weekStart(now);
  const spent = round2((txns || []).filter((x) => counted(x) && new Date(x.at) >= start && !isFuture(x, now)).reduce((s, x) => s + ownAmount(x), 0));
  const lim = num(limit);
  return { start, spent, limit: lim, left: round2(lim - spent), over: lim > 0 && spent > lim, pct: lim > 0 ? spent / lim : 0, key: dayKey(start) };
}

/** Each tag with a budget (a trip, a wedding): spent on it in all months, and what is left. */
export function tagBudgetLines(txns = [], tagBudgets = {}) {
  return Object.entries(tagBudgets || {}).filter(([, v]) => num(v) > 0).map(([tag, v]) => {
    const rows = (txns || []).filter((x) => counted(x) && (x.tags || []).some((t) => lower(t) === lower(tag)));
    const spent = round2(rows.reduce((s, x) => s + ownAmount(x), 0));
    return { tag, limit: num(v), spent, left: round2(num(v) - spent), over: spent > num(v), count: rows.length };
  }).sort((a, b) => b.spent / b.limit - a.spent / a.limit);
}

/** Cash envelopes for the month: each { id, name, category, amount } with what was spent from the Cash account in its category. */
export function envelopeLines(envelopes = [], txns = [], cashId, mk) {
  const rows = scopeToMonth(txns || [], mk).filter((x) => counted(x) && x.account === cashId);
  return (envelopes || []).filter((e) => e && num(e.amount) > 0).map((e) => {
    const spent = round2(rows.filter((x) => (x.category || '') === (e.category || '')).reduce((s, x) => s + ownAmount(x), 0));
    return { ...e, amount: num(e.amount), spent, left: round2(num(e.amount) - spent), over: spent > num(e.amount) };
  });
}

/** What is left of month `mk`'s budget (budget less counted spends), 0 when none or spent. */
export function leftoverOf(ex = {}, mk) {
  const b = num(ex.budgets?.[mk]);
  if (!(b > 0)) return 0;
  const spent = scopeToMonth(ex.txns || [], mk).filter(counted).reduce((s, x) => s + num(x.amount), 0);
  return Math.max(0, Math.floor(b - spent));
}

/** Category limits of month `from` with what was not spent in each added on (for a month that takes them over with rollover on). */
export function rolledCats(ex = {}, from) {
  const cats = ex.categoryBudgets?.[from] || {};
  const rows = scopeToMonth(ex.txns || [], from).filter(counted);
  const out = {};
  for (const [c, v] of Object.entries(cats)) {
    const lim = num(v);
    if (!(lim > 0)) continue;
    const spent = rows.filter((x) => (x.category || 'Uncategorised') === c).reduce((s, x) => s + num(x.amount), 0);
    out[c] = round2(lim + Math.max(0, lim - spent));
  }
  return out;
}

/* ---------- money health score ---------- */

/**
 * A score out of 100 for the month, from four parts of 25: staying within the budget (or spending less than came in), the
 * share of income saved, entries with a category, and no-spend days. `tip` is the one thing that would raise it most.
 */
export function healthScore({ budget = 0, spent = 0, income = 0, uncategorisedCount = 0, entries = 0, noSpend = 0, daysSoFar = 1, daysInMonth = 30 } = {}) {
  const b = num(budget); const s = num(spent); const inc = num(income);
  const pace = b > 0 ? s / (b * Math.max(1, daysSoFar) / Math.max(1, daysInMonth)) : inc > 0 ? s / inc : 1;
  const budgetPart = Math.round(25 * Math.max(0, Math.min(1, pace <= 1 ? 1 : 2 - pace)));
  const saveRate = inc > 0 ? (inc - s) / inc : null;
  const savePart = saveRate == null ? 12 : Math.round(25 * Math.max(0, Math.min(1, saveRate / 0.2)));
  const catPart = entries > 0 ? Math.round(25 * (1 - Math.min(1, uncategorisedCount / entries))) : 25;
  const nsPart = Math.round(25 * Math.min(1, num(noSpend) / Math.max(1, Math.round(daysSoFar / 4))));
  const parts = [
    { key: 'budget', score: budgetPart, tip: b > 0 ? 'Spend a little less each day to stay within the budget.' : 'Set a monthly budget, so the score can check your pace.' },
    { key: 'save', score: savePart, tip: inc > 0 ? 'Try to keep a fifth of what comes in.' : 'Add your income, so the score can see what you save.' },
    { key: 'category', score: catPart, tip: 'Give the entries without a category one.' },
    { key: 'noSpend', score: nsPart, tip: 'Aim for one day a week with no spending you choose.' },
  ];
  const score = parts.reduce((t, p) => t + p.score, 0);
  const weakest = [...parts].sort((a, c) => a.score - c.score)[0];
  return { score, parts, tip: weakest.score < 25 ? weakest.tip : null, level: score >= 75 ? 'good' : score >= 50 ? 'fair' : 'low' };
}

/* ---------- a payment screenshot ---------- */

const UPI_PAYEE = /^(?:paid to|sent to|payment to|to|paying|transferred to|money sent to)\b\s*[:-]?\s*(.*)$/i;
const AMOUNT_TOKEN = /₹\s*([\d,]+(?:\.\d{1,2})?)|(?:rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i;

const INCOME_FROM = /^(?:received from|money received from|payment received from|credited by|paid by|from)\b\s*[:-]?\s*(.*)$/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const TIME_TOKEN = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]\.?m\.?)?/i;

/** The date and time on a payment screen ("03:25 pm on 04 Dec 2026", "4 Dec 2026, 3:25 PM", "Dec 4, 2026") as an ISO string, or null. */
function shotDate(clean) {
  for (let i = 0; i < clean.length; i++) {
    const r = clean[i];
    let d; let mo; let y;
    let m = r.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})/);
    if (m) { d = +m[1]; mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()); y = +m[3]; }
    else { m = r.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/); if (m) { mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()); d = +m[2]; y = +m[3]; } }
    if (!m || mo < 0 || d < 1 || d > 31) continue;
    const tm = r.match(TIME_TOKEN) || (clean[i - 1] || '').match(TIME_TOKEN) || (clean[i + 1] || '').match(TIME_TOKEN);
    let h = 12; let mi = 0;
    if (tm) { h = +tm[1]; mi = +tm[2]; const ap = (tm[3] || '').toLowerCase().replace(/\./g, ''); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
    const dt = new Date(y, mo, d, h, mi);
    if (Number.isFinite(dt.getTime()) && dt.getDate() === d) return dt.toISOString();
  }
  return null;
}

/**
 * A UPI app's result screen (PhonePe, Google Pay, Paytm ...) read into { amount, party, income, failed, at, ref, app } from its text rows.
 * The amount is the first ₹ figure; the other side is the line after or on "Paid to / To" (a spend) or "Received from / From" (income).
 * The date and time, the bank's UTR (else the app's transaction id) and the app are read too. A failed or pending payment is said so,
 * and is not to be saved. The name's row may carry the amount at its end ("SRI SAI RAM MEDICAL ₹20"): that is cut off.
 */
export function parsePaymentShot(rows = []) {
  const clean = rows.map((r) => String(r || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  let amount = null;
  for (const r of clean) {
    const m = r.match(AMOUNT_TOKEN);
    if (m) { const n = Number(String(m[1] || m[2]).replace(/,/g, '')); if (n > 0) { amount = n; break; } }
  }
  if (amount == null) {
    const big = clean.map((r) => (/^\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?$|^\d+(?:\.\d{1,2})?$/.test(r) ? Number(r.replace(/,/g, '')) : 0)).filter((n) => n > 0 && n < 1000000);
    if (big.length) amount = big[0];
  }
  // The name at row `at` (cut at a trailing amount; a one or two letter row after it is the wrapped end of a long name).
  const nameAt = (at, text) => {
    if (!text || !/[a-z]{2,}/i.test(text) || /@/.test(text)) return null;
    let n = text.replace(/^([A-Z]{2})\s+(?=\1?[A-Z]\w*\s+\w)/, (all, ini, off, str) => (str.slice(all.length)[0] === ini[0] ? '' : all)).replace(/\s*(?:₹|rs\.?|inr)\s*[\d,.]+\s*$/i, '').replace(/\s*(?:\(.*\))?$/, '').trim();
    if (!n) return null;
    if (at >= 0 && /^[A-Za-z]{1,2}$/.test(clean[at + 1] || '')) n = `${n} ${clean[at + 1]}`;
    return n.slice(0, 60);
  };
  const find = (re) => {
    for (let i = 0; i < clean.length; i++) {
      const m = clean[i].match(re);
      if (!m) continue;
      const rest = m[1].trim();
      const name = rest && !/^(?:₹|rs\.?|inr)?\s*[\d,.]+$/i.test(rest) ? nameAt(-1, rest) : nameAt(i + 1, clean[i + 1]);
      if (name) return name;
    }
    return null;
  };
  const spendParty = find(UPI_PAYEE);
  const incomeParty = spendParty ? null : find(INCOME_FROM);
  const text = clean.join(' ').toLowerCase();
  const income = !spendParty && (!!incomeParty || /\b(money received|payment received|received from)\b/.test(text));
  const failed = /\b(failed|declined|pending|processing|cancelled)\b/.test(text);
  const refAfter = (re) => {
    for (let i = 0; i < clean.length; i++) {
      const m = clean[i].match(re);
      if (m) { const v = m[1] || ((clean[i + 1] || '').match(/^[A-Za-z0-9]{8,}$/) || [null])[0]; if (v) return v; }
    }
    return null;
  };
  const ref = refAfter(/\b(?:utr|upi ref(?:erence)?(?: no\.?)?|ref(?:erence)? (?:id|no\.?))\b\s*[:#-]?\s*([A-Za-z0-9]{8,})?/i) || refAfter(/\btransaction id\b\s*[:#-]?\s*([A-Za-z0-9]{8,})?/i);
  const app = /phonepe/i.test(text) ? 'PhonePe' : /google pay|gpay|google transaction id/i.test(text) ? 'Google Pay' : /paytm/i.test(text) ? 'Paytm' : null;
  return { amount, party: spendParty || incomeParty, income, failed, at: shotDate(clean), ref, app };
}

/* ---------- a summary to share with family ---------- */

export const SHARE_KIND = 'monthly-expenses-month-summary';

/** This month in a small file another member of the family can add to their app: no entries, payees or notes, only totals. */
export function makeShareSummary(ex = {}, mk, name = 'Me') {
  const rows = scopeToMonth(ex.txns || [], mk).filter(counted);
  const byCategory = {};
  for (const x of rows) { const c = x.category || 'Uncategorised'; byCategory[c] = round2((byCategory[c] || 0) + num(x.amount)); }
  return { kind: SHARE_KIND, v: 1, name: String(name || 'Me').slice(0, 40), mk, total: round2(rows.reduce((s, x) => s + num(x.amount), 0)), byCategory };
}

/** A shared summary read back, checked; null when the file is not one. */
export function parseShareSummary(text) {
  try {
    const o = JSON.parse(String(text || ''));
    if (!o || o.kind !== SHARE_KIND || !/^\d{4}-\d{2}$/.test(String(o.mk)) || !(num(o.total) >= 0)) return null;
    const byCategory = {};
    for (const [k, v] of Object.entries(o.byCategory || {})) if (num(v) > 0) byCategory[String(k).slice(0, 40)] = round2(num(v));
    return { kind: SHARE_KIND, v: 1, name: String(o.name || 'Family member').slice(0, 40), mk: o.mk, total: round2(num(o.total)), byCategory };
  } catch (e) { return null; }
}

/** The family's month: your own total and each member's latest summary for `mk` (one per name), and the household total. */
export function householdMonth(members = [], mine = 0, mk) {
  const latest = new Map();
  for (const s of members || []) if (s && s.mk === mk) latest.set(lower(s.name), s);
  const list = [...latest.values()];
  return { members: list, total: round2(num(mine) + list.reduce((t, s) => t + num(s.total), 0)) };
}
