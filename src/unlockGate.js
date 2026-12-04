import AsyncStorage from '@react-native-async-storage/async-storage';
import { FRESH_LOCK, recordFail, recordSuccess, waitLeft, waitText, countsAsFail } from './securityCore';
import { quiet } from './errorLog';

/**
 * The wait after wrong unlocks, for the Cards and Passwords tools. The count and the time to wait are kept on the phone, so closing the
 * app does not reset them: after the third wrong unlock in a row the next try waits 30 seconds, then 1 minute, 5 minutes and 15 minutes.
 * A right unlock forgets it all. Each tool has its own count ('cards', 'passwords'). The phone's own prompt adds its own limits on top.
 */
const keyOf = (tool) => `MPT_UNLOCK_GATE_${tool}`;

export async function readGate(tool) {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(keyOf(tool))) || 'null');
    return v && typeof v === 'object' ? { fails: Number(v.fails) || 0, until: Number(v.until) || 0 } : { ...FRESH_LOCK };
  } catch (e) { quiet('unlockGate')(e); return { ...FRESH_LOCK }; }
}
const writeGate = (tool, state) => AsyncStorage.setItem(keyOf(tool), JSON.stringify(state)).catch(quiet('unlockGate'));

/** Milliseconds this tool still has to wait before an unlock may be tried (0 = go ahead). */
export async function gateWait(tool, now = Date.now()) { return waitLeft(await readGate(tool), now); }

/**
 * Runs `unlock()` (the phone's prompt) unless a wait is running. Returns what unlock returned, or { ok: false, waitMs, waitText } while waiting.
 * A wrong try is counted, a right one clears the count, a closed prompt changes nothing.
 */
export async function gatedUnlock(tool, unlock, now = () => Date.now()) {
  const gate = await readGate(tool);
  const left = waitLeft(gate, now());
  if (left > 0) return { ok: false, waitMs: left, waitText: waitText(left) };
  const res = await unlock();
  if (res && res.ok) { if (gate.fails || gate.until) await writeGate(tool, recordSuccess()); return res; }
  if (countsAsFail(res)) {
    const next = recordFail(gate, now());
    await writeGate(tool, next);
    const wait = waitLeft(next, now());
    return wait > 0 ? { ...res, waitMs: wait, waitText: waitText(wait) } : res;
  }
  return res;
}

/** Forgets the wait and the count of wrong unlocks for a tool (a wallet with nothing saved has nothing to protect, so no wait applies). */
export async function clearGate(tool) { await writeGate(tool, recordSuccess()); }
