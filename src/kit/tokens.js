/**
 * Motion tokens for the whole app (iOS look). One place for the numbers; every kit component reads them, so a tool never invents its own
 * timing. Pure (no React Native): tested in tests/suites/kit.mjs. Durations are in milliseconds.
 *
 *   DUR.fast 120   a press, a chip, a small fade
 *   DUR.base 220   a row, a toast, a sheet backdrop
 *   DUR.slow 320   a sheet rising, a screen entering, the success circle
 *   STAGGER_MS 45  rows rise in this far apart, the first STAGGER_ROWS only
 *   SPRING.*       settings for Animated.spring (native driver): soft for sheets and toasts, snappy for presses and chips
 */
export const DUR = { fast: 120, base: 220, slow: 320 };
export const STAGGER_MS = 45;
export const STAGGER_ROWS = 10;
export const SOFT_STAGGER_CAP_MS = 90;          // Smooth and soft mode: no row waits longer than this
export const RISE_PX = 16;                      // a row rises this far into place
export const SPRING = {
  soft: { speed: 14, bounciness: 7 },           // sheets, toasts, the success circle
  snappy: { speed: 24, bounciness: 4 },         // presses, chips, a swipe snapping back
};
export const SKELETON_DELAY_MS = 150;           // a shimmer shows only if loading takes longer than this
export const SHIMMER_MS = 1100;
export const UNDO_MS = 5000;                    // the Undo toast stays this long
export const SUCCESS_MS = 1200;                 // the success overlay dismisses itself after this
export const SUCCESS_CHECK_MS = 420;            // the check mark is drawn in over this long
export const SUCCESS_RING_MS = 700;             // one ring leaves the circle
export const FLOAT_MS = 2600;                   // an empty-state icon drifts up and down over this long
export const SHEET_IN_MS = 320;
export const SHEET_OUT_MS = 220;
export const BACKDROP_IN_MS = 220;
export const TOOL_ENTER_MS = 240;               // a tool's content fades in and grows from this scale
export const TOOL_ENTER_FROM = 0.96;
export const SWIPE = { reveal: 84, commit: 150, max: 220, start: 10 };   // swipe-left rows: the action's width, the commit distance, the limit, the dead zone
export const CHIP = { height: 30, text: 13, textSmall: 12, padX: 12, hit: 6 };
export const COUNT_MS = 800;
