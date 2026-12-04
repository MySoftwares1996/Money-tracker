import AsyncStorage from '@react-native-async-storage/async-storage';
import { quiet } from './errorLog';

/**
 * Drinks added without opening the app - the widget's "+250 / +500" buttons, a reminder's buttons, the alarm screen's
 * answers read by the background task - wait here until the app adds them to the log (water.mergeQueued, once each by id).
 * Kept apart from the app's data because those run in the background, where writing the whole data could undo a change
 * the open app had just made.
 */
const KEY = 'MPT_WATER_QUEUE_V1';
const MAX = 60;

export async function readQueue() {
  try { const v = JSON.parse((await AsyncStorage.getItem(KEY)) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { quiet('waterQueue')(e); return []; }
}

/** Adds a drink to the queue: { ml, at?, kind? }. Returns the queued entry. */
export async function queueDrink({ ml, at = new Date(), kind = 'water', id = null } = {}) {
  const n = Math.round(Number(ml));
  if (!(n > 0) || n > 5000) return null;
  const when = new Date(at);
  // A fixed id (a notification button: its notification and button) makes a second delivery of the same tap a no-op.
  const entry = { id: id || `q${when.getTime()}${Math.random().toString(36).slice(2, 6)}`, at: when.toISOString(), ml: n, kind };
  const list = await readQueue();
  if (list.some((x) => x.id === entry.id)) return null;
  await AsyncStorage.setItem(KEY, JSON.stringify([...list, entry].slice(-MAX))).catch(quiet('waterQueue'));
  return entry;
}

/** Takes the newest queued drink back out (the widget's Undo). Returns it, or null when the queue is empty. */
export async function undoLastQueued() {
  const list = await readQueue();
  if (!list.length) return null;
  const last = list[list.length - 1];
  await AsyncStorage.setItem(KEY, JSON.stringify(list.slice(0, -1))).catch(quiet('waterQueue'));
  return last;
}

/** The queued drinks, removed from the queue (the app adds them to the log). */
export async function takeQueue() {
  const list = await readQueue();
  if (list.length) await AsyncStorage.removeItem(KEY).catch(quiet('waterQueue'));
  return list;
}
