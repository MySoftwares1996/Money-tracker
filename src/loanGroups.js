/**
 * Loans grouped by person (Receivables / Payables): several loans with the same person show as one row with their total, which opens
 * to show each loan. Other rows (shared bills, cards) and a person with a single loan stay as they are. Pure.
 *
 *   groupByPerson(rows) -> [{ type: 'row', r } | { type: 'group', key, person, amount, count, late, rows }]
 * The groups keep the list's order (a group sits where its person's first loan was). Names match ignoring case and extra spaces.
 */
const keyOf = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();

export function groupByPerson(rows = []) {
  const byKey = new Map();
  for (const r of rows || []) {
    if (!r || r.kind !== 'loan' || !keyOf(r.person)) continue;
    const k = `${r.dir === 'borrowed' ? 'b' : 'l'}:${keyOf(r.person)}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(r);
  }
  const out = []; const placed = new Set();
  for (const r of rows || []) {
    const k = r && r.kind === 'loan' && keyOf(r.person) ? `${r.dir === 'borrowed' ? 'b' : 'l'}:${keyOf(r.person)}` : null;
    const list = k ? byKey.get(k) : null;
    if (!list || list.length < 2) { out.push({ type: 'row', r }); continue; }
    if (placed.has(k)) continue;
    placed.add(k);
    const amount = Math.round(list.reduce((s, x) => s + (Number(x.amount) || 0), 0) * 100) / 100;
    out.push({ type: 'group', key: k, person: list[0].person, dir: list[0].dir, amount, count: list.length, late: list.some((x) => x.state === 'overdue'), rows: list });
  }
  return out;
}
