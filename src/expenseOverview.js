/**
 * Daily Expenses > Overview, the category-first screen: the figures behind it, with no screen code so they can be tested.
 *  - topCategories: the biggest few categories, and how many are left over ("All categories ›").
 *  - categorySeries / sparkPoints: each category's spending for the last 7 days (local days) as a small line.
 *  - statusLine: "over", "left" or "no budget set" for the summary card.
 *  - limitText / rowLabel: the plain-words second line of a category row, and the screen reader's sentence for it.
 *  - MORE_KEYS: the sections of the old Overview that now sit behind the "More this month" rows.
 */
import { inr } from './storeCore';
import { trf } from './i18n';

export const SPARK_DAYS = 7;
export const TOP_COUNT = 5;

/** The sections of the old Overview that are now rows of "More this month" (each key is rendered in Expenses.js). */
export const MORE_KEYS = ['topay', 'due', 'sms', 'monthend', 'today', 'pace', 'plan', 'loans', 'savings', 'calendar', 'insights', 'more'];

const num = (v) => Number(v) || 0;
const round2 = (n) => Math.round(n * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
/** "2026-10-30" for a date, in the phone's own time zone. */
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The last `n` local days ending today, oldest first: ['2026-10-24', ..., '2026-10-30']. Month and year starts roll over correctly. */
export function lastDays(now = new Date(), n = SPARK_DAYS) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)));
  return out;
}

/** The category an entry is grouped under (an entry with none is "Uncategorised"). */
export const categoryOf = (x) => (x && x.category) || 'Uncategorised';

/**
 * Spending per category for each of the last `n` days: { Food: [0, 120, 0, 0, 40, 0, 300], ... } (index 6 = today).
 * Only counted spends: not income or transfers, not "Not counted", not bank messages still waiting for review,
 * and not an entry dated ahead (planned, not spent yet). Entries from the month before count, so a month's first days still show a line.
 */
export function categorySeries(txns = [], now = new Date(), n = SPARK_DAYS) {
  const days = lastDays(now, n);
  const at = new Map(days.map((d, i) => [d, i]));
  const out = {};
  const nowMs = now.getTime();
  for (const x of txns || []) {
    if (!x || x.type !== 'spend' || x.isExpense === false || x.needsReview) continue;
    const when = new Date(x.at);
    const ms = when.getTime();
    if (!Number.isFinite(ms) || ms > nowMs) continue;
    const i = at.get(dayKey(when));
    if (i === undefined) continue;
    const k = categoryOf(x);
    if (!out[k]) out[k] = new Array(n).fill(0);
    out[k][i] += num(x.amount);
  }
  for (const k of Object.keys(out)) out[k] = out[k].map((v) => Math.max(0, round2(v)));
  return out;
}

/** The 7 values of one category (all zero when it has none). */
export const seriesFor = (series, name, n = SPARK_DAYS) => (series && series[name]) || new Array(n).fill(0);

/** Points for a react-native-svg <Polyline> in a w x h box. All zero is a flat line along the bottom. */
export function sparkPoints(values = [], w = 56, h = 26, margin = 3) {
  const v = values.length ? values : [0, 0];
  const max = Math.max(...v.map(num), 0);
  const step = v.length > 1 ? (w - margin * 2) / (v.length - 1) : 0;
  return v.map((raw, i) => {
    const x = margin + i * step;
    const y = max > 0 ? margin + (h - margin * 2) * (1 - num(raw) / max) : h - margin;
    return `${round2(x)},${round2(y)}`;
  }).join(' ');
}

/**
 * `items`: [{ label, value, color }]. The biggest `count` (largest first; ties keep their order), and what is left:
 * { top, rest: { count, value }, hasMore }. Items with nothing spent are not categories to show.
 */
export function topCategories(items = [], count = TOP_COUNT) {
  const rows = items.filter((x) => x && num(x.value) > 0.004).map((x, i) => ({ x, i }))
    .sort((a, b) => num(b.x.value) - num(a.x.value) || a.i - b.i).map((r) => r.x);
  const top = rows.slice(0, count);
  const rest = rows.slice(count);
  return { top, rest: { count: rest.length, value: round2(rest.reduce((s, x) => s + num(x.value), 0)) }, hasMore: rest.length > 0 };
}

/**
 * The summary card's right side. { kind: 'over' | 'left' | 'none', amount, text }.
 * over: "⚠ ₹16,045 over" (spent more than the budget); left: "✓ ₹5,000 left"; none: no budget set (the card offers "Set a budget").
 */
export function statusLine({ budget = 0, spent = 0 } = {}) {
  const b = num(budget); const s = num(spent);
  if (!(b > 0)) return { kind: 'none', amount: 0, text: '' };
  if (s > b + 0.004) { const amount = Math.round(s - b); return { kind: 'over', amount, text: `⚠ ${trf('{amt} over', { amt: inr(amount) })}` }; }
  const amount = Math.round(b - s);
  return { kind: 'left', amount, text: `✓ ${trf('{amt} left', { amt: inr(amount) })}` };
}

/** A category row's second line: { kind, text }. over: "⚠ ₹300 over limit"; left: "₹3,000 left"; none: nothing (no limit set). */
export function limitText({ spent = 0, limit = 0 } = {}) {
  const l = num(limit); const s = num(spent);
  if (!(l > 0)) return { kind: 'none', text: '' };
  if (s > l + 0.004) return { kind: 'over', text: `⚠ ${trf('{amt} over limit', { amt: inr(Math.round(s - l)) })}` };
  return { kind: 'left', text: trf('{amt} left', { amt: inr(Math.round(l - s)) }) };
}

/** The screen reader's sentence for a category row: "Food, ₹7,000, ₹300 over limit" (no third part when there is no limit). */
export function rowLabel({ name, amount, status }) {
  const words = String(status || '').replace(/^[⚠✓]\s*/u, '');
  return [name, inr(amount), words].filter(Boolean).join(', ');
}

/** How many repeating payments are late or due today (the red badge on "Due soon"); `dues` as duesFromTxns gives them. */
export function urgentDues(dues = []) {
  return dues.filter((d) => d && (d.state === 'overdue' || d.state === 'today')).length;
}
