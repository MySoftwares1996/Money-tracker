import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useStore } from './store';

import { iosGlassTokens } from './iosGlass';
import { fontLevelOf, BRAND, THEMES, FONT_LEVELS, SPLASH, GRADS, TILE, BENTO, IOS, iosTokens, glassTokens, smoothShadow } from './themeData';
import { appearanceThemeKey } from './nightModeCore';
import { setGlassBlur } from './blurSafe';
import { smoothFrom } from './smoothMode';

export { BRAND, THEMES, FONT_LEVELS, SPLASH, GRADS, TILE, BENTO, IOS, iosTokens };

const ThemeCtx = createContext(null);

// The theme last drawn, for props read outside a component's own useTheme (the keyboard's look on a plain TextInput).
let current = null;
/** 'dark' or 'light': the keyboard to show for a text box, matching the app's look (TextInput keyboardAppearance). */
export const keyboardLook = (t = current) => (t?.dark ? 'dark' : 'light');

export function ThemeProvider({ children }) {
  const { data } = useStore();
  // Settings > Look > Appearance: Light (the default), Dark, or Follow phone (the phone's dark mode, live as it changes).
  const phoneScheme = useColorScheme();
  const themeKey = appearanceThemeKey(data?.settings, phoneScheme);
  const fontLevel = fontLevelOf(data?.settings);   // Small unless the person picked a size
  // Settings > Look > Smooth and soft mode: lighter shadows (glassTokens) and the screens' plain background.
  const smooth = smoothFrom(data?.settings);
  // The one look is Ledger (src/ledgerCore.js): the iOS interface structure (inset groups, bottom bar, chips) in Ledger's colours and sizes.
  const style = 'ledger';
  setGlassBlur(false);

  const base = useMemo(() => {
    const t0 = THEMES[themeKey] || THEMES.pearl;
    const k = iosTokens(t0.dark);
    const t0b = { ...t0, bg: k.bg, bgAlt: k.bg, surface: k.group, surfaceAlt: t0.dark ? k.pressed : t0.surfaceAlt, border: k.sep };
    const t = { ...t0b, accent: k.blue, accentText: k.blue, ok: k.green, danger: k.red, warn: k.icons.orange, purple: k.icons.purple, pink: k.icons.pink, teal: k.icons.teal, indigo: k.icons.indigo, text: k.label, textDim: k.secondary };
    const scale = FONT_LEVELS[fontLevel] || 1;
    const out = { ...t, glass: glassTokens(t, { smooth }), shadow: smooth ? smoothShadow(t) : t.shadow, smooth, iosTok: k, fs: (n) => Math.round(n * scale), fontLevel };
    // Flat panels, one plain page colour, no glow.
    const g = iosGlassTokens(out.glass, k);
    return { ...out, glass: { ...g, wall: { base: [k.bg, k.bg, k.bg, k.bg], blobs: [] } } };
  }, [themeKey, fontLevel, smooth]);
  // t.ios: the iOS style is on (src/iosKit.js components then draw the iOS look; with it off they draw the existing one). t.iosTok: its tokens.
  const value = useMemo(() => ({ ...base, style, bento: false, ios: true, material: false, ledger: true, flat: true, glassy: false, chat: false }), [base]);
  current = value;

  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

// Outside the provider (nothing renders there today) a bare theme would have no fs() and crash the first caller.
const FALLBACK_THEME = { ...THEMES.pearl, glass: glassTokens(THEMES.pearl), smooth: false, fs: (n) => n, fontLevel: 2, style: 'ledger', bento: false, ios: true, ledger: true, flat: true, iosTok: iosTokens(false) };
export const useTheme = () => useContext(ThemeCtx) || FALLBACK_THEME;
/** The look in use: always 'ledger'. */
export const useLookStyle = () => 'ledger';


// Pure colour maths lives in colour.js so it can be tested without React.
export { blend, opaque, withAlpha } from './colour';
