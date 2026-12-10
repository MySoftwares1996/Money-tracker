/**
 * Gold & Silver: how many grams of each metal are held (net weight), and by whom. The owner is read from a "Whose: Me, Amma" line in a
 * holding's notes (the import writes it); holdings without one are counted under "Not set". Pure and tested.
 */
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const gramsOf = (it) => (it.netWeight !== undefined && it.netWeight !== '' ? num(it.netWeight) : it.weight !== undefined && it.weight !== '' ? num(it.weight) : num(it.grossWeight));

export function ownerOf(item) {
  const m = String((item && item.notes) || '').match(/whose:\s*([^·\n]+)/i);
  return m ? m[1].trim().replace(/(\.\.\.|…)$/, '').trim() : '';
}

/** { byMetal: [{ metal, grams }], byOwner: [{ owner, grams }] } with grams rounded to 0.1, biggest first. */
export function metalHeld(items = []) {
  const metals = new Map(); const owners = new Map();
  for (const it of items) {
    const g = gramsOf(it);
    if (!(g > 0)) continue;
    const m = it.metal || 'Gold';
    metals.set(m, (metals.get(m) || 0) + g);
    const o = ownerOf(it) || 'Not set';
    owners.set(o, (owners.get(o) || 0) + g);
  }
  const list = (map, key) => [...map.entries()].map(([k, g]) => ({ [key]: k, grams: Math.round(g * 10) / 10 })).sort((a, b) => b.grams - a.grams);
  return { byMetal: list(metals, 'metal'), byOwner: list(owners, 'owner') };
}
