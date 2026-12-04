/**
 * Entries saved twice. Two entries are the same payment when they have the same day, kind, amount, account(s) and payee. The same money
 * can come in twice from restoring a backup after a CSV import (different ids), or a loan payment matched twice. Pure, tested in
 * tests/suites/dup-entries.mjs. The person decides: a group can be cleaned (the extras go) or kept (two real payments).
 *
 *   findDuplicateGroups(db)  [{ key, keep, extras: [entry], amount, party, day }], biggest amounts first; groups the person kept are left out
 *   removeEntries(db, list)  db without those entries: a plain entry is deleted, a loan payment or a shared-bill settlement is removed from its tool
 *   withoutDuplicatesOf(db, txns)  the incoming entries that are not already here by content (restoring "Add what is missing" after a CSV import)
 */
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const dayOf = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''; };

/** What makes two entries the same payment. */
export const fingerprint = (x) => [dayOf(x.at), x.type, r2(x.amount), x.account || '', x.toAccount || '', norm(x.party)].join('|');

/** Entries that can be removed here: ordinary ones, loan payments and shared-bill settlements (a Milk & Water day is changed in Milk & Water). */
const removable = (x) => !x.link || x.link.src === 'loan' || x.link.src === 'split';
const richness = (x) => (x.note ? 1 : 0) + ((x.attachments || []).length ? 2 : 0) + ((x.tags || []).length ? 1 : 0) + (x.category && x.category !== 'Unknown' ? 1 : 0) + (x.link ? 0 : 1);

export function findDuplicateGroups(db) {
  const txns = (db?.expenses?.txns || []).filter((x) => x && !x.splitId && x.at && r2(x.amount) > 0);
  const kept = new Set(db?.settings?.dupKept || []);
  const by = new Map();
  txns.forEach((x, i) => { const k = fingerprint(x); if (!by.has(k)) by.set(k, []); by.get(k).push({ x, i }); });
  const out = [];
  for (const [key, list] of by) {
    if (list.length < 2 || kept.has(key)) continue;
    // Keep the entry with the most in it; on a tie the oldest one (they are listed newest first).
    const sorted = [...list].sort((a, b) => richness(b.x) - richness(a.x) || b.i - a.i);
    const extras = sorted.slice(1).map((e) => e.x).filter(removable);
    if (!extras.length) continue;
    out.push({ key, keep: sorted[0].x, extras, amount: r2(sorted[0].x.amount), party: sorted[0].x.party || '', day: dayOf(sorted[0].x.at) });
  }
  return out.sort((a, b) => b.amount - a.amount || (a.day < b.day ? 1 : -1));
}

export function removeEntries(db, list) {
  const plain = new Set(); const pays = new Map(); const sets = new Set();
  for (const x of list || []) {
    if (!x.link) plain.add(x.id);
    else if (x.link.src === 'loan') { const [loanId, payId] = String(x.link.key).split(':'); if (payId) { if (!pays.has(loanId)) pays.set(loanId, new Set()); pays.get(loanId).add(payId); } }
    else if (x.link.src === 'split') sets.add(x.link.key);
  }
  let out = db;
  if (plain.size) out = { ...out, expenses: { ...out.expenses, txns: out.expenses.txns.filter((x) => !plain.has(x.id)) } };
  if (sets.size) out = { ...out, expenses: { ...out.expenses, settlements: (out.expenses.settlements || []).filter((s) => !sets.has(s.id)) } };
  if (pays.size) out = { ...out, loans: { ...(out.loans || {}), items: (out.loans?.items || []).map((l) => (pays.has(l.id) ? { ...l, payments: (l.payments || []).filter((p, i) => !pays.get(l.id).has(String(p.id || i))) } : l)) } };
  return out;
}

export function withoutDuplicatesOf(db, incoming) {
  const here = db?.expenses?.txns || [];
  const ids = new Set(here.map((x) => x && x.id));
  const prints = new Set(here.filter((x) => x && !x.splitId).map(fingerprint));
  const seen = new Set();
  return (incoming || []).filter((x) => {
    if (!x || ids.has(x.id) || x.splitId) return true;
    const f = fingerprint(x);
    if (prints.has(f) || seen.has(f)) return false;   // already here (or twice in the file) under another id
    seen.add(f);
    return true;
  });
}
