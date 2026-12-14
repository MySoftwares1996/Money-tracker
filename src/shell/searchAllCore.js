/**
 * Dashboard search: one box that looks through expenses, loans, accounts & cards and investments together. Pure.
 *
 *   searchAll({ txns, loans, accounts, holdings, categories }, query, { max }) ->
 *     [{ key: 'expenses' | 'loans' | 'accounts' | 'investments', title, rows: [{ id, title, sub, amount, item, kind }] }]  (groups with rows only)
 *
 * A query matches when every word in it is found somewhere in the item (name, category, note, tags, the amount as typed).
 */
const low = (v) => String(v == null ? '' : v).toLowerCase();
const words = (q) => low(q).trim().split(/\s+/).filter(Boolean);
const hits = (hay, ws) => ws.every((w) => hay.includes(w));
const amountText = (n) => { const a = Math.abs(Number(n) || 0); return a ? `${a} ${Math.round(a)}` : ''; };

export function searchAll({ txns = [], loans = [], accounts = [], holdings = {}, categories = [] } = {}, query = '', { max = 8 } = {}) {
  const ws = words(query);
  if (!ws.length || low(query).trim().length < 2) return [];
  const groups = [];

  const ex = (txns || []).filter((x) => x && !x.needsReview)
    .filter((x) => hits(low([x.party, x.category, x.main, x.sub, x.superSub, x.note, (x.tags || []).join(' '), amountText(x.amount)].join(' ')), ws))
    .sort((a, b) => new Date(b.at) - new Date(a.at));
  if (ex.length) groups.push({ key: 'expenses', title: 'Expenses', count: ex.length, rows: ex.slice(0, max).map((x) => ({ id: x.id, kind: 'txn', item: x, title: x.party || x.category || 'Entry', sub: [x.category, x.at ? String(x.at).slice(0, 10) : ''].filter(Boolean).join(' · '), amount: (x.type === 'income' ? 1 : -1) * Math.abs(Number(x.amount) || 0) })) });

  const ln = (loans || []).filter((l) => l && hits(low([l.person, l.note, l.dir === 'lent' ? 'lent loan given' : 'borrowed loan taken', amountText(l.principal)].join(' ')), ws));
  if (ln.length) groups.push({ key: 'loans', title: 'Loans', count: ln.length, rows: ln.slice(0, max).map((l) => ({ id: l.id, kind: 'loan', item: l, title: l.person || 'Loan', sub: l.dir === 'lent' ? 'You lent' : 'You borrowed', amount: Number(l.principal) || 0 })) });

  const ac = (accounts || []).filter((a) => a && hits(low([a.name, a.kind, a.bank, a.last4, /credit/i.test(a.kind || '') ? 'card credit' : 'account bank'].join(' ')), ws));
  if (ac.length) groups.push({ key: 'accounts', title: 'Accounts & cards', count: ac.length, rows: ac.slice(0, max).map((a) => ({ id: a.id, kind: 'account', item: a, title: a.name || 'Account', sub: /credit/i.test(a.kind || '') ? 'Credit card' : (a.kind || 'Account') })) });

  const inv = [];
  for (const cat of categories || []) {
    for (const h of (holdings && holdings[cat.id]) || []) {
      const title = h[cat.titleKey] || h.name || h.scheme || h.description || cat.label;
      if (hits(low([title, h.symbol, h.scheme, h.metal, h.location, h.notes, cat.label].join(' ')), ws)) inv.push({ id: h.id, kind: 'holding', item: h, catId: cat.id, title: String(title), sub: cat.label });
    }
  }
  if (inv.length) groups.push({ key: 'investments', title: 'Investments', count: inv.length, rows: inv.slice(0, max) });
  return groups;
}
