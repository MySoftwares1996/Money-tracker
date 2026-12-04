import { createContext, useContext } from 'react';

// iOS "soft" look: pale grouped background, white cards, tinted accents.
export const palettes = {
  light: {
    dark: false,
    bg: '#f2f2f7', surface: '#ffffff', surface2: '#ececf1',
    text: '#111315', muted: '#8a8d93', line: '#e6e6eb',
    accent: '#1f8f6a', accentInk: '#ffffff', accentSoft: '#e3f4ec',
    pos: '#1f9d62', posBg: '#e2f5ea', neg: '#d8453a', negBg: '#fde8e6', warn: '#b26a00',
    overlay: 'rgba(0,0,0,0.35)', bar: 'rgba(249,249,251,0.96)',
    c1: '#3b7df0', c2: '#8b5cf6', c3: '#e8a317', c4: '#f06b3f', c5: '#12a594', c6: '#8e939d',
  },
  dark: {
    dark: true,
    bg: '#000000', surface: '#1c1c1e', surface2: '#2c2c2e',
    text: '#f4f4f6', muted: '#8e8e93', line: '#38383a',
    accent: '#3cc59a', accentInk: '#06140f', accentSoft: '#16342b',
    pos: '#46d08a', posBg: '#14301f', neg: '#ff6b60', negBg: '#3a1b19', warn: '#f0b04a',
    overlay: 'rgba(0,0,0,0.6)', bar: 'rgba(28,28,30,0.96)',
    c1: '#5b93f0', c2: '#a07ef0', c3: '#e8b53a', c4: '#ef8460', c5: '#3cc4ae', c6: '#a3a9b2',
  },
};

export const ThemeContext = createContext(palettes.light);
export const useTheme = () => useContext(ThemeContext);

/** Colour for a gain/loss value. */
export function toneColor(t, v) {
  if (v > 0.5) return t.pos;
  if (v < -0.5) return t.neg;
  return t.muted;
}
