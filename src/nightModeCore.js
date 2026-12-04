/**
 * The app's look (light, dark or follow the phone) and the time-window check that quiet hours use (src/quietCore.js).
 * Pure logic, so it is tested.
 */
export const NIGHT_THEME = 'hero';
const DEFAULT_NIGHT = { enabled: false, from: '21:00', to: '06:30' };

const mins = (hm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '')); return m ? Math.min(23, +m[1]) * 60 + Math.min(59, +m[2]) : null; };

const normaliseNight = (raw) => {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { enabled: r.enabled === true, from: mins(r.from) == null ? DEFAULT_NIGHT.from : r.from, to: mins(r.to) == null ? DEFAULT_NIGHT.to : r.to };
};

/** Whether `now` falls in the night window (which may run past midnight). */
export function isNight(night, now = new Date()) {
  const n = normaliseNight(night);
  if (!n.enabled) return false;
  const a = mins(n.from); const b = mins(n.to); const t = now.getHours() * 60 + now.getMinutes();
  if (a === b) return false;
  return a < b ? t >= a && t < b : t >= a || t < b;
}

/**
 * Appearance (Settings > Look): 'light' (the white Aurora look, the default), 'dark' (the navy Aurora look) or 'system'
 * (follow the phone's dark mode). Anything else, or nothing saved yet, reads as 'light', so nobody's look changes until they choose.
 */
export const APPEARANCES = [['light', 'Light mode'], ['dark', 'Dark mode'], ['system', 'Follow phone']];
export const LIGHT_THEME = 'pearl';
export const normaliseAppearance = (v) => (APPEARANCES.some(([k]) => k === v) ? v : 'system');
/** The theme to draw: `phoneScheme` is what useColorScheme() / Appearance.getColorScheme() says ('dark' | 'light' | null). */
export const appearanceThemeKey = (settings, phoneScheme) => {
  const a = normaliseAppearance(settings?.appearance);
  const dark = a === 'dark' || (a === 'system' && phoneScheme === 'dark');
  return dark ? NIGHT_THEME : LIGHT_THEME;
};

/** The one look is Ledger (src/ledgerCore.js). Older saved styles (Material 3, iOS, Glass, Clean, Bento, Chat) all read as Ledger. */
export const LOOK_STYLES = [['ledger', 'Ledger']];
export const DEFAULT_LOOK_STYLE = 'ledger';
export const normaliseLookStyle = () => DEFAULT_LOOK_STYLE;
export const lookStyleOf = () => DEFAULT_LOOK_STYLE;
/** The Appearance row's value, e.g. "Light mode · Clean": `say` translates each half. */
export const appearanceValue = (settings, say = (s) => s) => {
  const a = APPEARANCES.find(([k]) => k === normaliseAppearance(settings?.appearance)) || APPEARANCES[0];
  const s = LOOK_STYLES.find(([k]) => k === lookStyleOf(settings)) || LOOK_STYLES[0];
  return `${say(a[1])} · ${say(s[1])}`;
};
/** The short value on the Settings home ("Dark · iOS"): Dark, Light or Auto, then the style. */
export const SHORT_APPEARANCES = { light: 'Light', dark: 'Dark', system: 'Auto' };
export const lookValue = (settings, say = (s) => s) => {
  const s = LOOK_STYLES.find(([k]) => k === lookStyleOf(settings)) || LOOK_STYLES[0];
  return `${say(SHORT_APPEARANCES[normaliseAppearance(settings?.appearance)])} · ${say(s[1])}`;
};
