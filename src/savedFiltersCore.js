/**
 * Insights → Filters: saved filter sets ("Outside Food · Last 7 days" as a chip that brings the filters back) and a short summary of
 * what the filters matched (spending by week, or by month across months, and the top three shops). Pure.
 *
 *   saved entry: { id, name, side: 'spend' | 'income', f }   (f: one side's filters, multiFilterCore emptySide shape)
 */
export const SAVED_MAX = 8;

const MULTI = ['main', 'category', 'sub', 'account', 'counting', 'party', 'tags', 'amount'];
const key = (side, f) => JSON.stringify([side, ...MULTI.map((k) => [...((f && f[k]) || [])].map((v) => String(v).toLowerCase()).sort()), (f && f.date) || 'any']);

/** Whether two filter sets choose the same entries (order of choices and the sort do not matter). */
export function sameFilters(sideA, a, sideB, b) { return key(sideA, a) === key(sideB, b); }

/** A short name from what is chosen: the most specific values first, then the date ("Outside Food · Last 7 days"). `labelOf(field, v)` names a value. */
export function savedName(f, labelOf = (field, v) => v, dateLabel = '') {
  const parts = [];
  for (const k of ['sub', 'category', 'main', 'party', 'tags', 'account', 'amount', 'counting']) {
    const vals = (f && f[k]) || [];
    if (vals.length) parts.push(vals.length > 1 ? `${labelOf(k, vals[0])} +${vals.length - 1}` : labelOf(k, vals[0]));
    if (parts.length >= 2) break;
  }
  if (f && f.date && f.date !== 'any' && dateLabel) parts.push(dateLabel);
  return parts.join(' · ') || 'Filters';
}

/** The list with `entry` first: an entry with the same filters is replaced, not repeated; at most SAVED_MAX. */
export function addSaved(list = [], entry, max = SAVED_MAX) {
  if (!entry) return list || [];
  const rest = (list || []).filter((s) => !sameFilters(s.side, s.f, entry.side, entry.f) && s.id !== entry.id);
  return [entry, ...rest].slice(0, max);
}

export const removeSaved = (list = [], id) => (list || []).filter((s) => s.id !== id);

/** Saved entries read back from settings (a backup may hold anything): only well-formed ones. */
export function cleanSaved(list) {
  return (Array.isArray(list) ? list : []).filter((s) => s && typeof s.id === 'string' && (s.side === 'spend' || s.side === 'income') && s.f && typeof s.f === 'object')
    .slice(0, SAVED_MAX).map((s) => ({ id: s.id, name: String(s.name || 'Filters').slice(0, 60), side: s.side, f: s.f }));
}

const amt = (x) => Number(x && x.amount) || 0;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * What the filters matched, in short: { buckets: [{ label, total }], top: [{ name, total, count }], by: 'week' | 'month' }.
 * Within one month the buckets are its weeks (1–7, 8–14, 15–21, 22–28, 29–31); across months they are the months, oldest first.
 * Spends marked "Not counted" are left out, as in the total. Pure.
 */
export function filterSummary(rows = [], isSpend = true) {
  const counted = (rows || []).filter((x) => x && (!isSpend || x.isExpense !== false) && !Number.isNaN(new Date(x.at).getTime()));
  const months = new Set(counted.map((x) => { const d = new Date(x.at); return `${d.getFullYear()}-${d.getMonth()}`; }));
  let buckets = [];
  let by = 'week';
  if (months.size > 1) {
    by = 'month';
    const m = new Map();
    for (const x of counted) { const d = new Date(x.at); const k = d.getFullYear() * 12 + d.getMonth(); m.set(k, (m.get(k) || 0) + amt(x)); }
    buckets = [...m.entries()].sort((a, b) => a[0] - b[0]).slice(-6).map(([k, total]) => ({ label: MON[k % 12], total: Math.round(total) }));
  } else if (counted.length) {
    const d0 = new Date(counted[0].at);
    const last = new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getDate();
    const edges = [[1, 7], [8, 14], [15, 21], [22, 28], [29, last]].filter(([a]) => a <= last);
    buckets = edges.map(([a, b]) => ({ label: a === b ? `${a}` : `${a}–${b}`, total: 0 }));
    for (const x of counted) { const i = Math.min(edges.length - 1, Math.floor((new Date(x.at).getDate() - 1) / 7)); buckets[i].total += amt(x); }
    buckets = buckets.map((b) => ({ ...b, total: Math.round(b.total) }));
  }
  const shops = new Map();
  for (const x of counted) {
    const name = String(x.party || '').trim();
    if (!name) continue;
    const k = name.toLowerCase();
    const cur = shops.get(k) || { name, total: 0, count: 0 };
    cur.total += amt(x); cur.count += 1; shops.set(k, cur);
  }
  const top = [...shops.values()].sort((a, b) => b.total - a.total || b.count - a.count).slice(0, 3).map((s) => ({ ...s, total: Math.round(s.total) }));
  return { buckets, top, by };
}
