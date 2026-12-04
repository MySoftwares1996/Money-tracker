/**
 * The steps counted while the app was closed (the background reading and the service queue them in storage) and how they are banked into the
 * app's data. Kept in a module of its own with no native imports, so the store can bank them while it loads and every screen then shows the
 * same number the notifications do from the first frame (src/stepCounter.js re-exports both).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { quiet } from './errorLog';

export const PENDING_KEY = 'MPT_STEP_PENDING';   // [{ dayKey, steps, hour }]

/** Everything queued, handed back and cleared. Drained by the store at load, the Steps screen and the Dashboard. */
export async function drainPendingSteps() {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    if (!raw) return [];
    await AsyncStorage.removeItem(PENDING_KEY);
    const rows = JSON.parse(raw);
    return Array.isArray(rows) ? rows : [];
  } catch (e) { quiet('stepCounter')(e); return []; }
}

/** Adds drained `{ dayKey, steps, hour }` rows to the store's daily and hourly totals. */
export function bankSteps(db, queued) {
  // Count my steps switched off (Settings > Permissions): what the service counted is not kept.
  if (db?.settings?.countSteps === false) return db;
  if (!queued?.length) return db;
  const daily = { ...db.steps.daily };
  const hourly = { ...(db.steps.hourly || {}) };
  for (const q of queued) {
    daily[q.dayKey] = (daily[q.dayKey] || 0) + q.steps;
    const forDay = { ...(hourly[q.dayKey] || {}) };
    const hr = q.hour ?? new Date().getHours();
    forDay[hr] = (forDay[hr] || 0) + q.steps;
    hourly[q.dayKey] = forDay;
  }
  return { ...db, steps: { ...db.steps, daily, hourly } };
}
