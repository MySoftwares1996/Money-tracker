/**
 * Credit cards kept as Daily Expenses accounts (the Cards tool is separate and untouched). Pure, tested in tests/suites/card-accounts.mjs.
 *
 * A card account may carry:  creditLimit  (total limit, ₹)  ·  availableCredit (what was available, ₹)  ·  availableAsOf ('YYYY-MM-DD')
 *                            or, instead of the available credit, owedMode 'outstanding' with outstandingAsOf (the OUTSTANDING on the statement's
 *                            closing date, ₹; availableAsOf is then that closing date, and the limit is optional)
 *                            statementDay (1-31)  ·  dueDay (1-31)  ·  paidDue ('YYYY-MM-DD': the due date of a bill that is already paid)
 * The amount to pay is  limit - available  on that date, then every entry on the card AFTER that date counts: spends add to it,
 * payments into the card take it off (entries on or before the date are already inside the available credit).
 * Without a limit and a date the card keeps working as an ordinary account (balance from its opening balance and entries).
 *
 *   creditSetup(a)                  { limit, available, asOf } or null
 *   cardAccountInfo(a, balance, now) what the screens show: { owed, limit, available, statement, due, daysToStatement, daysToDue }
 *   cardDueReminders(accounts, now)  9 am notifications 3 and 2 days before the due date and on it, and an ALARM the day before (the last day to pay in time), while something is to pay
 */
import { cleanDay, dueAfter, daysBetween } from './cardPlanCore';

const r2 = (n) => Math.round(n * 100) / 100;
const num = (v) => { const n = Number(String(v ?? '').replace(/[, ₹]/g, '')); return Number.isFinite(n) ? n : NaN; };

export const isCreditCardAccount = (a) => /credit/i.test(String(a?.kind || ''));
export const isDayKey = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

/** The limit set-up of a card account, or null when it has none (then the account is an ordinary one). */
export function creditSetup(a) {
  if (!isCreditCardAccount(a)) return null;
  const limit = num(a.creditLimit);
  // "Outstanding as on the closing date": the amount owed on that day is typed directly; the limit is optional (then `limitKnown` is false).
  const outstanding = num(a.outstandingAsOf);
  if (a.owedMode === 'outstanding') {
    if (String(a.outstandingAsOf ?? '').trim() === '' || !Number.isFinite(outstanding) || outstanding < 0 || !isDayKey(a.availableAsOf)) return null;   // a blank amount is not 0
    const lim = limit > 0 ? Math.max(limit, outstanding) : outstanding;
    return { limit: r2(lim), available: r2(lim - outstanding), asOf: a.availableAsOf, limitKnown: limit > 0, outstanding: r2(outstanding) };
  }
  const available = num(a.availableCredit);
  if (!(limit > 0) || !Number.isFinite(available) || available < 0 || !isDayKey(a.availableAsOf)) return null;
  return { limit: r2(limit), available: r2(Math.min(available, limit)), asOf: a.availableAsOf };
}

/** Whether an entry is a credit card payment: a transfer into a credit card account (marked or not), or one made from a card's "payment received" message. */
export function isBillPayment(x, accounts = []) {
  if (!x || x.type !== 'transfer') return false;
  if (x.billPay || x.cardPay) return true;
  const to = (accounts || []).find((a) => a.id === x.toAccount);
  return !!to && isCreditCardAccount(to);
}

/** The local day of an entry as 'YYYY-MM-DD'. */
export function dayKeyOfIso(iso) {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
}

/** Whether an entry counts toward the card's amount to pay: only the days AFTER the "available credit as on" date. */
export const countsAfter = (setup, iso) => !setup || dayKeyOfIso(iso) > setup.asOf;

const keyOfDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ---------- the statement day, month by month ---------- */

const midnightOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dateOfMonth = (y, m, day) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
const monthKey = (y, m) => { const d = new Date(y, m, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const isMonthKey = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s || ''));

/**
 * The statement day that applies to the statement of month `m` (0-11) of `y`. A card can say "from this month on the statement is on day N"
 * (statementFrom 'YYYY-MM', statementDay N) and keep the day it had before (statementDayBefore) for the months until then: past statements are
 * not rewritten. Without both, one day for every month. A day a short month lacks (31 in April) is that month's last day.
 */
export function statementDayIn(a, y, m) {
  const sd = cleanDay(a?.statementDay);
  const before = cleanDay(a?.statementDayBefore);
  if (!isMonthKey(a?.statementFrom) || !before) return sd;
  return monthKey(y, m) >= a.statementFrom ? sd : before;
}

/** The statement date of month `m` of `y` for this card (m may run past 11 or below 0). */
export function statementIn(a, y, m) {
  const d = new Date(y, m, 1);
  return dateOfMonth(d.getFullYear(), d.getMonth(), statementDayIn(a, d.getFullYear(), d.getMonth()));
}

/** The first statement date on or after `now`. */
export function nextStatementFor(a, now = new Date()) {
  const t = midnightOf(now);
  const here = statementIn(a, t.getFullYear(), t.getMonth());
  return here >= t ? here : statementIn(a, t.getFullYear(), t.getMonth() + 1);
}

/** The latest statement date on or before `now`. */
export function lastStatementFor(a, now = new Date()) {
  const t = midnightOf(now);
  const here = statementIn(a, t.getFullYear(), t.getMonth());
  return here <= t ? here : statementIn(a, t.getFullYear(), t.getMonth() - 1);
}

/** The next due date that is today or later: the bill of the last statement if it is still to be paid, else the one of the coming statement. */
export function nextDueFor(a, dd, now = new Date()) {
  const t = midnightOf(now);
  const next = nextStatementFor(a, t);
  const last = statementIn(a, next.getFullYear(), next.getMonth() - 1);
  const lastDue = dueAfter(last, dd);
  return lastDue >= t ? lastDue : dueAfter(next, dd);
}

/** The next due date still to be paid: the next one by the two days, skipping a due date marked as already paid (`paidDue`). */
export function nextUnpaidDue(a, sd, dd, now = new Date()) {
  let due = nextDueFor(a, dd, now);
  const paid = isDayKey(a?.paidDue) ? a.paidDue : '';
  for (let i = 0; paid && keyOfDate(due) <= paid && i < 4; i += 1) due = nextDueFor(a, dd, new Date(due.getFullYear(), due.getMonth(), due.getDate() + 1));
  return due;
}

/**
 * The question to ask when a card is first set up: the bill of the LAST statement is still ahead (its due date has not come), and the app
 * cannot know whether it is paid. { due: Date, next: Date } (due = that bill's due date, next = the one after it) or null when there is no question.
 */
export function dueChoice(a, now = new Date()) {
  const sd = cleanDay(a?.statementDay); const dd = cleanDay(a?.dueDay);
  if (!sd || !dd) return null;
  const candidate = nextDueFor(a, dd, now);
  const coming = dueAfter(nextStatementFor(a, now), dd);
  if (keyOfDate(candidate) === keyOfDate(coming)) return null;       // the next due date is the coming statement's: nothing to ask
  return { due: candidate, next: coming, paid: isDayKey(a?.paidDue) && keyOfDate(candidate) <= a.paidDue };
}

const clampDate = (y, m, day) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
/** The latest statement date on or before today. */
export function lastStatementDate(sd, now = new Date()) {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const here = clampDate(t.getFullYear(), t.getMonth(), sd);
  return here <= t ? here : clampDate(t.getFullYear(), t.getMonth() - 1, sd);
}

/**
 * The BILL of the last statement, as a credit card statement works: its amount is what was owed on the statement day. Spends after that day
 * belong to the NEXT statement, payments (money into the card) after it take the bill down, and when its due date has passed the bill is over.
 *   { amount, due: Date, statement: Date, paid }  or null: no statement and due day, no due date still ahead (today counts), or nothing to know it from.
 * `txns` are the Daily Expenses entries; the figures follow accountSummaries (a card with a limit set up counts only the entries after its date).
 */
export function cardBill(a, txns, now = new Date()) {
  if (!isCreditCardAccount(a) || !Array.isArray(txns)) return null;
  const sd = cleanDay(a.statementDay); const dd = cleanDay(a.dueDay);
  if (!sd || !dd) return null;
  const statement = lastStatementFor(a, now);
  const due = dueAfter(statement, dd);
  if (daysBetween(now, due) < 0) return null;                  // that due date is over: the bill is closed, the due is gone
  const sKey = keyOfDate(statement);
  const setup = creditSetup(a);
  let owed = setup ? setup.limit - setup.available : -(Number(a.opening) || 0);
  let paidAfter = 0;
  for (const x of txns) {
    if (!x || x.needsReview) continue;
    const amt = Number(x.amount) || 0;
    let delta = 0;                                               // + = the card's balance goes up (money in)
    if (x.type === 'transfer') { if (x.account === a.id) delta -= amt; if (x.toAccount === a.id) delta += amt; }
    else if (x.account === a.id) delta = x.type === 'income' ? amt : -amt;
    if (!delta || !countsAfter(setup, x.at)) continue;
    const day = dayKeyOfIso(x.at);
    if (day <= sKey) owed -= delta;
    else if (delta > 0) paidAfter += delta;
  }
  const paidFlag = isDayKey(a.paidDue) && keyOfDate(due) <= a.paidDue;
  const amount = paidFlag ? 0 : Math.max(0, r2(owed - paidAfter));
  return { amount, due, statement, paid: amount < 0.005 };
}

/** What the screens show for a card account: `balance` is the account's balance from accountSummaries (negative = owed). `txns` (optional) gives the statement bill. */
export function cardAccountInfo(a, balance, now = new Date(), txns = null) {
  if (!isCreditCardAccount(a)) return null;
  const setup = creditSetup(a);
  const sd = cleanDay(a.statementDay); const dd = cleanDay(a.dueDay);
  const owed = Math.max(0, r2(-(Number(balance) || 0)));
  const statement = sd ? nextStatementFor(a, now) : null;
  const bill = cardBill(a, txns, now);
  const nextDue = sd && dd ? nextUnpaidDue(a, sd, dd, now) : null;
  // With the entries known, the due date shown is that of a statement bill still to pay; a paid or finished bill leaves no due.
  const due = Array.isArray(txns) ? (bill && !bill.paid ? bill.due : null) : nextDue;
  return {
    bill, nextDue, owed, limit: setup && setup.limitKnown !== false ? setup.limit : 0, available: setup && setup.limitKnown !== false ? r2(Math.max(0, setup.limit - owed)) : null,
    statementDay: sd || 0, statement, due, daysToStatement: statement ? daysBetween(now, statement) : null, daysToDue: due ? daysBetween(now, due) : null, setup: !!setup,
  };
}

const rupees = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const dmy = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const CARD_DUE_KIND = 'card-due';
export const REMIND_DAYS = [3, 2, 1, 0];
/** The day before the due date is the last day to pay in time: that reminder rings as an alarm (the others are notifications). */
export const ALARM_DAY = 1;
/** The id of a bill's alarm: the 'bill:' look on the ring screen, the card and the due date in it. */
export const cardDueAlarmId = (accountId, dueKey) => `bill:card:${accountId}:${dueKey}`;
export const isCardDueAlarm = (id) => /^bill:card:/.test(String(id || ''));

/**
 * The reminders to book: for each card account with a statement day, a due day and an amount to pay, a 9 am reminder 3, 2 and 1 days
 * before the due date and on it (only those still ahead). The one the day before is an alarm (`alarm: true`), the rest are notifications. `balances` is { accountId: balance } (negative = owed).
 */
export function cardDueReminders(accounts, balances, now = new Date(), txns = null) {
  const out = [];
  for (const a of accounts || []) {
    const info = cardAccountInfo(a, balances?.[a.id], now, txns);
    if (!info || !info.due || !(info.owed > 0.004)) continue;
    if (info.bill) info.owed = Math.min(info.owed, info.bill.amount);      // the reminder names the statement bill, not everything owed
    for (const d of REMIND_DAYS) {
      const at = new Date(info.due.getFullYear(), info.due.getMonth(), info.due.getDate() - d, 9, 0, 0);
      if (at.getTime() <= now.getTime() + 60000) continue;
      const when = d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`;
      out.push({ accountId: a.id, at, daysBefore: d, alarm: d === ALARM_DAY, alarmId: cardDueAlarmId(a.id, keyOfDate(info.due)), title: `💳 ${a.name} bill due ${when}`, body: `${rupees(info.owed)} to pay by ${dmy(info.due)}. Pay it in time to avoid charges.` });
    }
  }
  return out;
}

/** The badge for a bill's due date: { text, tone } with tone 'red' (3 days or less, today, overdue), 'amber' (up to a week) or 'green'. */
export function dueBadge(days) {
  if (days === null || days === undefined || days === '') return null;
  const n = Number(days);
  if (!Number.isFinite(n)) return null;
  if (n < 0) return { text: 'Overdue', tone: 'red' };
  if (n === 0) return { text: 'Due today', tone: 'red' };
  if (n === 1) return { text: 'Due tomorrow', tone: 'red' };
  return { text: `Due in ${n} days`, tone: n <= 3 ? 'red' : n <= 9 ? 'amber' : 'green' };
}

/** How much of the limit is used: { used, limit, pct (0 to 1), high } or null without a limit. `high` from 80% on. */
export function limitUsed(info) {
  if (!info || !info.setup || !(info.limit > 0)) return null;
  const used = Math.max(0, Math.min(info.limit, info.owed || 0));
  const pct = used / info.limit;
  return { used, limit: info.limit, pct, high: pct >= 0.8 };
}
