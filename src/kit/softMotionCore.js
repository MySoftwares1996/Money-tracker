/**
 * Softer ×3 (the owner asked for a much smoother, softer feel): every spring in the app settles without a bounce and a little
 * slower, so nothing jumps, overshoots or wobbles. Pure (no React Native): tested in tests/suites/soft-motion-x3.mjs.
 *
 *   softSpring(speed, bounciness)  for Animated.spring's { speed, bounciness }: bounciness becomes 0 (no overshoot) and the speed
 *                                  drops to 70% (never under 8), so a spring glides in and stops softly.
 * A press going DOWN keeps its quick speed (the app still answers the finger at once); only the way back is softened.
 */
export const SOFT_X3 = Object.freeze({ speedShare: 0.7, minSpeed: 8, bounce: 0 });

const num = (n, d) => (Number.isFinite(Number(n)) ? Number(n) : d);

/** { speed, bounciness } for Animated.spring: no bounce, 70% of the speed (at least 8). */
export function softSpring(speed = 12, bounciness = 0) {
  void bounciness; // every bounce is taken out: the old value only says where the spring came from
  return { speed: Math.max(SOFT_X3.minSpeed, Math.round(num(speed, 12) * SOFT_X3.speedShare)), bounciness: SOFT_X3.bounce };
}
