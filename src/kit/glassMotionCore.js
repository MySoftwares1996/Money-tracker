/**
 * The motion numbers of the iOS 27 (Liquid Glass) controls, kept apart from the drawing so tests can read them.
 *
 *   SWITCH   the switch: the knob slides with a soft spring; while a finger is on it the knob grows into a clear glass lens
 *            (LENS_X wide, LENS_Y tall) and its white fill fades to LENS_FILL, then it settles back when the finger lifts.
 *   BUTTON   a glass button swells a little under the finger (PRESS_GROW) and springs back.
 *   MENU     a pop-up menu grows out of the row it belongs to (from MENU_FROM) with a spring and fades in over MENU_FADE_MS.
 */
export const SWITCH = { tension: 120, friction: 18, lensMs: 160, LENS_X: 1.3, LENS_Y: 1.5, LENS_FILL: 0.3 };
export const BUTTON = { PRESS_GROW: 1.02, tension: 180, friction: 19 };   // Softer ×3: grows less and settles with no wobble (was 1.04, 260 / 14)
export const MENU = { MENU_FROM: 0.4, tension: 150, friction: 19, MENU_FADE_MS: 220, rowHeight: 44, width: 232, gap: 4 };

/**
 * Where the menu goes: under the row when it fits, else above it; never off the screen.
 * row: { y, height } of the row on screen; count: options; screenH: the window height; safeTop/safeBottom: insets.
 */
export function menuPlace(row, count, screenH, safeTop = 0, safeBottom = 0) {
  const h = count * MENU.rowHeight + 12;
  const below = row.y + row.height + MENU.gap;
  if (below + h <= screenH - safeBottom - 8) return { top: below, height: h, up: false };
  const above = row.y - MENU.gap - h;
  if (above >= safeTop + 8) return { top: above, height: h, up: true };
  return { top: Math.max(safeTop + 8, screenH - safeBottom - 8 - h), height: h, up: false };
}
