/**
 * Reminders for credit card bills kept as Daily Expenses accounts (src/cardAccountCore.js cardDueReminders): 9 am, 3, 2 and 1 days
 * before the due date and on it, naming the amount to pay. The day before is the last day to pay in time, so that one is an alarm that rings
 * over the lock screen; the others are notifications. A bill that is paid (nothing owed) stops all of them, the alarm included. Cancelled and booked again whenever the cards or what is owed on them
 * change (App.js books it with the other tools), so a card that has been paid stops reminding.
 */
import * as Notifications from 'expo-notifications';
import { quiet } from './errorLog';
import { scheduleAt } from './notify';
import { makeSerial } from './serialQueue';
import { cardBill, cardDueReminders, CARD_DUE_KIND, isCardDueAlarm } from './cardAccountCore';
import { scheduleFullScreenAlarm, cancelFullScreenAlarm, listFullScreenAlarms } from './tracker';
import { accountSummaries, ALL_MONTHS } from './expenseFilter';

const serial = makeSerial(60000, 'card due reminders');

/** { accountId: balance } for the card accounts (negative = owed). */
export function cardBalances(expenses) {
  const out = {};
  for (const a of accountSummaries(expenses?.accounts || [], expenses?.txns || [], ALL_MONTHS)) out[a.id] = a.balance;
  return out;
}

/** A short text that changes only when a reminder would: the cards' days and what is owed, rounded to the rupee. */
export function cardDueSignature(expenses) {
  const bal = cardBalances(expenses);
  const now = new Date();
  return (expenses?.accounts || []).filter((a) => /credit/i.test(String(a.kind || '')) && a.dueDay && a.statementDay)
    .map((a) => { const b = cardBill(a, expenses?.txns || [], now); return `${a.id}:${a.statementDay}:${a.dueDay}:${Math.round(-(bal[a.id] || 0))}:${b ? `${Math.round(b.amount)}@${b.due.getDate()}` : '-'}`; }).join('|');
}

/** Cancels and books again every card bill reminder. `expenses` is data.expenses. */
export function syncCardDueReminders(expenses, ringtone = 'default', now = new Date()) {
  return serial(async () => {
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    await Promise.all(all.filter((n) => n.content?.data?.kind === CARD_DUE_KIND).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('cardDue'))));
    const plan = cardDueReminders(expenses?.accounts || [], cardBalances(expenses), now, expenses?.txns || []);
    // Alarms no longer wanted (the bill was paid, the due day moved) are cancelled; the ones wanted are booked again below.
    const wanted = new Set(plan.filter((r) => r.alarm).map((r) => r.alarmId));
    for (const id of (await listFullScreenAlarms().catch(() => [])).filter(isCardDueAlarm)) if (!wanted.has(id) && !String(id).includes(':snooze-')) await cancelFullScreenAlarm(id).catch(quiet('cardDue'));
    let booked = 0;
    for (const r of plan) {
      // The last day to pay rings as an alarm; a phone that cannot book one gets the ordinary notification instead.
      if (r.alarm && (await scheduleFullScreenAlarm(r.alarmId, r.at, r.title, r.body).catch(() => false))) { booked += 1; continue; }
      const id = await scheduleAt(r.at, { title: r.title, body: r.body, group: 'reminders', ringtone, data: { kind: CARD_DUE_KIND, accountId: r.accountId } }).catch(() => null);
      if (id) booked += 1;
    }
    return booked;
  });
}
