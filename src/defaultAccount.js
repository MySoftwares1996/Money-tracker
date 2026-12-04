/**
 * Which account the Add transaction screen starts with: the bank account used most (kind "bank", counting the latest 300 entries),
 * never a "(to pay)" account such as "Milk & Water (to pay)" or a credit card. Without any entry, the first bank account, then the
 * first account that is not a "to pay" one, then the first account. Pure. Returns an account id or null.
 */
const toPay = (a) => /\(\s*to pay\s*\)/i.test(String(a?.name || ''));

export function defaultAccountId(ex) {
  const accounts = (ex && ex.accounts) || [];
  if (!accounts.length) return null;
  const ok = accounts.filter((a) => !toPay(a));
  const banks = ok.filter((a) => (a.kind || 'bank') === 'bank');
  const pool = banks.length ? banks : ok.length ? ok : accounts;
  const counts = new Map(pool.map((a) => [a.id, 0]));
  for (const x of ((ex && ex.txns) || []).slice(-300)) {
    if (counts.has(x.account)) counts.set(x.account, counts.get(x.account) + 1);
  }
  let best = pool[0];
  for (const a of pool) if (counts.get(a.id) > counts.get(best.id)) best = a;
  return best.id;
}
