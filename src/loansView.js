/**
 * What the Loans screens show, worked out from the saved data (pure, tested): the four tabs.
 *   Overview      net position, due soon, who owes you, what you owe, the last six months
 *   Receivables   what others owe you: loans you gave, and shared bills they owe
 *   Payables      what you owe: loans you took, shared bills you owe, and what is owed on each credit card
 *   Transactions  every money movement of the loans and shared bills, newest first
 * "I will get" = loans given + shared bills others owe; "I have to pay" = loans taken + shared bills you owe + every credit card's amount owed.
 */
import { ledger, stateOf, makeLoan } from './loanCore';
import { balances as sharedBalances } from './billSplit';
import { accountSummaries, ALL_MONTHS } from './expenseFilter';
import { cardAccountInfo, isCreditCardAccount } from './cardAccountCore';
import { dayKeyOf, parseKey } from './screenTimeCore';
import { emiPlan } from './loanEmiCore';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const days = (a, b) => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86400000);
const dayOfIso = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? dayKeyOf(d) : ''; };

/** How much of the loan is paid back, 0 to 1: what was paid against what was paid plus what is still due (null when nothing has been paid yet). */
export function repaidShare(g) {
  const paid = Number(g && g.paid) || 0; const due = Number(g && g.totalDue) || 0;
  return paid > 0 && paid + due > 0 ? Math.min(1, Math.round((paid / (paid + due)) * 1000) / 1000) : null;
}

/** One loan as a row: { kind: 'loan', id, person, dir: 'lent' | 'borrowed', amount (principal + interest still due), state, due, daysToDue (negative: late) }. */
function loanRow(loan, now) {
  const today = dayKeyOf(now);
  const l = makeLoan(loan, loan.id);
  const st = stateOf(l, now);
  const g = ledger(l, today);
  // A fixed-EMI loan is late when an EMI is past its day, and due soon when the next one is within a week (its own due date still counts too).
  const plan = st === 'settled' ? null : emiPlan(l, today, g.totalDue);
  let state = st;
  if (plan && plan.next && state !== 'overdue') state = plan.lateDays > 0 ? 'overdue' : plan.daysToNext <= 7 ? 'due-soon' : state;
  return { kind: 'loan', id: l.id, person: l.person, dir: l.dir, repaid: repaidShare(g), amount: g.totalDue, principal: g.outstanding, interest: g.interestDue, state, due: l.due || '', daysToDue: l.due ? days(today, l.due) : null, start: l.start, ...(plan ? { emiPlan: plan } : {}) };
}

/** The loan's money movements: the money given or taken, then each repayment. `amount` is signed for YOUR money: + came in, - went out. */
export function loanFlows(loan) {
  const l = makeLoan(loan, loan.id); const lent = l.dir !== 'borrowed'; const out = [];
  if (l.start && l.principal > 0) out.push({ key: `loan:${l.id}`, at: l.start, person: l.person, label: lent ? 'You lent' : 'You borrowed', amount: lent ? -l.principal : l.principal, loanId: l.id });
  (Array.isArray(l.payments) ? l.payments : []).forEach((p, i) => {
    const a = Number(p && p.amount) || 0;
    if (a > 0 && p.date) out.push({ key: `loan:${l.id}:${(p && p.id) || i}`, at: p.date, person: l.person, label: lent ? 'Paid back to you' : 'You paid back', amount: lent ? a : -a, loanId: l.id });
  });
  return out;
}

/** The shared bills' movements: settlements are money, a bill someone owes (or you owe) is shown without an amount that moves (`amount` 0, `owed` set). */
export function sharedFlows(db) {
  const out = [];
  for (const st of db?.expenses?.settlements || []) {
    const a = Number(st && st.amount) || 0;
    if (!st || a <= 0 || !st.person) continue;
    out.push({ key: `settle:${st.id}`, at: dayOfIso(st.at), person: st.person, label: st.dir === 'out' ? 'You paid (settled)' : 'Paid you (settled)', amount: st.dir === 'out' ? -a : a });
  }
  for (const x of db?.expenses?.txns || []) {
    const s = x && x.shared;
    if (!s || !Array.isArray(s.with) || !s.shares || x.needsReview) continue;
    if (s.paidBy === 'me') for (const p of s.with) { const v = Number(s.shares[p]) || 0; if (v > 0) out.push({ key: `bill:${x.id}:${p}`, at: dayOfIso(x.at), person: p, label: 'Shared bill · owes you', amount: 0, owed: r2(v) }); }
    else if (s.paidBy) { const v = Number(s.shares.me) || 0; if (v > 0) out.push({ key: `bill:${x.id}`, at: dayOfIso(x.at), person: s.paidBy, label: 'Shared bill · you owe', amount: 0, owed: r2(v) }); }
  }
  return out;
}

/** Everything the four tabs need. */
export function loansView(db, now = new Date()) {
  const today = dayKeyOf(now);
  const items = (db?.loans?.items || []).filter(Boolean);
  const rows = items.map((l) => loanRow(l, now));
  const open = rows.filter((r) => r.state !== 'settled');
  const receivable = open.filter((r) => r.dir !== 'borrowed').map((r) => ({ ...r }));
  const payable = open.filter((r) => r.dir === 'borrowed').map((r) => ({ ...r }));
  // Shared bills: who owes you / whom you owe.
  for (const b of sharedBalances(db?.expenses?.txns || [], db?.expenses?.settlements || [])) {
    const row = { kind: 'shared', person: b.person, amount: r2(Math.abs(b.net)), state: 'running', due: '', daysToDue: null };
    if (b.net > 0) receivable.push(row); else payable.push(row);
  }
  // Credit cards: what is owed on each (the card's own figure, as the Accounts tab shows it).
  const txns = db?.expenses?.txns || [];
  const cards = [];
  for (const a of accountSummaries(db?.expenses?.accounts || [], txns, ALL_MONTHS)) {
    if (!isCreditCardAccount(a)) continue;
    const info = cardAccountInfo(a, a.balance, now, txns);
    if (!info || !(info.owed > 0.004)) continue;
    cards.push({ kind: 'card', id: a.id, person: a.name, last4: a.last4 || '', amount: r2(info.owed), due: info.due ? dayKeyOf(info.due) : '', daysToDue: info.due ? info.daysToDue : null, state: info.due && info.daysToDue <= 3 ? 'due-soon' : 'running' });
  }
  cards.sort((a, b) => b.amount - a.amount);
  const get = r2(receivable.reduce((s, r) => s + r.amount, 0));
  const loanPay = r2(payable.reduce((s, r) => s + r.amount, 0));
  const cardPay = r2(cards.reduce((s, r) => s + r.amount, 0));
  const pay = r2(loanPay + cardPay);
  const order = { overdue: 0, 'due-soon': 1, running: 2 };
  const sortRows = (list) => [...list].sort((a, b) => (order[a.state] ?? 3) - (order[b.state] ?? 3) || (a.due || '9999').localeCompare(b.due || '9999') || b.amount - a.amount);
  const dueSoon = sortRows([...receivable, ...payable].filter((r) => r.kind === 'loan' && (r.state === 'overdue' || r.state === 'due-soon')));
  // Who: people with amounts (a person with several loans is one line), and the largest amount for the bars.
  const group = (list) => { const m = new Map(); for (const r of list) m.set(r.person, r2((m.get(r.person) || 0) + r.amount)); return [...m.entries()].map(([person, amount]) => ({ person, amount })).sort((a, b) => b.amount - a.amount); };
  const whoOwes = group(receivable);
  // "ICICI card" stays "ICICI card" (it was "ICICI card · card"); a name without the word gets " · card" so it reads as a card.
  const youOwe = [...cards.map((c) => ({ person: /\bcard\b/i.test(String(c.person)) ? String(c.person) : `${c.person} · card`, amount: c.amount })), ...group(payable)].sort((a, b) => b.amount - a.amount);
  // Money movements (loans + shared bills), newest first, and the six months for the bars.
  const flows = [...items.flatMap(loanFlows), ...sharedFlows(db)].filter((f) => f.at).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const inn = r2(flows.filter((f) => f.at.slice(0, 7) === mk && f.amount > 0).reduce((s, f) => s + f.amount, 0));
    const out = r2(flows.filter((f) => f.at.slice(0, 7) === mk && f.amount < 0).reduce((s, f) => s - f.amount, 0));
    months.push({ mk, label: d.toLocaleDateString('en-IN', { month: 'short' }).slice(0, 3), in: inn, out });
  }
  return {
    today, receivable: sortRows(receivable), payable: sortRows(payable), cards, flows, months, dueSoon, whoOwes, youOwe,
    totals: { get, pay, loanPay, cardPay, net: r2(get - pay), people: new Set(receivable.map((r) => r.person)).size, payLoans: payable.length, payCards: cards.length },
  };
}

/** The words under a row: "I gave · to get", "Late by 10 days", "Pay by 31 Jan 2027 (62 days left)". */
export function rowWords(r) {
  if (r.kind === 'card') return { top: `Credit card${r.last4 ? ` ••${r.last4}` : ''}${r.due ? ` · Due ${parseKey(r.due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} (${r.daysToDue === 0 ? 'today' : `${r.daysToDue} days left`})` : ''}`, bottom: '', late: r.state === 'due-soon' };
  if (r.kind === 'shared') return { top: r.dir === 'borrowed' ? 'Shared bills · you owe' : 'Shared bills · will pay you', bottom: '', late: false };
  const lent = r.dir !== 'borrowed';
  if (r.emiPlan) return emiWords(r);
  const top = lent ? 'I gave · to get' : 'I took · to pay';
  if (!r.due) return { top, bottom: r.state === 'settled' ? 'Settled' : (lent ? '' : 'No date'), late: false };
  const late = r.daysToDue < 0;
  const dmy = parseKey(r.due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const bottom = lent
    ? (late ? `Late by ${Math.abs(r.daysToDue)} days` : r.daysToDue === 0 ? 'Due today' : `Due ${dmy} (${r.daysToDue} days left)`)
    : (r.daysToDue === 0 ? 'Pay by today' : late ? `Late by ${Math.abs(r.daysToDue)} days` : `Pay by ${dmy} (${r.daysToDue} days left)`);
  return { top, bottom, late };
}

const shortDay = (k) => parseKey(k).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
/** A fixed-EMI loan's words: "₹3,000 every 5th" and "Next EMI 5 Jan · 2 of 4 paid" / "EMI late by 22 days · 1 of 4 paid". `top` carries the
 *  EMI amount as a number (emi) for the screen to write as money. */
export function emiWords(r) {
  const p = r.emiPlan;
  const v = p.day % 100;
  const nth = `${p.day}${v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][p.day % 10] || 'th'}`;
  const count = p.months ? `${p.paid} of ${p.months} paid` : `${p.paid} paid`;
  const top = `every ${nth}`;
  if (!p.next) return { top, emi: p.emi, bottom: `All EMIs paid · ${count}`, late: false };
  if (p.lateDays > 0) return { top, emi: p.emi, bottom: `${p.missed > 1 ? `${p.missed} EMIs late` : `EMI late by ${p.lateDays} day${p.lateDays === 1 ? '' : 's'}`} · ${count}`, late: true };
  return { top, emi: p.emi, bottom: `${p.daysToNext === 0 ? 'EMI due today' : `Next EMI ${shortDay(p.next)}`} · ${count}`, late: false };
}
