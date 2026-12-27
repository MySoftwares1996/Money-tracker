import { ledgerTokens } from './ledgerCore';
/**
 * Every colour in the app, as plain data (no React), so the tests can read it too. src/theme.js
 * re-exports all of this and adds the provider and hook.
 */
/**
 * The logo's colours (the navy tile, its four-colour ring, the violet wordmark). Every theme below is built
 * from these, so the whole app reads as one brand.
 */
export const BRAND = {
  navy: '#14213D', navyDeep: '#0B1530', navySoft: '#1D2E54',
  teal: '#2EC4B6', amber: '#FFB703', coral: '#FF6B57', violet: '#8B6BFF', violetDeep: '#5B3FE0',
  lavender: '#B9A6FF', paper: '#F4F6FA', cream: '#FFF4D6', white: '#FFFFFF',
  ink: '#1B1C20',          // "light black": the soft charcoal behind the home screen in a dark theme
  sky: '#5AA9F0',          // a calm blue beside the navy; the Health group on the home screen
};

/**
 * Two-colour gradients for the icon tiles, one per group on the home screen (soft, light-to-strong). The new look's only use of gradient
 * besides the dock's current tab and the progress rings.
 */
export const GRADS = {
  violet: ['#B9A6FF', '#7B5CFF'], teal: ['#7EF0DC', '#17C8B0'], amber: ['#FFE08A', '#FFB020'],
  sky: ['#BFE0FF', '#5AA9F0'], navy: ['#B9A6FF', '#7B5CFF'], coral: ['#FFB3CB', '#FF5C93'],
};

/** Solid colours for the rounded tool tiles (white line icon on top), one per tool, as in the clean look. */
export const TILE = {
  orange: '#F07A1C', purple: '#A34BD8', green: '#1FA364', blue: '#2186E0', indigo: '#4B33C8', teal: '#0E8A80',
  brown: '#B04E0A', amber: '#EE9A13', grey: '#5E6173', pink: '#E24A82', ink: '#14132B', violet: '#7B3FD0', navyBlue: '#2F55D4',
};

/**
 * Two themes: Pearl (light) and Aurora dark ('hero'), chosen by Settings > Look > Appearance (src/nightModeCore.js).
 * Every screen reads colours from here only - never hard-code a hex in a screen.
 */
export const THEMES = {
  pearl: {
    key: 'pearl',
    label: 'Pearl',
    dark: false,
    // The logo's paper white and navy text, with its violet as the accent and its teal as the second colour.
    bg: '#F0F1F7',            // the clean look: a soft cool grey behind every screen, solid white cards on top
    bgAlt: '#E8EAF3',
    surface: '#FFFFFF',
    surfaceAlt: '#F4F6FA',
    border: '#E6E8F1',
    text: '#14132B',
    textDim: '#6B6F85',
    accent: '#4B33C8',
    accent2: '#2EC4B6',
    danger: '#E8503C',
    warn: '#E89A00',
    ok: '#0E8F83',
    // Extra category colours, so different tools/sections can each carry
    // their own identity instead of the whole app reading as one flat blue.
    indigo: '#8B6BFF',
    teal: '#2EC4B6',
    pink: '#F2668B',
    purple: '#8B6BFF',
    radius: 22,
    // iOS cards sit nearly flat against the grouped background - a hairline
    // border does the separating, not a heavy drop shadow.
    shadow: { shadowColor: '#000000', shadowOpacity: 0.07, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
    // The glass look (src/glass.js): see-through panels over a soft aurora wallpaper. No real blur (that needs a native
    // module), so the fills are a little more solid than real glass and the wallpaper is soft enough to read through.
    glass: {
      fill: 'rgba(255,255,255,0.58)',        // a card / group panel
      strong: 'rgba(255,255,255,0.80)',      // the dock and popup sheets: more solid, they float over moving content
      dock: 'rgba(255,255,255,0.94)',        // the dock without real blur: near-solid, so the page under it never reads through
      solid: 'rgba(255,255,255,0.94)',       // Reduce transparency: every panel nearly opaque
      field: 'rgba(255,255,255,0.52)',       // a text box or search field (sunk into the glass)
      pill: 'rgba(255,255,255,0.62)',        // an unselected chip
      press: 'rgba(110,90,200,0.10)',        // a row being pressed
      rim: { top: 'rgba(255,255,255,0.95)', left: 'rgba(255,255,255,0.70)', right: 'rgba(255,255,255,0.28)', bottom: 'rgba(255,255,255,0.50)' },
      fieldRim: { top: 'rgba(70,60,140,0.16)', left: 'rgba(70,60,140,0.10)', right: 'rgba(255,255,255,0.60)', bottom: 'rgba(255,255,255,0.95)' },
      rimWidth: 1.2,
      sheen: ['rgba(255,255,255,0.42)', 'rgba(255,255,255,0)'],
      line: 'rgba(70,60,140,0.12)',
      shadow: [{ offsetX: 0, offsetY: 14, blurRadius: 34, spreadDistance: -10, color: 'rgba(46,30,120,0.28)' }, { offsetX: 0, offsetY: 2, blurRadius: 6, color: 'rgba(46,30,120,0.06)' }],
      shadowSoft: [{ offsetX: 0, offsetY: 4, blurRadius: 12, spreadDistance: -4, color: 'rgba(46,30,120,0.20)' }],
      fieldInset: [{ inset: true, offsetX: 0, offsetY: 2, blurRadius: 5, color: 'rgba(40,30,110,0.10)' }],
      // Coloured glass: the selected chip / segment / tab. Violet to indigo, or violet to teal; a white sheen on the top half.
      sel: ['#9C82FF', '#6A4BF2', '#4A35C9'],
      selRim: { top: 'rgba(255,255,255,0.85)', left: 'rgba(255,255,255,0.55)', right: 'rgba(200,240,255,0.30)', bottom: 'rgba(200,240,255,0.55)' },
      selSheen: ['rgba(255,255,255,0.40)', 'rgba(255,255,255,0.03)'],
      // The glow under coloured glass: soft and short (it reaches about 7 points), so it never bleeds over the text
      // around a chip or button. The `In` ones are for a piece inside a track or the dock: tight, within its padding.
      glow: [{ offsetX: 0, offsetY: 2, blurRadius: 8, spreadDistance: -3, color: 'rgba(106,75,242,0.50)' }, { offsetX: 0, offsetY: 0, blurRadius: 6, color: 'rgba(139,107,255,0.22)' }],
      glowAlt: [{ offsetX: 0, offsetY: 2, blurRadius: 8, spreadDistance: -3, color: 'rgba(60,120,220,0.48)' }, { offsetX: 0, offsetY: 0, blurRadius: 6, color: 'rgba(46,196,182,0.22)' }],
      glowIn: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(74,53,201,0.30)' }],
      glowAltIn: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(60,120,220,0.30)' }],
      // Coloured glass for a destructive (red) or confirming (green) button: the same recipe as the violet one.
      selDanger: ['#F0806D', '#D63E2A', '#B02C1C'],
      selOk: ['#4CC992', '#1B9A66', '#137A50'],
      glowDanger: [{ offsetX: 0, offsetY: 2, blurRadius: 8, spreadDistance: -3, color: 'rgba(200,50,30,0.45)' }],
      glowOk: [{ offsetX: 0, offsetY: 2, blurRadius: 8, spreadDistance: -3, color: 'rgba(20,140,90,0.42)' }],
      // The Interest Calculator's answer box: glowing violet-to-mint glass with an accent ring.
      answer: { fill: ['rgba(226,218,255,0.86)', 'rgba(206,246,238,0.80)'], ring: 'rgba(124,92,255,0.85)', glow: [{ offsetX: 0, offsetY: 0, blurRadius: 22, spreadDistance: 2, color: 'rgba(139,107,255,0.45)' }, { offsetX: 0, offsetY: 10, blurRadius: 24, spreadDistance: -8, color: 'rgba(80,50,200,0.45)' }] },
      // Charts on glass (src/charts.js): bars and areas in a violet-to-teal gradient (or a lighter-to-full one of their own
      // colour), faint grid lines, a soft glow under a line, value labels on small glass tags.
      chart: { accent: ['#9C82FF', '#2EC4B6'], grid: 'rgba(70,60,140,0.10)', glow: 0.22, area: 0.26, lift: 0.38, tag: 'rgba(255,255,255,0.80)', tagRim: 'rgba(255,255,255,0.95)', shine: 'rgba(255,255,255,0.45)' },
      trackOff: 'rgba(70,60,140,0.22)',
      thumb: '#FFFFFF',
      scrim: 'rgba(24,18,60,0.38)',
      // The tool sheet's top strip: a light frost over the wallpaper that fades out at its foot, so a page scrolled up
      // under it fades away instead of being cut off by a hard edge.
      stripFade: ['rgba(243,241,255,0.72)', 'rgba(243,241,255,0)'],
      // Real blur (expo-blur, only on a build that has it - src/blurSafe.js) under the dock and a tool sheet's top strip: the
      // tint and a low strength; the see-through fill above still draws on top, so the look is the same, only softer behind.
      blur: { tint: 'light', dock: 18, strip: 12 },
      // The aurora wallpaper behind every page: a soft top-to-bottom wash and six large faded colour blobs.
      // Blobs are [left, top, size, colour, peak opacity] on a 390 x 844 phone, scaled to the real screen.
      wall: {
        base: ['#F3F1FF', '#EAF4FF', '#F2FBF8', '#FFF5E9'],
        blobs: [[-130, -70, 380, '#A68CFF', 0.50], [200, 40, 320, '#7CC4FF', 0.55], [-90, 380, 330, '#6FE3D2', 0.50],
          [210, 460, 320, '#FFC36B', 0.50], [30, 650, 360, '#B49CFF', 0.42], [260, 240, 200, '#FF9DBE', 0.32]],
      },
    },
  },
  hero: {
    // The dark Aurora look (Settings > Look > Appearance): the same tokens as Pearl, on the logo's deep navy.
    key: 'hero',
    label: 'Aurora dark',
    dark: true,
    bg: '#0C1228',            // deep navy behind every screen; cards are a step lighter on top
    bgAlt: '#10172F',
    surface: '#161E3B',
    surfaceAlt: '#1D2648',
    border: '#2A3459',
    text: '#F2F4FF',
    textDim: '#A3ACCB',
    accent: '#8B6BFF',
    accent2: '#2EC4B6',
    danger: '#E8503C',
    warn: '#FFB703',
    ok: '#0E8F83',
    indigo: '#B9A6FF',
    teal: '#2EC4B6',
    pink: '#FF7A8A',
    purple: '#A98AFF',
    radius: 22,
    // Shadows barely show on navy: a soft black one keeps the cards lifted without a glow.
    shadow: { shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
    glass: {
      fill: 'rgba(22,27,56,0.56)',
      strong: 'rgba(18,22,44,0.82)',
      dock: 'rgba(18,22,44,0.94)',
      solid: 'rgba(20,26,54,0.94)',
      field: 'rgba(8,12,30,0.42)',
      pill: 'rgba(40,46,86,0.55)',
      press: 'rgba(255,255,255,0.07)',
      rim: { top: 'rgba(255,255,255,0.42)', left: 'rgba(255,255,255,0.26)', right: 'rgba(255,255,255,0.07)', bottom: 'rgba(255,255,255,0.16)' },
      fieldRim: { top: 'rgba(0,0,0,0.28)', left: 'rgba(0,0,0,0.16)', right: 'rgba(255,255,255,0.12)', bottom: 'rgba(255,255,255,0.26)' },
      rimWidth: 1.2,
      sheen: ['rgba(255,255,255,0.09)', 'rgba(255,255,255,0)'],
      line: 'rgba(255,255,255,0.08)',
      shadow: [{ offsetX: 0, offsetY: 18, blurRadius: 40, spreadDistance: -12, color: 'rgba(0,0,0,0.65)' }, { offsetX: 0, offsetY: 2, blurRadius: 8, color: 'rgba(0,0,0,0.25)' }],
      shadowSoft: [{ offsetX: 0, offsetY: 6, blurRadius: 14, spreadDistance: -6, color: 'rgba(0,0,0,0.60)' }],
      fieldInset: [{ inset: true, offsetX: 0, offsetY: 2, blurRadius: 6, color: 'rgba(0,0,0,0.40)' }],
      sel: ['#9C82FF', '#6A4BF2', '#4A35C9'],
      selRim: { top: 'rgba(255,255,255,0.75)', left: 'rgba(255,255,255,0.45)', right: 'rgba(200,240,255,0.25)', bottom: 'rgba(200,240,255,0.45)' },
      selSheen: ['rgba(255,255,255,0.38)', 'rgba(255,255,255,0.03)'],
      // The glow under coloured glass: soft and short (it reaches about 7 points), so it never bleeds over the text
      // around a chip or button. The `In` ones are for a piece inside a track or the dock: tight, within its padding.
      glow: [{ offsetX: 0, offsetY: 2, blurRadius: 8, spreadDistance: -3, color: 'rgba(106,75,242,0.50)' }, { offsetX: 0, offsetY: 0, blurRadius: 6, color: 'rgba(139,107,255,0.22)' }],
      glowAlt: [{ offsetX: 0, offsetY: 2, blurRadius: 8, spreadDistance: -3, color: 'rgba(60,120,220,0.48)' }, { offsetX: 0, offsetY: 0, blurRadius: 6, color: 'rgba(46,196,182,0.22)' }],
      glowIn: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(74,53,201,0.30)' }],
      glowAltIn: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(60,120,220,0.30)' }],
      // Coloured glass for a destructive (red) or confirming (green) button: the same recipe as the violet one.
      selDanger: ['#F0806D', '#D63E2A', '#B02C1C'],
      selOk: ['#4CC992', '#1B9A66', '#137A50'],
      glowDanger: [{ offsetX: 0, offsetY: 2, blurRadius: 8, spreadDistance: -3, color: 'rgba(200,50,30,0.45)' }],
      glowOk: [{ offsetX: 0, offsetY: 2, blurRadius: 8, spreadDistance: -3, color: 'rgba(20,140,90,0.42)' }],
      answer: { fill: ['rgba(48,36,112,0.74)', 'rgba(12,48,58,0.72)'], ring: 'rgba(185,166,255,0.85)', glow: [{ offsetX: 0, offsetY: 0, blurRadius: 22, spreadDistance: 2, color: 'rgba(139,107,255,0.45)' }, { offsetX: 0, offsetY: 10, blurRadius: 24, spreadDistance: -8, color: 'rgba(0,0,0,0.55)' }] },
      chart: { accent: ['#B9A6FF', '#2EC4B6'], grid: 'rgba(255,255,255,0.07)', glow: 0.30, area: 0.30, lift: 0.30, tag: 'rgba(24,30,64,0.84)', tagRim: 'rgba(255,255,255,0.28)', shine: 'rgba(255,255,255,0.22)' },
      trackOff: 'rgba(255,255,255,0.16)',
      thumb: '#F2F4FF',
      scrim: 'rgba(0,0,0,0.52)',
      stripFade: ['rgba(12,18,40,0.72)', 'rgba(12,18,40,0)'],
      blur: { tint: 'dark', dock: 18, strip: 12 },
      wall: {
        base: ['#0B0F2A', '#081428', '#0A1220', '#120E1C'],
        blobs: [[-120, -60, 360, '#6A4BF2', 0.55], [200, 60, 300, '#1E7FE0', 0.45], [-80, 380, 320, '#109C94', 0.40],
          [210, 470, 300, '#F29A1E', 0.26], [40, 640, 340, '#7B3FD0', 0.38], [250, 250, 200, '#E0457A', 0.20]],
      },
    },
  },
};

/**
 * Text colours that can be read. The brand's coral, amber and teal look right as fills but several are too pale as text on
 * the page (amber on white is about 2:1; the standard asks for 4.5:1). Each theme gets accentText / dangerText / warnText /
 * okText: the same colour, only as much darker (lighter on a dark theme) as it needs to be - unchanged where it already
 * reads well. Screens use these for the `color` of text; fills keep the brand colour.
 */
const hexRgb = (h) => { let x = String(h).replace('#', ''); if (x.length === 3) x = x.split('').map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
const toHex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const lum = (h) => { const [r, g, b] = hexRgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const isHex = (h) => /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(String(h || ''));
/** `hex` moved toward black (or white on a dark page) in small steps until it reads at `min`:1 on every page colour given. */
export function readable(hex, pages, min = 4.6) {
  const bgs = pages.filter(isHex);
  if (!isHex(hex) || !bgs.length || bgs.every((b) => contrast(hex, b) >= min)) return hex;
  const toward = bgs.every((b) => lum(b) < 0.3) ? [255, 255, 255] : [0, 0, 0];
  const base = hexRgb(hex);
  for (let i = 1; i <= 25; i++) {
    const c = toHex(base.map((v, k) => v + (toward[k] - v) * (i * 0.04)));
    if (bgs.every((b) => contrast(c, b) >= min)) return c;
  }
  return toHex(toward);
}
/** "rgba(r,g,b,a)" (or a hex) painted over an opaque hex base: the opaque hex you see. */
export function over(top, base) {
  const m = /rgba?\(([^)]+)\)/.exec(String(top || ''));
  const [r, g, b, a = 1] = m ? m[1].split(',').map(Number) : [...hexRgb(top), 1];
  const bb = hexRgb(base);
  return toHex([r, g, b].map((v, i) => v * a + bb[i] * (1 - a)));
}

/**
 * Every colour the wallpaper can show at one point: the wash's stops, and each blob at its strongest over each stop
 * (the blobs fade out from their centre, so this is the deepest any point gets).
 */
export function wallpaperPoints(th) {
  const { base, blobs } = th.glass.wall;
  return [...base, ...blobs.flatMap(([, , , c, o]) => base.map((b) => over(`rgba(${hexRgb(c).join(',')},${o})`, b)))];
}

/** What a glass panel looks like over each wallpaper point: the colours text on glass has to read on. */
export function glassPoints(th, which = 'fill') {
  return wallpaperPoints(th).map((w) => over(th.glass[which], w));
}

/** A card edge with no blur: a 1 pt ring just outside the box (cheap to draw, and it keeps white cards apart on the grey page). */
const hairline = (th) => [{ offsetX: 0, offsetY: 0, blurRadius: 0, spreadDistance: 1, color: th.dark ? 'rgba(255,255,255,0.10)' : 'rgba(30,30,80,0.10)' }];

/** The React Native shadow style (`t.shadow`) for smooth mode: none, and no Android elevation. */
export const smoothShadow = (th) => ({ ...th.shadow, shadowOpacity: 0, shadowRadius: 0, shadowOffset: { width: 0, height: 0 }, elevation: 0 });

/**
 * The tokens every panel, chip, dock and chart draws with. The look is "clean": solid white (or, in the dark theme, solid
 * navy) cards on a plain page, no wallpaper, no rim, no sheen, no glow and no real blur; only a very soft shadow lifts a card.
 * A selected chip is solid ink, a main button and the current tab solid violet. The raw `glass` blocks above keep the old
 * glass values for the sizes and keys the code reads; this function turns them all flat. (`reduce` is kept for callers
 * and means nothing now - there is no transparency left to reduce.)
 */
export function glassTokens(th, { smooth = false } = {}) {
  const g = th.glass;
  const clear = 'rgba(0,0,0,0)';
  const none = { top: clear, left: clear, right: clear, bottom: clear };
  const ink = th.dark ? th.accent : '#14132B';
  const sh = th.dark ? 'rgba(0,0,0,0.35)' : 'rgba(30,30,80,0.07)';
  const flat = (c) => [c, c, c];
  return {
    ...g, reduce: true, blur: { ...g.blur, dock: 0, strip: 0 },
    fill: th.surface, strong: th.surface, dock: th.surface, solid: th.surface, pill: th.surface,
    field: th.dark ? th.surfaceAlt : '#F3F4F9',
    press: th.dark ? 'rgba(255,255,255,0.07)' : 'rgba(75,51,200,0.06)',
    rim: none, fieldRim: none, rimWidth: 0,
    sheen: [clear, clear], selSheen: [clear, clear], selRim: none,
    line: th.dark ? 'rgba(255,255,255,0.08)' : 'rgba(30,30,80,0.07)',
    // Smooth and soft mode: a blurred drop shadow is redrawn for every card, so each card gets a one-point ring in the line colour instead (no blur).
    shadow: smooth ? hairline(th) : [{ offsetX: 0, offsetY: 2, blurRadius: 12, color: sh }],
    shadowSoft: smooth ? hairline(th) : [{ offsetX: 0, offsetY: 1, blurRadius: 4, color: sh }],
    fieldInset: [{ offsetX: 0, offsetY: 0, blurRadius: 0, color: clear }],
    sel: flat(th.accent), selInk: flat(ink),
    selDanger: flat(th.danger), selOk: flat(th.ok),
    glow: null, glowAlt: null, glowIn: null, glowAltIn: null, glowDanger: null, glowOk: null,
    answer: { fill: [th.accent, th.accent], ring: th.accent, glow: null },
    chart: { ...g.chart, accent: [th.accent, th.accent], flat: true, glow: 0, area: 0, lift: 0, tag: th.surface },
    trackOff: th.dark ? 'rgba(255,255,255,0.16)' : '#C9CCDA',
    stripFade: [th.bg, th.bg],
    wall: { base: [th.bg, th.bg, th.bg, th.bg], blobs: [] },
  };
}

for (const th of Object.values(THEMES)) {
  // A dark theme's text also sits on its lighter second card colour, so it has to read there too.
  // On the glass look text also sits right on the aurora wallpaper (page titles) and on see-through panels over it,
  // so it has to read at the deepest point of each.
  const pages = [...(th.dark ? [th.surface, th.bg, th.surfaceAlt] : [th.surface, th.bg]),
    ...glassPoints(th, 'fill'), ...glassPoints(th, 'strong'), ...glassPoints(th, 'field'), ...glassPoints(th, 'pill'),
    over(th.glass.solid, th.bg)];
  for (const k of ['accent', 'danger', 'warn', 'ok']) th[`${k}Text`] = readable(th[k], pages);
  // The grey text also labels things right on the wallpaper (a page's kicker, a group's heading).
  th.textDim = readable(th.textDim, [...pages, ...wallpaperPoints(th)], 4.5);
}

// Four font-size levels from the spec.
export const FONT_LEVELS = { 1: 0.9, 2: 1.0, 3: 1.15, 4: 1.3 };
/** The text size in use: Small (1) by default; a size the person picked in Settings > Look and feel (fontChosen) is kept. */
export const fontLevelOf = (settings) => {
  const n = Number(settings?.fontLevel);
  if (!FONT_LEVELS[n]) return 1;
  // Normal (2) was the old default, so on its own it is not a choice; Small, Large or Largest saved before 1.2.1 was picked.
  return settings?.fontChosen || n !== 2 ? n : 1;
};

/**
 * Colours for the native launch splash (app.json's android.adaptiveIcon and
 * expo-splash-screen plugin both use the same navy). App.js's pre-`ready`
 * fallback view has to match this exactly - see App.js for why - and since
 * that view renders before the store (and so before useTheme has real data),
 * it can't pull from THEMES. Defined here rather than inline in App.js so
 * every colour in the app still lives in one place, per scripts/check.js.
 */
export const SPLASH = { bg: '#FFFFFF', spinner: '#06795A', tile: '#06795A', ms: 2000 };   // ms: how long the welcome screen stays

/**
 * The "Gradient bento" style (Settings > Appearance > Style; src/bento.js draws it). Tab pages become a 4-column grid of
 * tiles, each a diagonal gradient in its tool's colour family with white text (or dark text on the three light tiles).
 * `grid`: the grid's sizes in dp. Every white-text gradient is checked below: a stop too light for white text (under 4.6:1)
 * is darkened just enough, so the label reads on the lighter end too.
 */
const WHITE = '#FFFFFF';
const BENTO_GRADS = {
  violet: ['#6A4BF0', '#3A49D6'], green: ['#12936A', '#0A6E4F'], blue: ['#1C7ED6', '#155FA0'], orange: ['#E8590C', '#9E3307'],
  purple: ['#8E3FD6', '#6526AE'], indigo: ['#3B3F9E', '#232766'], teal: ['#0C8599', '#0A6573'], amber: ['#E67700', '#8F4700'],
  slate: ['#4A4F63', '#2B2F3D'], pink: ['#D6336C', '#A61E4D'], royal: ['#2F56D6', '#1F3C9E'], brown: ['#B24A00', '#7F3500'],
  night: ['#2B2F5E', '#1A1D3D'], worth: ['#1F2A5C', '#3A2C8F', '#5B3FE0'], score: ['#6A4BF0', '#A23BB8'], profile: ['#6A4BF0', '#1F3C9E'],
};
// Light tiles with dark text: [stops, text, second text].
const BENTO_LIGHT = {
  lavender: [['#E9E3FF', '#D9F2EC'], '#14161F', '#3E4252'],
  gold: [['#FFE08A', '#F5C04A'], '#3D2A00', '#3D2A00'],
  cream: [['#FFE3B8', '#FFCF8A'], '#4A2F00', '#4A2F00'],
};
export const BENTO = {
  grid: { cols: 4, unit: 70, gap: 10, radius: 22, pad: 13 },
  iconOpacity: 0.16, subOpacity: 0.92,
  ring: { track: 'rgba(255,255,255,0.22)', fill: WHITE },
  bar: { track: 'rgba(255,255,255,0.25)', fill: WHITE },
  chip: 'rgba(255,255,255,0.20)',               // a small see-through white pill on a tile (a stat inside the hero)
  button: { bg: WHITE, ink: '#14161F' },        // a white button on a tile ("Taken")
  pill: { bg: '#14161F', ink: WHITE },          // the small dark "Open" pill on a light strip
  // A tool page's summary card drawn as a gradient (HeroSurface): all its text white, its inner tiles see-through white.
  onTile: { text: WHITE, dim: 'rgba(255,255,255,0.92)', tile: 'rgba(255,255,255,0.16)', chip: 'rgba(255,255,255,0.24)', track: 'rgba(255,255,255,0.25)', line: 'rgba(255,255,255,0.30)' },
  grads: {
    ...Object.fromEntries(Object.entries(BENTO_GRADS).map(([k, stops]) => [k, { colors: stops.map((c) => readable(c, [WHITE], 4.6)), ink: WHITE, dim: WHITE, light: false }])),
    ...Object.fromEntries(Object.entries(BENTO_LIGHT).map(([k, [stops, ink, dim]]) => [k, { colors: stops, ink, dim, light: true }])),
  },
};

/**
 * The "iOS" style (Settings > Look and feel > Style; src/iosKit.js and src/iosChrome.js draw it): a grey page, white (dark: near-black)
 * rounded groups inset 16 from the screen edge with no borders and no shadows, 0.5 pt separators that start after a row's icon,
 * system blue for links and main actions, a green switch, red for destructive. Fonts are the phone's own (no bundled font).
 * Read it through the theme: `t.iosTok` is `iosTokens(t.dark)`, the colours of the current mode plus the sizes below.
 * `sizes` are in dp, scaled where drawn with t.fs() when they are text.
 */
const IOS_SIZES = {
  radius: 12, inset: 16, sepWidth: 0.5, sepInset: 16, sepInsetIcon: 58, rowMin: 46,
  icon: 30, iconRadius: 7, glyph: 18, headerText: 13, rowText: 17, subText: 13, valueText: 17,
  largeTitle: 34, detailTitle: 28, navTitle: 17, navHeight: 44, tabLabel: 10, tabIcon: 24,
  switchW: 64, switchH: 28, knob: 24, knobW: 38, segHeight: 32, searchHeight: 36, searchRadius: 10, button: 50,
};
const IOS_COLOURS = {
  light: {
    bg: '#F2F2F7', group: '#FFFFFF', sep: '#C6C6C8', label: '#000000', secondary: '#6D6D72', chevron: '#C4C4C7',
    blue: '#007AFF', green: '#34C759', red: '#FF3B30', knobColor: '#FFFFFF', switchOff: '#E9E9EA',
    pressed: '#D1D1D6', fill: 'rgba(118,118,128,0.12)', segThumb: '#FFFFFF', bar: 'rgba(255,255,255,0.94)', onBlue: '#FFFFFF',
    // iOS 27 Liquid Glass: the clear button, its rim and shine, the blue button's lighter top, the pop-up menu.
    glassFill: 'rgba(255,255,255,0.62)', glassRim: 'rgba(255,255,255,0.95)', glassEdge: 'rgba(0,0,0,0.06)', sheen: 'rgba(255,255,255,0.2)', blueTop: '#3B9BFF', menuBg: 'rgba(250,250,252,0.97)', menuPick: 'rgba(118,118,128,0.14)', glassShadow: '#000000', lens: 'rgba(255,255,255,0.32)',
    icons: { blue: '#007AFF', green: '#34C759', orange: '#FF9500', red: '#FF3B30', purple: '#AF52DE', pink: '#FF2D55', teal: '#30B0C7', indigo: '#5856D6', gray: '#8E8E93', yellow: '#FFCC00' },
  },
  dark: {
    bg: '#000000', group: '#1C1C1E', sep: '#38383A', label: '#FFFFFF', secondary: '#8E8E93', chevron: '#5A5A5E',
    blue: '#0A84FF', green: '#30D158', red: '#FF453A', knobColor: '#FFFFFF', switchOff: '#39393D',
    pressed: '#2C2C2E', fill: 'rgba(118,118,128,0.24)', segThumb: '#636366', bar: 'rgba(0,0,0,0.94)', onBlue: '#FFFFFF',
    glassFill: 'rgba(120,120,128,0.26)', glassRim: 'rgba(255,255,255,0.18)', glassEdge: 'rgba(255,255,255,0.08)', sheen: 'rgba(255,255,255,0.16)', blueTop: '#4AA3FF', menuBg: 'rgba(44,44,48,0.97)', menuPick: 'rgba(255,255,255,0.12)', glassShadow: '#000000', lens: 'rgba(255,255,255,0.26)',
    icons: { blue: '#0A84FF', green: '#30D158', orange: '#FF9F0A', red: '#FF453A', purple: '#BF5AF2', pink: '#FF375F', teal: '#40CBE0', indigo: '#5E5CE6', gray: '#98989D', yellow: '#FFD60A' },
  },
};
export const IOS = { ...IOS_SIZES, light: IOS_COLOURS.light, dark: IOS_COLOURS.dark };
/** The interface tokens for light or dark: the iOS structure's sizes with Ledger's colours (src/ledgerCore.js). */
export const iosTokens = (dark) => ledgerTokens({ ...IOS_SIZES, ...(dark ? IOS_COLOURS.dark : IOS_COLOURS.light), dark: !!dark }, dark);

/**
 * The look of Daily Expenses (iOS style only; the rest of the app keeps its own): warm off-white, deep green buttons, a blue
 * gauge and bars, green for money in. Read through useExpensesLook() in src/expensesLook.js, never as a literal in a component.
 */
export const EXPENSES_LOOK = {
  light: {
    bg: '#F5F5F2', card: '#FFFFFF', ink: '#1B1F1C', secondary: '#6F746F', primary: '#0D3B22', onPrimary: '#FFFFFF', blue: '#4A5BE8',
    moneyIn: '#2E8B3E', danger: '#D33B3B', hair: '#E6E6E0', track: '#DCDCD6', tagBg: '#E7EBFF', tagInk: '#3A55D8',
    warnBg: '#FFF1DD', warnInk: '#B36200', chip: '#ECECE7', shadow: '#000000',
    amber: '#E08A00', okBg: '#E9F5EC', dangerBg: '#FBE5E5', weekBar: '#C9CFF4',   // the Home ring's pace colours and the 7-day bars
    bank: ['#C4CDE8', '#F2C7C9', '#EBC8D5', '#C5DCD5', '#C9E8F5', '#F7E3B5', '#DCD3F0', '#D9DAD2'],
  },
  dark: {
    bg: '#101412', card: '#1B211E', ink: '#EEF2EE', secondary: '#9AA39C', primary: '#2E8B3E', onPrimary: '#FFFFFF', blue: '#7B8BFF',
    moneyIn: '#5BD16F', danger: '#FF7A7A', hair: '#2A322D', track: '#2F3833', tagBg: '#262E55', tagInk: '#A9B5FF',
    warnBg: '#3A2E17', warnInk: '#FFB84D', chip: '#252C28', shadow: '#000000',
    amber: '#FFB84D', okBg: '#1E3324', dangerBg: '#3A1E1E', weekBar: '#3A4378',
    bank: ['#2C3553', '#4A2C2E', '#47303B', '#2B433C', '#2A4352', '#4A4129', '#392F54', '#343731'],
  },
};

/** The fixed colours of a card's face (a real card's chip and the Mastercard circles do not change with the theme). */
export const CARD_FACE = { chip: '#D9B85C', mcRed: '#EB001B', mcOrange: '#F79E1B', tick: '#34C759', warn: '#E67E00', best: '#1F7A45' };
