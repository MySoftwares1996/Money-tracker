/**
 * The story with one person: every amount given (or taken) and every payment, oldest first, with what was left after each step.
 * One repayment that cleared several loans at once (src/repayMatch.js saves it as payments `<entry id>_1`, `_2`... on the same day)
 * is one step: "Paid you ₹8,400 · cleared 2 loans". Pure.
 *
 *   personTimeline(items, person, dir) -> { steps: [{ key, kind: 'gave' | 'paid', date, amount, loans, cleared, left, note, account, loanId?, refs? }], left, count }
 * A 'gave' step names its loan (loanId); a 'paid' step lists the payments it is made of (refs: [{ loanId, payId }]), so a wrong step can be removed.
 *   removeStep(db, step)      db without that loan (and its payments) or those payments
 *   backToExpenses(db, step, dir)  db without the payments, and the money back in Daily Expenses as an entry to review (a payment matched by mistake)
 * `left` is the amount lent minus the amount paid back (interest is shown in each loan, not here).
 */
const keyOf = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
const r2 = (n) => Math.round(n * 100) / 100;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const MULTI = /^(.+)_(\d+)$/;
const withIds = (l) => (Array.isArray(l.payments) ? l.payments : []).map((p, i) => (p && !p.id ? { ...p, id: `pay-${l.id || 'loan'}-${i}` } : p));

export function personLoans(items = [], person, dir = 'lent') {
  const k = keyOf(person);
  const d = dir === 'borrowed' ? 'borrowed' : 'lent';
  return (items || []).filter((l) => l && keyOf(l.person) === k && (l.dir === 'borrowed' ? 'borrowed' : 'lent') === d);
}

export function personTimeline(items = [], person, dir = 'lent') {
  const loans = personLoans(items, person, dir);
  const raw = [];
  for (const l of loans) {
    raw.push({ key: `g-${l.id}`, kind: 'gave', date: l.start || '', amount: num(l.principal), loans: 1, account: l.account || '', note: l.note || '', order: 0, gaveId: l.id, paidCount: withIds(l).filter(Boolean).length });
    withIds(l).forEach((p, i) => {
      if (!p) return;
      const m = MULTI.exec(String(p.id || ''));
      raw.push({ key: `p-${l.id}-${p.id || i}`, kind: 'paid', date: p.date || '', amount: num(p.amount), loans: 1, note: p.note || '', group: m ? `${m[1]}|${p.date || ''}` : null, loanId: l.id, order: 1, refs: [{ loanId: l.id, payId: p.id }], account: p.account || '' });
    });
  }
  // One repayment spread over several loans becomes one step.
  const merged = [];
  const byGroup = new Map();
  for (const s of raw) {
    if (s.kind === 'paid' && s.group) {
      const was = byGroup.get(s.group);
      if (was) { was.amount = r2(was.amount + s.amount); was.refs.push(...s.refs); if (!was.ids.has(s.loanId)) { was.ids.add(s.loanId); was.loans += 1; } continue; }
      const step = { ...s, refs: [...s.refs], ids: new Set([s.loanId]) };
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
    const { ids, group, order, loanId, gaveId, ...rest } = s;   // eslint-disable-line no-unused-vars
    return { ...rest, ...(gaveId ? { loanId: gaveId } : null), cleared: s.kind === 'paid' ? s.loans : 0, left: Math.max(0, left) };
  });
  return { steps, left: Math.max(0, left), count: loans.length };
}

/** db without this step: a 'gave' step removes its loan (its payments and linked entries go with it), a 'paid' step its payments. */
export function removeStep(db, step) {
  const items = db?.loans?.items || [];
  if (!step) return db;
  if (step.kind === 'gave') return { ...db, loans: { ...(db.loans || {}), items: items.filter((l) => l.id !== step.loanId) } };
  const drop = new Map();
  for (const r of step.refs || []) { if (!drop.has(r.loanId)) drop.set(r.loanId, new Set()); drop.get(r.loanId).add(r.payId); }
  return { ...db, loans: { ...(db.loans || {}), items: items.map((l) => (drop.has(l.id) ? { ...l, payments: withIds(l).filter((p) => p && !drop.get(l.id).has(p.id)) } : l)) } };
}

/** A payment that came from Daily Expenses ("From Daily Expenses · <party>"). */
export const cameFromExpenses = (step) => !!step && step.kind === 'paid' && /^From Daily Expenses/.test(String(step.note || ''));

/**
 * db without the payments, and the money back in Daily Expenses as one entry to review (it was matched to this loan by mistake):
 * money you paid is a spend, money paid to you is income, on the same day and account. The bank message stays remembered, so it
 * is not read again on top of this entry.
 */
export function backToExpenses(db, step, dir) {
  if (!cameFromExpenses(step)) return removeStep(db, step);
  const party = String(step.note).replace(/^From Daily Expenses\s*·?\s*/, '').trim();
  const first = (step.refs || [])[0] || {};
  const base = String(first.payId || '').replace(/_\d+$/, '').replace(/^rp_/, '');
  const [y, m, d] = String(step.date || '').split('-').map(Number);
  const at = y ? new Date(y, m - 1, d, 12).toISOString() : new Date().toISOString();
  const entry = { id: `back_${base || Date.now().toString(36)}`, type: dir === 'borrowed' ? 'spend' : 'income', amount: r2(step.amount), party, at, needsReview: true, isExpense: dir === 'borrowed', ...(step.account ? { account: step.account } : {}) };
  const next = removeStep(db, step);
  const txns = next.expenses?.txns || [];
  return { ...next, expenses: { ...(next.expenses || {}), txns: txns.some((x) => x.id === entry.id) ? txns : [entry, ...txns] } };
}
