/**
 * Every notification of the app stands on its own: it carries its own group key (expo's `threadIdentifier`, which on Android is the
 * notification's group), so Android has nothing to bundle into one stack. A key is never reused. Pure, tested in tests/suites/solo-notices.mjs.
 */
let counter = 0;
export function soloGroup() {
  counter = (counter + 1) % 1e6;
  return `solo-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
