/**
 * The numbers behind Home's opening motion (src/HomeMotion.js plays them; the general rules - reduce motion, Smooth and soft
 * mode, only the screen in front - are in src/iosMotionCore.js). Pure: no React Native, no timers, so it is tested.
 *
 *   - the sections of Home rise in one after another (HOME_RISE_STEP_MS), the Most used icons pop with a small overshoot
 *   - the Today ring and the numbers on the tiles count up from 0, ONCE per app start (not when you come back to Home)
 *   - the tiles under the first frame wait for the screen to be idle; a grey shimmer shows only if that takes over 150 ms
 *   - a tab change fades and slides the page in over 220 ms; the chosen tab's icon bounces once
 */
import { easeOut } from './iosMotionCore';

export const HOME_RISE_STEP_MS = 45;      // each section of Home starts this much after the one above it
export const HOME_RISE_SECTIONS = 8;      // only the first eight sections move
export const POP_BASE_MS = 120;           // the Most used icons start after the first sections
export const POP_STEP_MS = 50;            // ... and pop this far apart
export const POP_OVERSHOOT = 1.08;        // the biggest size of the pop (then it settles to 1)
export const TAB_FADE_MS = 220;           // a tab's page comes in over this long
export const TAB_SLIDE_PX = 24;           // ... sliding in from this far to the side
export const TAB_BOUNCE_SCALE = 1.2;      // the chosen tab's icon grows to this once
export const SKELETON_AFTER_MS = 150;     // the shimmer shows only when the tiles are not ready after this long
export const COUNT_STEPS = 16;            // a count-up shows at most this many different numbers

/** The wait before Home section `index` rises in, or -1 for a section that does not move (past the first eight, or off). */
export function riseDelay(index, on = true) {
  const i = Math.floor(Number(index));
  if (!on || !Number.isFinite(i) || i < 0 || i >= HOME_RISE_SECTIONS) return -1;
  return i * HOME_RISE_STEP_MS;
}

/** The wait before Most used icon `index` pops, or -1 when it does not. */
export function popDelay(index, on = true) {
  const i = Math.floor(Number(index));
  if (!on || !Number.isFinite(i) || i < 0 || i > 11) return -1;
  return POP_BASE_MS + i * POP_STEP_MS;
}

/** The scale of a pop `p` (0..1) of the way through: 0.6 -> a little past 1 (POP_OVERSHOOT) -> 1. */
export function popScale(p) {
  const x = Math.min(1, Math.max(0, Number(p) || 0));
  if (x < 0.7) return 0.6 + (POP_OVERSHOOT - 0.6) * (x / 0.7);
  return POP_OVERSHOOT - (POP_OVERSHOOT - 1) * ((x - 0.7) / 0.3);
}

/**
 * Whether something that plays once per app start may play now. `seen` is a Set kept for the life of the app; asking marks it.
 * The first ask for a key answers true, every later one false (coming back to Home does not replay the opening).
 */
export function firstThisStart(seen, key) {
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}

/** The first number in a text, with what stands before and after it, or null when there is nothing to count (a time, a date, no digits). */
export function splitNumber(text) {
  const s = String(text == null ? '' : text);
  if (/\d{1,2}:\d{2}/.test(s)) return null;                         // 6:02 am: a time is never counted up
  const m = /\d[\d,]*(?:\.\d+)?/.exec(s);
  if (!m) return null;
  const raw = m[0];
  return { before: s.slice(0, m.index), raw, after: s.slice(m.index + raw.length), grouped: raw.includes(','), decimals: raw.includes('.') ? raw.split('.')[1].length : 0, value: Number(raw.replace(/,/g, '')) };
}

/** A number written like the text it replaces: Indian grouping (35,388 / 1,50,000) when the original had commas, else plain. */
export function formatLike(n, grouped, decimals = 0) {
  const v = decimals ? Number(n).toFixed(decimals) : String(Math.round(Number(n) || 0));
  if (!grouped) return v;
  const [int, frac] = v.split('.');
  const neg = int.startsWith('-');
  const d = neg ? int.slice(1) : int;
  const last3 = d.slice(-3);
  const rest = d.slice(0, -3);
  const lead = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},` : '';
  return `${neg ? '-' : ''}${lead}${last3}${frac ? `.${frac}` : ''}`;
}

/** The text `p` (0..1) of the way through a count-up: the first number grows from 0, the rest of the text stays. A text with no number stays as it is. */
export function countText(text, p) {
  const parts = splitNumber(text);
  if (!parts) return String(text == null ? '' : text);
  const x = Math.min(1, Math.max(0, Number(p) || 0));
  if (x >= 1) return String(text);
  const v = parts.value * easeOut(x);
  return `${parts.before}${formatLike(parts.decimals ? v : Math.round(v), parts.grouped, parts.decimals)}${parts.after}`;
}

/** The texts a count-up passes through (at most COUNT_STEPS), the last one being the text itself. */
export function countTextSteps(text, steps = COUNT_STEPS) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const s = countText(text, i / steps);
    if (out[out.length - 1] !== s) out.push(s);
  }
  return out;
}

/** Whether the shimmer shows: the tiles are not ready and the wait has passed SKELETON_AFTER_MS. */
export const showSkeleton = ({ ready, waitedMs }) => !ready && Number(waitedMs) >= SKELETON_AFTER_MS;

/** How a tab's page comes in: from where (px), over how long (ms); nothing for the first show, with reduce motion, or when it is the same tab. */
export function tabEnter({ from, to, animate = true, first = false }) {
  if (!animate || first || from === to) return { fade: 0, slide: 0 };
  return { fade: TAB_FADE_MS, slide: TAB_SLIDE_PX };
}

/** The shape of a dev render counter: { count(name) -> n, report() -> [[name, n]] } (src/homePerf.js uses it; pure so it is tested). */
export function makeCounter() {
  const counts = new Map();
  return {
    count(name) { const n = (counts.get(name) || 0) + 1; counts.set(name, n); return n; },
    report() { return [...counts.entries()].sort((a, b) => b[1] - a[1]); },
  };
}
