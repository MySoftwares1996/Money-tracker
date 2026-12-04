/**
 * The numbers behind the live motion of the Cards (and Password Manager) lock page and card page. Pure: no React Native, no timers,
 * so it is tested (tests/suites/cards-live.mjs). src/CardsMotion.js plays it. Every piece first asks the same question as the rest of
 * the iOS motion (src/iosMotionCore.js motionPlan): the phone's reduce-motion switch turns all of it off, Smooth and soft mode keeps
 * it short and plain.
 */

export const LOCK_PULSE_MS = 1600;      // the ring round the locked circle breathes out over this long, again and again
export const LOCK_SHRINK_MS = 240;      // on success the lock shrinks and turns away ...
export const CIRCLE_GREEN_MS = 240;     // ... while the circle turns green
export const CHECK_DRAW_MS = 500;       // the white tick is drawn in over this long
export const SUCCESS_PULSE_MS = 900;    // one green pulse leaves the circle
export const ROW_STAGGER_MS = 200;      // the cards slide in one by one, this far apart
export const ROW_SLIDE_MS = 320;        // each slide takes this long
export const ROW_FROM_X = 40;           // ... from this far to the right
export const ROW_OUT_MS = 260;          // a deleted card slides out over this long
export const ROW_ANIMATED = 6;          // only the first six rows wait their turn; the rest are simply there
export const FLIP_HALF_MS = 130;        // Show: the value turns edge-on, changes, turns back (two halves)
export const TOAST_IN_MS = 240;
export const TOAST_HOLD_MS = 2500;
export const TOAST_OUT_MS = 200;
export const RELOCK_MS = 420;           // the lock bounces back in
export const RELOCK_NOTE_MS = 3000;     // "Locked again" stays this long
export const SHAKE_STEP_MS = 60;
export const SHAKE_X = [-10, 10, -8, 8, -4, 4, 0];   // a gentle shake, in points, one step each

const num = (n, d = 0) => (Number.isFinite(Number(n)) ? Number(n) : d);

/** Scales every time for the mode: reduce motion -> 0 (nothing moves), Smooth and soft -> about half. `plan` is motionPlan(). */
export function timesFor(plan) {
  const animate = !!(plan && plan.animate);
  const k = !animate ? 0 : plan.spring ? 1 : 0.5;
  const ms = (n) => Math.round(num(n) * k);
  return {
    animate,
    spring: !!(plan && plan.spring),
    pulseMs: animate ? LOCK_PULSE_MS : 0,
    shrinkMs: ms(LOCK_SHRINK_MS), greenMs: ms(CIRCLE_GREEN_MS), drawMs: ms(CHECK_DRAW_MS), successPulseMs: ms(SUCCESS_PULSE_MS),
    stagger: ms(ROW_STAGGER_MS), slideMs: ms(ROW_SLIDE_MS), outMs: ms(ROW_OUT_MS), flipHalfMs: ms(FLIP_HALF_MS),
    toastInMs: ms(TOAST_IN_MS), toastOutMs: ms(TOAST_OUT_MS), relockMs: ms(RELOCK_MS), shakeStepMs: ms(SHAKE_STEP_MS),
    toastHoldMs: TOAST_HOLD_MS,
  };
}

/** How long the unlock celebration lasts before the list takes over: the lock turns away, the tick draws, the pulse leaves. 0 with no motion. */
export function unlockSequenceMs(times) {
  if (!times || !times.animate) return 0;
  return times.shrinkMs + times.drawMs + Math.round(times.successPulseMs * 0.6);
}

/** The wait before row `index` slides in after an unlock (200 ms apart), or -1 when that row just appears (past the sixth, or no motion). */
export function rowDelay(index, times) {
  if (!times || !times.animate || !times.stagger) return -1;
  const i = Math.max(0, Math.floor(num(index)));
  return i < ROW_ANIMATED ? i * times.stagger : -1;
}

/** The steps of the shake as [{ x, ms }]; empty with no motion. */
export function shakeSteps(times) {
  if (!times || !times.animate || !times.shakeStepMs) return [];
  return SHAKE_X.map((x) => ({ x, ms: times.shakeStepMs }));
}

/** The ring of a copy button that counts down the clear delay: 1 = full when copied, 0 = the clipboard is cleared. */
export function countdownShare(elapsedMs, totalMs) {
  const total = num(totalMs);
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - num(elapsedMs) / total));
}

/** Whole seconds left of the clear delay (for a spoken label). */
export function secondsLeft(elapsedMs, totalMs) {
  return Math.max(0, Math.ceil((num(totalMs) - num(elapsedMs)) / 1000));
}

/** The stroke offset of the tick: the path is `length` long; 1 = not drawn, 0 = fully drawn. */
export function drawOffset(progress, length) {
  const p = Math.min(1, Math.max(0, num(progress)));
  return Math.round(num(length) * (1 - p) * 100) / 100;
}

/** What the page shows while the lock goes through its states: 'locked' | 'checking' | 'success' | 'relocked'. */
export function lockPhase({ celebrating = false, checking = false, relocked = false } = {}) {
  if (celebrating) return 'success';
  if (checking) return 'checking';
  return relocked ? 'relocked' : 'locked';
}

/** Which toast and ring to show after a copy: null when nothing was copied. */
export function copyState(copied) {
  return copied && copied.key ? { key: copied.key, what: String(copied.what || '') } : null;
}
