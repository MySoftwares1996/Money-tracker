import * as Notifications from 'expo-notifications';
import { quiet } from './errorLog';
import { scheduleAt } from './notify';
import { makeSerial } from './serialQueue';
import { reminderPlan, reminderActions, monthEndPlan, applyAnswers } from './deliveryCore';
import { peekDeliveryAnswers, saveDeliverySnapshot, loadDeliverySnapshot } from './deliveryAnswers';

export const DELIVERY_KIND = 'delivery';
export const DELIVERY_MONTH_KIND = 'delivery-month';
const serial = makeSerial(60000, 'delivery reminders');

/**
 * Books the morning reminders for the next 14 days - "🥛 Milk today? 1 L expected" with the buttons ✓ 1 L, 2 L and Skip
 * (another amount: tap the notification) - and the month-end notice, and drops the ones no longer wanted. Called on start
 * and whenever the deliveries change (App.js). Days already marked get no reminder.
 */
export function syncDeliveryReminders(deliveriesIn, ringtone = 'default', now = new Date()) {
  return serial(async () => {
    // Answers pressed on a notice with the app closed are still waiting in a queue: they count already.
    const deliveries = applyAnswers(deliveriesIn, await peekDeliveryAnswers());
    await saveDeliverySnapshot(deliveries);
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    await Promise.all(all.filter((n) => [DELIVERY_KIND, DELIVERY_MONTH_KIND].includes(n.content?.data?.kind))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('deliveryNotify'))));
    const plan = reminderPlan(deliveries, now, 14);
    // The buttons belong to a category, which carries the amounts; one per item and amount in use.
    const done = new Set();
    for (const p of plan) {
      if (done.has(p.category)) continue;
      done.add(p.category);
      await Notifications.setNotificationCategoryAsync(p.category, reminderActions(p.item, p.planned).map((a) => ({
        identifier: a.identifier, buttonTitle: a.title, options: { opensAppToForeground: true },   // opened on purpose: a silent button did nothing on phones whose battery manager keeps a closed app from waking
      }))).catch(quiet('deliveryNotify'));
    }
    for (const p of plan) {
      await scheduleAt(p.at, {
        title: p.title, body: p.body, group: 'reminders', ringtone, category: p.category,
        data: { kind: DELIVERY_KIND, itemId: p.itemId, key: p.key, planned: p.planned, alt: p.alt },
      }).catch(quiet('deliveryNotify'));
    }
    const end = monthEndPlan(deliveries, now);
    if (end) await scheduleAt(end.at, { title: end.title, body: end.body, group: 'digests', ringtone, data: { kind: DELIVERY_MONTH_KIND } }).catch(quiet('deliveryNotify'));
    return plan.length;
  });
}

/**
 * Works out the month-end notice again from the last snapshot plus the answers waiting in the queue, and books it in place
 * of the old one. Called when an answer is pressed with the app closed, so the notice at 8 pm on the last day matches what
 * was answered since the app was last open.
 */
export function rebookMonthEnd(ringtone = 'default', now = new Date()) {
  return serial(async () => {
    const snap = await loadDeliverySnapshot();
    if (!snap) return false;
    const deliveries = applyAnswers(snap, await peekDeliveryAnswers());
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    await Promise.all(all.filter((n) => n.content?.data?.kind === DELIVERY_MONTH_KIND).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('deliveryNotify'))));
    const end = monthEndPlan(deliveries, now);
    if (end) await scheduleAt(end.at, { title: end.title, body: end.body, group: 'digests', ringtone, data: { kind: DELIVERY_MONTH_KIND } });
    return !!end;
  });
}
