/**
 * The "Gradient bento" style's layout rules (Settings > Appearance > Style; src/bento.js draws them). Pure, so it is tested.
 *
 * A page is a 4-column grid. Every tile has a size in columns (w, 1 to 4) and rows (h, 1 to 4) and a colour family (`grad`,
 * a key of BENTO.grads in src/themeData.js). packBento places the tiles in order, each in the first free spot that fits
 * (top to bottom, left to right), so a small tile fills a gap a big one left.
 */
export const COLS = 4;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(n) || lo)));

/** Each tool's colour family on a bento tile. A tool not listed is slate. */
export const TOOL_GRAD = {
  Notes: 'amber', Scanner: 'slate', Reader: 'royal', Shopkeeper: 'brown', CalendarView: 'royal',
  Alarms: 'indigo', Timer: 'lavender', Calculator: 'slate',
  Expenses: 'orange', Cards: 'royal', Loans: 'brown', Investment: 'green', Epfo: 'teal',
  Insurance: 'royal', NetWorth: 'worth', Goals: 'green', GoldSilver: 'gold', Interest: 'indigo',
  HealthDashboard: 'score', Steps: 'violet', Water: 'blue', Medicines: 'green', HealthRecords: 'pink', HealthMeasures: 'amber',
  WalkReminders: 'green', Habits: 'violet', ScreenTime: 'slate', EmergencyCard: 'pink', Family: 'royal',
  Passwords: 'green', Documents: 'royal', Warranty: 'brown', ExpiringSoon: 'amber', Vehicles: 'teal', Occasions: 'pink',
  Deliveries: 'cream', Settings: 'slate', Search: 'slate', Today: 'lavender',
};
export const gradOf = (key) => TOOL_GRAD[key] || 'slate';

/**
 * Each tab's tiles, in order: [key, w, h, grad?]. A key is a tool (it opens that tool) or one of the page's own figures
 * (sleep, checkin, timer). Tools of the tab not named here follow as small 1 x 1 tiles with only their name.
 */
export const TAB_LAYOUT = {
  work: [['Notes', 2, 1], ['Scanner', 2, 1], ['timer', 4, 1, 'lavender']],
  money: [['NetWorth', 4, 2], ['Expenses', 2, 1], ['Investment', 2, 1], ['GoldSilver', 2, 1], ['Loans', 2, 1],
    ['Interest', 1, 1], ['Deliveries', 1, 1, 'blue'], ['Epfo', 1, 1], ['Insurance', 1, 1]],
  health: [['HealthDashboard', 4, 1], ['Steps', 2, 2], ['Medicines', 2, 1], ['Water', 2, 1], ['WalkReminders', 2, 1], ['sleep', 2, 1, 'night'], ['checkin', 4, 1, 'lavender'],
    ['HealthRecords', 1, 1], ['HealthMeasures', 1, 1], ['Habits', 1, 1], ['ScreenTime', 1, 1]],
  tools: [['Alarms', 2, 1], ['Calculator', 2, 1], ['Passwords', 2, 1], ['Documents', 2, 1], ['Occasions', 2, 1], ['Shopkeeper', 4, 1, 'brown'],
    ['Vehicles', 2, 1], ['Reader', 2, 1]],
};
/** Figures that are not tools: the tool each one opens. */
export const FIGURE_TOOL = { sleep: 'HealthMeasures', checkin: 'HealthDashboard', timer: 'Timer' };
/** The visible tool a figure needs before it shows, when that is not the page it opens: the running-timer strip needs the Alarm Clock (the Timer lives in it; the 'Timer' route opens its Timer tab). */
export const FIGURE_NEEDS = { timer: 'Alarms' };

/**
 * One tab's tiles: the tab's layout (only tools the person can see: `toolKeys` is the tab's visible tools, `extraKeys` other
 * visible tools a layout may borrow, e.g. Alarm on Tools; `figures` the page figures to show), then the tab's other tools as 1 x 1.
 * Returns [{ key, tool, w, h, grad, small }].
 */
export function tabTiles(tab, toolKeys = [], { extraKeys = [], figures = [] } = {}) {
  const layout = TAB_LAYOUT[tab] || [];
  const mine = new Set(toolKeys);
  const borrow = new Set(extraKeys);
  const out = [];
  const seen = new Set();
  for (const [key, w, h, grad] of layout) {
    const figure = Object.prototype.hasOwnProperty.call(FIGURE_TOOL, key);
    if (figure ? !figures.includes(key) : !(mine.has(key) || borrow.has(key))) continue;
    // A figure opens its tool, so it goes when that tool is not visible either.
    const needs = FIGURE_NEEDS[key] || FIGURE_TOOL[key];
    if (figure && !(mine.has(needs) || borrow.has(needs))) continue;
    seen.add(key);
    out.push(tile(key, w, h, grad, figure ? FIGURE_TOOL[key] : key));
  }
  for (const key of toolKeys) if (!seen.has(key)) { seen.add(key); out.push(tile(key, 1, 1, undefined, key)); }
  return out;
}
const tile = (key, w, h, grad, tool) => {
  const W = clamp(w, 1, COLS); const H = clamp(h, 1, 4);
  return { key, tool, w: W, h: H, grad: grad || gradOf(tool || key), small: W === 1 && H === 1 };
};

/**
 * The Home tab in bento: settings' ordered home cards (src/homeCardsCore.js visibleKeys) turned into blocks. 'steps' and
 * 'tiles' become gradient tiles (their tools hidden on home stay out: `isHidden(toolKey)`), everything else stays a card
 * of its own. Next to each other, tiles share one grid. Returns [{ type: 'grid', tiles } | { type: 'card', key }].
 */
export const HOME_TILES = {
  today: [['today', 4, 1, 'lavender', 'Today']],
  steps: [['steps', 2, 2, 'violet', 'Steps'], ['meds', 2, 1, 'green', 'Medicines'], ['water', 2, 1, 'blue', 'Water']],
  tiles: [['spent', 2, 2, 'orange', 'Expenses'], ['alarm', 2, 1, 'indigo', 'Alarms'], ['milk', 2, 1, 'cream', 'Deliveries']],
};
export function homeBlocks(cardKeys = [], isHidden = () => false) {
  const out = [];
  for (const k of cardKeys) {
    const kinds = HOME_TILES[k];
    if (!kinds) { out.push({ type: 'card', key: k }); continue; }
    const tiles = kinds.filter(([, , , , tool]) => !isHidden(tool)).map(([key, w, h, grad, tool]) => tile(key, w, h, grad, tool));
    if (!tiles.length) continue;
    const last = out[out.length - 1];
    if (last && last.type === 'grid') last.tiles.push(...tiles);
    else out.push({ type: 'grid', tiles });
  }
  return out;
}

/**
 * Places tiles on a `cols`-column grid in order, each at the first free spot it fits (row by row, left to right).
 * Returns { cells: [{ ...tile, col, row }], rows } (rows: the grid's height in rows).
 */
export function packBento(tiles = [], cols = COLS) {
  const used = [];      // used[row] = array of booleans
  const free = (r, c, w, h) => {
    if (c + w > cols) return false;
    for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) if (used[y] && used[y][x]) return false;
    return true;
  };
  const take = (r, c, w, h) => { for (let y = r; y < r + h; y++) { used[y] = used[y] || Array(cols).fill(false); for (let x = c; x < c + w; x++) used[y][x] = true; } };
  const cells = [];
  for (const t of tiles) {
    const w = clamp(t.w, 1, cols); const h = clamp(t.h, 1, 4);
    let placed = false;
    for (let r = 0; !placed; r++) {
      for (let c = 0; c + w <= cols; c++) {
        if (free(r, c, w, h)) { take(r, c, w, h); cells.push({ ...t, w, h, col: c, row: r }); placed = true; break; }
      }
    }
  }
  fillHoles(cells, used, cols);
  return { cells, rows: used.length };
}

/**
 * A hole left at the end (a hidden tool leaves a 2-wide gap beside a 2 x 1 tile and nothing later fits it): the tile next to it
 * grows into it - to the right first, then to the left - so the grid has no empty corner. Only holes the whole height of the
 * tile are used, and a tile never grows past the grid. Changes `cells` and `used` in place.
 */
function fillHoles(cells, used, cols) {
  const open = (c, x, y0, y1) => { for (let y = y0; y < y1; y++) if (used[y][x]) return false; return true; };
  const mark = (c, x) => { for (let y = c.row; y < c.row + c.h; y++) used[y][x] = true; };
  for (const c of cells) {
    while (c.col + c.w < cols && open(c, c.col + c.w, c.row, c.row + c.h)) { mark(c, c.col + c.w); c.w += 1; }
  }
  for (const c of cells) {
    while (c.col > 0 && open(c, c.col - 1, c.row, c.row + c.h)) { mark(c, c.col - 1); c.col -= 1; c.w += 1; }
  }
  // A gap under a short tile (beside a tall one): the tile grows down into it, within the rows the grid already has.
  const rowOpen = (c, y) => { for (let x = c.col; x < c.col + c.w; x++) if (used[y][x]) return false; return true; };
  for (const c of cells) {
    while (c.h < 4 && c.row + c.h < used.length && rowOpen(c, c.row + c.h)) { for (let x = c.col; x < c.col + c.w; x++) used[c.row + c.h][x] = true; c.h += 1; }
  }
}

/** Fonts on a tile may grow with Android's system font size up to this much; the grid's row unit grows by the same. */
export const MAX_FONT_SCALE = 1.6;
/** The grid's row height: `unit` (already scaled by the app's Text size, `fsUnit`) times the phone's font scale, 1 to 1.6. */
export function bentoUnit(fsUnit, fontScale = 1) {
  const f = Number(fontScale);
  const k = Number.isFinite(f) ? Math.max(1, Math.min(MAX_FONT_SCALE, f)) : 1;
  return (Number(fsUnit) || 0) * k;
}

/**
 * Today's goals for the Health hero, as one number out of 100: the average of steps, water and medicines taken against
 * their goals (each capped at its goal; a goal not set is left out). null when nothing has a goal. Not medical advice.
 */
export function dayScore({ steps = 0, stepGoal = 0, waterMl = 0, waterGoal = 0, medsTaken = 0, medsTotal = 0 } = {}) {
  const parts = [];
  if (stepGoal > 0) parts.push(Math.min(1, Math.max(0, steps) / stepGoal));
  if (waterGoal > 0) parts.push(Math.min(1, Math.max(0, waterMl) / waterGoal));
  if (medsTotal > 0) parts.push(Math.min(1, Math.max(0, medsTaken) / medsTotal));
  if (!parts.length) return null;
  return Math.round((parts.reduce((s, x) => s + x, 0) / parts.length) * 100);
}
