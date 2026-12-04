/**
 * What the app tells a person BEFORE Android's own permission dialog appears (Google Play's "prominent disclosure"):
 * what is used, what for, that it also runs with the app closed, and where the data goes. Pure, for the tests; the
 * dialogs themselves are in disclosure.js.
 */

/** Saved once the person has read the location disclosure and chosen Continue, so it is not shown before every ask. */
export const LOCATION_DISCLOSURE_KEY = 'MPT_LOCATION_DISCLOSURE_V1';

export const LOCATION_TITLE = 'Location, also when the app is closed';
export const LOCATION_TEXT = 'Monthly Expenses uses your location for place reminders (habits), including when the app is closed or not in use. Your location stays on this phone.';

export const BACKGROUND_TITLE = 'Allow all the time';
export const BACKGROUND_TEXT = 'To remind you at a place while the app is closed or not in use, Android needs location "Allow all the time". On the next screen choose "Allow all the time". Your location stays on this phone.';

export const STEPS_TITLE = 'Count your steps';
export const STEPS_TEXT = 'To count your steps, Monthly Expenses uses the phone\'s step sensor (shown by Android as "Physical activity"), also when the app is closed. Only the step count is kept, on this phone; nothing is sent anywhere. On the next screen choose "Allow".';

export const NO_THANKS = 'No thanks';
export const CONTINUE = 'Continue';

export const DECLINED_LOCATION = 'You chose not to share your location';

/**
 * The steps to take, in order, to end with location "all the time". `fg` and `bg` are what Android allows now,
 * `accepted` whether the person already read the disclosure and chose Continue.
 *  - 'disclose':           the full disclosure (before the first system dialog, until accepted once)
 *  - 'askForeground':      Android's "While using the app" dialog
 *  - 'discloseBackground': the short "Allow all the time" explanation (every time background is not granted yet)
 *  - 'askBackground':      Android's background location dialog
 * The background steps run only once foreground is granted.
 */
export function locationPlan({ fg = false, bg = false, accepted = false } = {}) {
  if (fg && bg) return [];
  const steps = accepted ? [] : ['disclose'];
  if (!fg) steps.push('askForeground');
  if (!bg) steps.push('discloseBackground', 'askBackground');
  return steps;
}

/** For a one-off reading of where you are (a place): only the foreground part. */
export function foregroundPlan({ fg = false, accepted = false } = {}) {
  if (fg) return [];
  return accepted ? ['askForeground'] : ['disclose', 'askForeground'];
}
