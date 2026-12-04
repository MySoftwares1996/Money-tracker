/**
 * Which category a main category belongs to, and which main category and category a sub-category belongs to (expenses.catTree). Names the app already
 * has carry no parent and are always offered; a new main category or sub-category is saved with its parents, and the pickers on a new entry then
 * offer only what fits the category and main category already chosen. Pure, tested in tests/suites/category-tree.mjs.
 *
 *   catTree: { main: { [mainName]: categoryName }, sub: { [subName]: { main, category } }, super: { [superSubName]: { sub, main, category } } }
 */
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
const keyIn = (obj, name) => Object.keys(obj || {}).find((k) => same(k, name));

export const treeOf = (ex) => ({ main: { ...((ex && ex.catTree && ex.catTree.main) || {}) }, sub: { ...((ex && ex.catTree && ex.catTree.sub) || {}) }, super: { ...((ex && ex.catTree && ex.catTree.super) || {}) } });
const withTree = (db, tree) => ({ ...db, expenses: { ...(db.expenses || {}), catTree: tree } });

export const mainParent = (ex, main) => { const t = treeOf(ex); const k = keyIn(t.main, main); return k ? t.main[k] : ''; };
export const subParents = (ex, sub) => { const t = treeOf(ex); const k = keyIn(t.sub, sub); return k ? t.sub[k] : null; };

/** The main category saved under a category. */
export function setMainParent(db, main, category) {
  const t = treeOf(db.expenses); const old = keyIn(t.main, main); if (old) delete t.main[old];
  if (clean(category)) t.main[clean(main)] = clean(category);
  return withTree(db, t);
}
/** The sub-category saved under a main category and a category. */
export function setSubParents(db, sub, main, category) {
  const t = treeOf(db.expenses); const old = keyIn(t.sub, sub); if (old) delete t.sub[old];
  if (clean(main) || clean(category)) t.sub[clean(sub)] = { main: clean(main), category: clean(category) };
  return withTree(db, t);
}

/**
 * What fits the parents already chosen. Names saved under those parents come first and are the only ones offered; when nothing is saved under
 * them yet (a category from before parents were asked), the older names with no parent are offered instead, so they stay usable.
 */
function fitting(options, parentOf, matches) {
  const linked = options.filter((o) => { const p = parentOf(o.value); return !!p && matches(p); });
  return linked.length ? linked : options.filter((o) => !parentOf(o.value));
}
/** Main categories that fit `category`. Nothing chosen: all. */
export function filterMains(ex, options, category) {
  if (!clean(category)) return options;
  return fitting(options, (v) => mainParent(ex, v), (p) => same(p, category));
}
/** Sub-categories that fit the chosen main category and category. */
export function filterSubs(ex, options, { main, category } = {}) {
  if (!clean(main) && !clean(category)) return options;
  return fitting(options, (v) => subParents(ex, v), (p) => (!clean(main) || same(p.main, main)) && (!clean(category) || same(p.category, category)));
}
/** Super sub-categories that fit the chosen sub-category, main category and category. */
export function filterSupers(ex, options, { sub, main, category } = {}) {
  if (!clean(sub) && !clean(main) && !clean(category)) return options;
  return fitting(options, (v) => superParents(ex, v), (p) => (!clean(sub) || same(p.sub, sub)) && (!clean(main) || same(p.main, main)) && (!clean(category) || same(p.category, category)));
}

/** The tree after a name is deleted or renamed, so no link points at a name that is gone. kind: 'category' | 'main' | 'sub'. */
export function forget(ex, kind, name) {
  const t = treeOf(ex);
  if (kind === 'main') { const k = keyIn(t.main, name); if (k) delete t.main[k]; for (const s of Object.keys(t.sub)) if (same(t.sub[s].main, name)) t.sub[s] = { ...t.sub[s], main: '' }; for (const s of Object.keys(t.super)) if (same(t.super[s].main, name)) t.super[s] = { ...t.super[s], main: '' }; }
  if (kind === 'sub') { const k = keyIn(t.sub, name); if (k) delete t.sub[k]; for (const s of Object.keys(t.super)) if (same(t.super[s].sub, name)) t.super[s] = { ...t.super[s], sub: '' }; }
  if (kind === 'super') { const k = keyIn(t.super, name); if (k) delete t.super[k]; }
  if (kind === 'category') { for (const m of Object.keys(t.main)) if (same(t.main[m], name)) delete t.main[m]; for (const s of Object.keys(t.sub)) if (same(t.sub[s].category, name)) t.sub[s] = { ...t.sub[s], category: '' }; for (const s of Object.keys(t.super)) if (same(t.super[s].category, name)) t.super[s] = { ...t.super[s], category: '' }; }
  return t;
}
export function renamed(ex, kind, from, to) {
  const t = treeOf(ex);
  const n = clean(to);
  if (kind === 'main') { const k = keyIn(t.main, from); if (k) { t.main[n] = t.main[k]; if (k !== n) delete t.main[k]; } for (const s of Object.keys(t.sub)) if (same(t.sub[s].main, from)) t.sub[s] = { ...t.sub[s], main: n }; for (const s of Object.keys(t.super)) if (same(t.super[s].main, from)) t.super[s] = { ...t.super[s], main: n }; }
  if (kind === 'sub') { const k = keyIn(t.sub, from); if (k) { t.sub[n] = t.sub[k]; if (k !== n) delete t.sub[k]; } for (const s of Object.keys(t.super)) if (same(t.super[s].sub, from)) t.super[s] = { ...t.super[s], sub: n }; }
  if (kind === 'super') { const k = keyIn(t.super, from); if (k) { t.super[n] = t.super[k]; if (k !== n) delete t.super[k]; } }
  if (kind === 'category') { for (const m of Object.keys(t.main)) if (same(t.main[m], from)) t.main[m] = n; for (const s of Object.keys(t.sub)) if (same(t.sub[s].category, from)) t.sub[s] = { ...t.sub[s], category: n }; for (const s of Object.keys(t.super)) if (same(t.super[s].category, from)) t.super[s] = { ...t.super[s], category: n }; }
  return t;
}

/** The super sub-category saved under a sub-category, a main category and a category. */
export function setSuperParents(db, name, sub, main, category) {
  const t = treeOf(db.expenses); const old = keyIn(t.super, name); if (old) delete t.super[old];
  if (clean(sub) || clean(main) || clean(category)) t.super[clean(name)] = { sub: clean(sub), main: clean(main), category: clean(category) };
  return withTree(db, t);
}
export const superParents = (ex, name) => { const t = treeOf(ex); const k = keyIn(t.super, name); return k ? t.super[k] : null; };
