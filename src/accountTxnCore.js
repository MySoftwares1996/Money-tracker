/**
 * The entries that belong to one account (Daily Expenses > Manage > tap an account): every entry that took money out of it, put money
 * into it (a transfer's other end too), with the effect on the account's balance. Pure; tested in tests/suites/account-txn.mjs.
 */
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (n) => Math.round(n * 100) / 100;
const dayEdge = (v, end) => { const d = new Date(v); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0).getTime(); };

/** How an entry moves this account's balance: +amount in, −amount out, 0 when it does not touch it. */
export function effectOn(x, accountId) {
  if (!x || !accountId) return 0;
  const amt = num(x.amount);
  if (x.type === 'transfer') return (x.toAccount === accountId ? amt : 0) - (x.account === accountId ? amt : 0);
  if (x.account !== accountId) return 0;
  return x.type === 'income' ? amt : -amt;
}

/**
 * The account's entries, newest first, each with `effect`. f: { kind: 'all' | 'in' | 'out' | 'spend' | 'payment', from, to (dates),
 * query (text in the party, category, note or tags) }. Entries waiting for review (unconfirmed) are left out, like everywhere else.
 */
export function accountTransactions(txns, accountId, f = {}) {
  const from = f.from ? dayEdge(f.from, false) : null;
  const to = f.to ? dayEdge(f.to, true) : null;
  const q = String(f.query || '').trim().toLowerCase();
  const kind = f.kind || 'all';
  const rows = [];
  for (const x of txns || []) {
    if (!x || x.needsReview) continue;
    const effect = effectOn(x, accountId);
    if (!effect) continue;
    const at = new Date(x.at).getTime();
    if (from != null && at < from) continue;
    if (to != null && at > to) continue;
    if (kind === 'in' && effect <= 0) continue;
    if (kind === 'out' && effect >= 0) continue;
    if (kind === 'spend' && x.type !== 'spend') continue;
    if (kind === 'payment' && !(x.type === 'transfer' && x.toAccount === accountId)) continue;
    if (q) {
      const hay = [x.party, x.category, x.main, x.sub, x.note, ...(x.tags || [])].map((v) => String(v ?? '').toLowerCase()).join(' ');
      if (!hay.includes(q)) continue;
    }
    rows.push({ ...x, effect: r2(effect) });
  }
  return rows.sort((a, b) => new Date(b.at) - new Date(a.at));
}

/** The rows grouped by month, newest first: [{ key: '2026-11', title: 'November 2026', rows }]. */
export function groupByMonth(rows) {
  const out = [];
  for (const x of rows || []) {
    const d = new Date(x.at);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    let g = out.find((o) => o.key === key);
    if (!g) { g = { key, title: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }), rows: [] }; out.push(g); }
    g.rows.push(x);
  }
  return out;
}

/** Money in and out of the account in a month (mk 'YYYY-MM'; default: the current one): { inflow, outflow }. */
export function monthFlow(txns, accountId, mk, now = new Date()) {
  const key = mk || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let inflow = 0; let outflow = 0;
  for (const x of accountTransactions(txns, accountId)) {
    const d = new Date(x.at);
    if (`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` !== key) continue;
    if (x.effect > 0) inflow += x.effect; else outflow -= x.effect;
  }
  return { inflow: r2(inflow), outflow: r2(outflow) };
}

