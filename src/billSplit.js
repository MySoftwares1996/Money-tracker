/**
 * Sharing one bill with other people (an equal split) and the "who owes whom" balance.
 *
 * Everything is optional on the saved entry, so older data is untouched:
 *   entry.shared = { with: ['Ravi', 'Asha'], paidBy: 'me' | 'Ravi', total: 900, shares: { me: 300, Ravi: 300, Asha: 300 } }
 * When you paid, `amount` stays the whole bill (it left your account). When someone else paid, `amount` is only your
 * share (that is all it cost you) and `shared.total` keeps the whole bill.
 * Settling up is saved in expenses.settlements: [{ id, person, amount, dir: 'in' | 'out', at }] ('in': they paid you).
 */
const round2 = (n) => Math.round(n * 100) / 100;
const key = (s) => String(s || '').trim().toLowerCase();

/** Names typed as "Ravi, Asha": trimmed, no blanks, no repeats (any case). */
export function parsePeople(text) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(text) ? text : String(text || '').split(/[,;\n]/)) {
    const name = String(raw).trim().replace(/\s+/g, ' ');
    if (!name || seen.has(key(name)) || key(name) === 'me') continue;
    seen.add(key(name));
    out.push(name);
  }
  return out;
}

/** An equal split of `total` between you and `people`; the odd paise go to the first people so the shares add up exactly. */
export function equalShares(total, people = []) {
  const heads = ['me', ...people];
  const cents = Math.round((Number(total) || 0) * 100);
  const base = Math.floor(cents / heads.length);
  let extra = cents - base * heads.length;
  const shares = {};
  for (const h of heads) { shares[h] = (base + (extra > 0 ? 1 : 0)) / 100; if (extra > 0) extra--; }
  return shares;
}

export const SPLIT_MODES = ['equal', 'manual', 'percent', 'shares'];
const num = (v) => { const n = Number(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : 0; };

/** Split `cents` by non-negative `weights` (largest remainder), so the parts add up to `cents` exactly. */
function byWeights(cents, weights) {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (!(sum > 0)) return weights.map(() => 0);
  const raw = weights.map((w) => (cents * w) / sum);
  const out = raw.map((r) => Math.floor(r));
  let left = cents - out.reduce((s, v) => s + v, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (left <= 0) break; out[i] += 1; left -= 1; }
  return out;
}

/**
 * Each person's part of `total` for a split mode. `split` = { mode: 'equal' | 'manual' | 'percent' | 'shares', values: { me: '100', Ravi: '90' } }
 * (manual: rupees, percent: %, shares: a number each; typed text is fine). Returns { shares, entered, left } where `entered` is what was typed
 * in the mode's unit and `left` is the rupees still to share (manual; positive = left, negative = too much), 0 for the other modes.
 */
export function splitShares(total, people = [], split = null) {
  const t = round2(Number(total) || 0);
  const mode = SPLIT_MODES.includes(split?.mode) ? split.mode : 'equal';
  const heads = ['me', ...people];
  const vals = (h) => num(split?.values?.[h] ?? split?.values?.[key(h)]);
  if (mode === 'equal') return { mode, shares: equalShares(t, people), entered: t, left: 0 };
  const cents = Math.round(t * 100);
  if (mode === 'manual') {
    const shares = {}; let sum = 0;
    for (const h of heads) { shares[h] = round2(vals(h)); sum += Math.round(vals(h) * 100); }
    return { mode, shares, entered: sum / 100, left: round2((cents - sum) / 100) };
  }
  const w = heads.map(vals);
  const parts = byWeights(cents, w);
  const shares = {}; heads.forEach((h, i) => { shares[h] = parts[i] / 100; });
  return { mode, shares, entered: round2(w.reduce((s, v) => s + v, 0)), left: 0 };
}

/** What is wrong with the sharing before saving, or null: the payer must be you or one of the people; unequal parts must add up. */
export function shareProblem(total, people = [], paidBy = 'me', split = null) {
  if (!people.length) return null;
  if (!(Number(total) > 0)) return 'Enter the total amount paid first.';
  if (paidBy !== 'me' && !people.some((p) => key(p) === key(paidBy))) return 'Choose who paid.';
  const mode = SPLIT_MODES.includes(split?.mode) ? split.mode : 'equal';
  if (mode !== 'equal') {
    const r = splitShares(total, people, split);
    if (mode === 'manual' && Math.abs(r.left) >= 0.005) return r.left > 0 ? 'The amounts do not add up to the total yet.' : 'The amounts add up to more than the total.';
    if (mode === 'percent' && Math.abs(r.entered - 100) >= 0.005) return 'The percentages must add up to 100.';
    if (mode === 'shares' && !(r.entered > 0)) return 'Give at least one person a share.';
  }
  return null;
}

/** The fields to save for a shared bill: { amount, shared }, or { amount: total, shared: null } when nobody is shared with. */
export function buildShared(total, people = [], paidBy = 'me', split = null) {
  const t = round2(Number(total) || 0);
  if (!people.length) return { amount: t, shared: null };
  const payer = paidBy === 'me' ? 'me' : (people.find((p) => key(p) === key(paidBy)) || 'me');
  const r = splitShares(t, people, split);
  const shared = { with: [...people], paidBy: payer, total: t, shares: r.shares };
  if (r.mode !== 'equal') shared.split = { mode: r.mode, values: { ...(split.values || {}) } };   // kept so editing shows what was typed
  return { amount: payer === 'me' ? t : r.shares.me, shared };
}

/**
 * Net balance with each person: positive means they owe you, negative means you owe them. Settlements are applied.
 * Returns [{ person, net }] without the people already even, biggest amounts first.
 */
export function balances(txns = [], settlements = []) {
  const net = new Map();
  const names = new Map();
  const add = (name, v) => { const k = key(name); if (!names.has(k)) names.set(k, name); net.set(k, (net.get(k) || 0) + v); };
  for (const x of txns) {
    const s = x?.shared;
    if (!s || !Array.isArray(s.with) || !s.shares) continue;
    if (s.paidBy === 'me') for (const p of s.with) add(p, Number(s.shares[p]) || 0);
    else add(s.paidBy, -(Number(s.shares.me) || 0));
  }
  for (const st of settlements) {
    const a = Number(st?.amount) || 0;
    if (!st?.person || a <= 0) continue;
    add(st.person, st.dir === 'out' ? a : -a);
  }
  return [...net.entries()]
    .map(([k, v]) => ({ person: names.get(k), net: round2(v) }))
    .filter((r) => Math.abs(r.net) >= 0.005)
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
}

/** The settlement that brings one person's balance to zero, or null when already even. */
export function settleEntry(row, { id, at = new Date().toISOString() } = {}) {
  if (!row || Math.abs(row.net) < 0.005) return null;
  return { id, person: row.person, amount: round2(Math.abs(row.net)), dir: row.net > 0 ? 'in' : 'out', at };
}

/** Totals for the card: what you are owed and what you owe. */
export function balanceTotals(rows = []) {
  return {
    owedToYou: round2(rows.filter((r) => r.net > 0).reduce((s, r) => s + r.net, 0)),
    youOwe: round2(rows.filter((r) => r.net < 0).reduce((s, r) => s - r.net, 0)),
  };
}
