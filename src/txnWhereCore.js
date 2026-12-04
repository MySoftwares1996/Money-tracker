import { isAhead } from './dayAhead';
/**
 * What a Transactions row says about an entry besides its title (pure, tested in tests/suites/txn-where.mjs):
 *  - countState(x, now): is it counted in the totals? { state: 'counted' | 'off' | 'planned' | null, reason }
 *  - whereOf(x, accounts): where the money moved: { kind: 'card' | 'bank' | 'cash' | 'transfer', text }
 */
const nameOf = (accounts, id) => {
  const a = (accounts || []).find((y) => y && y.id === id);
  return a ? String(a.name || a.label || '').trim() : '';
};
const kindOfName = (name) => (/cash|wallet/i.test(name) ? 'cash' : /card|credit/i.test(name) ? 'card' : 'bank');

export function countState(x, now = Date.now()) {
  if (!x) return { state: null, reason: '' };
  if (x.type === 'transfer') {
    const tags = Array.isArray(x.tags) ? x.tags.map((t) => String(t).toLowerCase()) : [];
    return { state: 'off', reason: tags.includes('card payment') ? 'card payment' : 'transfer' };
  }
  if (x.type !== 'spend') return { state: null, reason: '' };
  if (isAhead(x.at, now)) return { state: 'planned', reason: '' };
  if (x.isExpense === false) return { state: 'off', reason: Array.isArray(x.tags) && x.tags.map((t) => String(t).toLowerCase()).includes('card payment') ? 'card payment' : 'you marked it' };
  return { state: 'counted', reason: '' };
}

export function whereOf(x, accounts) {
  if (!x) return null;
  if (x.type === 'transfer') {
    const from = nameOf(accounts, x.account); const to = nameOf(accounts, x.toAccount);
    if (!from && !to) return null;
    return { kind: 'transfer', text: `${from || '?'} → ${to || '?'}` };
  }
  const n = nameOf(accounts, x.account);
  if (!n) return null;
  return { kind: kindOfName(n), text: n };
}
