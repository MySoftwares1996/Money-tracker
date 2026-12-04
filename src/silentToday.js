import AsyncStorage from '@react-native-async-storage/async-storage';
import { quiet } from './errorLog';
import { silentMapOf, isSilentAt, withSilentToday } from './silentTodayCore';

/**
 * Keeps the "Silent today" map on the phone (its own key, read by the booking helpers even when the app is closed and a
 * background task re-books) and answers "is this due on a silent day?". Logic: silentTodayCore.js.
 */
const KEY = 'MPT_SILENT_TODAY_V1';
let cache = null;
const listeners = new Set();

export async function silentMap() {
  if (cache) return cache;
  try { cache = silentMapOf(JSON.parse((await AsyncStorage.getItem(KEY)) || '{}')); } catch (e) { quiet('silentToday')(e); cache = {}; }
  return cache;
}

/** True when `tool` (a SILENT_TOOLS key, or null) is silent on the day of `at`. */
export async function silentAt(tool, at) {
  if (!tool) return false;
  return isSilentAt(await silentMap(), tool, at);
}

/** Turns "Silent today" on or off for one tool and tells whoever listens (the switches on the tool pages). */
export async function setSilentToday(tool, on, now = new Date()) {
  const next = withSilentToday(await silentMap(), tool, on, now);
  cache = next;
  try { await AsyncStorage.setItem(KEY, JSON.stringify(next)); } catch (e) { quiet('silentToday')(e); }
  for (const fn of listeners) fn(next);
  return next;
}

export const subscribeSilent = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
