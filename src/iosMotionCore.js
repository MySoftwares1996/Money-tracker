/**
 * The numbers behind the iOS-style motion (src/iosMotion.js draws it). Pure: no React Native, no timers, so it is tested.
 * Every animation first asks motionPlan(): the phone's "reduce motion" switches all of it off, and Smooth and soft mode keeps
 * only short, plain fades (no spring, no bounce, no cascade). A screen that is not in front plays nothing.
 */

export const STAGGER_STEP_MS = 40;       // rows rise in 40 ms apart (Softer ×3: was 30) ...
export const STAGGER_ROWS = 12;          // ... for the first twelve only; a long list never cascades
export const SOFT_STAGGER_CAP_MS = 90;   // in Smooth and soft mode no row waits longer than this
export const RING_MS = 800;              // the health ring fills over this long
export const RING_SOFT_MS = 240;         // ... and over this long in Smooth and soft mode
export const PRESS_SCALE = 0.98;         // a pressed button dips to this (Softer ×3: was 0.96)
export const EXPAND_MS = 340;            // a portal opening in place (Softer ×3: was 260)
export const EXPAND_SOFT_MS = 160;

const num = (n, d = 0) => (Number.isFinite(Number(n)) ? Number(n) : d);
const clamp01 = (n) => Math.min(1, Math.max(0, num(n)));

/**
 * What may move right now. `reduce`: the phone's reduce-motion switch; `smooth`: Smooth and soft mode; `focused`: this screen is in
 * front. { animate, spring, stagger, ringMs, countMs, expandMs }: animate false means "jump straight to the end value".
 */
export function motionPlan({ reduce = false, smooth = false, focused = true } = {}) {
  const animate = !reduce && !!focused;
  return {
    animate,
    spring: animate && !smooth,
    stagger: animate,                                 // rows still rise in, but in smooth mode they wait 90 ms at most (src/smoothMode.js MAX_STAGGER_MS) and rise less far
    staggerCapMs: smooth ? SOFT_STAGGER_CAP_MS : staggerTotal(),
    riseDistance: smooth ? 6 : 8,                     // Softer ×3: rows glide up less far and more slowly (was 14 over 260 ms)
    riseMs: smooth ? 300 : 380,
    ringMs: animate ? (smooth ? RING_SOFT_MS : RING_MS) : 0,
    countMs: animate ? (smooth ? RING_SOFT_MS : RING_MS) : 0,
    expandMs: animate ? (smooth ? EXPAND_SOFT_MS : EXPAND_MS) : 0,
    fadeMs: animate ? (smooth ? 200 : 320) : 0,
  };
}

/** How long row `index` waits before it rises in, or -1 when it is not animated (past the first twelve, or no stagger). */
export function staggerDelay(index, { step = STAGGER_STEP_MS, rows = STAGGER_ROWS, stagger = true } = {}) {
  const i = Math.floor(num(index, -1));
  if (!stagger || i < 0 || i >= rows) return -1;
  return i * step;
}

/** The longest any row waits (the last animated one). */
export const staggerTotal = (rows = STAGGER_ROWS, step = STAGGER_STEP_MS) => Math.max(0, rows - 1) * step;

/** An ease-out curve: fast at first, slow at the end (a count-up should settle, not stop dead). */
export const easeOut = (p) => 1 - (1 - clamp01(p)) ** 3;

/** The whole number a count-up shows `p` (0..1) of the way from 0 to `to`. */
export const countUpValue = (to, p) => Math.round(num(to) * easeOut(p));

/** The distinct whole numbers a count-up to `to` passes through in at most `max` steps (the last one is `to`). */
export function countUpSteps(to, max = 20) {
  const end = Math.round(num(to));
  const n = Math.max(1, Math.floor(num(max, 20)));
  const out = [];
  for (let i = 1; i <= n; i++) {
    const v = countUpValue(end, i / n);
    if (out[out.length - 1] !== v) out.push(v);
  }
  if (!out.length || out[out.length - 1] !== end) out.push(end);
  return out;
}

/* ---------- rings ---------- */

export const ringCircumference = (r) => 2 * Math.PI * Math.max(0, num(r));

/** strokeDashoffset of a ring of radius r filled to `share` (0..1): the whole circle when empty, 0 when full. */
export const ringOffset = (r, share) => ringCircumference(r) * (1 - clamp01(share));

/** The seconds left and how much of the ring remains, for a countdown that began at `startedAt` and lasts `ms`. */
export function countdown(startedAt, now, ms) {
  const total = Math.max(1, num(ms, 1));
  const gone = Math.min(total, Math.max(0, num(now) - num(startedAt)));
  return { left: Math.ceil((total - gone) / 1000), share: (total - gone) / total, done: gone >= total };
}

/** The 0..1 fill of the health ring from the health share of vaultHealth(): never a full ring while something needs attention. */
export function healthRingShare(health, needs = 0) {
  const h = clamp01(health);
  if (num(needs) > 0 && h >= 1) return 0.99;
  return h;
}

/** Press scale, as src/smoothMode.js pressParams does for the rest of the app: smooth mode only dips to 0.98. */
export const pressTarget = (smooth, to = PRESS_SCALE) => (smooth ? 0.98 : to);
