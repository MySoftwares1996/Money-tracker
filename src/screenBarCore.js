/**
 * The top and bottom of a tool page (a sheet route), as pure rules (no React): which round buttons and which primary
 * action pill a page shows, where they go, how tall the bottom bar is and what room the page keeps for it.
 *
 * The layout:
 *   TOP     a slim title row only (the name, bold, at the left; a page's own chip or action stays on its right).
 *   BOTTOM  a bar above the gesture area only when the page declares an action: any small round extras at the left, the
 *           page's PRIMARY action as a pill in the middle. A page with no action has no bar at all.
 * There are no round ‹ back and ✕ close buttons: the phone's own back (button or gesture) and a swipe down on the title
 * leave a page. A page that already has its own bottom tab bar (Daily Expenses, EPFO ...) never gets a second bar.
 */

export const BAR_BUTTON = 44;       // the round buttons of the bottom bar: at least the 44-point touch target
export const TITLE_BUTTON = 36;     // the same buttons on the slim title row (hitSlop 6 makes the touch area 48)
export const BAR_GAP = 10;          // between the buttons of the bar
export const BAR_PAD_V = 8;         // above and below the buttons
export const BAR_MIN_INSET = 8;     // the least room under the buttons, even on a phone with no gesture area
export const TITLE_SIZE = 21;       // the slim title (scaled by the Text size setting)

/** Where a page's buttons go. */
export const PLACE = { BOTTOM: 'bottom', TITLE: 'title', NONE: 'none', IOS: 'ios' };

/** The primary pill's height: 44 at the usual text size, taller when the text is bigger so its label always fits. */
export function pillHeight(fs = (n) => n) {
  return Math.max(BAR_BUTTON, Math.round(fs(15) * 1.3) + 22);
}

/** The bar's own height without the gesture-area inset: the pill (or a round button) plus the padding above and below. */
export function barContentHeight(fs = (n) => n) {
  return pillHeight(fs) + BAR_PAD_V * 2;
}

/** The room under the buttons: the system gesture area, never less than BAR_MIN_INSET. */
export function barBottomPad(insetBottom = 0) {
  return Math.max(Number(insetBottom) || 0, BAR_MIN_INSET);
}

/** The whole bar: the buttons, the padding and the gesture area. */
export function barHeight(insetBottom = 0, fs = (n) => n) {
  return barContentHeight(fs) + barBottomPad(insetBottom);
}

const clean = (a) => (a && typeof a === 'object' ? a : null);

/**
 * What a page shows. `cfg`:
 *   sheet       the page is a tool sheet (a route in src/SheetFrame.js); anything else gets nothing
 *   canGoBack   there is a screen under it to go back to
 *   tabBar      the page draws its own bottom tab bar (BottomTabs), or declared ownBar: it has a bottom bar of its own
 *   hideBar     the route opted out of the bottom bar (its buttons go on the title row, as with a tab bar)
 *   keyboard    the keyboard is open (the bar steps aside)
 *   primary     { label } the page's main action, or null
 *   extras      [{ key, label }] small round buttons (the gear) that sit next to ‹
 *   ios         the iOS style is on (t.ios): the page gets a bar at the TOP only (src/iosChrome.js IosNavBar) and no bottom bar:
 *               placement 'ios', `back` = a "‹ previous page" button, `primary` / `extras` = the text buttons at its right, and
 *               `close` = a bold "Done" at the right when the page declared no primary action. pageBack: the page steps back inside itself.
 * Returns { placement, visible, back, close, primary, extras, left, center, right } where left/center/right list the
 * buttons by key in drawing order (the bottom bar) and `title` lists the round buttons for the title row.
 */
export function screenBarLayout(cfg = {}) {
  const { sheet = false, canGoBack = false, tabBar = false, hideBar = false, keyboard = false } = cfg || {};
  const none = { placement: PLACE.NONE, visible: false, back: false, close: false, primary: null, extras: [], left: [], center: null, right: [], title: [] };
  if (!sheet) return none;
  if (cfg.ios && cfg.ownHeader) return { ...none, placement: PLACE.NONE };      // the page draws its own top row (To-Do, Work To-Do): no Back / Done bar
  if (cfg.ios) {
    const p = clean(cfg.primary) && cfg.primary.label ? { label: String(cfg.primary.label), disabled: !!cfg.primary.disabled } : null;
    const ex = (Array.isArray(cfg.extras) ? cfg.extras : []).filter((x) => x && x.key && x.label).map((x) => ({ key: String(x.key), label: String(x.label), glyph: x.glyph || 'dot' }));
    return { ...none, placement: PLACE.IOS, back: !!canGoBack || !!cfg.pageBack, close: !p, primary: p, extras: ex, right: [...ex.map((x) => x.key), p ? 'primary' : 'done'] };
  }
  void canGoBack;   // no round ‹ ✕ any more: the phone's own back leaves a page
  const back = false;
  const close = false;
  const onTitle = !!tabBar || !!hideBar;
  // The page keeps its own tabs and its own floating button: nothing is added for it.
  if (onTitle) return { ...none, placement: PLACE.TITLE };
  const primary = clean(cfg.primary) && cfg.primary.label ? { label: String(cfg.primary.label), disabled: !!cfg.primary.disabled } : null;
  const extras = (Array.isArray(cfg.extras) ? cfg.extras : []).filter((x) => x && x.key && x.label).map((x) => ({ key: String(x.key), label: String(x.label), glyph: x.glyph || 'dot' }));
  const left = [back && 'back', ...extras.map((x) => x.key)].filter(Boolean);
  return {
    placement: PLACE.BOTTOM, visible: !keyboard && (!!primary || extras.length > 0), back, close, primary, extras,
    left, center: primary ? 'primary' : null, right: [], title: [],
  };
}

/** The room the page inside a sheet leaves for the bar: its height while the bar shows, nothing otherwise. */
export function contentBottomPad(layout, insetBottom = 0, fs = (n) => n) {
  return layout && layout.placement === PLACE.BOTTOM && layout.visible ? barHeight(insetBottom, fs) : 0;
}

/** The bottom inset the page itself sees: the bar already stands on the gesture area, so the page gets none then. */
export function pageBottomInset(layout, insetBottom = 0) {
  return layout && layout.placement === PLACE.BOTTOM && layout.visible ? 0 : insetBottom;
}

/** True if a page would show two bars at the bottom (its own tab bar and ours). Never, by the rules above. */
export function stacksTwoBars(layout, hasOwnTabBar) {
  return !!hasOwnTabBar && !!layout && layout.placement === PLACE.BOTTOM && layout.visible;
}

/** A short, stable key of what a page declares (its labels, not its handlers), so the frame redraws only when it changes. */
export function actionsKey(cfg) {
  if (!cfg) return '';
  const p = clean(cfg.primary);
  const ex = Array.isArray(cfg.extras) ? cfg.extras : [];
  return JSON.stringify([p && p.label ? [p.label, p.icon || '', !!p.disabled] : null, ex.filter((x) => x && x.key).map((x) => [x.key, x.label, x.glyph || '']), !!cfg.back, !!cfg.ownBar, cfg.backLabel || '', !!cfg.ownHeader]);
}

/** The stored form of actionsKey (null when nothing is declared). */
export function parseActions(key) {
  if (!key) return null;
  try {
    const [p, ex, back, ownBar, backLabel, ownHeader] = JSON.parse(key);
    return {
      primary: p ? { label: p[0], icon: p[1] || undefined, disabled: !!p[2] } : null,
      extras: ex.map(([k, label, glyph]) => ({ key: k, label, glyph })),
      back: !!back,
      ownBar: !!ownBar,
      backLabel: backLabel || '',
      ownHeader: !!ownHeader,
    };
  } catch (e) { return null; }
}

/** Sheet routes that draw their own bottom tab bar: the frame learns it when BottomTabs mounts (see src/sheetCtx.js). */
export const TAB_BAR_SCREENS = ['Expenses', 'Investment', 'Epfo', 'Water', 'HealthMeasures'];
