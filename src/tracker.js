import { Platform, PermissionsAndroid } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { silentAt } from './silentToday';
import { toolOfAlarmId } from './silentTodayCore';
import { askActivityPermission } from './disclosure';
import { quiet } from './errorLog';
import NativeTools from '../modules/native-tools';
import { toBase64, fromBase64 } from './vaultCrypto';

/**
 * Controls the Android foreground service that keeps step counting alive when the app is closed, swiped away, or the phone reboots.
 *
 * Everything here degrades quietly when the native module is absent (Expo Go,
 * or an older build), so callers never need to branch.
 */
export const trackerAvailable = () => !!NativeTools;

export async function isTracking() {
  if (!NativeTools) return false;
  try { return await NativeTools.isTracking(); } catch (e) { quiet('tracker')(e); return false; }
}

/**
 * Android 13+ needs POST_NOTIFICATIONS before the ongoing notification (and
 * therefore the service) can show. Android 10+ needs ACTIVITY_RECOGNITION for
 * the step counter, so it is asked only with `steps: true`. The app never asks for SMS access.
 */
export async function requestTrackingPermissions({ steps = false } = {}) {
  if (Platform.OS !== 'android') return { notifications: false, activity: false };
  const ask = async (perm) => {
    if (!perm) return false;
    try { return (await PermissionsAndroid.request(perm)) === PermissionsAndroid.RESULTS.GRANTED; }
    catch (e) { quiet('tracker')(e); return false; }
  };

  const notifications = Platform.Version >= 33
    ? await ask(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
    : true;
  let activity = Platform.Version < 29;
  if (!activity && steps) activity = await askActivityPermission();   // the step disclosure first

  return { notifications, activity };
}

/** Whether notifications may be shown (Android 13+ asks; older versions always allow). */
export async function notificationsAllowed() {
  if (Platform.OS !== 'android' || Platform.Version < 33) return true;
  try { return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS); } catch (e) { quiet('tracker')(e); return true; }
}

/**
 * True when Android is still applying battery optimisation to this app, which
 * is the usual reason a foreground service stops on its own.
 */
export async function isBatteryOptimised() {
  if (!NativeTools) return false;
  try { return await NativeTools.isBatteryOptimised(); } catch (e) { quiet('tracker')(e); return false; }
}

/**
 * Opens the system exemption prompt, or - in the Google Play build, which does not list that permission - Android's
 * battery optimisation list, where the person picks this app. Returns false if no screen could open.
 */
export async function requestBatteryExemption() {
  if (!NativeTools) return false;
  try { return await NativeTools.requestIgnoreBatteryOptimisations(); } catch (e) { quiet('tracker')(e); return false; }
}

export async function openAppSettings() {
  if (!NativeTools) return false;
  try { return await NativeTools.openAppSettings(); } catch (e) { quiet('tracker')(e); return false; }
}


/**
 * False here is the real reason scheduled alerts arrive late: Android 12+
 * silently downgrades every notification this app schedules from an exact
 * alarm to an inexact one once this is off, and Doze mode is then free to batch and delay them
 * by minutes or more. Defaults to true when the native module is missing
 * (Expo Go) or on pre-Android-12 devices, where this isn't a gate at all.
 */
export async function isExactAlarmAllowed() {
  if (!NativeTools) return true;
  try { return await NativeTools.isExactAlarmAllowed(); } catch (e) { quiet('tracker')(e); return true; }
}

/** Opens the system screen to grant it directly - one tap, no nested settings menus. */
export async function requestExactAlarmPermission() {
  if (!NativeTools) return false;
  try { return await NativeTools.requestExactAlarmPermission(); } catch (e) { quiet('tracker')(e); return false; }
}

/**
 * "Warn once per app session" gate for the exact-alarm nudge App.js shows at
 * launch, so a missing permission only ever shows the popup once.
 */
let warnedExactAlarmThisSession = false;
export function shouldWarnExactAlarmOnce() {
  if (warnedExactAlarmThisSession) return false;
  warnedExactAlarmThisSession = true;
  return true;
}

/* ---------- full-screen task alarms ---------- */

/**
 * Schedules the genuine native alarm for one task - the one that wakes and
 * unlocks the screen and rings on the Alarm volume even with the app closed,
 * alongside (not instead of) the expo-notifications chain in src/notify.js.
 * `at` is a Date or an ISO string; native wants milliseconds.
 */
export async function scheduleFullScreenAlarm(taskId, at, title, body) {
  if (!NativeTools || Platform.OS !== 'android') return false;
  const atMs = new Date(at).getTime();
  if (!atMs) return false;
  // "Silent today" for this alarm's tool: not booked, and counted as done so the caller does not ring a plain notification instead.
  if (await silentAt(toolOfAlarmId(taskId), atMs)) return true;
  try { return await NativeTools.scheduleFullScreenAlarm(taskId, atMs, String(title || ''), String(body || '')); } catch (e) { quiet('tracker')(e); return false; }
}

/**
 * Silences the alarm that is ringing right now, if it is for a task whose alarm id starts with `prefix`
 * (empty: whichever is ringing). The ringing is a native service, so completing the entry in the app has to
 * tell it to stop - cancelling the booked alarms does not reach an alarm that has already gone off.
 */
/** Tells the ringing alarm which ringtone the app chose. */
export async function setAlarmSound(id = 'default') {
  // The sound of the Alarms-screen alarms only; an older build without it keeps its sound as it was.
  if (!NativeTools?.setClockSound || Platform.OS !== 'android') return false;
  try { return await NativeTools.setClockSound(id); } catch (e) { quiet('tracker')(e); return false; }
}

/**
 * Until when (ms) the web app counts as in use - 0 when it does not. While that is in the future, a Working
 * Dashboard alarm shows a quiet notification instead of ringing (AlarmReceiver.kt).
 */
export async function setWebActiveUntil(ms = 0) {
  if (!NativeTools?.setWebActiveUntil || Platform.OS !== 'android') return false;
  try { return await NativeTools.setWebActiveUntil(Math.max(0, Number(ms) || 0)); } catch (e) { quiet('tracker')(e); return false; }
}

/** The app's language, told to the full-screen alarm so its buttons read in Telugu or Hindi too. */
export async function setUiLanguage(lang) {
  if (!NativeTools?.setUiLanguage || Platform.OS !== 'android') return false;
  try { return await NativeTools.setUiLanguage(lang || 'en'); } catch (e) { quiet('tracker')(e); return false; }
}

/** Gradual volume (seconds), alarm-volume floor (percent) and the one extra ring, told to the ringing alarm. */
export async function setAlarmOptions(options = {}) {
  if (!NativeTools?.setAlarmOptions || Platform.OS !== 'android') return false;
  try { return await NativeTools.setAlarmOptions(options); } catch (e) { quiet('tracker')(e); return false; }
}

/** Which alarm-clock alarms rang, were snoozed, done or missed ([{ at, alarmId, label, outcome }], oldest first). */
export async function getAlarmHistory() {
  if (!NativeTools?.getAlarmHistory || Platform.OS !== 'android') return [];
  try { return (await NativeTools.getAlarmHistory()) || []; } catch (e) { quiet('tracker')(e); return []; }
}

export async function clearAlarmHistory() {
  if (!NativeTools?.clearAlarmHistory || Platform.OS !== 'android') return false;
  try { return await NativeTools.clearAlarmHistory(); } catch (e) { quiet('tracker')(e); return false; }
}

/** What the phone is online through: 'wifi' | 'mobile' | 'ethernet' | 'other' | 'none' ('unknown' on an older build). */
export async function networkKind() {
  if (!NativeTools?.networkKind || Platform.OS !== 'android') return 'unknown';
  try { return await NativeTools.networkKind(); } catch (e) { quiet('tracker')(e); return 'unknown'; }
}

/**
 * The update's progress in the status bar: a notification with a progress bar (percent 0..100, or a moving bar when
 * `indeterminate`). Needs an app build that has it; on an older one nothing is shown there (the in-app bar still is).
 */
export async function showUpdateProgress(title, percent, text, indeterminate = false) {
  if (!NativeTools?.showUpdateProgress || Platform.OS !== 'android') return false;
  try { return await NativeTools.showUpdateProgress(String(title || ''), Math.round(percent) || 0, String(text || ''), !!indeterminate); } catch (e) { quiet('tracker')(e); return false; }
}

export async function clearUpdateProgress() {
  if (!NativeTools?.clearUpdateProgress || Platform.OS !== 'android') return false;
  try { return await NativeTools.clearUpdateProgress(); } catch (e) { quiet('tracker')(e); return false; }
}

/** Opens the phone's Do Not Disturb ('dnd') or sound / volume ('sound') settings. */
export async function openAlarmSoundSettings(kind = 'sound') {
  if (!NativeTools?.openAlarmSoundSettings || Platform.OS !== 'android') return false;
  try { return await NativeTools.openAlarmSoundSettings(kind); } catch (e) { quiet('tracker')(e); return false; }
}

/** What the alarm did lately ([{ at, msg }], oldest first); [] on a build without it. */
export async function getAlarmLog() {
  if (!NativeTools?.getAlarmLog || Platform.OS !== 'android') return [];
  try { return (await NativeTools.getAlarmLog()) || []; } catch (e) { quiet('tracker')(e); return []; }
}

export async function clearAlarmLog() {
  if (!NativeTools?.clearAlarmLog || Platform.OS !== 'android') return false;
  try { return await NativeTools.clearAlarmLog(); } catch (e) { quiet('tracker')(e); return false; }
}

/** Phone settings that can silence or delay an alarm; null on a build without it. */
export async function getAlarmHealth() {
  if (!NativeTools?.getAlarmHealth || Platform.OS !== 'android') return null;
  try { return await NativeTools.getAlarmHealth(); } catch (e) { quiet('tracker')(e); return null; }
}

export async function stopAlarmRinging(prefix = '') {
  if (!NativeTools?.stopAlarmRinging || Platform.OS !== 'android') return false;
  try { return await NativeTools.stopAlarmRinging(prefix); } catch (e) { quiet('tracker')(e); return false; }
}

/** Ids of the full-screen alarms still booked (the native side remembers them across reboots). */
export async function listFullScreenAlarms() {
  if (!NativeTools?.listFullScreenAlarms || Platform.OS !== 'android') return [];
  try { return (await NativeTools.listFullScreenAlarms()) || []; } catch (e) { quiet('tracker')(e); return []; }
}

export async function cancelFullScreenAlarm(taskId) {
  if (!NativeTools || Platform.OS !== 'android') return false;
  try { return await NativeTools.cancelFullScreenAlarm(taskId); } catch (e) { quiet('tracker')(e); return false; }
}

/**
 * Android 14+ only: separate from the exact-alarm permission above, this is
 * what lets a fired alarm's notification actually promote itself to
 * full-screen instead of only ever showing as a heads-up banner. Defaults to
 * true when the native module is missing or on pre-14 devices, where this
 * isn't a gate at all.
 */
export async function isFullScreenIntentAllowed() {
  if (!NativeTools) return true;
  try { return await NativeTools.isFullScreenIntentAllowed(); } catch (e) { quiet('tracker')(e); return true; }
}

/** The phone's ringer switch: "normal" | "vibrate" | "silent" ("normal" when this build cannot tell). The app makes no sound unless it is normal. */
export async function ringerMode() {
  if (!NativeTools || Platform.OS !== 'android') return 'normal';
  try { return (await NativeTools.ringerMode()) || 'normal'; } catch (e) { quiet('tracker')(e); return 'normal'; }
}

/** "Display over other apps": lets the alarm open full screen over an app in use. null when this build cannot tell. */
export async function canDrawOverlays() {
  if (!NativeTools || Platform.OS !== 'android') return null;
  try { return await NativeTools.canDrawOverlays(); } catch (e) { quiet('tracker')(e); return null; }
}

/** Opens the system screen where that is switched on for this app. */
export async function requestOverlayPermission() {
  if (!NativeTools) return false;
  try { return await NativeTools.requestOverlayPermission(); } catch (e) { quiet('tracker')(e); return false; }
}

/** Opens the system screen to grant it directly. */
export async function requestFullScreenIntentPermission() {
  if (!NativeTools) return false;
  try { return await NativeTools.requestFullScreenIntentPermission(); } catch (e) { quiet('tracker')(e); return false; }
}

/**
 * What launched the app this time, if it was a tap on the native alarm
 * screen or its notification's Done action - { taskId, action } or null.
 * Consumed once by the native side, so calling this repeatedly (e.g. on
 * every app-foreground) is always safe and returns null once already read.
 */
/** Done answers pressed on the alarm screen while the app was closed (the app was not opened for them): [{ taskId, action, at }]. */
export async function drainAlarmActions() {
  // Answers the water background task already read for other tools (src/waterNotify.js) wait in a stash: they come first.
  let stashed = [];
  try { stashed = JSON.parse((await AsyncStorage.getItem(ALARM_STASH_KEY)) || '[]') || []; if (stashed.length) await AsyncStorage.removeItem(ALARM_STASH_KEY); } catch (e) { quiet('tracker')(e); stashed = []; }
  if (!NativeTools?.drainAlarmActions) return stashed;
  try { return [...stashed, ...((await NativeTools.drainAlarmActions()) || [])]; } catch (e) { quiet('tracker')(e); return stashed; }
}

/** Where answers read in the background but meant for another tool wait for the app (drainAlarmActions reads them first). */
export const ALARM_STASH_KEY = 'MPT_ALARM_ACTION_STASH_V1';

/**
 * For the water background task: takes the alarm-screen answers, keeps the water ones (returned), and puts every other
 * one in the stash, where the app's own drainAlarmActions finds it - so nothing another tool is waiting for is lost.
 */
export async function drainWaterAlarmActions(isWater) {
  if (!NativeTools?.drainAlarmActions) return [];
  let list = [];
  try { list = (await NativeTools.drainAlarmActions()) || []; } catch (e) { quiet('tracker')(e); return []; }
  const others = list.filter((x) => !isWater(x));
  if (others.length) {
    try {
      const old = JSON.parse((await AsyncStorage.getItem(ALARM_STASH_KEY)) || '[]') || [];
      await AsyncStorage.setItem(ALARM_STASH_KEY, JSON.stringify([...old, ...others]));
    } catch (e) { quiet('tracker')(e); }
  }
  return list.filter(isWater);
}

export async function consumeInitialAlarmAction() {
  if (!NativeTools) return null;
  try { return await NativeTools.consumeInitialAlarmAction(); } catch (e) { quiet('tracker')(e); return null; }
}

export async function startTracking(pollSeconds = 15) {
  if (!NativeTools) return false;
  // The native side takes a whole number of seconds; "7.5" typed in Settings must not fail the start.
  const secs = Math.round(Number(pollSeconds)) || 15;
  try { return await NativeTools.startTracking(secs); } catch (e) { quiet('tracker')(e); return false; }
}

export async function stopTracking() {
  if (!NativeTools) return false;
  try { return await NativeTools.stopTracking(); } catch (e) { quiet('tracker')(e); return false; }
}

/**
 * The Attendance tool was removed: a phone still running the earlier app build keeps the old office watching inside its background
 * service, so the app tells that service once to forget the office and to take its office notification away (modules/native-tools
 * index.js forgetOffice). A build made after the removal has neither, and this does nothing.
 */
export async function forgetOffice() {
  if (!NativeTools) return false;
  try {
    return NativeTools.forgetOffice ? await NativeTools.forgetOffice() : false;
  } catch (e) { quiet('tracker')(e); return false; }
}

/* ---------- sitting alert ("you have not walked for a while") ---------- */

const clampInt = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};
const cleanText = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Makes any sitting-alert settings safe to hand to the phone: afterMin one of 30/45/60/90 (else 60), times 0..1439 minutes after
 * midnight, days a subset of 0 (Sunday)..6 (else Monday to Friday), repeats 0..5, mode 'alarm' (else 'notification' only when asked),
 * snoozeMin 5..60, text trimmed and capped. `quiet` is { fromMin, toMin } or null. Pure: the tool and the tests use it too.
 */
export function normalizeSittingConfig(cfg) {
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const days = Array.isArray(c.days)
    ? [...new Set(c.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
    : [];
  const q = c.quiet && typeof c.quiet === 'object' ? c.quiet : null;
  const quiet = q && Number.isFinite(Number(q.fromMin)) && Number.isFinite(Number(q.toMin))
    ? { fromMin: clampInt(q.fromMin, 0, 1439, 0), toMin: clampInt(q.toMin, 0, 1439, 0) }
    : null;
  return {
    enabled: c.enabled === true,
    afterMin: [30, 45, 60, 90].includes(Number(c.afterMin)) ? Number(c.afterMin) : 60,
    fromMin: clampInt(c.fromMin, 0, 1439, 540),
    toMin: clampInt(c.toMin, 0, 1439, 1080),
    days: days.length ? days : [1, 2, 3, 4, 5],
    repeatEveryMin: clampInt(c.repeatEveryMin, 0, 240, 0),
    maxRepeats: clampInt(c.maxRepeats, 0, 5, 0),
    mode: c.mode === 'notification' ? 'notification' : 'alarm',
    title: cleanText(c.title, 80),
    body: cleanText(c.body, 200),
    snoozeMin: clampInt(c.snoozeMin, 5, 60, 10),
    quiet,
    ...(Number(c.silentUntil) > 0 ? { silentUntil: Math.round(Number(c.silentUntil)) } : null),   // "Silent today" in the Walking tool
  };
}

/** Gives the phone the sitting-alert settings. False when the phone cannot do it (no native module, no step counter, an older build). */
export async function setSittingAlert(config) {
  if (!NativeTools || !NativeTools.setSittingAlert) return false;
  try { return (await NativeTools.setSittingAlert(JSON.stringify(normalizeSittingConfig(config)))) === true; }
  catch (e) { quiet('tracker')(e); return false; }
}

/** { available, enabled, running, lastStepAt, nextCheckAt, skippedUntil, firedToday } (ms times, 0 = none), or null when unknown. */
export async function getSittingState() {
  if (!NativeTools || !NativeTools.getSittingState) return null;
  try { return (await NativeTools.getSittingState()) || null; } catch (e) { quiet('tracker')(e); return null; }
}

/** The same take-and-stash for any tool's answers (the Timer screen picks up Done on a timer's ring while it is open). */
export const takeAlarmAnswers = (pred) => drainWaterAlarmActions(pred);

/* ---------- vault safety (native side; every helper is a safe no-op on a build without it) ---------- */

/** FLAG_SECURE on / off for the current screen. True when applied; false with no native module, no activity or an older build. */
export async function setSecureScreen(on) {
  if (!NativeTools?.setSecureScreen) return false;
  try { return !!(await NativeTools.setSecureScreen(!!on)); } catch (e) { quiet('tracker')(e); return false; }
}

/** Cancels a pending clipboard clear. False when unavailable. */
export async function cancelClipboardClear() {
  if (!NativeTools?.cancelClipboardClear) return false;
  try { return !!(await NativeTools.cancelClipboardClear()); } catch (e) { quiet('tracker')(e); return false; }
}

/** Copies a secret flagged sensitive; clearAfterMs > 0 also schedules a clear that works with the app closed. False when unavailable (caller falls back to Clipboard). */
export async function copySensitive(text, clearAfterMs = 0) {
  if (!NativeTools?.copySensitive) return false;
  try { return !!(await NativeTools.copySensitive(text, clearAfterMs)); } catch (e) { quiet('tracker')(e); return false; }
}

/** PBKDF2-HMAC-SHA256 on the native side: Uint8Array, or null when the native function is missing or fails (use the JS one then). */
export async function pbkdf2Native(passwordBytes, salt, iterations, length) {
  if (!NativeTools?.pbkdf2Sha256) return null;
  // The phone's own code only takes 1,000..5,000,000 rounds and 16..64 bytes out; anything else (an old file with other numbers) goes straight to
  // the JavaScript one, which does any count, instead of being turned away and logged as a problem.
  if (!(iterations >= 1000 && iterations <= 5000000) || !(length >= 16 && length <= 64)) return null;
  try {
    const out = await NativeTools.pbkdf2Sha256(toBase64(passwordBytes), toBase64(salt), iterations, length);
    const bytes = fromBase64(out);
    return bytes.length === length ? bytes : null;
  } catch (e) { quiet('tracker')(e); return null; }
}

/* ---------- autofill (Chrome and other apps fill a saved login; every helper is a safe no-op on a build without it) ---------- */

/** Gives the autofill service these logins (JSON from autofillPayload); '[]' turns it off. Returns how many are stored, or -1 when unavailable. */
export async function setAutofillLogins(json) {
  if (!NativeTools?.setAutofillLogins) return -1;
  try { return Number(await NativeTools.setAutofillLogins(String(json))) || 0; } catch (e) { quiet('tracker')(e); return -1; }
}

/** How many logins the autofill service holds, whether Android has it selected, and whether this build has autofill at all. */
export async function autofillInfo() {
  if (!NativeTools?.autofillCount) return { available: false, stored: 0, selected: false };
  try { return { available: true, stored: Number(await NativeTools.autofillCount()) || 0, selected: !!(await NativeTools.isAutofillSelected()) }; }
  catch (e) { quiet('tracker')(e); return { available: false, stored: 0, selected: false }; }
}

/** Opens Android's choice of autofill service. False when it cannot be opened. */
export async function openAutofillSettings() {
  if (!NativeTools?.openAutofillSettings) return false;
  try { return !!(await NativeTools.openAutofillSettings()); } catch (e) { quiet('tracker')(e); return false; }
}
