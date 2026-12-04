import * as Notifications from 'expo-notifications';
import { quiet } from './errorLog';
import { scheduleAt } from './notify';
import { makeSerial } from './serialQueue';
import { scheduleFullScreenAlarm, cancelFullScreenAlarm, listFullScreenAlarms } from './tracker';
import { silentMap } from './silentToday';
import { isSilentAt } from './silentTodayCore';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';
import { reminderTimes, reminderMessage, withDefaults, waterAlarmId, isWaterAlarm, mergeQueued, waterAmount, weekSummary } from './water';
import { readQueue, queueDrink } from './waterQueue';
import { drainWaterAlarmActions } from './tracker';
import { loadAll, assemble, todayKey } from './storeCore';

export const WATER_KIND = 'water-reminder';
const serial = makeSerial(60000, 'water reminders');
// Android allows an app about 500 booked alarms in all and the other tools book theirs too: water alarms are booked a day or so ahead only.
const MAX_ALARMS = 16;

/**
 * Cancels and re-books the next two days of water reminders. Booked ahead, so they ring with the app closed;
 * re-booked whenever a drink is logged (so today's stop once the goal is reached and say what is left),
 * the settings change, or the app comes back to the front. With the setting on "Alarm" each is a full-screen alarm
 * (Snooze / Done: Done adds a glass) instead of a notification; a phone that cannot book alarms gets the notification.
 */
export function syncWaterReminders(water, ringtone = 'default', now = new Date(), steps = 0) {
  return serial(async () => {
    await ensureWaterCategory();
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    await Promise.all(all.filter((n) => n.content?.data?.kind === WATER_KIND).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('waterNotify'))));
    const asAlarm = withDefaults(water).remind.alert === 'alarm';
    // "Silent today": today's times are left out before the alarm cap, so they do not take the places of tomorrow's alarms.
    const silent = await silentMap();
    const times = reminderTimes(water, now, 2, 40, steps).filter((at) => !isSilentAt(silent, 'water', at));
    const alarmTimes = asAlarm ? times.slice(0, MAX_ALARMS) : [];
    const wanted = new Set(alarmTimes.map((at) => waterAlarmId(at)));
    // Alarms no longer wanted (switched back to notifications, goal reached, times changed) are cancelled; a snooze stays until answered.
    const booked = (await listFullScreenAlarms().catch(() => [])).filter((id) => isWaterAlarm(id));
    for (const id of booked) if (!wanted.has(id) && !String(id).includes(':snooze-')) await cancelFullScreenAlarm(id).catch(quiet('waterNotify'));
    let alarms = 0;
    for (const at of times) {
      const msg = reminderMessage(water, at, now, steps);
      if (asAlarm && alarmTimes.includes(at)) {
        const ok = await scheduleFullScreenAlarm(waterAlarmId(at), at, msg.title, msg.body).catch(() => false);
        if (ok) { alarms++; continue; }
      }
      // "+250 / +500" right on the reminder: added without opening the app (notify.js background task -> the drink queue).
      await scheduleAt(at, { ...msg, group: 'water', ringtone, category: WATER_CATEGORY, data: { kind: WATER_KIND } });
    }
    await bookWeekSummary(water, ringtone, now).catch(quiet('waterNotify'));
    syncWaterTask().catch(quiet('waterNotify'));
    return times.length;
  });
}

/* ---------- buttons on the reminder ---------- */

export const WATER_CATEGORY = 'PT_WATER';
let categoryReady = false;
/** The reminder's buttons: +250 ml and +500 ml, answered with the app closed. */
export async function ensureWaterCategory() {
  if (categoryReady) return;
  categoryReady = true;
  await Notifications.setNotificationCategoryAsync(WATER_CATEGORY, [
    { identifier: 'ADD250', buttonTitle: '+250 ml', options: { opensAppToForeground: false } },
    { identifier: 'ADD500', buttonTitle: '+500 ml', options: { opensAppToForeground: false } },
  ]).catch((e) => { categoryReady = false; quiet('waterNotify')(e); });
}

/** A reminder's button pressed: the drink goes to the queue (once per notification and button). True when it was a water button. */
export async function answerWaterButton(action, identifier, at = new Date()) {
  if (!/^ADD\d{2,4}$/.test(String(action || ''))) return false;
  await queueDrink({ ml: waterAmount(action, 250), at, id: `n:${identifier || at.getTime()}:${action}` });
  if (identifier) await Notifications.dismissNotificationAsync(identifier).catch(quiet('waterNotify'));
  return true;
}

/**
 * After a walk is answered "I walked": a notice two minutes later offering +250 / +500 ml with the same buttons. One at a
 * time (a fixed id replaces the last); nothing when reminders are off.
 */
export async function nudgeAfterWalk(water, ringtone = 'default', now = new Date()) {
  const cur = withDefaults(water);
  if (!cur.remind.enabled) return null;
  await ensureWaterCategory();
  return scheduleAt(new Date(now.getTime() + 2 * 60000), {
    title: '💧 Good walk! Have a glass of water', body: 'Tap +250 ml or +500 ml to log it.', group: 'water', ringtone,
    category: WATER_CATEGORY, identifier: 'water-after-walk', data: { kind: WATER_KIND },
  }).catch(quiet('waterNotify'));
}

/* ---------- the week in one notice ---------- */

export const WATER_WEEK_KIND = 'water-week';
/** Sunday 8 pm: the week's water in a few words (booked again with the reminders, so it says the latest). */
async function bookWeekSummary(water, ringtone, now) {
  const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  await Promise.all(all.filter((n) => n.content?.data?.kind === WATER_WEEK_KIND).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('waterNotify'))));
  const cur = withDefaults(water);
  if (!cur.remind.enabled || cur.weekSummary === false) return;
  const at = new Date(now); at.setHours(20, 0, 0, 0);
  at.setDate(at.getDate() + ((7 - at.getDay()) % 7));
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 7);
  const sum = weekSummary(cur, at);
  if (!sum) return;
  await scheduleAt(at, { title: sum.title, body: sum.body, group: 'water', ringtone, data: { kind: WATER_WEEK_KIND } });
}

/* ---------- kept booked while the app is closed ---------- */

export const WATER_TASK = 'PT_WATER_REBOOK';
/**
 * A few times a day the phone wakes this up: the alarm screen's water answers are taken into the queue (other tools'
 * answers are kept for the app), and the next two days of reminders are booked again - with the drinks in the queue
 * counted, so they stop at the goal. Reminders used to stop for good after two days without opening the app.
 */
if (!TaskManager.isTaskDefined(WATER_TASK)) {
  TaskManager.defineTask(WATER_TASK, async () => {
    try {
      // Water answers, and Done on a timer's ring (that timer is finished without waiting for the app to open).
      const taken = await drainWaterAlarmActions((x) => (isWaterAlarm(x.taskId) && /^(DONE|ADD\d+)$/.test(x.action || '')) || (String(x.taskId || '').startsWith('alarm:med-timer-') && x.action === 'DONE'));
      const answers = taken.filter((x) => isWaterAlarm(x.taskId));
      const timerDone = taken.filter((x) => !isWaterAlarm(x.taskId));
      if (timerDone.length) { try { await require('./timerStore').applyRingAnswers(timerDone); } catch (e) { quiet('waterNotify')(e); } }
      const { core, slices } = await loadAll();
      const db = assemble(core, slices || {});
      const glass = withDefaults(db.water).glassMl;
      for (const x of answers) await queueDrink({ ml: waterAmount(x.action, glass), at: new Date(x.at || Date.now()), id: `a:${x.taskId}:${x.action}:${x.at}` });
      const water = mergeQueued(db.water, await readQueue());
      const steps = Number(db.steps?.daily?.[todayKey()]) || 0;
      const n = await syncWaterReminders(water, db.settings?.ringtones?.attendance || 'default', new Date(), steps >= 10000 ? 10000 : steps >= 6000 ? 6000 : 0);
      try { await require('./widgets').refreshWidgets(); } catch (e) { quiet('waterNotify')(e); }
      return n ? BackgroundFetch.BackgroundFetchResult.NewData : BackgroundFetch.BackgroundFetchResult.NoData;
    } catch (e) { quiet('waterNotify')(e); return BackgroundFetch.BackgroundFetchResult.Failed; }
  });
}

/** Registers the background re-book once (it stays registered across restarts and reboots). */
async function syncWaterTask() {
  if (await TaskManager.isTaskRegisteredAsync(WATER_TASK).catch(() => false)) return;
  await BackgroundFetch.registerTaskAsync(WATER_TASK, { minimumInterval: 3 * 60 * 60, stopOnTerminate: false, startOnBoot: true });
}
