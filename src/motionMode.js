/**
 * "Animations" (Expenses > Settings > Look): always show the app's own live motion (the default), or follow the phone's Remove animations /
 * Reduce motion switch. One in-memory flag like src/smoothMode.js, so hot paths read a module variable. It is set when the saved data is
 * ready and whenever the setting changes (src/store.js). Pure (no React Native), tested in tests/suites/motion-mode.mjs.
 *
 *   settings.motionMode  'always' (default: anything else counts as always) | 'follow'
 */

export const MOTION_MODES = ['follow', 'always'];

let mode = 'always';
const listeners = new Set();

/** The mode in a saved settings block: 'always' (the live motion plays, the default) unless 'follow the phone' was chosen on purpose. */
export const motionModeFrom = (settings) => (settings?.motionMode === 'follow' ? 'follow' : 'always');

/** The current mode. */
export const getMotionMode = () => mode;

/** True while the app's animations ignore the phone's reduce-motion switch. */
export const isAlwaysAnimating = () => mode === 'always';

/** Set the mode (store ready, or the picker). Returns true when it changed. */
export function setMotionMode(next) {
  const m = next === 'always' ? 'always' : 'follow';
  if (m === mode) return false;
  mode = m;
  listeners.forEach((fn) => { try { fn(m); } catch { /* a listener must not break the others */ } });
  return true;
}

/** Be told when the mode changes; returns the way to stop. */
export function onMotionModeChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The reduce-motion answer the animations use: the phone's switch, unless the person chose "Always show animations". */
export const effectiveReduce = (phoneReduce, m = mode) => !!phoneReduce && m !== 'always';

/**
 * Why animations are on or off right now, for the line under the picker.
 *   { on: true,  reason: 'on' }            animations may play
 *   { on: false, reason: 'phone' }         the phone's Remove animations / Reduce motion is on and the mode is Follow my phone
 * Smooth and soft mode does not switch animations off, it keeps them short and plain, so it is reported on its own:
 *   { ..., soft: true } when Smooth and soft mode is on (plain fades only).
 */
export function motionStatus({ phoneReduce = false, mode: m = mode, smooth = false } = {}) {
  const reduced = effectiveReduce(phoneReduce, m);
  return { on: !reduced, reason: reduced ? 'phone' : 'on', soft: !reduced && !!smooth, phoneReduce: !!phoneReduce, mode: m === 'always' ? 'always' : 'follow' };
}

/** The words under the picker (English keys; each has Telugu and Hindi in src/i18nNew.js). */
export function motionStatusText(s) {
  if (!s || !s.on) return "Right now: off because your phone's Remove animations is on";
  if (s.soft) return 'Right now: short plain fades, because Smooth and soft mode is on';
  return 'Right now: animations on';
}
