/**
 * Allocation against target (Investments → Home): how each asset class's share of the total compares with the share you aim for,
 * and how much NEW money would bring an under-weight class up to its target. A guide for where to put new money, never advice to sell.
 *
 *   cats    [{ id, label, current }]  the present value of each class
 *   targets { id: percent }           only the classes you set; percents (0..100)
 *
 * Returns { rows: [{ id, label, current, pct, target, gap, add }], total, targetSum, set } where `pct` and `target` are percents,
 * `gap` is target − pct (percentage points; > 0 means under target) and `add` is the rupees that, added to that class alone, lift it to
 * its target share (0 when at or above it). Pure.
 */
export function allocationVsTarget(cats = [], targets = {}) {
  const tg = targets || {};
  const total = cats.reduce((s, c) => s + Math.max(0, Number(c.current) || 0), 0);
  const set = Object.values(tg).some((v) => Number(v) > 0);
  const rows = cats.map((c) => {
    const cur = Math.max(0, Number(c.current) || 0);
    const pct = total > 0 ? (cur / total) * 100 : 0;
    const target = tg[c.id] != null && tg[c.id] !== '' ? Math.max(0, Math.min(100, Number(tg[c.id]) || 0)) : null;
    const gap = target == null ? null : Math.round((target - pct) * 10) / 10;
    // x added to this class: (cur + x) / (total + x) = f  →  x = (f·total − cur) / (1 − f)
    const f = target == null ? 0 : target / 100;
    const add = target == null || f >= 1 || cur >= f * total ? 0 : Math.ceil(((f * total - cur) / (1 - f)) / 100) * 100;
    return { id: c.id, label: c.label, current: cur, pct: Math.round(pct * 10) / 10, target, gap, add };
  }).filter((r) => r.current > 0 || (r.target || 0) > 0);
  const targetSum = rows.reduce((s, r) => s + (r.target || 0), 0);
  return { rows, total, targetSum, set };
}

/** The target after one −/+ step (5 points by default), kept within 0..100. Pure. */
export function stepTarget(cur, dir, step = 5) {
  const n = Math.round(((Number(cur) || 0) + (dir < 0 ? -step : step)) / step) * step;
  return Math.max(0, Math.min(100, n));
}
