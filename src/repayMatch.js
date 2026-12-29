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
 *   splitAcross(amount, loans)            one payment shared over several loans: oldest first, each up to what it owes, any extra on the last
 *   multiTarget(loans)                    the target that pays several loans at once ({ kind: 'multi', person, parts })
 */
import { balances as splitBalances } from './billSplit';
import { ledger, stateOf, makeLoan } from './loanCore';
import { dayKeyOf } from './screenTimeCore';
import { smsKey as smsKeyOf } from './sms';

/**
 * A bank-message entry that becomes a loan payment leaves Daily Expenses, and with it the fingerprint that told the message reader
 * "already in": the next read brought the same message back to review. Its fingerprints are kept in expenses.deletedSms instead
 * (the list the reader skips), and Undo takes them out again.
 */
const smsKeysOf = (x) => (x ? [...new Set([x.smsKey || (x.source === 'sms' ? smsKeyOf(x) : ''), ...(x.smsKeys || [])].filter(Boolean))] : []);
const MAX_REMEMBERED = 1500;
export function rememberHandled(db, txn) {
  const keys = smsKeysOf(txn);
  if (!keys.length) return db;
  const had = db.expenses?.deletedSms || [];
  return { ...db, expenses: { ...db.expenses, deletedSms: [...new Set([...had, ...keys])].slice(-MAX_REMEMBERED) } };
}
function forgetHandled(db, txn) {
  const keys = new Set(smsKeysOf(txn));
  if (!keys.size || !db.expenses?.deletedSms) return db;
  return { ...db, expenses: { ...db.expenses, deletedSms: db.expenses.deletedSms.filter((k) => !keys.has(k)) } };
}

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
    if (owed > 0.005) out.push({ kind: 'loan', person: l.person, loanId: l.id, owed: r2(owed), start: l.start || '' });
  }
  const amt = num(txn.amount);
  return out.sort((a, b) => Math.abs(a.owed - amt) - Math.abs(b.owed - amt) || b.owed - a.owed);
}

/** 'in' (money came in) or 'out' (money went out), for the entry lists. */
export const repayDir = (incoming) => (incoming ? 'in' : 'out');

/**
 * One payment over several loans, oldest loan first: each takes what it owes until the money runs out; money left after every loan is
 * cleared goes on the last one (paid more than owed). Loans the money does not reach get nothing and are left out.
 * loans: [{ loanId, owed, start?, person }] -> [{ ...loan, pay }]
 */
export function splitAcross(amount, loans = []) {
  let left = r2(num(amount));
  const order = [...loans].filter((l) => l && l.loanId).sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')) || num(b.owed) - num(a.owed));
  const out = [];
  order.forEach((l, i) => {
    if (left <= 0.004) return;
    const last = i === order.length - 1;
    const pay = last ? left : Math.min(left, r2(num(l.owed)));
    if (pay <= 0.004) return;
    out.push({ ...l, pay: r2(pay) });
    left = r2(left - pay);
  });
  return out;
}

/** The target for "these loans together": the person when it is one, else "N people". */
export function multiTarget(loans = []) {
  const people = [...new Set(loans.map((l) => String(l.person || '').trim()).filter(Boolean))];
  const owed = r2(loans.reduce((n, l) => n + num(l.owed), 0));
  return { kind: 'multi', person: people.length === 1 ? people[0] : `${people.length} people`, owed, parts: loans.map((l) => ({ loanId: l.loanId, person: l.person, owed: l.owed, start: l.start || '' })) };
}

/** Which loans start ticked in "Several loans": every loan of the person named in the entry, else of the best match. */
export function firstPicks(loans = [], party = '') {
  const by = (p) => loans.filter((l) => same(l.person, p)).map((l) => l.loanId);
  const named = party ? by(party) : [];
  if (named.length) return named;
  return loans.length ? by(loans[0].person) : [];
}

export function adoptEntry(db, txnId, target) {
  const txn = (db?.expenses?.txns || []).find((x) => x.id === txnId);
  if (!isPlain(txn) || !target) return { db, undo: null, owed: 0, paid: 0, left: 0 };
  const incoming = isIncoming(txn);
  const amount = r2(num(txn.amount));
  const id = `rp_${txn.id}`;
  let next = rememberHandled({ ...db, expenses: { ...db.expenses, txns: (db.expenses.txns || []).filter((x) => x.id !== txn.id) } }, txn);
  let owed;
  if (target.kind === 'multi') {
    const items = db.loans?.items || [];
    const today = dayKeyOf(new Date());
    // What each loan owes now (not when it was picked), then the money shared out oldest first.
    const live = (target.parts || []).map((p) => {
      const l = items.find((x) => x.id === p.loanId);
      return l ? { ...p, owed: r2(ledger(makeLoan(l, l.id), today).totalDue) } : null;
    }).filter(Boolean);
    if (!live.length) return { db, undo: null, owed: 0, paid: 0, left: 0 };
    const shares = splitAcross(amount, live);
    const date = dayKeyOf(new Date(txn.at));
    const note = txn.party ? `From Daily Expenses · ${txn.party}` : 'From Daily Expenses';
    const pays = shares.map((sh, i) => ({ loanId: sh.loanId, payId: `${id}_${i + 1}`, amount: sh.pay }));
    next = { ...next, loans: { ...(db.loans || {}), items: items.map((x) => {
      const mine = pays.filter((p) => p.loanId === x.id);
      if (!mine.length) return x;
      return { ...x, payments: [...(x.payments || []), ...mine.map((p) => ({ id: p.payId, date, amount: p.amount, note, ...(accountOf(txn) ? { account: accountOf(txn) } : {}) }))] };
    }) } };
    owed = r2(live.reduce((n, l) => n + l.owed, 0));
    return { db: next, undo: { txn, loanPays: pays.map(({ loanId, payId }) => ({ loanId, payId })) }, owed, paid: amount, left: r2(owed - amount), shares };
  }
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
  let next = forgetHandled({ ...db, expenses: { ...db.expenses, txns: txns.some((x) => x.id === undo.txn.id) ? txns : [...txns, undo.txn] } }, undo.txn);
  if (undo.settleId) next = { ...next, expenses: { ...next.expenses, settlements: (next.expenses.settlements || []).filter((s) => s.id !== undo.settleId) } };
  if (Array.isArray(undo.loanPays) && undo.loanPays.length) {
    const drop = new Set(undo.loanPays.map((p) => p.payId));
    next = { ...next, loans: { ...(next.loans || {}), items: (next.loans?.items || []).map((l) => ((l.payments || []).some((p) => drop.has(p.id)) ? { ...l, payments: l.payments.filter((p) => !drop.has(p.id)) } : l)) } };
  }
  if (undo.loanId) next = { ...next, loans: { ...(next.loans || {}), items: (next.loans?.items || []).map((l) => (l.id === undo.loanId ? { ...l, payments: (l.payments || []).filter((p) => p.id !== undo.payId) } : l)) } };
  return next;
}

/**
 * Whether Add transaction asks "Is this a loan?" for this entry. It showed for every entry, even a ₹250 tea. Now: when a loan is
 * already picked, the category or payee speaks of a loan, the payee is someone a loan or shared bill is open with, or the amount is
 * ₹1,000 or more. A small payment to a shop does not ask. Pure: tested in tests/suites/browser-test-fixes.mjs.
 */
const LOANISH = /\bloans?\b|\blend|\blent\b|borrow|repa(y|id)|\bemi\b|udhar|hand ?loan|settle|paid back|pay back/i;
const keyOf = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
export function loanPromptWanted({ amount = 0, party = '', category = '', main = '', picked = null, targets = [] } = {}) {
  if (picked) return true;
  if (LOANISH.test([category, main, party].filter(Boolean).join(' '))) return true;
  const who = keyOf(party);
  if (who && (targets || []).some((x) => { const p = keyOf(x.person); return p && (p === who || p.split(' ')[0] === who.split(' ')[0]); })) return true;
  return Number(amount) >= 1000;
}
