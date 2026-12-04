import { isAhead } from './dayAhead';
/**
 * The Home ring's own settings (pure, tested in tests/suites/home-ring.mjs). Kept in settings.ringCfg:
 *   exclude   names (main categories or categories) the ring does NOT count; null = only the Savings main is left out (how it always was),
 *             so a category added later counts by itself. A saved `include` (older versions) still works until the list is touched.
 *   limit     'share' (budget less the Savings share), 'own' (a typed amount) or 'salary' (the whole monthly salary)
 *   own       the typed amount for 'own'
 *   red       the ring turns red when over
 *   warn      one notice at 80% and one at 100% of the limit, once a month each
 *   showOver  a "₹X over" line under the ring
 */
import { ownAmount } from './ownShare';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const isSavings = (name) => /saving/i.test(String(name || ''));

export const RING_DEFAULT = { include: [], exclude: null, limit: 'share', own: 0, red: true, warn: true, showOver: true };
export const RING_LIMITS = [['share', 'Needs + Wants share'], ['own', 'My own amount'], ['salary', 'Whole salary']];
export const RING_WARN_AT = [80, 100];

/** The saved settings with every missing part filled in; anything odd falls back to the default. */
export function ringCfg(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  return {
    include: Array.isArray(s.include) ? [...new Set(s.include.map(String).filter(Boolean))] : [],
    exclude: Array.isArray(s.exclude) ? [...new Set(s.exclude.map(String).filter(Boolean))] : null,
    limit: RING_LIMITS.some(([k]) => k === s.limit) ? s.limit : RING_DEFAULT.limit,
    own: Math.max(0, Number(s.own) || 0),
    red: s.red !== false, warn: s.warn !== false, showOver: s.showOver !== false,
  };
}

/** Does this saved spend count in the ring? (An entry waiting for review, a planned one or one marked "not an expense" never does.) */
export function ringCounts(x, cfg) {
  if (!x || x.type !== 'spend' || x.isExpense === false || x.needsReview) return false;
  const exc = cfg && Array.isArray(cfg.exclude) ? cfg.exclude : null;
  if (exc) return !(exc.includes(x.main) || exc.includes(x.category));
  const inc = cfg && cfg.include || [];
  if (!inc.length) return !isSavings(x.main);
  return inc.includes(x.main) || inc.includes(x.category);
}

/** The options of the "what the ring counts" chips: main categories first, then categories, from the entries and the budget split. */
export function ringChoices(txns = [], mainNames = [], categoryNames = []) {
  const mains = new Set((mainNames || []).filter(Boolean)); const cats = new Set((categoryNames || []).filter(Boolean));
  for (const x of txns || []) { if (x && x.type === 'spend') { if (x.main) mains.add(x.main); if (x.category && x.category !== x.main) cats.add(x.category); } }
  return { mains: [...mains], categories: [...cats].filter((c) => !mains.has(c)).sort((a, b) => a.localeCompare(b)) };
}

/** The names the ring does not count, for the chips: the saved exclude list; an older include list becomes "every known name not in it"; else only Savings. */
export function ringExcluded(cfg, known = []) {
  const c = ringCfg(cfg);
  if (c.exclude) return c.exclude;
  if (c.include.length) return (known || []).filter((n) => !c.include.includes(n));
  return (known || []).filter(isSavings);
}

/** Needs + Wants: the month's main-category split without its Savings share. Without a split, the budget less the Savings target. */
export function needsWantsShare(split, salary = 0, savingTarget = 0) {
  const parts = Object.entries(split || {}).filter(([k]) => !isSavings(k)).reduce((a, [, v]) => a + (Number(v) || 0), 0);
  if (parts > 0) return round2(parts);
  return round2(Math.max(0, (Number(salary) || 0) - (Number(savingTarget) || 0)));
}

/** The limit under the ring: share = `share` (what the screen worked out), own = the typed amount, salary = the monthly salary. */
export function ringLimit(cfg, { share = 0, salary = 0 } = {}) {
  const c = ringCfg(cfg);
  return round2(c.limit === 'own' ? c.own : c.limit === 'salary' ? salary : share);
}

/**
 * Everything the Home ring shows: { spent, limit, hasLimit, pct, fraction, over, overBy, red, showOver, perDay }.
 * `spends` are the month's saved spends not yet ahead of today; perDay = what is left over the days left (0 when not the current month).
 */
export function ringModel({ spends = [], cfg, share = 0, salary = 0, daysLeft = 1, isCurrent = true } = {}) {
  const c = ringCfg(cfg);
  const spent = round2((spends || []).filter((x) => ringCounts(x, c)).reduce((s, x) => s + (ownAmount(x) || 0), 0));
  const limit = ringLimit(c, { share, salary });
  const hasLimit = limit > 0;
  const over = hasLimit && spent > limit;
  const left = hasLimit ? Math.max(0, limit - spent) : 0;
  return {
    spent, limit, hasLimit, over, overBy: over ? round2(spent - limit) : 0,
    pct: hasLimit ? Math.round((spent / limit) * 100) : 0, fraction: hasLimit ? Math.min(1, spent / limit) : 0,
    red: over && c.red, showOver: over && c.showOver,
    perDay: hasLimit && isCurrent ? Math.floor(left / Math.max(1, Math.round(daysLeft))) : 0,
  };
}

/**
 * Which notice is due now: { fire: 80 | 100 | null, mark: [thresholds to remember as said] }. `sent` = the thresholds already said this month.
 * When both were passed at once, one notice (the higher) is sent and both are remembered.
 */
export function ringWarnDue(model, cfg, sent = []) {
  if (!ringCfg(cfg).warn || !model || !model.hasLimit) return { fire: null, mark: [] };
  const done = Array.isArray(sent) ? sent : [];
  const due = RING_WARN_AT.filter((p) => model.pct >= p && !done.includes(p));
  return due.length ? { fire: Math.max(...due), mark: due } : { fire: null, mark: [] };
}

/**
 * The ring figures for a month from the saved data alone (used by the background check, which has no screen): the month's saved
 * spends up to `now`, the share (budget less the Savings entries of the month's main-category split) and the salary (the month's budget).
 */
export function ringModelFromData(db, mk, now = new Date()) {
  const ex = (db && db.expenses) || {};
  const salary = Number((ex.budgets || {})[mk]) || 0;
  const split = (ex.mainCategoryBudgets || {})[mk] || {};
  const spends = (ex.txns || []).filter((x) => {
    if (!x || x.type !== 'spend') return false;
    const d = new Date(x.at);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === mk && !isAhead(x.at, now);
  });
  const cfg = db && db.settings && db.settings.ringCfg;
  return { model: ringModel({ spends, cfg, share: needsWantsShare(split, salary, 0), salary }), cfg };
}
