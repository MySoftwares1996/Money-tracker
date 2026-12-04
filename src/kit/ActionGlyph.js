/**
 * A small drawn symbol for a swipe row's action instead of its word: a bin for Delete, a tick for Done. The row keeps the word for a
 * screen reader (accessibilityLabel), so nothing is lost for someone who cannot see the symbol. Drawn with react-native-svg so it looks
 * the same on every phone.
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

const SHAPES = {
  trash: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12', 'M9 7V4h6v3'],
  tick: ['M5 12.5l4.5 4.5L19 7.5'],
};

/** The action words that have a symbol (the key is what the row's actionLabel says). */
export const ACTION_SYMBOLS = { Delete: 'trash', Done: 'tick' };

export default function ActionGlyph({ name, color, size = 22 }) {
  const paths = SHAPES[name];
  if (!paths) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {paths.map((d) => <Path key={d} d={d} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />)}
    </Svg>
  );
}
