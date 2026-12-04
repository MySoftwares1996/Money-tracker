/**
 * The pure half of the iOS look of the shared primitives (src/ui.js, src/glass.js, src/glassCore.js, src/settingsPartsUI.js ...): no React,
 * so the tests can check it. Wave 3A. Everything here is only used when `t.ios` is on; with it off the primitives draw what they always did.
 *
 *   iosGlassTokens(g, k)  the `t.glass` tokens for the iOS style: the page's groups white (dark: near-black), no rim, no shadow, no glow,
 *                         a selected chip / segment system blue, an unselected one the light grey fill, separators and press from the kit.
 *   iosRadius(r)          corners: 12 to 14 for a card or box (a pill or a circle, 40 and over, stays as it is).
 *   iosTone(t, colour)    an old theme tone (the violet accent, ok / warn / danger) as its iOS system colour; any other colour is kept.
 *   iosTint(t, colour, a) the colour as a pale see-through fill (a badge, a notice), or a plain grey when it is not a hex colour.
 */
import { rgba } from './colour';

/** Corner radius of a card, box or field in the iOS look. */
export const IOS_BOX_RADIUS = 14;
export const iosRadius = (r) => (Number(r) >= 40 ? Number(r) : Math.min(Number.isFinite(Number(r)) ? Number(r) : IOS_BOX_RADIUS, IOS_BOX_RADIUS));

/** `t.glass` for the iOS style, from the flat clean-look tokens `g` (glassTokens) and the iOS tokens `k`. */
export function iosGlassTokens(g, k) {
  const flat = (c) => [c, c, c];
  const clear = 'rgba(0,0,0,0)';
  const none = { top: clear, left: clear, right: clear, bottom: clear };
  const hair = { top: k.sep, left: k.sep, right: k.sep, bottom: k.sep };
  return {
    ...g,
    fill: k.group, strong: k.group, dock: k.bar, solid: k.group,
    pill: k.fill, field: k.fill, press: k.pressed, line: k.sep,
    rim: none, fieldRim: hair, rimWidth: 0,
    sheen: [clear, clear], selSheen: [clear, clear], selRim: none,
    shadow: undefined, shadowSoft: undefined, fieldInset: undefined,
    sel: flat(k.blue), selInk: flat(k.blue), selDanger: flat(k.red), selOk: flat(k.green),
    glow: null, glowAlt: null, glowIn: null, glowAltIn: null, glowDanger: null, glowOk: null,
    trackOff: k.switchOff,
  };
}

/** The old theme tone `colour` as the iOS system colour it stands for (accent: blue, ok: green, warn: orange, danger: red). */
export function iosTone(t, colour) {
  const k = t && t.iosTok;
  if (!t || !t.ios || !k || !colour) return colour;
  const c = String(colour).toLowerCase();
  const is = (x) => !!x && String(x).toLowerCase() === c;
  if (is(t.accent) || is(t.accentText)) return k.blue;
  if (is(t.ok) || is(t.okText)) return k.green;
  if (is(t.warn) || is(t.warnText)) return k.icons.orange;
  if (is(t.danger) || is(t.dangerText)) return k.red;
  return colour;
}

/** A pale fill of `colour` (for a badge or a notice); a colour that is not "#rrggbb" gives the plain grey fill. */
export function iosTint(t, colour, a = 0.14) {
  const c = String(colour || '');
  return /^#[0-9a-f]{3,6}$/i.test(c) ? rgba(c, a) : t.iosTok.fill;
}
