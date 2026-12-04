import { rgba, opaque } from './colour';
import { iosRadius } from './iosGlass';

/** The iOS style is on (t.ios, Settings > Look and feel > Style): the panels, fields and chips below then draw flat iOS shapes (Wave 3A). */
// Flat iOS shapes only in the iOS skin (t.flat); Clean and Bento keep the iOS structure but draw glass (the skin).
const isIos = (t) => !!(t && (t.ios || t.flat === true) && t.iosTok && t.flat !== false);      // Clean (ios off, flat on) draws the same flat shapes

/**
 * The glass look's styles as plain objects (no React, so the tests can check them). src/glass.js draws the layered
 * pieces (wallpaper, sheen, coloured glass) and re-exports these. `t` is the theme from useTheme(), whose `glass`
 * tokens come from glassTokens() in themeData.js (near-opaque, no glow, with Reduce transparency).
 */

/** Per-side border colours: the cheap gradient rim (bright top and left, faint right and bottom). */
export const rimStyle = (rim, width = 1) => ({
  borderWidth: width, borderTopColor: rim.top, borderLeftColor: rim.left, borderRightColor: rim.right, borderBottomColor: rim.bottom,
});

/**
 * The style of a glass panel, for spreading into a View: fill, rim, corners, shadow. No extra layers, so it is cheap
 * enough for list rows (`flat` leaves the shadow off too). `strong` is the more solid fill of the dock and sheets.
 */
export function glassBox(t, { radius = 24, strong = false, flat = false, fill } = {}) {
  const g = t.glass;
  if (t.style === 'clean') radius = iosRadius(radius);     // Clean: small corners everywhere (a pill or circle stays as it is)
  // iOS: flat white (dark: near-black) with 12 to 14 corners; no border, shadow or glow.
  if (isIos(t)) return { backgroundColor: fill || t.iosTok.group, borderRadius: iosRadius(radius), elevation: 0 };
  return {
    backgroundColor: fill || (strong ? g.strong : g.fill),
    borderRadius: radius,
    ...rimStyle(g.rim, g.rimWidth),
    ...(flat ? null : { boxShadow: g.shadow }),
    elevation: 0,
  };
}

/** A text box or search field: sunk into the glass (an inner shadow at the top, the bright edge at the bottom). */
export function glassField(t, { radius = 16, focused = false } = {}) {
  const g = t.glass;
  if (t.style === 'clean') radius = iosRadius(radius);
  // iOS: a white (dark: near-black) rounded box with a 0.5 pt hairline, system blue while it is being typed in.
  if (isIos(t)) return { backgroundColor: t.iosTok.group, borderRadius: radius >= 40 ? radius : Math.min(radius, 12), borderWidth: t.iosTok.sepWidth, borderColor: focused ? t.iosTok.blue : t.iosTok.sep };
  return {
    backgroundColor: g.field,
    borderRadius: radius,
    ...rimStyle(g.fieldRim, 1.2),
    ...(focused ? { borderColor: t.accent } : null),
    boxShadow: g.fieldInset,
  };
}

/** A clear glass pill (an unselected chip or a round button). */
export function glassPill(t, { radius = 999 } = {}) {
  const g = t.glass;
  if (isIos(t)) return { backgroundColor: t.iosTok.fill, borderRadius: radius, elevation: 0 };   // the light grey fill
  return { backgroundColor: g.pill, borderRadius: radius, ...rimStyle(g.rim, 1), boxShadow: g.shadowSoft, elevation: 0 };
}

/**
 * A chip as one style (no extra layers): selected is a piece of the coloured glass's middle shade with its bright rim
 * and glow (white text on it), unselected a clear glass pill. For small chips and day buttons; the big selections
 * (Chips, Segmented, the dock) add the full ColourGlass layers.
 */
export function chipGlass(t, on, { radius = 999 } = {}) {
  const g = t.glass;
  if (isIos(t)) return { backgroundColor: on ? t.iosTok.blue : t.iosTok.fill, borderRadius: radius, elevation: 0 };   // selected: system blue; else the grey fill
  if (!on) return glassPill(t, { radius });
  return { backgroundColor: g.selInk[1], borderRadius: radius, ...rimStyle(g.selRim, 1), ...(g.glow ? { boxShadow: g.glow } : null), elevation: 0 };
}

/** A caller's tint (a card coloured for its meaning) as see-through glass; near-opaque with Reduce transparency. */
export function tintGlass(t, color) {
  const c = String(color || '');
  if (isIos(t) && !/^rgba?\(/.test(c) && c !== 'transparent') return opaque(c, t.surface);   // iOS: a plain pale colour, nothing see-through
  if (/^rgba?\(/.test(c) || c === 'transparent') return c;
  const solid = opaque(c, t.surface);
  return /^#[0-9a-f]{6}$/i.test(solid) ? rgba(solid, t.glass.reduce ? 0.94 : 0.74) : c;
}

/**
 * The glow under coloured glass (none with Reduce transparency). `inside`: the piece sits inside a track or the dock
 * (a selected segment, the current tab, the initials in their ring), so it gets the tight glow that stays within the
 * few points of padding around it instead of bleeding over the track's edge and the text next to it.
 */
export function colourGlassBox(t, { alt = false, radius = 999, inside = false, tone } = {}) {
  const g = t.glass;
  if (isIos(t)) return { borderRadius: radius, elevation: 0 };   // iOS: no glow
  const glow = tone === 'ink' ? null : tone === 'danger' ? g.glowDanger : tone === 'ok' ? g.glowOk : inside ? (alt ? g.glowAltIn : g.glowIn) : (alt ? g.glowAlt : g.glow);
  return { borderRadius: radius, ...(glow ? { boxShadow: glow } : null), elevation: 0 };
}

/** How far a glow (a boxShadow list) reaches past its box, at most, in points: offset plus blur plus spread. */
export function glowReach(glow) {
  return Math.max(0, ...(glow || []).map((s) => Math.abs(s.offsetY || 0) + Math.abs(s.offsetX || 0) + (s.blurRadius || 0) + (s.spreadDistance || 0)));
}

/**
 * The segmented switch (Segmented, the Interest unit switch): a sunk glass track with SEG_PAD of padding all round
 * and between the segments; each segment stretches to the track's inner height (never taller), its corners the
 * track's minus the padding (the same curve, nested), and the chosen one's glow is the tight inside one.
 */
export const SEG_PAD = 4;
export const segRadius = (t) => t.radius - 6;
export function segTrack(t) {
  if (isIos(t)) return { flexDirection: 'row', alignItems: 'stretch', gap: 2, padding: 2, backgroundColor: t.iosTok.fill, borderRadius: 9 };   // iOS segmented control
  return { flexDirection: 'row', alignItems: 'stretch', gap: SEG_PAD, padding: SEG_PAD, ...glassField(t, { radius: segRadius(t) }) };
}
export function segPill(t, on) {
  if (isIos(t)) return { borderRadius: 7, ...(on ? { backgroundColor: t.iosTok.blue } : null) };   // the chosen segment: system blue (callers draw white text on it); ui.js Segmented draws the white thumb itself
  const radius = segRadius(t) - SEG_PAD;
  return { borderRadius: radius, ...(on ? colourGlassBox(t, { radius, inside: true }) : null) };
}

/**
 * The bottom dock's sizes for a text size (`fs` is t.fs): a 36-point bubble with the tab's name under it, both inside
 * the capsule with DOCK.pad clear above and below. The dock grows with the text so the name never runs into the bubble
 * or out of the dock; the pop when a tab becomes current is small (1.06) so the bubble never leaves the dock.
 */
export const DOCK = { bubble: 30, bubbleWidth: 58, pad: 8, gap: 3, pop: 1.06, labelSize: 11, maxTextScale: 1.25, minHeight: 64 };
export function dockMetrics(fs = (n) => n) {
  const labelLine = fs(13);
  const height = Math.max(DOCK.minHeight, Math.ceil(DOCK.pad * 2 + DOCK.bubble + DOCK.gap + labelLine * DOCK.maxTextScale));
  return { ...DOCK, labelLine, height, radius: 0 };
}

/** The divider between rows on glass. */
export const glassLine = (t) => t.glass.line;

/** How far a blob's edge is smudged, in points on a 390-wide phone (the preview's 46px blur, both ways). */
export const BLOB_FADE = 92;

/**
 * The wallpaper's blobs laid out on a screen of this size: each a circle filled with a radial gradient that holds its
 * colour to near the edge of the original circle, then fades to nothing - like a heavily blurred circle, without a
 * blur. Positions are given on a 390 x 844 phone and scaled. With Reduce transparency there are none.
 */
export function wallpaperBlobs(wall, width, height) {
  const kx = width / 390;
  const ky = height / 844;
  return (wall?.blobs || []).map(([left, top, size, colour, opacity]) => {
    const r = size / 2;
    const R = r + BLOB_FADE;
    return {
      cx: (left + r) * kx, cy: (top + r) * ky, r: R * kx, colour,
      stops: [[0, opacity], [Math.max(0, (r - BLOB_FADE) / R), opacity], [r / R, opacity * 0.5], [1, 0]],
    };
  });
}

/**
 * Room round a sideways-scrolling row of glass chips: a ScrollView clips what spills past it, so without this the glow
 * and shadow under a chip are cut off flat. `content` goes on contentContainerStyle, `frame` on the ScrollView's style
 * (it takes the room back, so the row lines up with the text around it and adds only a few points below).
 */
export const CHIP_ROOM = 8;
export const CHIP_ROW = {
  content: { paddingHorizontal: 6, paddingTop: 2, paddingBottom: CHIP_ROOM },
  frame: { marginHorizontal: -6, marginTop: -2, marginBottom: -4, flexGrow: 0 },
};

/**
 * A cache of drawn wallpapers: build(wall, bg, width, height) runs once per look and screen size, and every later ask
 * gets the very same result back (src/glass.js hands that one element to every page). Keeps the last few looks and sizes
 * (light and dark, upright and on its side); `builds()` counts the builds, for the tests.
 */
export const WALL_CACHE_MAX = 4;
export function makeWallCache(build) {
  const byWall = new Map();
  let n = 0;
  const get = (wall, bg, width, height) => {
    let sizes = byWall.get(wall);
    const key = `${bg}|${width}x${height}`;
    if (sizes?.has(key)) return sizes.get(key);
    const el = build(wall, bg, width, height);
    n++;
    if (!sizes) {
      if (byWall.size >= WALL_CACHE_MAX) byWall.delete(byWall.keys().next().value);
      sizes = new Map();
      byWall.set(wall, sizes);
    }
    if (sizes.size >= WALL_CACHE_MAX) sizes.delete(sizes.keys().next().value);
    sizes.set(key, el);
    return el;
  };
  get.builds = () => n;
  return get;
}
