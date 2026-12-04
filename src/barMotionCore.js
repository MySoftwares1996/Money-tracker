/**
 * The numbers behind the pulsing dot and the growing bar (src/barMotion.js). Pure: no React Native, no timers, so it is tested
 * (tests/suites/bar-motion.mjs). Every piece first asks the same question as the rest of the iOS motion (src/iosMotionCore.js
 * motionPlan): the phone's reduce-motion switch turns all of it off (values are final at once), Smooth and soft mode keeps it short
 * and plain (no pulse, about half the time).
 */

export const DOT_PULSE_MS = 1800;         // a pulsing dot sends out a pulse over this long, again and again
export const BAR_GROW_MS = 520;           // a bar grows over this long ...
export const BAR_STAGGER_MS = 60;         // ... each one this much after the one above it
export const BAR_ROWS = 7;                // only seven bars ever wait their turn

const num = (n, d = 0) => (Number.isFinite(Number(n)) ? Number(n) : d);

/**
 * Every time for this render from motionPlan(): reduce motion (or a screen not in front) -> all 0 and `animate` false, so values jump
 * to their end; Smooth and soft -> about half, with no pulse (plain changes only).
 */
export function timesFor(plan) {
  const animate = !!(plan && plan.animate);
  const lively = animate && !!plan.spring;              // Smooth and soft mode keeps it plain
  const k = !animate ? 0 : lively ? 1 : 0.5;
  const ms = (n) => Math.round(num(n) * k);
  return {
    animate,
    lively,
    dotMs: lively ? DOT_PULSE_MS : 0,
    barMs: ms(BAR_GROW_MS),
    barStagger: ms(BAR_STAGGER_MS),
  };
}

/** The wait before bar `index` grows, or -1 when it is simply there (no motion, or past the seventh). */
export function barDelay(index, times) {
  if (!times || !times.animate || !times.barMs) return -1;
  const i = Math.max(0, Math.floor(num(index)));
  return i < BAR_ROWS ? i * times.barStagger : -1;
}
