// Design tokens of the "Widgets" look (from the widgets-cards kit): the calm pastel tile gradients and the grid sizes.
const WHITE = '#FFFFFF';
const mix = (hex, a) => { // blend a colour with white (a = share of white)
  const n = (i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const c = (i) => Math.round(n(i) * (1 - a) + 255 * a).toString(16).padStart(2, '0');
  return `#${c(0)}${c(1)}${c(2)}`;
};
const PASTEL = {
  violet: '#E5D9FF', green: '#D6F2D9', blue: '#CFE6FF', orange: '#FFE0C2', purple: '#EBD6F7', indigo: '#D9DEFA', teal: '#CDEFEA',
  amber: '#FFE9B8', slate: '#E4E6EC', pink: '#FFD3D9', royal: '#D3E0FF', brown: '#F0DCCB',
};
export const TILE = Object.fromEntries(Object.entries(PASTEL).map(([k, c]) => [k, { colors: [c, mix(c, 0.35)], ink: '#1D1D1F', dim: '#55565C' }]));
export const GRID = { cols: 4, unit: 70, gap: 12, radius: 26, pad: 15 };
