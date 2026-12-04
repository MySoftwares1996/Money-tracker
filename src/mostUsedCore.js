/**
 * Settings > Tools & layout: which bottom tab opens first (settings.startTab) and the "Most used" row on Home
 * (settings.mostUsed, on by default). The row shows up to 4 tools the person opens most, from a per-tool open counter,
 * and nothing until a tool has been opened 3 times. Pure, so it is tested; src/mostUsedStore.js keeps the counter.
 */
export const START_TABS = [
  { key: 'home', label: 'Home' },
  { key: 'work', label: 'Work' },
  { key: 'money', label: 'Money' },
  { key: 'health', label: 'Health' },
  { key: 'tools', label: 'Tools' },
];
export const MOST_USED_MIN_OPENS = 3;
export const MOST_USED_MAX = 4;
/** Screens that are not tools to count (Settings is where the setting lives; Search is a way to find tools). */
export const NOT_COUNTED = ['Settings', 'Search'];

/** The tab to open first: a saved valid key, otherwise 'home'. */
export function startTabOf(settings) {
  const k = settings && settings.startTab;
  return START_TABS.some((x) => x.key === k) ? k : 'home';
}
export const startTabLabel = (settings) => START_TABS.find((x) => x.key === startTabOf(settings)).label;

/** The Most used row is on unless switched off. */
export const mostUsedOn = (settings) => !(settings && settings.mostUsed === false);

/** A clean counter: { toolKey: whole number >= 1 }; anything odd is dropped. */
export function cleanCounts(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k of Object.keys(raw)) {
    const n = Math.floor(Number(raw[k]));
    if (k && Number.isFinite(n) && n >= 1 && !NOT_COUNTED.includes(k)) out[k] = n;
  }
  return out;
}

/** The counter after a route opened. `toolKeys` are the real tool keys; any other route (or Settings/Search) leaves it as it was. Returns a new object only on a change. */
export function countOpen(counts, route, toolKeys) {
  if (typeof route !== 'string' || NOT_COUNTED.includes(route) || !(toolKeys || []).includes(route)) return counts;
  return { ...counts, [route]: (Number(counts && counts[route]) || 0) + 1 };
}

/** The tool keys for the row: most opened first (ties keep the order of `shownKeys`), only tools opened MOST_USED_MIN_OPENS times, at most MOST_USED_MAX, only ones in `shownKeys` (on Home, not blocked). */
export function mostUsedKeys(counts, shownKeys, settings) {
  if (!mostUsedOn(settings)) return [];
  const c = cleanCounts(counts);
  return (shownKeys || [])
    .map((key, i) => ({ key, i, n: c[key] || 0 }))
    .filter((x) => x.n >= MOST_USED_MIN_OPENS && !NOT_COUNTED.includes(x.key))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, MOST_USED_MAX)
    .map((x) => x.key);
}
