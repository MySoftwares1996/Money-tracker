/**
 * The story with one person: every amount given (or taken) and every payment, oldest first, with what was left after each step.
 * One repayment that cleared several loans at once (src/repayMatch.js saves it as payments `<entry id>_1`, `_2`... on the same day)
 * is one step: "Paid you ₹8,400 · cleared 2 loans". Pure.
 *
 *   personTimeline(items, person, dir) -> { steps: [{ key, kind: 'gave' | 'paid', date, amount, loans, cleared, left, note, account }], left, count }
 * `left` is the amount lent minus the amount paid back (interest is shown in each loan, not here).
 */
const keyOf = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
const r2 = (n) => Math.round(n * 100) / 100;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const MULTI = /^(.+)_(\d+)$/;

export function personLoans(items = [], person, dir = 'lent') {
  const k = keyOf(person);
  const d = dir === 'borrowed' ? 'borrowed' : 'lent';
  return (items || []).filter((l) => l && keyOf(l.person) === k && (l.dir === 'borrowed' ? 'borrowed' : 'lent') === d);
}

export function personTimeline(items = [], person, dir = 'lent') {
  const loans = personLoans(items, person, dir);
  const raw = [];
  for (const l of loans) {
    raw.push({ key: `g-${l.id}`, kind: 'gave', date: l.start || '', amount: num(l.principal), loans: 1, account: l.account || '', note: l.note || '', order: 0 });
    (Array.isArray(l.payments) ? l.payments : []).forEach((p, i) => {
      if (!p) return;
      const m = MULTI.exec(String(p.id || ''));
      raw.push({ key: `p-${l.id}-${p.id || i}`, kind: 'paid', date: p.date || '', amount: num(p.amount), loans: 1, note: p.note || '', group: m ? `${m[1]}|${p.date || ''}` : null, loanId: l.id, order: 1 });
    });
  }
  // One repayment spread over several loans becomes one step.
  const merged = [];
  const byGroup = new Map();
  for (const s of raw) {
    if (s.kind === 'paid' && s.group) {
      const was = byGroup.get(s.group);
      if (was) { was.amount = r2(was.amount + s.amount); if (!was.ids.has(s.loanId)) { was.ids.add(s.loanId); was.loans += 1; } continue; }
      const step = { ...s, ids: new Set([s.loanId]) };
      byGroup.set(s.group, step);
      merged.push(step);
      continue;
    }
    merged.push(s);
  }
  merged.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));
  let left = 0;
  const steps = merged.map((s) => {
    left = r2(left + (s.kind === 'gave' ? s.amount : -s.amount));
    const { ids, group, order, loanId, ...rest } = s;   // eslint-disable-line no-unused-vars
    return { ...rest, cleared: s.kind === 'paid' ? s.loans : 0, left: Math.max(0, left) };
  });
  return { steps, left: Math.max(0, left), count: loans.length };
}
