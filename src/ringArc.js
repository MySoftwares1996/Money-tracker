/**
 * A progress ring's arc as a path, clockwise from 12 o'clock, for `pct` 0-1 of a full circle. Drawn as a path
 * rather than a rotated, dashed circle: some Android SVG renderers placed the rotated circle off-centre.
 */
export function ringArc(cx, cy, r, pct) {
  const p = Math.max(0, Math.min(0.9999, Number(pct) || 0));
  if (p <= 0) return '';
  const a = 2 * Math.PI * p - Math.PI / 2;
  const ex = cx + r * Math.cos(a); const ey = cy + r * Math.sin(a);
  return `M ${cx} ${cy - r} A ${r} ${r} 0 ${p > 0.5 ? 1 : 0} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}
