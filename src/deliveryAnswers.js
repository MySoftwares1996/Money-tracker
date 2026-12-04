import AsyncStorage from '@react-native-async-storage/async-storage';
import { quiet } from './errorLog';
import { makeSerial } from './serialQueue';

/**
 * The answers given on a morning delivery notification (✓ received, the other amount, Skip). A button can be pressed
 * with the app closed, in a background run that has no React store, so the answer is put in this small queue under its
 * own key; the app takes the queue into the Deliveries data whenever it opens or comes back to the front
 * (App.js), and the Deliveries screen shows it at once. Own file, so notify.js can use it without a cycle.
 */
const ANSWERS_KEY = 'MPT_DELIVERY_ANSWERS_V1';
const locked = makeSerial(30000, 'delivery answers');

/** The quantity a button means, from the notification's data, or null for a button that is not an answer. */
export function answerFromAction(action, payload = {}) {
  if (action === 'DELIVERED') return Number(payload.planned);
  if (action === 'ALT') return Number(payload.alt);
  if (action === 'SKIP') return 0;
  return null;
}

/** Adds one answer; a later answer for the same item and day replaces the earlier. */
export const recordDeliveryAnswer = ({ itemId, key, qty }) => locked(async () => {
  if (!itemId || !/^\d{4}-\d{2}-\d{2}$/.test(String(key)) || !Number.isFinite(Number(qty))) return false;
  let list = [];
  try { list = JSON.parse((await AsyncStorage.getItem(ANSWERS_KEY)) || '[]'); } catch (e) { quiet('deliveryAnswers')(e); list = []; }
  list = list.filter((a) => !(a.itemId === itemId && a.key === key));
  list.push({ itemId, key, qty: Number(qty), at: Date.now() });
  await AsyncStorage.setItem(ANSWERS_KEY, JSON.stringify(list.slice(-200)));
  return true;
}).catch((e) => { quiet('deliveryAnswers')(e); return false; });

/** The waiting answers, oldest first, and the queue emptied. */
export const takeDeliveryAnswers = () => locked(async () => {
  const raw = await AsyncStorage.getItem(ANSWERS_KEY);
  if (!raw) return [];
  await AsyncStorage.removeItem(ANSWERS_KEY);
  try { const list = JSON.parse(raw); return Array.isArray(list) ? list : []; } catch (e) { quiet('deliveryAnswers')(e); return []; }
}).catch((e) => { quiet('deliveryAnswers')(e); return []; });

/** The waiting answers, left in the queue (for the month-end figures, which count them before the app has taken them in). */
export const peekDeliveryAnswers = () => locked(async () => {
  try { const list = JSON.parse((await AsyncStorage.getItem(ANSWERS_KEY)) || '[]'); return Array.isArray(list) ? list : []; } catch (e) { quiet('deliveryAnswers')(e); return []; }
}).catch((e) => { quiet('deliveryAnswers')(e); return []; });

/**
 * A copy of the deliveries as of the last booking. The month-end notice is worked out from it when an answer is pressed
 * with the app closed (a background run has no access to the app's data), so the notice counts that answer too.
 */
const SNAPSHOT_KEY = 'MPT_DELIVERY_SNAPSHOT_V1';
export const saveDeliverySnapshot = (deliveries) => AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ items: deliveries?.items || [], marks: deliveries?.marks || {} })).catch(quiet('deliveryAnswers'));
export async function loadDeliverySnapshot() {
  try { const d = JSON.parse((await AsyncStorage.getItem(SNAPSHOT_KEY)) || 'null'); return d && Array.isArray(d.items) ? d : null; } catch (e) { quiet('deliveryAnswers')(e); return null; }
}
