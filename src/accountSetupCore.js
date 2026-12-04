/**
 * Setting up accounts after a CSV import. A CSV carries each entry's account NAME only: no account type, no opening balance, no card
 * details, and no account that has no entries. So after an import every account is a plain bank with a balance made only of the
 * imported entries. This module guesses the type from the name where it is clear, and applies what the person typed in the "Set up
 * accounts" sheet: each account's type, and the balance it should show (the figure their old app shows). Pure, so it is tested.
 */
import { withBalance, targetFor, typedAmount } from './balanceCore';
import { accountSummaries, ALL_MONTHS } from './expenseFilter';
import { uid } from './storeCore';

export const ACCOUNT_KINDS = [['bank', 'Bank'], ['credit card', 'Credit card'], ['wallet', 'Wallet'], ['cash', 'Cash'], ['payable', 'To pay']];

/** The type a name suggests: 'credit card', 'wallet', 'cash', 'payable' (a bill still to pay) or 'bank' when nothing says otherwise. */
export function inferKind(name) {
  const n = String(name || '').toLowerCase();
  if (/\(to pay\)|\bto pay\b/.test(n)) return 'payable';
  if (/\bcash\b/.test(n)) return 'cash';
  if (/credit|\bcard\b|\bcc\b/.test(n)) return 'credit card';
  if (/\b(wallet|paytm|phonepe|gpay|google pay|amazon pay|mobikwik|freecharge)\b/.test(n)) return 'wallet';
  return 'bank';
}

/** db with the type guessed for every account still marked as a plain bank (a type the person chose is never changed). Returns { db, changed }. */
export function withGuessedKinds(db) {
  let changed = 0;
  const accounts = (db?.expenses?.accounts || []).map((a) => {
    if (a.kind && a.kind !== 'bank') return a;
    const k = inferKind(a.name);
    if (k === 'bank') return a;
    changed++;
    return { ...a, kind: k };
  });
  return { db: changed ? { ...db, expenses: { ...db.expenses, accounts } } : db, changed };
}

/**
 * The sheet's rows applied to db. `rows`: [{ id, kind, balance }] for existing accounts (`balance` is what is typed: '' leaves it alone;
 * for a credit card the amount owed) and [{ name, kind, balance }] with no id for accounts to add. Types are set first, then each balance
 * by moving the account's opening figure (src/balanceCore.js withBalance), so the entries stay as they are.
 */
export function applyAccountSetup(db, rows, now = new Date()) {
  let next = db;
  const accounts = (next.expenses.accounts || []).map((a) => {
    const r = rows.find((x) => x.id === a.id);
    return r && r.kind ? { ...a, kind: r.kind } : a;
  });
  next = { ...next, expenses: { ...next.expenses, accounts } };
  const current = {};
  for (const s of accountSummaries(next.expenses.accounts, next.expenses.txns || [], ALL_MONTHS)) current[s.id] = s.balance;
  for (const r of rows) {
    if (!r.id) continue;
    const amount = typedAmount(r.balance);
    if (amount == null) continue;
    const acct = next.expenses.accounts.find((a) => a.id === r.id);
    next = withBalance(next, r.id, current[r.id] ?? 0, targetFor(acct, amount), 'typed', now);
  }
  const have = new Set((next.expenses.accounts || []).map((a) => String(a.name).trim().toLowerCase()));
  const added = [];
  for (const r of rows) {
    const name = String(r.name || '').trim().replace(/\s+/g, ' ');
    if (r.id || !name || have.has(name.toLowerCase())) continue;
    have.add(name.toLowerCase());
    const kind = r.kind || inferKind(name);
    const amount = typedAmount(r.balance);
    added.push({ id: uid(), name, kind, opening: amount == null ? 0 : targetFor({ kind }, amount), ...(amount == null ? {} : { balanceAt: new Date(now).toISOString(), balanceFrom: 'typed' }) });
  }
  return added.length ? { ...next, expenses: { ...next.expenses, accounts: [...next.expenses.accounts, ...added] } } : next;
}
