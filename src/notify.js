import * as Notifications from 'expo-notifications';
import { soloGroup } from './soloNotice';
import { silentAt } from './silentToday';
import { toolOfKind } from './silentTodayCore';
import { quiet, dropRemovedSources } from './errorLog';
import { translate } from './i18n';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { isQuietNow, quietEnds, DEFAULT_QUIET, DROP_GROUPS } from './quietCore';
import { ensureChannel, ensureSelectedChannels } from './ringtones';
import { priorityOf } from './channelCore';
import { cancelFullScreenAlarm, listFullScreenAlarms, stopAlarmRinging, forgetOffice } from './tracker';
import { answerFromAction, recordDeliveryAnswer } from './deliveryAnswers';

/**
 * Quiet hours (Settings): kept here and on the phone, because an alert can be posted by a background task in
 * which the app's own data is not loaded. The information-only groups (see quietCore.js) are held until the quiet time ends.
 */
const QUIET_KEY = 'mpt_quiet_hours';
let quietCfg = null;
export async function setQuietHours(cfg) {
  quietCfg = { ...DEFAULT_QUIET, ...(cfg || {}) };
  await AsyncStorage.setItem(QUIET_KEY, JSON.stringify(quietCfg)).catch(quiet('notify'));
}
async function currentQuiet() {
  if (quietCfg) return quietCfg;
  try { quietCfg = { ...DEFAULT_QUIET, ...JSON.parse((await AsyncStorage.getItem(QUIET_KEY)) || '{}') }; } catch (e) { quiet('notify')(e); quietCfg = DEFAULT_QUIET; }
  return quietCfg;
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/**
 * Action buttons that sit right on the notification, so Done / Ack / Snooze
 * work straight from the lock screen without the app ever coming to the
 * foreground. `opensAppToForeground: false` is what keeps the app closed
 * when one of these is tapped.
 */
const TASK_CATEGORY = 'PT_TASK_ALARM';

async function ensureCategories() {
  await Notifications.setNotificationCategoryAsync(TASK_CATEGORY, [
    { identifier: 'DONE', buttonTitle: 'Done', options: { opensAppToForeground: false } },
    { identifier: 'SNOOZE', buttonTitle: 'Snooze 20m', options: { opensAppToForeground: false } },
    { identifier: 'ACK', buttonTitle: 'Ack', options: { opensAppToForeground: false } },
  ]).catch(quiet('notify'));
}

/**
 * Channels are created per (group, ringtone) pair by ./ringtones, because
 * Android will not let a channel change its sound once it exists.
 */
export async function initNotifications(settings) {
  const { status } = await Notifications.getPermissionsAsync();
  let granted = status === 'granted';
  if (!granted) granted = (await Notifications.requestPermissionsAsync()).status === 'granted';
  if (Platform.OS === 'android') await ensureSelectedChannels(settings);
  await ensureCategories();
  await registerBackgroundNotificationTask();
  return granted;
}

/**
 * Schedule a one-shot alert at an absolute time.
 * Pass the group (src/channelCore.js: 'alarms' | 'reminders' | 'digests' | 'attendance' | 'water' | 'shop'...) and
 * the chosen ringtone id; the matching channel is created on demand. Only alarms ask for MAX priority; digests
 * stay DEFAULT so they do not pop up over what is on screen.
 */
const PRIORITY = {
  MAX: Notifications.AndroidNotificationPriority?.MAX,
  HIGH: Notifications.AndroidNotificationPriority?.HIGH,
  DEFAULT: Notifications.AndroidNotificationPriority?.DEFAULT,
};

export async function scheduleAt(date, { title, body, data, group = 'attendance', ringtone = 'default', category, identifier } = {}) {
  let when = new Date(date);
  if (!when.getTime() || when.getTime() <= Date.now() + 1000) return null;
  const q = await currentQuiet();
  if (isQuietNow(q, group, when)) { if (DROP_GROUPS.includes(group)) return null; when = quietEnds(q, when); }      // an information-only notice due in quiet hours waits for the morning
  if (await silentAt(toolOfKind(data?.kind), when)) return null;      // "Silent today" for this reminder's tool
  const channelId = await ensureChannel(group, ringtone);
  return Notifications.scheduleNotificationAsync({
    ...(identifier ? { identifier } : null),
    content: { threadIdentifier: soloGroup(),
      title: translate(title),
      body: translate(body),
      data,
      categoryIdentifier: category,
      sound: ringtone === 'silent' ? null : 'default',
      priority: PRIORITY[priorityOf(group)],
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId },
  });
}

/** Fire a notification immediately (a place alert, a delivery answer, a step total). */
export async function notifyNow({ title, body, data, group = 'attendance', ringtone = 'default', identifier }) {
  const q = await currentQuiet();
  if (isQuietNow(q, group)) return DROP_GROUPS.includes(group) ? null : scheduleAt(quietEnds(q), { title, body, data, group, ringtone, identifier });     // held until quiet hours end (a step total is dropped)
  const channelId = await ensureChannel(group, ringtone);
  return Notifications.scheduleNotificationAsync({
    ...(identifier ? { identifier } : null),
    content: { threadIdentifier: soloGroup(), title: translate(title), body: translate(body), data, sound: ringtone === 'silent' ? null : 'default', priority: PRIORITY[priorityOf(group)] },
    trigger: Platform.OS === 'android' ? { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 1, channelId } : null,
  });
}

/** Cancel every scheduled notification (in the chain or otherwise) for one task. */
export async function cancelForTask(taskId) {
  if (!taskId) return;
  const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  const mine = all.filter((n) => n.content?.data?.taskId === taskId);
  await Promise.all(mine.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('notify'))));
  await cancelFullScreenAlarm(taskId);
}

export async function cancelAll() {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(quiet('notify'));
}
export const addResponseListener = (fn) => Notifications.addNotificationResponseReceivedListener(fn);

/**
 * Hydration and Tasks & reminders were removed from the app, but an older
 * build may already have handed their reminder chains (and, for tasks, the
 * full-screen alarm) to the OS, which would keep firing with no screen left
 * to silence them - so cancel exactly those. `taskIds` covers full-screen
 * alarms whose notification chain is already gone.
 */
const REMOVED_OFFICE_KINDS = ['attendance', 'checkout', 'logout-nudge'];
// Alerts of removed tools: Hydration, Tasks, the Working Dashboard (entry alerts, walk/water nudges), Journal & Mood, Bills and
// Subscriptions (bill due dates, subscription renewals), and Attendance (office login and logout, the checkout reminder, the logout nudge).
const REMOVED_KINDS = ['hydration', 'task', 'todo', 'todoDigest', 'wd-entry', 'wd-walk', 'wd-water', 'journal-reminder', 'bill-due', 'sub-renew', ...REMOVED_OFFICE_KINDS];
const REMOVED_WD_REFRESH_TASK = 'PT_WD_ALERT_REFRESH';
// The removed Famous places tool (old cleanup): its background geofence task, which older installs may still have registered.
// The removed Attendance tool: Android's own office geofence task.
const REMOVED_OFFICE_CHANNELS = ['mpt_presence_alerts', 'mpt_office_status'];
// The removed Messages tool: its background check for new messages, its alerts (message, call, friend joined; a message held
// by Quiet hours was booked as "chat_<chat id>"), and what it kept on the phone: alert and push bookkeeping, scheduled messages
// waiting to go out, the friends list cache, the Firebase sign-in (stored under "firebase:" keys) and the old Messages key.
const REMOVED_CHAT_TASK = 'MPT_CHAT_ALERTS';
const REMOVED_CHAT_KINDS = ['chat-message', 'chat-call', 'friends-joined'];
const REMOVED_CHAT_KEYS = ['MPT_CHAT_NOTIFIED_V1', 'MPT_CHAT_TASK_VERSION', 'MPT_CHAT_WAITING_V1', 'MPT_PUSH_SAVED_V1', 'MPT_PUSH_RESULT_V1',
  'MPT_FRIENDS_V1', 'MPT_FRIENDS_ASKED_V1', 'MPT_SAFETY_SEEN_V1', 'MPT_RULES_V1'];
const REMOVED_CHAT_SECURE_KEY = 'MPT_MSG_KEY_OLD';
const isChatAlert = (n) => REMOVED_CHAT_KINDS.includes(n?.content?.data?.kind) || String(n?.identifier || '').startsWith('chat_');

/** Old cleanup for the removed Messages tool: stops its background check and takes away its alerts and what it kept. */
async function cancelRemovedMessages() {
  if (await TaskManager.isTaskRegisteredAsync(REMOVED_CHAT_TASK).catch(() => false)) {
    await TaskManager.unregisterTaskAsync(REMOVED_CHAT_TASK).catch(quiet('notify'));
  }
  const booked = (await Notifications.getAllScheduledNotificationsAsync().catch(() => [])).filter(isChatAlert);
  await Promise.all(booked.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('notify'))));
  const shown = (await Notifications.getPresentedNotificationsAsync().catch(() => [])).filter((n) => isChatAlert(n?.request));
  await Promise.all(shown.map((n) => Notifications.dismissNotificationAsync(n.request.identifier).catch(quiet('notify'))));
  const keys = await AsyncStorage.getAllKeys().catch(() => []);
  const gone = (keys || []).filter((k) => REMOVED_CHAT_KEYS.includes(k) || String(k).startsWith('firebase:'));
  if (gone.length) await AsyncStorage.multiRemove(gone).catch(quiet('notify'));
  await SecureStore.deleteItemAsync(REMOVED_CHAT_SECURE_KEY).catch(quiet('notify'));
  // Its two notification channels ("Messages" and "Calls", one per ringtone) leave the phone's notification settings.
  const channels = (await Notifications.getNotificationChannelsAsync().catch(() => [])) || [];
  for (const c of channels) if (/^(messages|calls)__/.test(String(c?.id || ''))) await Notifications.deleteNotificationChannelAsync(c.id).catch(quiet('notify'));
}

// The removed automatic bank-SMS reading: its background inbox poll and the queue of messages it read but had not added yet.
const REMOVED_SMS_TASK = 'MPT_BACKGROUND_SMS_POLL';
const REMOVED_SMS_KEYS = ['MPT_PENDING_SMS'];

/** Cleanup for the removed bank-SMS reading: stops its background poll and drops what it kept. Entries it added stay. */
async function cancelRemovedSmsReading() {
  if (await TaskManager.isTaskRegisteredAsync(REMOVED_SMS_TASK).catch(() => false)) {
    await TaskManager.unregisterTaskAsync(REMOVED_SMS_TASK).catch(quiet('notify'));
  }
  await AsyncStorage.multiRemove(REMOVED_SMS_KEYS).catch(quiet('notify'));
}

export async function cancelRemovedToolAlerts(taskIds = []) {
  await dropRemovedSources();
  const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  const stale = all.filter((n) => REMOVED_KINDS.includes(n.content?.data?.kind));
  await Promise.all(stale.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('notify'))));
  // Working Dashboard alarms were booked as "wd:<entry id>:<alert key>".
  const wdAlarms = (await listFullScreenAlarms().catch(() => [])).filter((id) => String(id).startsWith('wd:'));
  // The removed To-Do tool: its full-screen alarms were booked as "todo:<id>:<key>"; any still ringing are stopped, and its button category goes.
  const todoAlarms = (await listFullScreenAlarms().catch(() => [])).filter((id) => String(id).startsWith('todo:'));
  const ids = new Set([...taskIds, ...stale.map((n) => n.content?.data?.taskId), ...wdAlarms, ...todoAlarms].filter(Boolean));
  for (const id of ids) await cancelFullScreenAlarm(id);
  if (wdAlarms.length) await stopAlarmRinging('wd:').catch(quiet('notify'));
  if (todoAlarms.length) await stopAlarmRinging('todo:').catch(quiet('notify'));
  await Notifications.deleteNotificationCategoryAsync('PT_TODO').catch(quiet('notify'));
  // The Working Dashboard's background refresh, which re-booked its alerts with the app closed.
  if (await TaskManager.isTaskRegisteredAsync(REMOVED_WD_REFRESH_TASK).catch(() => false)) {
    await TaskManager.unregisterTaskAsync(REMOVED_WD_REFRESH_TASK).catch(quiet('notify'));
  }
  // The removed Attendance tool: stop its office geofence, tell the background service to forget the office, and take away the
  // office alerts still showing (its "Checked in" notices and the office timer).
  await forgetOffice().catch(quiet('notify'));
  // Its two notification channels (the old service made them itself) leave the phone's notification settings.
  for (const id of REMOVED_OFFICE_CHANNELS) await Notifications.deleteNotificationChannelAsync(id).catch(quiet('notify'));
  const shownOffice = (await Notifications.getPresentedNotificationsAsync().catch(() => [])).filter((n) => REMOVED_OFFICE_KINDS.includes(n?.request?.content?.data?.kind));
  await Promise.all(shownOffice.map((n) => Notifications.dismissNotificationAsync(n.request.identifier).catch(quiet('notify'))));
  await cancelRemovedMessages().catch(quiet('notify'));
  await cancelRemovedSmsReading().catch(quiet('notify'));
}

/* ------------------------------------------------------------------ */
/* Background handling: runs even with the app removed from Recents.  */
/* ------------------------------------------------------------------ */

const BACKGROUND_NOTIFICATION_TASK = 'PT_BACKGROUND_NOTIFICATION_TASK';

/**
 * Tasks & reminders were removed from the app. A reminder already showing
 * from an older build can still have its Done / Ack / Snooze tapped; any of
 * them just silences that task's chain - nothing is re-armed.
 */
async function handleTaskAction(_actionIdentifier, taskId) {
  await cancelForTask(taskId);
}

// TaskManager.defineTask must run at module load, not inside a component.
if (!TaskManager.isTaskDefined(BACKGROUND_NOTIFICATION_TASK)) {
  TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async ({ data, error }) => {
    if (error || !data) return;
    try {
      const actionIdentifier = data.actionIdentifier;
      // Plain taps (no action button) just open the app - nothing to do headlessly.
      if (!actionIdentifier || actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const content = data.notification?.request?.content;
      const payload = content?.data || {};
      if (payload.kind === 'delivery') {
        // ✓ received / the other amount / Skip on a morning delivery notice: kept in a small queue the app reads when it opens.
        await Notifications.dismissNotificationAsync(data.notification?.request?.identifier).catch(quiet('notify'));
        const qty = answerFromAction(actionIdentifier, payload);
        if (qty != null) {
          await recordDeliveryAnswer({ itemId: payload.itemId, key: payload.key, qty });
          // The month-end notice is worked out again with this answer in it (required here, not imported: deliveryNotify uses this file).
          await require('./deliveryNotify').rebookMonthEnd().catch(quiet('notify'));
        }
      } else if (payload.kind === 'water-reminder') {
        // "+250 / +500 ml" on a water reminder: the drink waits in the water queue for the app (required here: waterNotify uses this file).
        await require('./waterNotify').answerWaterButton(actionIdentifier, data.notification?.request?.identifier, new Date());
      } else if (payload.kind === 'wd-entry') {
        // The Working Dashboard was removed: a button on an alert from an older build just dismisses it.
        await Notifications.dismissNotificationAsync(data.notification?.request?.identifier).catch(quiet('notify'));
      } else if (payload.taskId) await handleTaskAction(actionIdentifier, payload.taskId);
    } catch (e) {
      console.warn('Background notification task failed', e?.message);
    }
  });
}

async function registerBackgroundNotificationTask() {
  try {
    await Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK);
  } catch (e) {
    console.warn('registerTaskAsync failed', e?.message);
  }
}
