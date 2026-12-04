/**
 * Bills shared with other people: what is MY spending. Pure, tested in tests/suites/own-share.mjs.
 *
 * A bill I paid and shared (shared = { with, paidBy: 'me', total, shares: { me, <person>... } }) is saved at the full amount, because that
 * is the money that left the account. Only my own share is my spending; the rest is money I will receive back from the others, an
 * asset (src/netWorthCore.js counts it under money lent, "(shared bills)"; src/billSplit.js balances() works out who owes what).
 * A bill someone else paid is already saved at my share.
 *
 *   ownAmount(x)   the amount that counts as MY spending: my share of a shared bill I paid, else the entry's amount
 *   ownRow(x)      the entry with that amount (the same object when nothing changes), for the screens that sum `amount`
 *   owedToMe(x)    what the others owe me for this bill (0 when not shared by me)
 */
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (n) => Math.round(n * 100) / 100;

export function ownAmount(x) {
  const s = x && x.shared;
  if (s && s.paidBy === 'me' && s.shares && Number.isFinite(Number(s.shares.me))) return r2(num(s.shares.me));
  return num(x && x.amount);
}

export function ownRow(x) {
  if (!x || !x.shared) return x;
  const own = ownAmount(x);
  return own === num(x.amount) ? x : { ...x, amount: own, fullAmount: num(x.amount) };
}

export function owedToMe(x) {
  const own = ownAmount(x);
  return x && x.shared && x.shared.paidBy === 'me' ? r2(Math.max(0, num(x.amount) - own)) : 0;
}
