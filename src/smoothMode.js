/**
 * Smooth and soft mode (Settings > Look): the app draws less and moves more gently.
 *
 * Kept as a tiny module with one in-memory flag so hot paths (a press, a list row, a transition, the blur check) read a
 * module variable and never React state. The flag is set when the saved data is ready and again whenever the setting
 * changes (src/store.js), and it starts OFF (the mode is retired, see smoothFrom). Pure (no React Native),
 * so the numbers here are tested. What each switch turns off is listed in docs/ or the release note; the callers are
 * src/blurSafe.js, src/glass.js, src/themeData.js (shadows), src/ui.js (press, fade, count-up), src/motion.js and App.js.
 */

let smooth = false;
const listeners = new Set();

/** Smooth and soft mode is retired: Ledger draws no shadows or blur, and the live motion (count-up, fly-up, pops, wiggle) always plays in full. A saved `smoothMode: true` is ignored. */
export const smoothFrom = () => false;

/** True while smooth mode is on. */
export const isSmooth = () => smooth;

/** Set the flag (store ready, or the switch). Returns true when it changed. */
export function setSmooth(on) {
  const next = on !== false;
  if (next === smooth) return false;
  smooth = next;
  listeners.forEach((fn) => { try { fn(next); } catch { /* a listener must not break the others */ } });
  return true;
}

/** Be told when the flag changes; returns the way to stop. */
export function onSmoothChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** One value for the normal look and another for smooth mode. */
export const pick = (normal, soft, on = smooth) => (on ? soft : normal);

/** How long a screen or sheet takes to come in, in ms: 360 normally, 240 in smooth mode (sheets 300 and 240). */
export const TRANSITION_MS = { screen: [360, 240], sheet: [300, 240] };
export const transitionMs = (kind = 'screen', on = smooth) => TRANSITION_MS[kind][on ? 1 : 0];

/** The longest a list item waits before it fades in: 240 ms normally, 90 ms in smooth mode (a long list never cascades). */
export const MAX_STAGGER_MS = [240, 90];

/**
 * How a FadeInUp plays: when it starts, how long it takes, how far it rises and whether it also grows from 0.97.
 * Smooth mode: wait at most 90 ms, 220 ms long, a short rise and no scaling.
 */
export function fadeParams({ delay = 0, distance = 18, duration = 420 } = {}, on = smooth) {
  const wait = Math.max(0, Math.min(Number(delay) || 0, MAX_STAGGER_MS[on ? 1 : 0]));
  if (on) return { wait, duration: Math.min(duration, 220), distance: Math.min(distance, 10), grow: false, from: 0.5 };
  return { wait, duration: Math.min(duration, 320), distance, grow: true, from: 0.35 };
}

/** How a press feels: smooth mode dips to 0.98 and back, no spring and no bounce; otherwise a spring to `to`. */
export function pressParams(to = 0.96, on = smooth) {
  return on ? { to: 0.98, spring: false, inMs: 80, outMs: 140 } : { to, spring: true, inMs: 0, outMs: 0 };
}

/** Whether looping or ambient animations (orbit, breathing, pulses) may run. Only when smooth mode is off. */
export const ambientAllowed = (on = smooth) => !on;

/** An Android elevation, lowered in smooth mode (a drop shadow over many cards is costly): never above 2. */
export const liftOf = (n, on = smooth) => (on ? Math.min(Number(n) || 0, 2) : Number(n) || 0);
