import { requireOptionalNativeModule } from 'expo-modules-core';
import { parseNative as parse } from '../../src/nativeJson';

/**
 * Null in Expo Go or any build made before this module existed, so every
 * caller must handle absence rather than assume the methods are there.
 *
 * The native side returns JSON strings rather than maps and lists. Expo's
 * automatic type conversion does not cover every shape, and a converter
 * failure surfaces as an opaque runtime error on the device; a string always
 * crosses the bridge intact. This wrapper parses, so callers still get objects.
 */
const Native = requireOptionalNativeModule('NativeTools');


export default Native
  ? {
      recognizeText: async (uri) => parse(await Native.recognizeText(uri), { lines: [] }),
      // Bank SMS (the downloaded app only): null on a build made without the reader.
      hasSmsPermission: Native.hasSmsPermission ? () => Native.hasSmsPermission() : null,
      getRecentSms: Native.getRecentSms ? async (seconds) => parse(await Native.getRecentSms(seconds), []) : null,
      drainSmsQueue: Native.drainSmsQueue ? async () => parse(await Native.drainSmsQueue(), []) : null,

      // Autofill (Chrome and other apps fill a saved login); null on a build made before it existed.
      setAutofillLogins: Native.setAutofillLogins ? (json) => Native.setAutofillLogins(json) : null,
      autofillCount: Native.autofillCount ? () => Native.autofillCount() : null,
      isAutofillSelected: Native.isAutofillSelected ? () => Native.isAutofillSelected() : null,
      openAutofillSettings: Native.openAutofillSettings ? () => Native.openAutofillSettings() : null,

      // Screen time (usage access); null on a build made before it existed.
      hasUsageAccess: Native.hasUsageAccess ? () => Native.hasUsageAccess() : null,
      openUsageAccessSettings: Native.openUsageAccessSettings ? () => Native.openUsageAccessSettings() : null,
      getUsage: Native.getUsage ? async (fromMs, toMs) => parse(await Native.getUsage(fromMs, toMs), { apps: [], screenMs: 0, unlocks: 0, pickups: 0, hours: [] }) : null,

      // Backup into a folder picked with the system folder picker, a phone folder or a Google Drive folder, through DocumentsContract (src/treeFiles.js).
      // Each is null on a build made before it existed. treeList gives [{ uri, name, size, modified, mime }].
      treePersist: Native.treePersist ? (tree) => Native.treePersist(tree) : null,
      treeCreateFile: Native.treeCreateFile ? (tree, name, mime, text) => Native.treeCreateFile(tree, name, mime, text) : null,
      treeWriteFile: Native.treeWriteFile ? (doc, text) => Native.treeWriteFile(doc, text) : null,
      treeReadFile: Native.treeReadFile ? (doc) => Native.treeReadFile(doc) : null,
      treeList: Native.treeList ? async (tree) => parse(await Native.treeList(tree), []) : null,
      treeDelete: Native.treeDelete ? (doc) => Native.treeDelete(doc) : null,

      // Google Drive backup: { token } or a rejection (E_DRIVE_CONSENT, E_DRIVE_CANCELLED, E_DRIVE); null on a build without it.
      // Throws the Drive access away so the next interactive driveAuthorize gets a new token; null on a build without it.
      driveReset: Native.driveReset ? async () => Native.driveReset() : null,
      driveAuthorize: Native.driveAuthorize ? async (interactive) => parse(await Native.driveAuthorize(!!interactive), null) : null,
      hasStepCounter: () => Native.hasStepCounter(),
      getStepCounter: async () => parse(await Native.getStepCounter(), { available: false, steps: 0, bootAt: 0 }),
      drainStepDays: async () => parse(await Native.drainStepDays(), {}),
      // Days and hours together; null on an older build without it (the caller then uses drainStepDays).
      drainSteps: Native.drainSteps ? async () => parse(await Native.drainSteps(), null) : null,
      // The steps the counter has taken that the app has not saved yet, not cleared ({ days }); null on a build without it.
      // Asks the sensor for the steps it is still holding back; null on a build without it.
      flushSteps: Native.flushSteps ? async () => { try { return await Native.flushSteps(); } catch { return false; } } : null,
      peekSteps: Native.peekSteps ? async () => parse(await Native.peekSteps(), null) : null,

      startTracking: (pollSeconds) => Native.startTracking(pollSeconds),
      stopTracking: () => Native.stopTracking(),
      isTracking: () => Native.isTracking(),

      // The Attendance tool was removed. An app build made before that still has the office watching inside its service: this tells it
      // once to forget the office and to take its office notification away. A newer build has neither function, and this does nothing.
      forgetOffice: async () => {
        for (const [name, arg] of [['setOffice', '{}'], ['clearOngoing']]) {      // functions only an older build has: looked up by name
          if (typeof Native[name] === 'function') await Native[name](...(arg === undefined ? [] : [arg]));
        }
        return true;
      },

      isBatteryOptimised: () => Native.isBatteryOptimised(),
      requestIgnoreBatteryOptimisations: () => Native.requestIgnoreBatteryOptimisations(),
      openAppSettings: () => Native.openAppSettings(),
      // Voice entry: what the phone's speech recogniser heard; null on an older build without it (typing is offered then).
      listenSpeech: Native.listenSpeech ? (prompt) => Native.listenSpeech(String(prompt || '')) : null,
      setRecentsHidden: (hidden) => (Native.setRecentsHidden ? Native.setRecentsHidden(!!hidden) : Promise.resolve(false)),

      isExactAlarmAllowed: () => Native.isExactAlarmAllowed(),
      requestExactAlarmPermission: () => Native.requestExactAlarmPermission(),

      installInfo: Native.installInfo ? async () => parse(await Native.installInfo(), null) : null,
      // Dynamic Color (Android 12+): the wallpaper palette's tones, or null (older Android, or a build made before it existed).
      dynamicColors: Native.dynamicColors ? async () => parse(await Native.dynamicColors(), null) : null,
      // clearAfterMs > 0 (older builds ignore it): an alarm clears the clipboard later, even with the app closed.
      // An older build's copySensitive takes ONE argument, and a second one makes the phone throw (the crash seen as a NoSuchMethodError in
      // Recent problems), so the second argument is sent only to a build that also has cancelClipboardClear (the build that takes two).
      copySensitive: Native.copySensitive
        ? (text, clearAfterMs) => (Native.cancelClipboardClear
          ? Native.copySensitive(String(text ?? ''), Math.max(0, Math.floor(Number(clearAfterMs) || 0)))
          : Native.copySensitive(String(text ?? '')))
        : null,
      cancelClipboardClear: Native.cancelClipboardClear ? () => Native.cancelClipboardClear() : null,
      // FLAG_SECURE on or off: blank screenshots / recording / recent-apps preview. False without an activity; null on an older build.
      setSecureScreen: Native.setSecureScreen ? (on) => Native.setSecureScreen(!!on) : null,
      // base64 in / base64 out, PBKDF2-HMAC-SHA256 over the raw password bytes; null on an older build. Prefer pbkdf2Native in src/tracker.js.
      pbkdf2Sha256: Native.pbkdf2Sha256 ? (passwordB64, saltB64, iterations, lengthBytes) => Native.pbkdf2Sha256(String(passwordB64), String(saltB64), iterations | 0, lengthBytes | 0) : null,

      scheduleFullScreenAlarm: (taskId, atMs, title, body) => Native.scheduleFullScreenAlarm(taskId, atMs, title, body),
      cancelFullScreenAlarm: (taskId) => Native.cancelFullScreenAlarm(taskId),
      isFullScreenIntentAllowed: () => Native.isFullScreenIntentAllowed(),
      requestFullScreenIntentPermission: () => Native.requestFullScreenIntentPermission(),
      ringerMode: () => (Native.ringerMode ? Native.ringerMode() : Promise.resolve('normal')),
      canDrawOverlays: () => (Native.canDrawOverlays ? Native.canDrawOverlays() : Promise.resolve(null)),
      requestOverlayPermission: () => (Native.requestOverlayPermission ? Native.requestOverlayPermission() : Promise.resolve(false)),
      // Snooze / Done answered on the alarm screen with the app closed; [] on a build made before it could.
      drainAlarmActions: Native.drainAlarmActions ? async () => parse(await Native.drainAlarmActions(), []) : async () => [],
      consumeInitialAlarmAction: async () => parse(await Native.consumeInitialAlarmAction(), null),
      setClockSound: (id) => (Native.setClockSound ? Native.setClockSound(String(id || 'default')) : Promise.resolve(false)),
      setAlarmSound: (id) => (Native.setAlarmSound ? Native.setAlarmSound(String(id || 'default')) : Promise.resolve(false)),
      // Gradual volume, volume floor and the one extra ring; the alarm's diary; phone settings that can silence it.
      setAlarmOptions: (o) => (Native.setAlarmOptions ? Native.setAlarmOptions(JSON.stringify(o || {})) : Promise.resolve(false)),
      // The app's language for the full-screen alarm's words; a build without it just keeps English.
      setUiLanguage: (lang) => (Native.setUiLanguage ? Native.setUiLanguage(String(lang || 'en')) : Promise.resolve(false)),
      getAlarmHistory: async () => (Native.getAlarmHistory ? parse(await Native.getAlarmHistory(), []) : []),
      clearAlarmHistory: () => (Native.clearAlarmHistory ? Native.clearAlarmHistory() : Promise.resolve(false)),
      // 'wifi' | 'mobile' | 'ethernet' | 'other' | 'none'; 'unknown' on a build without it.
      networkKind: async () => (Native.networkKind ? String((await Native.networkKind()) || 'unknown') : 'unknown'),
      // The app update's progress in the status bar (a notification with a progress bar); an older build simply lacks it.
      showUpdateProgress: (title, percent, text, indeterminate) => (Native.showUpdateProgress ? Native.showUpdateProgress(String(title || ''), Math.round(percent) || 0, String(text || ''), !!indeterminate) : Promise.resolve(false)),
      clearUpdateProgress: () => (Native.clearUpdateProgress ? Native.clearUpdateProgress() : Promise.resolve(false)),
      // The phone's Do Not Disturb ('dnd') or sound / volume ('sound') settings.
      openAlarmSoundSettings: (kind) => (Native.openAlarmSoundSettings ? Native.openAlarmSoundSettings(String(kind || 'sound')) : Promise.resolve(false)),
      // The sitting alert ("you have not walked for N minutes"): settings in (see src/tracker.js normalizeSittingConfig), state out.
      // False / null on a build without it or a phone without a step counter.
      setSittingAlert: (json) => (Native.setSittingAlert ? Native.setSittingAlert(String(json || '{}')) : Promise.resolve(false)),
      getSittingState: async () => (Native.getSittingState ? parse(await Native.getSittingState(), null) : null),
      getAlarmLog: async () => (Native.getAlarmLog ? parse(await Native.getAlarmLog(), []) : []),
      clearAlarmLog: () => (Native.clearAlarmLog ? Native.clearAlarmLog() : Promise.resolve(false)),
      getAlarmHealth: async () => (Native.getAlarmHealth ? parse(await Native.getAlarmHealth(), null) : null),
      ringingTask: async () => (Native.ringingTask ? String((await Native.ringingTask()) || '') : ''),
      stopAlarmRinging: (prefix) => (Native.stopAlarmRinging ? Native.stopAlarmRinging(String(prefix || '')) : Promise.resolve(false)),
      listFullScreenAlarms: async () => (Native.listFullScreenAlarms ? parse(await Native.listFullScreenAlarms(), []) : []),
      // An older build without it simply keeps ringing (the safe side).
      setWebActiveUntil: (ms) => (Native.setWebActiveUntil ? Native.setWebActiveUntil(Math.max(0, Number(ms) || 0)) : Promise.resolve(false)),
    }
  : null;
