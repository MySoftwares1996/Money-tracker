/**
 * The fill and corners of a bare card (a summary card, a tile, a form box): in the glass styles (Glass, Colour) a real glass panel with its
 * thin light edge, glow and shadow; in every other style the plain group fill with the skin's corners, exactly as before.
 * One place, so a card drawn by hand looks like the rest of the glass look. `radius` overrides the corners.
 */
import { glassBox } from './glassCore';

export const panel = (t, radius) => {
  if (t.glassy && t.flat === false) return glassBox(t, { radius: radius || t.iosTok.radius || 26 });
  const k = t.iosTok;
  // Design 2.0: the card floats on the page with a soft shadow (light); in dark mode the card colour alone separates.
  if (k.cardShadow) return { backgroundColor: k.group, borderRadius: radius || k.radius, ...k.cardShadow };
  return { backgroundColor: k.group, borderRadius: radius || k.radius, ...(k.ledger && !k.dark ? { borderWidth: 1, borderColor: k.sep } : null) };
};
