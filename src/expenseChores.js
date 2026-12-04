import * as Notifications from 'expo-notifications';
import { quiet } from './errorLog';
import { notifyNow, scheduleAt } from './notify';
import { inr } from './store';
import { trf } from './i18n';
import { generateRecurring } from './moneyBudget';
import { carryBudgets, dropCarriedBudgets, recurringReminders, monthReportDue, monthKeyOf } from './expenseMore';
import { weekStatus } from './expensePlus';
import { checkBudgets, checkDailyLimit } from './ExpenseExtras';
import { monthLabel } from './storeCore';
import { repairWrongCardPayments, repairBankPayees } from './smsPairing';
import { ringModelFromData, ringWarnDue } from './ringCore';

/**
 * Daily Expenses' own upkeep, run by the app (App.js) when it opens, when it comes back to the front and soon after any
 * money entry changes - whichever tool made it (Bills, Shopkeeper, Loans ...) or an edit - not only on the Daily Expenses page:
 *  - a new month takes last month's budgets (expenseMore.carryBudgets);
 *  - repeating expenses due by today are entered (moneyBudget.generateRecurring; never twice for one date);
 *  - the daily limit and the 80% / 100% budget notices are checked;
 *  - the reminder at 8 pm the evening before each repeating expense is booked again;
 *  - on the first open of a month, last month's report is given once.
 * `getData` reads the latest app data, `update` writes it (the store's update).
 */
export const RECUR_KIND = 'recurring-expense';
export const REPORT_KIND = 'month-report';
let busy = false;

export async function runExpenseChores(getData, update, now = new Date()) {
  if (busy) return;
  busy = true;
  try {
    const mk = monthKeyOf(now);
    // The same step on the data as it is now (for the checks below) and inside the store's update (which may run a moment later).
    const upkeep = (ex0) => {
      let ex = ex0 || {};
      // A month's salary and budget are its own (src/expenseMore.js dropCarriedBudgets): a new month starts at 0 until the salary comes in.
      const carried = ex.carryBudgets === true ? carryBudgets(ex, mk) : dropCarriedBudgets(ex, mk);
      if (carried) ex = carried;
      const fixed = repairWrongCardPayments(ex.txns);
      if (fixed !== ex.txns) ex = { ...ex, txns: fixed };
      const payees = repairBankPayees(ex.txns, ex.categoryRules);
      if (payees !== ex.txns) ex = { ...ex, txns: payees };
      const rec = ex.recurring || [];
      if (rec.length) {
        const r = generateRecurring(rec, ex.txns || [], now);
        if (r.missed.length) missed = r.missed;
        if (r.added.length || !r.recurring.every((x, i) => x === rec[i])) ex = { ...ex, txns: [...r.added, ...(ex.txns || [])], recurring: r.recurring };
      }
      return ex;
    };
    let missed = [];
    const cur = getData()?.expenses || {};
    const ex = upkeep(cur);
    // Dates passed over after a long gap (more than 12 missed): said once, so nothing goes missing without a word.
    const skippedNow = missed;
    if (skippedNow.length) {
      await notifyNow({
        title: 'Some repeating expenses were not added',
        body: skippedNow.map((m) => trf('{title}: {n} past dates', { title: m.title, n: m.count })).join(', '),
        data: { kind: REPORT_KIND }, group: 'tasks',
      }).catch(quiet('expenseChores'));
    }
    // The weekly budget: one notice the first time the week's spending goes over it.
    const wk = weekStatus(ex.txns || [], ex.weeklyBudget, now);
    if (wk.over && ex.weekAlerted !== wk.key) {
      update((db) => ({ ...db, expenses: { ...db.expenses, weekAlerted: wk.key } }));
      await notifyNow({ title: 'Weekly budget used up', body: trf('{spent} spent this week against {limit}.', { spent: inr(wk.spent), limit: inr(wk.limit) }), data: { kind: 'budget' }, group: 'tasks' }).catch(quiet('expenseChores'));
    }
    if (ex !== cur) update((db) => { const e = upkeep(db.expenses); return e === db.expenses ? db : { ...db, expenses: e }; });
    await checkDailyLimit(ex, update, now).catch(quiet('expenseChores'));
    await checkBudgets(ex, update, now).catch(quiet('expenseChores'));
    // The Home ring's own 80% / 100% notices (its categories and limit), once a month each.
    try {
      const mk = monthKeyOf(now);
      const { model, cfg } = ringModelFromData({ ...(getData() || {}), expenses: ex }, mk, now);
      const sent = (ex.ringWarned && ex.ringWarned.mk === mk && ex.ringWarned.at) || [];
      const due = ringWarnDue(model, cfg, sent);
      if (due.fire) {
        update((db) => ({ ...db, expenses: { ...db.expenses, ringWarned: { mk, at: [...new Set([...sent, ...due.mark])] } } }));
        await notifyNow({
          title: due.fire >= 100 ? 'Spending ring is full' : 'Spending ring at 80%',
          body: trf('{spent} counted against {limit}.', { spent: inr(model.spent), limit: inr(model.limit) }), data: { kind: 'budget' }, group: 'tasks',
        }).catch(quiet('expenseChores'));
      }
    } catch (e) { quiet('expenseChores')(e); }
    await syncRecurringReminders(ex.recurring || [], now).catch(quiet('expenseChores'));
    const rep = monthReportDue(ex, now);
    if (rep) {
      update((db) => ({ ...db, expenses: { ...db.expenses, monthReportSent: rep.mk } }));
      const top = rep.top.map((c) => `${c.name} ${inr(c.amount)}`).join(', ');
      const vs = rep.change == null ? '' : ` ${rep.change >= 0 ? trf('{p}% more than the month before.', { p: Math.round(rep.change * 100) }) : trf('{p}% less than the month before.', { p: Math.round(-rep.change * 100) })}`;
      await notifyNow({
        title: trf('{month}: {amt} spent', { month: monthLabel(rep.mk), amt: inr(rep.total) }),
        body: `${trf('Most on {list}.', { list: top })}${vs}`,
        data: { kind: REPORT_KIND, mk: rep.mk }, group: 'tasks',
      }).catch(quiet('expenseChores'));
    }
  } finally { busy = false; }
}

/** The evening-before reminders of the repeating expenses, booked again from scratch (the next 20 at most). */
export async function syncRecurringReminders(recurring = [], now = new Date()) {
  const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  await Promise.all(all.filter((n) => n.content?.data?.kind === RECUR_KIND).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('expenseChores'))));
  for (const r of recurringReminders(recurring, now).slice(0, 20)) {
    await scheduleAt(r.at, {
      title: trf('Tomorrow: {title} {amt}', { title: r.title, amt: inr(r.amount) }),
      body: trf('It is added to Daily Expenses tomorrow. Not due this time? Open Repeating expenses and skip it.', {}),
      data: { kind: RECUR_KIND, recurringId: r.id, on: r.on }, group: 'reminders',
    }).catch(quiet('expenseChores'));
  }
}
