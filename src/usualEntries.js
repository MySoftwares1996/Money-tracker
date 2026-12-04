/**
 * "Your usual": the few spends you repeat most, offered as one-tap chips on a new entry (they fill the amount, payee,
 * category and account). Pure (no React), so it is tested. Looks at the last `window` spends; the same payee (or category) and
 * the same amount, at least `min` times, counts as one usual.
 */
export function usualEntries(txns, { count = 4, window = 120, min = 2, skip = [] } = {}) {
  const spends = (txns || []).filter((x) => x && x.type === 'spend' && !x.needsReview && !x.splitId && Number(x.amount) > 0 && (x.party || x.category))
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, window);
  const groups = new Map();
  for (const x of spends) {
    const name = String(x.party || x.category).trim();
    const key = `${name.toLowerCase()}|${Math.round(Number(x.amount))}`;
    const g = groups.get(key) || { n: 0, last: x, name };
    g.n += 1;
    groups.set(key, g);
  }
  const skipSet = new Set((skip || []).map((s) => String(s).toLowerCase()));
  return [...groups.values()].filter((g) => g.n >= min)
    .sort((a, b) => b.n - a.n || String(b.last.at || '').localeCompare(String(a.last.at || '')))
    .map((g) => ({ id: `usual-${g.name}-${Math.round(Number(g.last.amount))}`, label: `${g.name} ₹${Math.round(Number(g.last.amount))}`, amount: Number(g.last.amount), party: g.last.party || '', main: g.last.main || null, category: g.last.category || null, sub: g.last.sub || null, tags: g.last.tags || [], account: g.last.account || null, usual: true }))
    .filter((f) => !skipSet.has(f.label.toLowerCase()))
    .slice(0, count);
}
