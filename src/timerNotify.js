import * as Notifications from 'expo-notifications';
import { quiet } from './errorLog';
import { trf, tr } from './i18n';
import { scheduleAt } from './notify';
import { makeSerial } from './serialQueue';
import { scheduleFullScreenAlarm, cancelFullScreenAlarm, listFullScreenAlarms, stopAlarmRinging } from './tracker';
import { isRunning, remainingMs, durationParts, timerAlarmId, timerAlarmPrefix, SNOOZE_MIN } from './timerCore';
import { boundaries } from './timerPlus';

export const TIMER_KIND = 'timer-end';
const serial = makeSerial(30000, 'timers');

/** "5 min", "1 hr 30 min": a length in the app's language. */
export function durationText(ms) {
  return durationParts(ms).map((p) => `${p.n} ${tr(p.unit)}`).join(' ');
}
/** What a timer is called: its name, else its length. */
export const labelOf = (t) => t.name || durationText(t.baseMs);

/**
 * The ring of a timer is ONE alarm at its end time, booked exactly the way the Alarms tool books its alarms
 * (scheduleFullScreenAlarm: it rings full screen with the app closed and the phone locked). The phone cannot book it
 * (no exact-alarm permission, an old build): a notification on the alarm channel is booked instead, with the app's
 * alarm sound. Quiet hours are not applied: the person asked for this ring.
 */
async function cancelBooked(timerId) {
  const prefix = timerAlarmPrefix(timerId);
  const booked = (await listFullScreenAlarms().catch(() => [])).filter((id) => String(id).startsWith(prefix));
  for (const id of booked) await cancelFullScreenAlarm(id).catch(quiet('timerNotify'));
  const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  await Promise.all(all.filter((n) => n.content?.data?.kind === TIMER_KIND && n.content?.data?.timerId === timerId)
    .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('timerNotify'))));
}

/**
 * A sequence (Pomodoro, HIIT, repeat) also rings at the end of each step: a full-screen alarm for an 'alarm' step, a short
 * notice for a 'beep' one. A timer with the 1-minute warning on gets a notice a minute before it ends. Resolves 'native'
 * when the phone booked its full-screen ring, 'notice' when only the notification fallback could be booked, or null.
 */
async function book(t, now) {
  await cancelBooked(t.id);
  if (!isRunning(t) || remainingMs(t, now) < 1500) return null;
  const snooze = t.snoozeMin || SNOOZE_MIN;
  const body = trf('Snooze for {n} more minutes, or Done.', { n: snooze });
  for (const b of boundaries(t)) {
    if (b.at <= now + 1500) continue;
    const title = trf('{step} done: {next} next', { step: b.label || labelOf(t), next: b.next || '' });
    const native = b.ring === 'alarm' && await scheduleFullScreenAlarm(timerAlarmId(t.id, b.at, snooze), b.at, title, body).catch(() => false);
    if (!native) await scheduleAt(b.at, { title, body: labelOf(t), group: 'alarms', ringtone: 'alarm', data: { kind: TIMER_KIND, timerId: t.id, step: b.idx } }).catch(quiet('timerNotify'));
  }
  if (t.warn1 && t.totalMs >= 5 * 60000 && t.endAt - 60000 > now + 1500) {
    await scheduleAt(t.endAt - 60000, { title: trf('{name}: 1 minute left', { name: labelOf(t) }), body: tr('Your timer ends in a minute.'), group: 'reminders', data: { kind: TIMER_KIND, timerId: t.id, warn: true } }).catch(quiet('timerNotify'));
  }
  const title = trf('{name} timer finished', { name: labelOf(t) });
  const ok = await scheduleFullScreenAlarm(timerAlarmId(t.id, t.endAt, snooze), t.endAt, title, snooze === SNOOZE_MIN ? tr('Snooze for 5 more minutes, or Done.') : body).catch(() => false);
  if (ok) return 'native';
  await scheduleAt(t.endAt, { title, body: snooze === SNOOZE_MIN ? tr('Snooze for 5 more minutes, or Done.') : body, group: 'alarms', ringtone: 'alarm', data: { kind: TIMER_KIND, timerId: t.id } }).catch(quiet('timerNotify'));
  return 'notice';
}

/** Books (or re-books, replacing the old one) the ring of a running timer; cancels it for a paused one. */
export const bookTimer = (t, now = Date.now()) => serial(() => book(t, now));
/** Takes the ring of a timer away (paused, reset, cancelled). */
export const cancelTimerRing = (timerId) => serial(() => cancelBooked(timerId));
/** Silences the ring if this timer's is sounding right now (the person stopped it in the app). */
export const stopTimerRinging = (timerId) => stopAlarmRinging(timerAlarmPrefix(timerId)).catch(() => false);
/** The ids of every timer ring the phone still holds (the app reads snoozes from them). */
export const bookedTimerRings = () => listFullScreenAlarms().catch(() => []);
