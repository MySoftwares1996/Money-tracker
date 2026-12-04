/**
 * Money that came in (or went out) in Daily Expenses is often a loan or shared bill being paid back. Matching the entry to that loan or
 * person makes it THE repayment: it becomes a payment on the loan, or a settlement of the shared bill, and the plain entry is removed -
 * the loan's own linked entry (src/links.js) moves the same money in the same account, so the bank balance does not change and the
 * money is never counted twice. Pure, tested in tests/suites/repay-match.mjs.
 *
 *   repaymentTargets(db, txn, now)        who this entry could be paying: [{ kind: 'shared'|'loan', person, loanId?, owed }], best match first
 *   repaymentCandidates(db, dir, now)     entries that could be a repayment: dir 'in' (income) or 'out' (spend), newest first
 *   adoptEntry(db, txnId, target)         { db, undo, owed, paid, left } the entry becomes the repayment (left < 0: paid more than was owed)
 *   undoAdopt(db, undo)                   the entry back, the payment or settlement gone
 */
import { balances as splitBalances } from './billSplit';
import { ledger, stateOf, makeLoan } from './loanCore';
import { dayKeyOf } from './screenTimeCore';

const r2 = (n) => Math.round(n * 100) / 100;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const WINDOW_DAYS = 90;

const accountIds = (db) => new Set((db?.expenses?.accounts || []).map((a) => a.id));
/** A transfer with only one account (money moved in from, or out to, nowhere you keep): it is money in (To only) or out (From only), as an income or a spend is. */
const oneSided = (x) => x.type === 'transfer' && (!!x.account !== !!x.toAccount);
const isPlain = (x) => !!x && !x.link && !x.splitId && num(x.amount) > 0 && (x.type === 'income' || x.type === 'spend' || oneSided(x));
/** True when the entry is money coming in. */
export const isIncoming = (x) => x.type === 'income' || (x.type === 'transfer' && !!x.toAccount && !x.account);
/** The account the money moved through. */
const accountOf = (x) => (x.type === 'transfer' ? x.account || x.toAccount : x.account);

/** Entries that could be a repayment: unlinked incomes (money in) or spends (money out) in a known account, newest first. */
export function repaymentCandidates(db, dir, now = new Date(), limit = 6) {
  const ids = accountIds(db);
  const want = dir === 'out' ? (x) => !isIncoming(x) : isIncoming;
  const since = now.getTime() - WINDOW_DAYS * 86400000;
  return (db?.expenses?.txns || []).filter((x) => isPlain(x) && want(x) && ids.has(accountOf(x)) && new Date(x.at).getTime() >= since)
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, limit);
}

/** What `person` still owes on shared bills (+) / what you owe them (-), from the bills and settlements. */
export function sharedBalanceOf(db, person) {
  const row = splitBalances(db?.expenses?.txns || [], db?.expenses?.settlements || []).find((r) => same(r.person, person));
  return row ? row.net : 0;
}

/** The people and loans an entry could be paying back: money in -> who owes you; money out -> whom you owe. The closest amount first. */
export function repaymentTargets(db, txn, now = new Date()) {
  if (!isPlain(txn)) return [];
  const incoming = isIncoming(txn);
  const out = [];
  for (const r of splitBalances(db?.expenses?.txns || [], db?.expenses?.settlements || [])) {
    if (incoming ? r.net > 0.005 : r.net < -0.005) out.push({ kind: 'shared', person: r.person, owed: r2(Math.abs(r.net)) });
  }
  for (const l of db?.loans?.items || []) {
    if (!l || (l.dir === 'borrowed') === incoming || stateOf(l, now) === 'settled') continue;
    const owed = ledger(makeLoan(l, l.id), dayKeyOf(now)).totalDue;
    if (owed > 0.005) out.push({ kind: 'loan', person: l.person, loanId: l.id, owed: r2(owed) });
  }
  const amt = num(txn.amount);
  return out.sort((a, b) => Math.abs(a.owed - amt) - Math.abs(b.owed - amt) || b.owed - a.owed);
}

/** 'in' (money came in) or 'out' (money went out), for the entry lists. */
export const repayDir = (incoming) => (incoming ? 'in' : 'out');

export function adoptEntry(db, txnId, target) {
  const txn = (db?.expenses?.txns || []).find((x) => x.id === txnId);
  if (!isPlain(txn) || !target) return { db, undo: null, owed: 0, paid: 0, left: 0 };
  const incoming = isIncoming(txn);
  const amount = r2(num(txn.amount));
  const id = `rp_${txn.id}`;
  let next = { ...db, expenses: { ...db.expenses, txns: (db.expenses.txns || []).filter((x) => x.id !== txn.id) } };
  let owed;
  if (target.kind === 'loan') {
    const items = db.loans?.items || [];
    const l = items.find((x) => x.id === target.loanId);
    if (!l) return { db, undo: null, owed: 0, paid: 0, left: 0 };
    owed = r2(ledger(makeLoan(l, l.id), dayKeyOf(new Date())).totalDue);
    const pay = { id, date: dayKeyOf(new Date(txn.at)), amount, note: txn.party ? `From Daily Expenses · ${txn.party}` : 'From Daily Expenses', ...(accountOf(txn) ? { account: accountOf(txn) } : {}) };
    next = { ...next, loans: { ...(db.loans || {}), items: items.map((x) => (x.id === l.id ? { ...x, payments: [...(x.payments || []), pay] } : x)) } };
    return { db: next, undo: { txn, loanId: l.id, payId: id }, owed, paid: amount, left: r2(owed - amount) };
  }
  owed = r2(Math.abs(sharedBalanceOf(db, target.person)));
  const row = { id, person: target.person, amount, dir: incoming ? 'in' : 'out', at: new Date(txn.at).toISOString(), ...(accountOf(txn) ? { account: accountOf(txn) } : {}) };
  next = { ...next, expenses: { ...next.expenses, settlements: [...(db.expenses.settlements || []), row] } };
  return { db: next, undo: { txn, settleId: id }, owed, paid: amount, left: r2(owed - amount) };
}

export function undoAdopt(db, undo) {
  if (!undo || !undo.txn) return db;
  const txns = db.expenses?.txns || [];
  let next = { ...db, expenses: { ...db.expenses, txns: txns.some((x) => x.id === undo.txn.id) ? txns : [...txns, undo.txn] } };
  if (undo.settleId) next = { ...next, expenses: { ...next.expenses, settlements: (next.expenses.settlements || []).filter((s) => s.id !== undo.settleId) } };
  if (undo.loanId) next = { ...next, loans: { ...(next.loans || {}), items: (next.loans?.items || []).map((l) => (l.id === undo.loanId ? { ...l, payments: (l.payments || []).filter((p) => p.id !== undo.payId) } : l)) } };
  return next;
}
