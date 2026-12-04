/**
 * Small pure helpers that keep long lists cheap to draw: a growing page ("Show more") and a row-memo comparer.
 * Pure, so tests/suites/smooth-lists.mjs covers them; screens use them to avoid drawing hundreds of rows at once.
 */

/** The rows to draw for a page: the first `limit` of `rows`, how many are left, and whether there are more. */
export function pageOf(rows, limit) {
  const list = Array.isArray(rows) ? rows : [];
  const n = Math.max(0, Math.floor(Number(limit)) || 0);
  const shown = list.length > n ? list.slice(0, n) : list;
  return { shown, left: list.length - shown.length, more: list.length > shown.length };
}

/** The next page size after "Show more": `limit + step`, never beyond `total` and never below one step. */
export function nextLimit(limit, total, step = 25) {
  const s = Math.max(1, Math.floor(Number(step)) || 25);
  const cur = Math.max(0, Math.floor(Number(limit)) || 0);
  return Math.max(s, Math.min(Math.max(0, Number(total) || 0), cur + s));
}

/**
 * A React.memo comparer for a list row: equal when every listed prop is identical (===). Callback props are left out
 * on purpose, as a row's inline onPress only closes over the row's own item, which is compared.
 */
export function sameProps(keys) {
  return (prev, next) => keys.every((k) => prev[k] === next[k]);
}


/** True when two lists hold the very same items in the same order (a cheap check before redoing work). */
export function sameRows(a, b) {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
