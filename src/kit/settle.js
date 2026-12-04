/**
 * A safety net for the entrance animations (a screen, a card or a row that fades in from nothing): starts `anim` and, if it
 * has not finished by itself within SETTLE_MS, puts `value` at 1 so the content can never stay invisible. On some phones a
 * native-driven animation of a view that is not on screen yet (a screen still sliding in, a tab kept frozen in the
 * background) never runs to its end, which left the page blank. Returns the effect's cleanup; leaving early also shows it.
 *
 *   useEffect(() => settle(Animated.timing(v, {...}), v), []);
 */
export const SETTLE_MS = 2500;

export function settle(anim, value, to = 1, ms = SETTLE_MS) {
  let done = false;
  anim.start(({ finished } = {}) => { if (finished) done = true; });
  const id = setTimeout(() => {
    if (done) return;
    try { anim.stop(); } catch (_) { /* already stopped */ }
    value.setValue(to);
  }, ms);
  return () => {
    clearTimeout(id);
    try { anim.stop(); } catch (_) { /* already stopped */ }
    if (!done) value.setValue(to);
  };
}
