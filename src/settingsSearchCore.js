/**
 * Settings search: one flat index of every setting with where it lives ("Money", "Data › Import & export"), ranked results,
 * and the few settings opened last (kept on the phone, shown as chips under the search box). Pure (the screen keeps the recent keys on the phone).
 *
 *   index entry: { key, title, where, words?, ...anything the screen needs to open it }
 */
export const RECENT_MAX = 4;

/** Results for a typed query, best first: the name starting with it, then a word of the name, then anywhere (name, line, words, place). */
export function searchSettings(index = [], query = '') {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const scored = [];
  for (const e of index) {
    const title = String(e.title || '').toLowerCase();
    const hay = `${title} ${String(e.sub || '').toLowerCase()} ${String(e.words || '').toLowerCase()} ${String(e.where || '').toLowerCase()}`;
    const score = title.startsWith(q) ? 0 : title.split(/[^a-z0-9]+/).some((w) => w.startsWith(q)) ? 1 : hay.includes(q) ? 2
      : q.split(/\s+/).every((w) => hay.includes(w)) ? 3 : -1;
    if (score >= 0) scored.push({ e, score });
  }
  const seen = new Set();
  return scored.sort((a, b) => a.score - b.score || String(a.e.title).localeCompare(String(b.e.title)))
    .map((x) => x.e).filter((e) => (seen.has(e.title + e.where) ? false : (seen.add(e.title + e.where), true)));
}

/** The recent list with `key` put first (no repeats, at most RECENT_MAX). */
export function pushRecent(list = [], key, max = RECENT_MAX) {
  if (!key) return list || [];
  return [key, ...(list || []).filter((k) => k !== key)].slice(0, max);
}

/** The recent keys that are still in the index, as index entries, in order. */
export function recentEntries(index = [], keys = []) {
  const by = new Map(index.map((e) => [e.key, e]));
  return (keys || []).map((k) => by.get(k)).filter(Boolean);
}
