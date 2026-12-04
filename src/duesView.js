/**
 * Everything you still have to pay, for Home: credit cards (what is owed on each), bills payable (accounts like Milk & Water that you pay later,
 * and shared bills you owe) and loans you took. Pure data; the totals are the ones the Loans tool shows.
 */
import { loansView } from './loansView';
import { accountSummaries, ALL_MONTHS } from './expenseFilter';
import { DUES_ACCOUNT } from './links';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** { cards, bills, loans: [{ id, name, amount }], totals: { cards, bills, loans, all } }; the lists are largest first, zero amounts left out. */
export function duesView(db, now = new Date()) {
  const v = loansView(db, now);
  const cards = v.cards.filter((c) => c.amount > 0.004).map((c) => ({ id: c.id, name: c.person, amount: c.amount }));
  const bills = [];
  for (const a of accountSummaries(db?.expenses?.accounts || [], db?.expenses?.txns || [], ALL_MONTHS)) {
    if (a.kind === 'payable' && a.balance < -0.004) bills.push({ id: a.id, name: a.id === DUES_ACCOUNT.id ? 'Milk & Water' : a.name, amount: r2(-a.balance) });
  }
  for (const r of v.payable) if (r.kind === 'shared' && r.amount > 0.004) bills.push({ id: `shared_${r.person}`, name: `${r.person} (shared bill)`, amount: r.amount });
  const loans = v.payable.filter((r) => r.kind === 'loan').map((r) => ({ id: r.id, name: r.person, amount: r.amount }));
  const by = (a, b) => b.amount - a.amount;
  cards.sort(by); bills.sort(by); loans.sort(by);
  const sum = (l) => r2(l.reduce((s, x) => s + x.amount, 0));
  const totals = { cards: sum(cards), bills: sum(bills), loans: sum(loans) };
  return { cards, bills, loans, totals: { ...totals, all: r2(totals.cards + totals.bills + totals.loans) } };
}
