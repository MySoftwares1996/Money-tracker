/**
 * Monthly Expenses' default look: Ledger. Pure colour data and the tokens built from it, so the tests can read them.
 *
 * Numbers first, no wasted space: a cool grey page, white (dark: near-black) cards with a hairline, an ink summary card at the top
 * of Home, an indigo accent, 12 dp side margins, 14 dp corners and 48 dp rows. The money colours are the same fixed ones as Material 3
 * (green in, orange-red out, amber for a warning), so an amount means the same thing in every style.
 */

/** The page, card, text and accent colours. */
export const LEDGER_COLOURS = {
  light: {
    bg: '#F1F3F8', card: '#FFFFFF', hair: '#EEF0F4', ink: '#0E1116', dim: '#5D6470', chevron: '#A3A9B4',
    accent: '#3D5AFE', onAccent: '#FFFFFF', chip: '#ECEEF2', track: '#E3E6EB', switchOff: '#D9DCE2', bar: '#FFFFFF',
    tagBg: '#E6EAFF', tagInk: '#2A3FCC', weekBar: '#C9D1FF',
  },
  dark: {
    bg: '#0A0C0F', card: '#14171C', hair: '#1F242B', ink: '#ECEEF2', dim: '#9AA1AD', chevron: '#5C636E',
    accent: '#8EA2FF', onAccent: '#0A0F2E', chip: '#1E232A', track: '#262B33', switchOff: '#353B45', bar: '#101318',
    tagBg: '#1F2650', tagInk: '#B3C0FF', weekBar: '#3A4378',
  },
};

/** Money and warning colours (the same as Material 3's MONEY_COLOURS): in, out, warning, and their soft backgrounds. */
export const LEDGER_MONEY = {
  light: { in: '#12805C', out: '#C2410C', warn: '#B45309', inBg: '#E3F5EC', outBg: '#FFEDD5', warnBg: '#FFF3DC' },
  dark: { in: '#4ADE9B', out: '#FF9A62', warn: '#FFC857', inBg: '#13301F', outBg: '#3A2010', warnBg: '#352A12' },
};

/**
 * The summary card at the top of Home: ink in light mode, deep indigo in dark mode, white figures on it in both. `bar` fills the
 * budget bar, `ahead` when spending runs 15% ahead of pace, `over` past the budget; `week` is a past day's bar, `okPill` / `aheadPill` /
 * `overPill` the small pace word ([background, text]).
 */
export const LEDGER_HERO = {
  light: {
    bg: '#11151C', ink: '#FFFFFF', dim: '#A9B0BC', track: '#2A303B', hair: '#262C36', bar: '#8EA2FF', ahead: '#FFC857', over: '#FF8A65',
    week: 'rgba(255,255,255,0.22)', live: '#4ADE9B',
    okPill: ['rgba(74,222,155,0.16)', '#6BE7AE'], aheadPill: ['rgba(255,200,87,0.18)', '#FFC857'], overPill: ['rgba(255,138,101,0.20)', '#FF9C7E'],
  },
  dark: {
    bg: '#1A2140', ink: '#FFFFFF', dim: '#B3BBD6', track: '#2C3560', hair: '#2A335A', bar: '#9FB0FF', ahead: '#FFC857', over: '#FF8A65',
    week: 'rgba(255,255,255,0.22)', live: '#4ADE9B',
    okPill: ['rgba(74,222,155,0.16)', '#6BE7AE'], aheadPill: ['rgba(255,200,87,0.18)', '#FFC857'], overPill: ['rgba(255,138,101,0.20)', '#FF9C7E'],
  },
};

/** Sizes in dp (Design 2.0): 16 side margins, 18 corners, 54 rows, 34 icons - room to breathe, thumb-sized targets. */
// Soft pass: corners 18 -> 20 (icons 11 -> 12, the summary card 22 -> 24) for a softer card.
export const LEDGER_SIZES = { gutter: 16, radius: 20, row: 54, icon: 34, iconRadius: 12, hero: 24, chip: 30 };

/**
 * Design 2.0: cards float on the page with a soft shadow instead of a hairline (light mode; dark mode keeps the card colour alone),
 * icons sit on a soft tint of their colour, headings are sentence case. One place for the shadow so every card matches.
 */
export const LEDGER_SHADOW = {
  light: { shadowColor: '#0B1220', shadowOpacity: 0.055, shadowRadius: 22, shadowOffset: { width: 0, height: 6 }, elevation: 2 },   // Soft pass: wider, lighter
  dark: { shadowOpacity: 0, elevation: 0 },
};

/** The shared interface tokens (src/themeData.js iosTokens) in Ledger colours and sizes. */
export function ledgerTokens(base, dark) {
  const c = LEDGER_COLOURS[dark ? 'dark' : 'light'];
  const m = LEDGER_MONEY[dark ? 'dark' : 'light'];
  return {
    ...base,
    radius: LEDGER_SIZES.radius, searchRadius: 14, iconRadius: LEDGER_SIZES.iconRadius, icon: LEDGER_SIZES.icon, glyph: 18,
    inset: LEDGER_SIZES.gutter, rowMin: LEDGER_SIZES.row, sepInset: LEDGER_SIZES.gutter, sepInsetIcon: LEDGER_SIZES.gutter + LEDGER_SIZES.icon + 12,
    largeTitle: 30, detailTitle: 24, navTitle: 17, segHeight: 30, searchHeight: 44, button: 52,
    // Text: 16 in rows, 13 under them, 13 sentence-case group headings.
    rowText: 16, valueText: 15, subText: 13, headerText: 13,
    softIcons: true, cardShadow: LEDGER_SHADOW[dark ? 'dark' : 'light'],
    bg: c.bg, group: c.card, sep: c.hair, label: c.ink, secondary: c.dim, chevron: c.chevron,
    blue: c.accent, onBlue: c.onAccent, green: m.in, red: m.out,
    pressed: c.chip, fill: c.chip, segThumb: c.card, bar: c.bar, switchOff: c.switchOff, knobColor: '#FFFFFF',
    icons: { ...base.icons, blue: c.accent, green: m.in, red: m.out, orange: m.warn },
    ledger: true, dark: !!dark,
  };
}

/** The Expenses screen's own palette (src/expensesLook.js) in Ledger, with the summary card's colours under `hero`. */
export function ledgerExpensesLook(base, dark) {
  const c = LEDGER_COLOURS[dark ? 'dark' : 'light'];
  const m = LEDGER_MONEY[dark ? 'dark' : 'light'];
  return {
    ...base,
    bg: c.bg, card: c.card, ink: c.ink, secondary: c.dim, primary: c.accent, onPrimary: c.onAccent, blue: c.accent,
    moneyIn: m.in, danger: m.out, amber: m.warn,
    hair: c.hair, track: c.track, chip: c.chip, tagBg: c.tagBg, tagInk: c.tagInk, weekBar: c.weekBar,
    warnBg: m.warnBg, warnInk: m.warn, okBg: m.inBg, dangerBg: m.outBg,
    // Light mode: each card floats on the page with a soft shadow; dark mode: the card colour alone separates.
    radius: LEDGER_SIZES.radius, border: undefined, shadow: LEDGER_SHADOW.light.shadowColor, shadowOpacity: dark ? 0 : LEDGER_SHADOW.light.shadowOpacity, elevation: dark ? 0 : LEDGER_SHADOW.light.elevation,
    hero: LEDGER_HERO[dark ? 'dark' : 'light'], ledger: true,
  };
}

/** The pace word on the summary card: 'over' (past the budget), 'ahead' (15% ahead of pace) or 'ok'; null with no budget. */
export function heroTone(pace, over) {
  if (over) return 'over';
  if (!pace || pace.state === 'none') return null;
  return pace.state === 'ahead' ? 'ahead' : 'ok';
}

