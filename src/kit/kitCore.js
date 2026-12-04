/**
 * The pure logic of the shared motion kit (src/kit/*). No React Native, no timers started here, so it is tested (tests/suites/kit.mjs).
 *   rowDelay(index, plan)       how long row `index` waits before rising in, or -1 when it is not animated
 *   swipeEnd(dx, vx, opts)      what a finished swipe-left does: 'commit' | 'open' | 'close'
 *   swipeX(base, dx)            where the row is while the finger drags
 *   undoQueue()                 one pending undo at a time; a newer one commits the older one first
 *   sheetPlan(plan)             the durations and spring a bottom sheet uses for this motion plan
 *   shimmerDelay(plan)          how long loading must last before a placeholder shows
 *   floatOffsets(t)             the empty-state icon's drift at progress t (0..1)
 *   chipPalette(tone, k)        the fill and text colour of a chip from the iOS tokens
 */
import { STAGGER_MS, STAGGER_ROWS, SOFT_STAGGER_CAP_MS, SWIPE, UNDO_MS, SHEET_IN_MS, SHEET_OUT_MS, BACKDROP_IN_MS, DUR, SKELETON_DELAY_MS } from './tokens';

const num = (n, d = 0) => (Number.isFinite(Number(n)) ? Number(n) : d);

/** Row `index` waits index x 45 ms; only the first ten rows move; with no stagger in the plan (reduce motion, screen behind) none do; Smooth and soft mode caps the wait. */
export function rowDelay(index, plan = {}, { step = STAGGER_MS, rows = STAGGER_ROWS } = {}) {
  const i = Math.floor(num(index, -1));
  if (plan && plan.stagger === false) return -1;
  if (plan && plan.animate === false) return -1;
  if (i < 0 || i >= rows) return -1;
  const wait = i * step;
  return plan && plan.smooth ? Math.min(wait, SOFT_STAGGER_CAP_MS) : wait;
}

/** The longest any row waits. */
export const rowDelayMax = (rows = STAGGER_ROWS, step = STAGGER_MS) => Math.max(0, rows - 1) * step;

/** Where a swiped row sits: the base (0 closed, -reveal open) plus the drag, never right of 0 and never past the limit. */
export const swipeX = (base, dx, { max = SWIPE.max } = {}) => Math.max(-max, Math.min(0, num(base) + num(dx)));

/** Should a drag claim the row? Mostly horizontal and past the dead zone. */
export const swipeStarts = (dx, dy, { start = SWIPE.start } = {}) => Math.abs(num(dx)) > start && Math.abs(num(dx)) > Math.abs(num(dy)) * 1.6;

/**
 * What a finished swipe does. `at` is where the row is when the finger lifts (<= 0). Far enough (or flicked hard) commits the action,
 * past a third of the action's width opens it, anything less closes the row again.
 */
export function swipeEnd(at, vx = 0, { reveal = SWIPE.reveal, commit = SWIPE.commit } = {}) {
  const x = Math.min(0, num(at));
  const v = num(vx);
  if (x <= -commit || (x < -reveal && v <= -1.2)) return 'commit';
  if (x <= -reveal / 3 || v <= -0.8) return 'open';
  return 'close';
}

/** Where a row rests after 'open' or 'close' (the action stays open, or the row is back). */
export const swipeRest = (end, { reveal = SWIPE.reveal } = {}) => (end === 'open' ? -reveal : 0);

/**
 * One undo at a time. show({ message, undo, commit }) puts it up (the older one, if any, is committed first and the new one is returned);
 * press() runs undo; expire() / dismiss() commit. Pure: the caller owns the timer.
 */
export function undoQueue() {
  let cur = null;
  let seq = 0;
  const finishCommit = () => { if (!cur) return; const c = cur; cur = null; try { c.commit && c.commit(); } catch { /* a failing commit must not block the next undo */ } };
  return {
    show(item = {}) { finishCommit(); cur = { id: ++seq, message: item.message || '', undo: item.undo, commit: item.commit }; return cur; },
    current: () => cur,
    press(id) { if (!cur || (id != null && cur.id !== id)) return false; const c = cur; cur = null; try { c.undo && c.undo(); } catch { /* the item stays where it is */ } return true; },
    expire(id) { if (!cur || (id != null && cur.id !== id)) return false; finishCommit(); return true; },
    dismiss() { finishCommit(); return true; },
  };
}

/** The numbers a bottom sheet uses: a spring up with a dimmed backdrop, a plain ease in Smooth and soft mode, nothing with reduce motion. */
export function sheetPlan(plan = {}) {
  if (plan.animate === false) return { animate: false, spring: false, inMs: 0, outMs: 0, backdropMs: 0 };
  if (plan.spring === false) return { animate: true, spring: false, inMs: DUR.base, outMs: DUR.fast, backdropMs: DUR.fast };
  return { animate: true, spring: true, inMs: SHEET_IN_MS, outMs: SHEET_OUT_MS, backdropMs: BACKDROP_IN_MS };
}

/** A placeholder shows only when loading takes longer than this; never with reduce motion (nothing shimmers, the plain block stays). */
export const shimmerDelay = (plan = {}) => (plan.animate === false ? SKELETON_DELAY_MS : SKELETON_DELAY_MS);

/** The empty-state icon drifts: t is 0..1 over one cycle; returns { y, rotate } in points and degrees. */
export function floatOffsets(t) {
  const p = (num(t) % 1 + 1) % 1;
  const s = Math.sin(p * Math.PI * 2);
  return { y: -6 * (1 + s) / 2 * 2, rotate: 4 * s };
}

/**
 * A chip's fill and text colour for a tone ('plain' | 'on' | 'good' | 'bad' | 'blue' | 'warn') from the iOS tokens `k`. `soften(colour)`
 * makes the pale tint behind a coloured word (the theme's blend); without it the plain fill is used.
 */
export function chipPalette(tone, k = {}, soften = null) {
  const fill = k.fill;
  const label = k.label;
  const orange = (k.icons || {}).orange;
  const tint = (c) => (typeof soften === 'function' ? soften(c) : fill);
  switch (tone) {
    case 'on': return { bg: k.blue, fg: k.onBlue };
    case 'good': return { bg: tint(k.green), fg: k.green };
    case 'bad': return { bg: tint(k.red), fg: k.red };
    case 'blue': return { bg: tint(k.blue), fg: k.blue };
    case 'warn': return { bg: tint(orange), fg: orange };
    default: return { bg: fill, fg: label };
  }
}

/** The stack options for a tool screen: the native fade-up (the native stack cannot scale; ToolEnter adds the grow). */
export function toolTransition({ ios = true, smooth = false, reduce = false } = {}) {
  if (reduce) return { animation: 'none', animationDuration: 0 };
  return { animation: 'fade_from_bottom', animationDuration: smooth || !ios ? DUR.base + 20 : DUR.slow + 40 };
}

/**
 * The phase of a bottom sheet, a pure state machine so it can be tested (used by src/kit/sheetMotion.js):
 *   'closed'   not drawn at all
 *   'open'     shown (the entrance runs while it is in this phase)
 *   'leaving'  hidden by the caller but still drawn until the exit has run
 * Events: 'show' | 'hide' | 'leaveDone' (the exit ended, or the failsafe timer ran out).
 * The phase must be worked out while rendering (not in an effect after it), otherwise there is one frame with the sheet unmounted between
 * "hidden" and "leaving" and the exit animation starts on views that were just torn down: it never reports it finished and the sheet
 * stays on screen, covering the page, with a Close that does nothing.
 */
export function sheetPhase(phase, event) {
  if (event === 'show') return 'open';
  if (event === 'hide') return phase === 'open' ? 'leaving' : phase;
  if (event === 'leaveDone') return phase === 'leaving' ? 'closed' : phase;
  return phase;
}
export const sheetMounted = (phase) => phase !== 'closed';
/** How long after the exit's own length the failsafe forces the sheet closed. */
export const SHEET_FAILSAFE_MS = 150;

/**
 * Chip options in any of the shapes the app keeps its choices in, as [key, label] pairs: [key, label] pairs (FOOT_UNITS), { key, label }
 * objects (ACTIVITY, CLIMATE) or plain words (GENDERS). The Settings chips used to read every option as a pair, so an object option
 * crashed the screen ("iterator method is not callable") when the Health profile opened.
 */
export function chipPairs(options) {
  const out = [];
  for (const o of Array.isArray(options) ? options : []) {
    if (Array.isArray(o)) out.push([o[0], o[1] ?? String(o[0])]);
    else if (o && typeof o === 'object') out.push([o.key ?? o.value ?? o.id ?? '', o.label ?? String(o.key ?? o.value ?? '')]);
    else if (o != null) out.push([o, String(o)]);
  }
  return out;
}
