/**
 * The numbers behind the live motion of Daily Expenses (iOS look). Pure, tested in tests/suites/expenses-live.mjs; src/ExpensesMotion.js draws it.
 * Every animation still asks the shared plan first (src/iosMotion.js useMotionPlan: reduce motion, Always show animations, Smooth mode).
 */
export const FRESH_MS = 1200;           // a row that was just added keeps a green tint that fades over this long
export const PULSE_FROM = 1.15;         // "Safe to spend" grows to this when its figure changes, then settles to 1
export const PULSE_MS = 360;
export const REVIEW_SLIDE_MS = 320;     // the bank-message card slides in from the right over this long
export const REVIEW_FROM_X = 120;
export const PACE_BAR_MS = 700;         // the pace bar fills over this long
export const ARC_MS = 900;              // the Insights ring draws all its arcs over this long, one after another
export const ARC_SOFT_MS = 240;
export const BAR_MS = 600;              // category bars, merchant bars and Trends bars grow over this long
export const BAR_STAGGER_MS = 40;       // ... each starting this much after the one above it
export const CARD_STAGGER_ROWS = 10;
export const MONTH_SLIDE_PX = 28;       // the content of a month change slides in from this far to the side
export const MONTH_SLIDE_MS = 220;
export const SAVED_MS = 900;            // the green check after a save stays this long
export const CHIP_POP = 1.08;           // a category chip grows to this when chosen, settles to 1 over 120 ms
export const CHIP_POP_MS = 120;
export const SAVE_SQUEEZE = 0.94;       // the Save button dips to this under the finger

const num = (n, d = 0) => (Number.isFinite(Number(n)) ? Number(n) : d);

/** The arcs of the ring at progress `p` (0-1 round the circle): each arc is cut off where the drawing has got to; arcs not reached yet are left out. */
export function drawnArcs(segs = [], p = 1) {
  const at = Math.max(0, Math.min(1, num(p)));
  return (segs || []).filter((s) => s && num(s.start) < at).map((s) => ({ ...s, end: Math.min(num(s.end), at) }));
}

/** Which way a month change slides the content: 1 = the new month is later (content comes from the right), -1 = earlier, 0 = none. Months are 'YYYY-MM'. */
export function monthDirection(from, to) {
  if (!from || !to || from === to) return 0;
  return String(to) > String(from) ? 1 : -1;
}

/** How long bar `i` waits before it grows (only the first CARD_STAGGER_ROWS wait their turn). */
export const barDelay = (i, on = true) => (on && i >= 0 && i < CARD_STAGGER_ROWS ? i * BAR_STAGGER_MS : 0);

/** The share (0-1) a pace bar fills to for `actual` (the share of the limit spent): capped at the full bar. */
export const paceFill = (actual) => Math.max(0, Math.min(1, num(actual)));

/* ---------- the live Home (every visit): the ring's pace, the entry that flies to the ring, rows, the 7-day strip ---------- */

export const PACE_AHEAD = 1.15;         // the ring turns amber once spending is 15% ahead of where it should be by today ...
export const PACE_MIN_GAP = 0.02;       // ... and at least 2% of the budget ahead (early in the month 15% of almost nothing is noise)
export const FLY_MS = 620;              // a new entry's amount flies from its row up into the ring over this long
export const ROW_IN_MS = 340;           // recent transactions slide in from the right ...
export const ROW_IN_STAGGER_MS = 70;    // ... one after another, this far apart
export const ROW_IN_X = 28;
export const ROW_IN_ROWS = 5;           // Home shows five; only they slide
export const ICON_POP_DELAY_MS = 120;   // a row's icon pops this long after its row starts
export const WEEK_DAYS = 7;
export const WIGGLE_DEG = [-14, 10, -6, 0]; // the bank-message envelope wiggles once, these steps, after the card has slid in
export const SHAKE_PX = [-7, 6, -4, 2, 0];  // the ring shakes once when spending goes over the budget while you look

/**
 * The ring's colour and word for today: 'over' (more than the budget: red), 'ahead' (15% ahead of where spending should be by today and
 * at least 2% of the budget: amber), else 'ok' (blue). `marker` is how far round the ring today's pace sits (0-1). No budget: 'none'.
 */
export function ringPace({ spent = 0, budget = 0, day = 1, daysInMonth = 30, isCurrent = true } = {}) {
  const b = num(budget); const dim = Math.round(num(daysInMonth));
  if (!(b > 0) || !(dim > 0)) return { state: 'none', marker: null, word: '' };
  const actual = Math.max(0, num(spent)) / b;
  const expected = isCurrent ? Math.max(0, Math.min(1, num(day) / dim)) : 1;
  if (actual > 1) return { state: 'over', marker: isCurrent ? expected : null, word: 'Over budget' };
  const ahead = actual > expected * PACE_AHEAD && actual - expected >= PACE_MIN_GAP;
  return { state: isCurrent && ahead ? 'ahead' : 'ok', marker: isCurrent ? expected : null, word: isCurrent ? (ahead ? 'Ahead of pace' : 'On track') : '' };
}

/** Did spending just go over the budget while it was on screen (not over before, over now)? The ring shakes once then. */
export const wentOver = (wasOver, isOver) => wasOver === false && !!isOver;

/** How long recent row `i` waits before it slides in, or -1 when it is simply there (no motion, or past the fifth). */
export const rowInDelay = (i, on = true) => (on && i >= 0 && i < ROW_IN_ROWS ? i * ROW_IN_STAGGER_MS : -1);

/** The heights (points) of the 7-day bars for `totals`, the tallest `max` points; a day with any spend shows at least 3 points. */
export function weekHeights(totals = [], max = 52) {
  const top = Math.max(0, ...totals.map((v) => num(v)));
  if (!(top > 0)) return totals.map(() => 0);
  return totals.map((v) => { const x = Math.max(0, num(v)); return x > 0 ? Math.max(3, Math.round((x / top) * max)) : 0; });
}

/** The new spend among `fresh` ids that should fly into the ring: the newest counted spend (a refund or income never flies). */
export function flyingEntry(rows = [], fresh = []) {
  const set = new Set(fresh || []);
  return (rows || []).find((x) => x && set.has(x.id) && x.type === 'spend' && x.isExpense !== false && num(x.amount) > 0) || null;
}
