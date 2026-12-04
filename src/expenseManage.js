/**
 * Daily Expenses > Manage: every list the expense pickers offer, in one place. Banks, credit cards, cash and wallets
 * (expenses.accounts), and the category lists (SOURCES in src/optionSources.js). Adding and deleting go through the same
 * sources the pickers use, so a change here shows in every picker at once. Renaming is new: it changes the name in the
 * list AND on every entry, favourite, repeating expense and budget that uses it, so totals stay in one place.
 *
 * Pure functions only, tested directly (tests/suites/expense-manage.mjs).
 */
import { SOURCES, union } from './optionSources';
import { renamed as renamedInTree } from './categoryTree';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

/** The account groups, in the order the tab shows them. `kinds` are the account kinds in each group. */
export const ACCOUNT_GROUPS = [
  { key: 'bank', title: 'Banks', add: 'Add bank', kinds: ['bank'] },
  { key: 'card', title: 'Credit cards', add: 'Add credit card', kinds: ['credit card'] },
  { key: 'cash', title: 'Cash and wallets', add: 'Add cash or wallet', kinds: ['cash', 'wallet'] },
  // Made by the app for what is owed (Milk & Water deliveries, src/links.js); shown only when there is one.
  { key: 'dues', title: 'Bills to pay', add: null, kinds: ['payable'] },
];
export const groupOf = (kind) => ACCOUNT_GROUPS.find((g) => g.kinds.includes(kind)) || ACCOUNT_GROUPS[0];

/** The lists, in the order the tab shows them: `key` is the SOURCES entry, `field` what an entry stores it in. */
export const MANAGE_LISTS = [
  { key: 'spendCategory', title: 'Spend categories', field: 'category', type: 'spend', path: 'spendCategories' },
  { key: 'incomeCategory', title: 'Income categories', field: 'category', type: 'income', path: 'incomeCategories' },
  { key: 'mainCategory', title: 'Main categories', field: 'main', path: 'mainCategories' },
  { key: 'subCategoryList', title: 'Sub-categories', field: 'sub', path: 'subCategoryList' },
  { key: 'superSubList', title: 'Super sub-categories', field: 'superSub', path: 'superSubList' },
  { key: 'paymentMode', title: 'Payment modes', field: 'mode', path: 'paymentModes' },
  { key: 'tag', title: 'Tags', field: 'tags', path: 'tags' },
];
const listOf = (key) => MANAGE_LISTS.find((l) => l.key === key);

/** Each account with its group and how many entries use it: [{ ...account, group, used }]. */
export function accountRows(db) {
  return (db?.expenses?.accounts || []).map((a) => ({ ...a, group: groupOf(a.kind).key, used: SOURCES.account.usage(db, a.id) }));
}

/** One list's items with their use counts: [{ value, label, used }]. */
export function listRows(db, key) {
  const src = SOURCES[key];
  return src ? src.read(db).map((o) => ({ ...o, used: src.usage(db, o.value) })) : [];
}

/* ---------- rename ---------- */

/** One record's field renamed when it holds `from` (and, for categories, the record is of the list's type). */
function renameIn(rec, list, from, to) {
  if (!rec || typeof rec !== 'object') return rec;
  if (list.field === 'tags') {
    const tags = Array.isArray(rec.tags) ? rec.tags : null;
    if (!tags || !tags.some((x) => same(x, from))) return rec;
    return { ...rec, tags: union(tags.map((x) => (same(x, from) ? to : x))) };
  }
  if (list.type && (rec.type || 'spend') !== list.type) return rec;
  return same(rec[list.field], from) ? { ...rec, [list.field]: to } : rec;
}

/** A budget map { [month]: { [name]: amount } } with `from` moved to `to` (added to any amount already there). */
function renameBudgets(map, from, to) {
  if (!map || typeof map !== 'object') return map;
  let changed = false;
  const out = {};
  for (const [mk, row] of Object.entries(map)) {
    if (!row || typeof row !== 'object') { out[mk] = row; continue; }
    const key = Object.keys(row).find((k) => same(k, from));
    if (key === undefined) { out[mk] = row; continue; }
    changed = true;
    const { [key]: amt, ...rest } = row;
    const target = Object.keys(rest).find((k) => same(k, to));
    out[mk] = target === undefined ? { ...rest, [to]: amt } : { ...rest, [target]: (Number(rest[target]) || 0) + (Number(amt) || 0) };
  }
  return changed ? out : map;
}

/**
 * Renames `from` to `to` in one list and everywhere it is used. Returns { db, changed (records updated) } or { db, error }.
 * A name already in the list is refused (delete one of them instead), except a change of capitals only ("food" to "Food").
 */
export function renameItem(db, key, from, to) {
  const list = listOf(key);
  if (!list) return { db, error: 'This list cannot be changed here.' };
  const name = clean(to);
  if (!name) return { db, error: 'Enter a name.' };
  const ex = db?.expenses || {};
  const items = Array.isArray(ex[list.path]) ? ex[list.path] : [];
  if (!items.some((x) => same(x, from))) return { db, error: 'That item no longer exists.' };
  if (name === clean(from)) return { db, changed: 0 };
  if (!same(name, from) && items.some((x) => same(x, name))) return { db, error: 'That name is already in this list.' };

  let changed = 0;
  const each = (arr) => (Array.isArray(arr) ? arr.map((r) => { const n = renameIn(r, list, from, name); if (n !== r) changed++; return n; }) : arr);
  const next = { ...ex, [list.path]: items.map((x) => (same(x, from) ? name : x)) };
  if (list.key === 'spendCategory' || list.key === 'incomeCategory') {
    // The combined list filters read: renamed, unless the other type still has the old name.
    const other = list.key === 'spendCategory' ? ex.incomeCategories : ex.spendCategories;
    const keepOld = (other || []).some((x) => same(x, from));
    next.categories = union((ex.categories || []).filter((x) => keepOld || !same(x, from)), [name]);
  }
  next.txns = each(ex.txns);
  const counted = changed;
  next.favourites = each(ex.favourites);
  next.recurring = each(ex.recurring);
  if (ex.recurring === undefined) delete next.recurring;
  if (list.key === 'spendCategory') next.categoryBudgets = renameBudgets(ex.categoryBudgets, from, name);
  if (list.key === 'mainCategory') next.mainCategoryBudgets = renameBudgets(ex.mainCategoryBudgets, from, name);
  if (ex.catTree && ['mainCategory', 'subCategoryList', 'superSubList', 'spendCategory'].includes(list.key)) next.catTree = renamedInTree(ex, list.key === 'spendCategory' ? 'category' : list.key === 'mainCategory' ? 'main' : list.key === 'superSubList' ? 'super' : 'sub', from, name);
  return { db: { ...db, expenses: next }, changed: counted };
}

/** Moves an item one place up (-1) or down (+1) in its list; the pickers show the same order. */
export function moveItem(db, key, value, dir) {
  const list = listOf(key);
  const items = [...(db?.expenses?.[list?.path] || [])];
  const i = items.findIndex((x) => same(x, value));
  const j = i + dir;
  if (!list || i < 0 || j < 0 || j >= items.length) return db;
  [items[i], items[j]] = [items[j], items[i]];
  return { ...db, expenses: { ...db.expenses, [list.path]: items } };
}
