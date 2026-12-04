import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeSerial } from './serialQueue';
import { toEntry, pushEntry, isNoise, uncaughtPlan } from './errorLogCore';

const KEY = 'MPT_ERRORLOG_V1';
const serial = makeSerial(10000, 'error log');

export async function readErrorLog() {
  try { return JSON.parse((await AsyncStorage.getItem(KEY)) || '[]'); } catch { return []; }
}

/** Never throws: recording a problem must not cause another. */
export function logError(source, error) {
  return serial(async () => {
    const next = pushEntry(await readErrorLog(), toEntry(source, error));
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  }).catch(() => {});
}

/**
 * For `.catch(quiet('backup'))`: a failure the person need not be told about (the next try or refresh covers it) still leaves a line in the
 * problem log, unless it is only a lost connection, so a real fault (a rule that refuses, a missing field) can be found later instead of vanishing.
 */
const lastLogged = new Map();
export const QUIET_EVERY_MS = 10 * 60 * 1000;      // the same failure from the same place is written at most this often
export const quiet = (source) => (error) => {
  if (isNoise(error)) return;
  const k = `${source}|${String(error?.message ?? error).slice(0, 80)}`;
  const now = Date.now();
  if (now - (lastLogged.get(k) || 0) < QUIET_EVERY_MS) return;
  lastLogged.set(k, now);
  logError(source, error);
};

/** Problem-log sources of tools that were removed: their old lines only confuse. */
export const REMOVED_SOURCES = ['landmarks', 'Landmarks', 'LandmarkSync', 'messages', 'Messages', 'messages-api', 'chat', 'Chat', 'Call', 'friends',   // removed Famous places tool, Messages
  'message-alerts', 'message-alerts-task', 'messageAlerts', 'VoiceBar', 'CommunityRules', 'ShareTo', 'safety', 'firebase', 'sms', 'cardNotices'];   // ...and bank-SMS reading

/** Removes the removed tools' lines from the problem log (run once at start). Never throws. */
export function dropRemovedSources() {
  return serial(async () => {
    const list = await readErrorLog();
    const kept = list.filter((e) => !REMOVED_SOURCES.includes(e?.source));
    if (kept.length !== list.length) await AsyncStorage.setItem(KEY, JSON.stringify(kept));
  }).catch(() => {});
}

export const clearErrorLog = () => AsyncStorage.removeItem(KEY).catch(() => {});

let installed = false;
let appUp = false;
/** Called once the app has loaded its data and shown its first screen: from then on a stray error in a timer or listener no longer closes the app. */
export const markAppUp = () => { appUp = true; };
/**
 * Records uncaught errors and unhandled promise rejections, then lets the normal handling carry on
 * (the red-box in development, the crash screen otherwise).
 */
export function installErrorLog() {
  if (installed) return;
  installed = true;
  try {
    const eu = global.ErrorUtils;
    const previous = eu?.getGlobalHandler?.();
    eu?.setGlobalHandler?.((error, isFatal) => {
      const plan = uncaughtPlan(isFatal, appUp);
      logError(plan.kind, error);
      if (plan.kind === 'error' || !plan.carryOn) { if (previous) previous(error, isFatal); }     // a crash before the app is up keeps the normal handling
    });
  } catch { /* no handler hook on this runtime */ }
  try {
    global.HermesInternal?.enablePromiseRejectionTracker?.({
      allRejections: true,
      onUnhandled: (id, error) => { logError('promise', error); },
    });
  } catch { /* not Hermes */ }
}

/**
 * Where the last start got to, so a start that froze on a white screen leaves a trace: each start notes "js" (the bundle
 * began), "ready" (the saved data was read) and "shown" (the first screen painted). The next start, finding the note
 * stopped before "shown" from a recent start, adds one line to Recent problems naming the stage it stopped at.
 */
const BOOT_KEY = 'MPT_BOOT_STAGE';
export function noteBoot(stage) {
  AsyncStorage.setItem(BOOT_KEY, JSON.stringify({ stage, at: Date.now() })).catch(() => {});
}
export async function checkLastBoot() {
  try {
    const raw = await AsyncStorage.getItem(BOOT_KEY);
    const last = raw ? JSON.parse(raw) : null;
    if (last && last.stage !== 'shown' && Date.now() - last.at < 6 * 60 * 60 * 1000) {
      logError('startup', new Error(`The last start stopped before the first screen (stage: ${last.stage})`));
    }
  } catch (e) { /* nothing to report */ }
  noteBoot('js');
}
