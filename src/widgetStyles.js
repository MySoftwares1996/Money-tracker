/**
 * The looks a home-screen widget can have, picked per widget (long-press the widget, then its settings) or for all
 * of them from Settings. Each look has a light and a dark version; the phone's dark mode chooses. Pure data and rules
 * (tested). Launchers draw widgets, so these are fixed colours rather than the app's theme.
 * Fields: from/to (the pane's diagonal gradient), edge (its outline), sheen (a thin highlight along the top, '' for
 * none), chip, track, ring, text, dim, accent, ok, danger, radius, bw (outline width).
 * The Glass look also has: panel (the see-through pane's gradient, laid inside the aurora from/to), rim (its light
 * outline), bars (the gradient of a progress bar: accent / ok / danger, each [from, to]), icons (draw the in-app glass
 * tool icons instead of emoji) and dark (which tile the icons use). This file is the widgets' palette.
 */
const base = { radius: 28, bw: 1.5, sheen: '' };

export const WIDGET_STYLES = [
  {
    // The in-app glass look on the home screen: an aurora (violet to teal) with a frosted pane over it and a light rim.
    key: 'glass', label: 'Glass', note: 'The app\'s glass look: aurora glow, frosted pane, glass icons',
    light: {
      ...base, radius: 26, bw: 1.2, from: 'rgba(185, 166, 255, 0.92)', to: 'rgba(126, 224, 210, 0.9)', edge: 'rgba(255, 255, 255, 0.95)',
      panel: ['rgba(255, 255, 255, 0.7)', 'rgba(255, 255, 255, 0.5)'], rim: 'rgba(255, 255, 255, 0.95)', icons: true, dark: false,
      chip: 'rgba(255, 255, 255, 0.62)', track: 'rgba(70, 60, 140, 0.16)', ring: 'rgba(70, 60, 140, 0.42)', text: '#17142B', dim: '#4A4566', accent: '#5B3FE0', ok: '#0E7F74', danger: '#C7362A',
      bars: { accent: ['#8B6BFF', '#2EC4B6'], ok: ['#2EC4B6', '#0E8F83'], danger: ['#FF8D82', '#E8503C'] },
    },
    dark: {
      ...base, radius: 26, bw: 1.2, from: 'rgba(91, 63, 224, 0.92)', to: 'rgba(16, 110, 106, 0.9)', edge: 'rgba(255, 255, 255, 0.35)',
      panel: ['rgba(12, 18, 40, 0.62)', 'rgba(12, 18, 40, 0.44)'], rim: 'rgba(255, 255, 255, 0.36)', icons: true, dark: true,
      chip: 'rgba(255, 255, 255, 0.14)', track: 'rgba(255, 255, 255, 0.18)', ring: 'rgba(255, 255, 255, 0.5)', text: '#F2F4FF', dim: '#C3CAE6', accent: '#C9B8FF', ok: '#5CE6C8', danger: '#FF9A8F',
      bars: { accent: ['#A98AFF', '#2EC4B6'], ok: ['#5CE6C8', '#2EC4B6'], danger: ['#FF9A8F', '#E8503C'] },
    },
  },
  {
    key: 'platinum', label: 'Platinum glass', note: 'Silver-white pane, polished edge, thin highlight',
    light: { ...base, from: 'rgba(250, 251, 253, 0.94)', to: 'rgba(205, 210, 220, 0.84)', edge: 'rgba(255, 255, 255, 1)', sheen: 'rgba(255, 255, 255, 0.95)', chip: 'rgba(255, 255, 255, 0.66)', track: 'rgba(70, 76, 92, 0.18)', ring: 'rgba(70, 76, 92, 0.4)', text: '#1F2229', dim: '#656B78', accent: '#40527A', ok: '#2B7A57', danger: '#BE3A2E' },
    dark: { ...base, from: 'rgba(92, 97, 108, 0.9)', to: 'rgba(30, 32, 39, 0.9)', edge: 'rgba(214, 219, 230, 0.55)', sheen: 'rgba(255, 255, 255, 0.4)', chip: 'rgba(255, 255, 255, 0.14)', track: 'rgba(255, 255, 255, 0.2)', ring: 'rgba(255, 255, 255, 0.5)', text: '#F3F4F7', dim: '#AEB3BF', accent: '#BCC9E8', ok: '#7DD6A6', danger: '#FF8D82' },
  },
  {
    key: 'aurora', label: 'Aurora glass', note: 'See-through white glass, shows your wallpaper',
    light: { ...base, from: 'rgba(255, 255, 255, 0.5)', to: 'rgba(255, 255, 255, 0.22)', edge: 'rgba(255, 255, 255, 0.8)', sheen: 'rgba(255, 255, 255, 0.8)', chip: 'rgba(255, 255, 255, 0.4)', track: 'rgba(30, 40, 80, 0.2)', ring: 'rgba(30, 40, 80, 0.45)', text: '#14213D', dim: '#3E4A6B', accent: '#3B3DBF', ok: '#12795A', danger: '#B3261E' },
    dark: { ...base, from: 'rgba(255, 255, 255, 0.26)', to: 'rgba(255, 255, 255, 0.08)', edge: 'rgba(255, 255, 255, 0.5)', sheen: 'rgba(255, 255, 255, 0.55)', chip: 'rgba(255, 255, 255, 0.2)', track: 'rgba(255, 255, 255, 0.25)', ring: 'rgba(255, 255, 255, 0.55)', text: '#FFFFFF', dim: '#D3DAEE', accent: '#D9E6FF', ok: '#8FF0C4', danger: '#FFB4AB' },
  },
  {
    key: 'ice', label: 'Ice', note: 'Pale blue frosted glass, clean and bright',
    light: { ...base, from: 'rgba(255, 255, 255, 0.88)', to: 'rgba(214, 234, 255, 0.62)', edge: 'rgba(255, 255, 255, 1)', sheen: 'rgba(255, 255, 255, 1)', chip: 'rgba(255, 255, 255, 0.8)', track: 'rgba(23, 50, 79, 0.14)', ring: 'rgba(23, 50, 79, 0.38)', text: '#17324F', dim: '#5B7490', accent: '#1F6FD1', ok: '#17855B', danger: '#C4342B' },
    dark: { ...base, from: 'rgba(60, 86, 120, 0.82)', to: 'rgba(20, 32, 56, 0.86)', edge: 'rgba(190, 220, 255, 0.4)', sheen: 'rgba(200, 225, 255, 0.4)', chip: 'rgba(200, 225, 255, 0.14)', track: 'rgba(200, 225, 255, 0.2)', ring: 'rgba(200, 225, 255, 0.5)', text: '#EAF3FF', dim: '#A9BFD8', accent: '#8FC1FF', ok: '#7DD6A6', danger: '#FF8D82' },
  },
  {
    key: 'rosegold', label: 'Rose gold', note: 'Warm metallic blush pane, deep rose accent',
    light: { ...base, from: 'rgba(255, 246, 242, 0.93)', to: 'rgba(236, 196, 186, 0.82)', edge: 'rgba(255, 255, 255, 0.95)', sheen: 'rgba(255, 255, 255, 1)', chip: 'rgba(255, 255, 255, 0.62)', track: 'rgba(90, 50, 44, 0.16)', ring: 'rgba(90, 50, 44, 0.4)', text: '#3A2420', dim: '#8A6A63', accent: '#A4493D', ok: '#3B7A57', danger: '#B3261E' },
    dark: { ...base, from: 'rgba(110, 76, 72, 0.9)', to: 'rgba(40, 26, 26, 0.92)', edge: 'rgba(240, 200, 190, 0.5)', sheen: 'rgba(255, 225, 215, 0.4)', chip: 'rgba(255, 225, 215, 0.14)', track: 'rgba(255, 225, 215, 0.2)', ring: 'rgba(255, 225, 215, 0.5)', text: '#FBEFEA', dim: '#C9A9A1', accent: '#F2B1A5', ok: '#7DD6A6', danger: '#FF9A8F' },
  },
  {
    key: 'obsidian', label: 'Obsidian', note: 'Near-black glossy pane, faint rim, easy at night',
    light: { ...base, from: 'rgba(40, 42, 54, 0.96)', to: 'rgba(16, 17, 23, 0.96)', edge: 'rgba(255, 255, 255, 0.16)', sheen: 'rgba(255, 255, 255, 0.24)', chip: 'rgba(255, 255, 255, 0.09)', track: 'rgba(255, 255, 255, 0.16)', ring: 'rgba(255, 255, 255, 0.45)', text: '#F1F2F6', dim: '#9AA0AE', accent: '#8AB4FF', ok: '#6FE0A3', danger: '#FF8D82' },
    dark: { ...base, from: 'rgba(34, 36, 46, 0.96)', to: 'rgba(10, 11, 15, 0.96)', edge: 'rgba(255, 255, 255, 0.14)', sheen: 'rgba(255, 255, 255, 0.22)', chip: 'rgba(255, 255, 255, 0.08)', track: 'rgba(255, 255, 255, 0.14)', ring: 'rgba(255, 255, 255, 0.45)', text: '#F1F2F6', dim: '#9AA0AE', accent: '#8AB4FF', ok: '#6FE0A3', danger: '#FF8D82' },
  },
  {
    key: 'clay', label: 'Soft clay', note: 'Raised matte tile, no outline',
    light: { ...base, radius: 30, bw: 0, from: 'rgba(232, 234, 240, 1)', to: 'rgba(222, 225, 233, 1)', edge: 'rgba(0, 0, 0, 0)', chip: 'rgba(255, 255, 255, 0.7)', track: 'rgba(60, 66, 84, 0.16)', ring: 'rgba(60, 66, 84, 0.4)', text: '#2B2F3A', dim: '#7A8090', accent: '#4A5FD0', ok: '#2F8A64', danger: '#C0392B' },
    dark: { ...base, radius: 30, bw: 0, from: 'rgba(52, 55, 64, 1)', to: 'rgba(40, 43, 51, 1)', edge: 'rgba(0, 0, 0, 0)', chip: 'rgba(255, 255, 255, 0.1)', track: 'rgba(255, 255, 255, 0.16)', ring: 'rgba(255, 255, 255, 0.45)', text: '#ECEEF3', dim: '#A3A8B6', accent: '#9DB0FF', ok: '#7DD6A6', danger: '#FF8D82' },
  },
  {
    key: 'sunset', label: 'Sunset tint', note: 'Light frosted glass with a warm plum accent',
    light: { ...base, from: 'rgba(255, 255, 255, 0.72)', to: 'rgba(255, 255, 255, 0.4)', edge: 'rgba(255, 255, 255, 0.9)', sheen: 'rgba(255, 255, 255, 0.9)', chip: 'rgba(255, 255, 255, 0.5)', track: 'rgba(80, 30, 80, 0.16)', ring: 'rgba(80, 30, 80, 0.4)', text: '#3A1D3A', dim: '#7B5A7B', accent: '#B0306E', ok: '#2B7A57', danger: '#B3261E' },
    dark: { ...base, from: 'rgba(90, 50, 96, 0.82)', to: 'rgba(34, 18, 44, 0.9)', edge: 'rgba(255, 190, 220, 0.4)', sheen: 'rgba(255, 200, 225, 0.4)', chip: 'rgba(255, 200, 225, 0.14)', track: 'rgba(255, 200, 225, 0.2)', ring: 'rgba(255, 200, 225, 0.5)', text: '#FFEFF7', dim: '#D2AEC6', accent: '#FF9CC8', ok: '#7DD6A6', danger: '#FF9A8F' },
  },
];
/** The look for a new install (and for previews); see settleStyles. */
export const DEFAULT_WIDGET_STYLE = 'glass';
/** What every widget looked like before the Glass look came: an install that already had the app keeps it. */
export const OLD_DEFAULT_WIDGET_STYLE = 'platinum';
/**
 * Bump when the widgets' drawing changes in an update (JS only, by the quick update): the app redraws every placed
 * widget once at its next start, so they do not wait for the launcher's 30-minute refresh.
 */
export const WIDGET_LOOK_VERSION = 'glass-1';
export const needsWidgetRedraw = (stored) => stored !== WIDGET_LOOK_VERSION;
export const styleOf = (key) => WIDGET_STYLES.find((s) => s.key === key) || WIDGET_STYLES[0];
/** The palette of a look for light or dark mode. */
export const paletteOf = (key, dark) => styleOf(key)[dark ? 'dark' : 'light'];

/** Cleans what was stored: { byId: { [widgetId]: styleKey }, all: styleKey }. */
export function parseStyles(raw, fallback = DEFAULT_WIDGET_STYLE) {
  let v = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { v = null; } }
  const ok = (k) => WIDGET_STYLES.some((s) => s.key === k);
  const byId = {};
  for (const [id, k] of Object.entries(v?.byId && typeof v.byId === 'object' ? v.byId : {})) if (ok(k)) byId[String(id)] = k;
  return { byId, all: ok(v?.all) ? v.all : fallback };
}
/**
 * The looks to use when the app (or a widget's own headless run) first reads them after this update. Something stored:
 * the user's choice, kept as it is. Nothing stored: an install that already has app data was showing the old default
 * (platinum), so it keeps that; a new install gets Glass. `write`: store the answer, so it is decided once.
 */
export function settleStyles(raw, hasAppData) {
  if (raw != null && raw !== '') return { st: parseStyles(raw, OLD_DEFAULT_WIDGET_STYLE), write: false };
  return { st: { byId: {}, all: hasAppData ? OLD_DEFAULT_WIDGET_STYLE : DEFAULT_WIDGET_STYLE }, write: true };
}
/** The look one widget has: its own choice, else the one for all. */
export const styleFor = (st, widgetId) => st.byId[String(widgetId)] || st.all;
/** One widget given a look; it also becomes the look for widgets added from now on. */
export const withStyle = (st, widgetId, key) => parseStyles({ byId: { ...st.byId, [String(widgetId)]: key }, all: key });
/** Every widget given the same look (their own choices are cleared). */
export const withStyleForAll = (st, key) => parseStyles({ byId: {}, all: key });
