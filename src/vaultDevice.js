import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Native from '../modules/native-tools';
import * as tracker from './tracker';
import { quiet } from './errorLog';

/**
 * What the Password Manager and Cards ask of the phone itself: a copy that clears itself (15 seconds unless chosen otherwise), and a screen that
 * screenshots, screen recording and the recent-apps picture see as blank. Every call is safe on a build that does not have the native
 * side yet (it quietly does the older thing).
 */

export const CLIPBOARD_CLEAR_MS = 15000;          // the default; the Security page can choose 10, 15 or 30 seconds (securityCore.clipSeconds)

/** True when this build clears the clipboard itself, even with the app in the background or closed. */
export const nativeClears = () => !!(Native && typeof Native.copySensitive === 'function' && typeof Native.cancelClipboardClear === 'function');

let fallbackTimer = null;
let pending = null;                  // the text the fallback is waiting to clear once the app is in front again
let listening = false;

async function clearIfStillThere(text) {
  try { if ((await Clipboard.getStringAsync()) === text) await Clipboard.setStringAsync(''); } catch (e) { quiet('vaultDevice')(e); }
}
// The clipboard is only read while the app is in the foreground (Android hides it from a background app, and an unread clipboard
// must never be taken for "still there"). A copy whose time ran out in the background is checked when the app comes back.
function armFallback(text, ms = CLIPBOARD_CLEAR_MS) {
  if (fallbackTimer) clearTimeout(fallbackTimer);
  pending = null;
  fallbackTimer = setTimeout(() => {
    fallbackTimer = null;
    if (AppState.currentState === 'active') clearIfStillThere(text);
    else pending = text;
  }, ms);
  if (!listening) {
    listening = true;
    AppState.addEventListener('change', (s) => {
      if (s === 'active' && pending) { const p = pending; pending = null; clearIfStillThere(p); }
    });
  }
}

/**
 * Copies a secret. On a build that clears by itself the phone does it after CLIPBOARD_CLEAR_MS (app open or not); on an older one,
 * the app's own timer does it, in the foreground only. A new copy replaces the earlier one's pending clear.
 */
export async function copyCleared(text, ms = CLIPBOARD_CLEAR_MS) {
  const own = nativeClears();
  if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
  pending = null;
  if (Native && typeof Native.copySensitive === 'function') {
    await Native.copySensitive(text, own ? ms : undefined);
  } else {
    await Clipboard.setStringAsync(text);
    // A plain copy must not be wiped by the earlier copy's pending clear.
    if (typeof tracker.cancelClipboardClear === 'function') tracker.cancelClipboardClear().catch(quiet('vaultDevice'));
  }
  if (!own) armFallback(text, ms);
}

/**
 * Cards and Passwords hide from screenshots, screen recording and the recent-apps picture while `block` is true (the default; the Security
 * page can switch it off). The window flag is set when the screen opens and cleared when it closes, and the phone re-applies it every time the
 * app comes back to the front (the native side), so the recent-apps picture is never taken of an open card or password.
 */
export function useSecureScreen(block = true) {
  useEffect(() => {
    if (typeof tracker.setSecureScreen !== 'function') return undefined;
    tracker.setSecureScreen(!!block).catch(quiet('vaultDevice'));
    return () => { tracker.setSecureScreen(false).catch(quiet('vaultDevice')); };
  }, [block]);
}
