import { cleanLast4 } from './expensesStageBCore';
import { withIcon } from './categoryIcons';
/**
 * Every user-editable option list in the app, in one place.
 *
 * Before this, each screen kept its own list its own way. AddTransaction wrote
 * new categories to `spendCategories` / `incomeCategories` while every other
 * screen read `categories`, so a category created while adding a transaction
 * never appeared anywhere else - and once one existed, AddTransaction stopped
 * seeing categories added elsewhere. Investment only saved a new asset name
 * when the transaction was saved, so cancelling lost it. Work Tracker
 * and Settings each had separate managers.
 *
 * Now every picker reads and writes through a source here, and every source
 * points at exactly one place in the database. Create an option anywhere and
 * it exists everywhere, immediately.
 *
 * Pure functions only - no React - so this is tested directly.
 */

import { forget as forgetInTree } from './categoryTree';
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

/** Order-preserving, case-insensitive union. First spelling wins. */
export function union(...lists) {
  const out = [];
  for (const list of lists) {
    // A list stored as a string (an older Realtime Sync read one that way) must not be split into characters.
    for (const v of Array.isArray(list) ? list : []) {
      const c = clean(v);
      if (c && !out.some((x) => same(x, c))) out.push(c);
    }
  }
  return out;
}

/* ---------- path helpers ---------- */

const getIn = (obj, path) => path.reduce((o, k) => (o == null ? undefined : o[k]), obj);

function setIn(obj, path, value) {
  if (!path.length) return value;
  const [k, ...rest] = path;
  return { ...(obj || {}), [k]: setIn((obj || {})[k], rest, value) };
}

/* ---------- source factories ---------- */

/**
 * A plain list of strings at `path`.
 * `usage(db, value)` counts records that use the value, for delete warnings.
 */
/**
 * Lists the person can start over (main categories, categories, sub-categories): a value deleted while records still use it is "retired"
 * (expenses.retired[retireKey]). The records keep it; it is not offered again, and normaliseOptions() does not add it back.
 */
export const RETIRABLE = ['mainCategories', 'spendCategories', 'incomeCategories', 'subCategoryList', 'superSubList'];
export const isRetired = (ex, key, value) => !!value && ((ex && ex.retired && ex.retired[key]) || []).some((x) => same(x, value));
const retire = (db, key, values) => ({ ...db, expenses: { ...(db.expenses || {}), retired: { ...((db.expenses || {}).retired || {}), [key]: union(((db.expenses || {}).retired || {})[key], values) } } });
const unretire = (db, key, value) => ({ ...db, expenses: { ...(db.expenses || {}), retired: { ...((db.expenses || {}).retired || {}), [key]: (((db.expenses || {}).retired || {})[key] || []).filter((x) => !same(x, value)) } } });

function listSource({ id, title, path, usage = () => 0, defaults = [], icons = false, alsoPath = null, retireKey = null, treeKind = null }) {
  return {
    id,
    title,
    // `icons`: shown with a symbol matched from the name (categoryIcons.js); the stored value is unchanged.
    read: (db) => {
      const list = getIn(db, path);
      return (Array.isArray(list) ? list : defaults).map((v) => ({ value: v, label: icons ? withIcon(v, icons === true ? 'category' : icons) : v }));
    },
    add(db, label) {
      const name = clean(label);
      if (!name) return { db, value: null, error: 'Enter a name.' };
      const list = getIn(db, path) || defaults;
      const existing = list.find((x) => same(x, name));
      if (existing) return { db, value: existing, existed: true };
      let next = setIn(db, path, [...list, name]);
      if (retireKey) next = unretire(next, retireKey, name);        // a name used again is offered again
      // `alsoPath`: the combined list filters read. A category made while adding a spend was missing from the
      // "All types" category filter until the app was restarted.
      if (alsoPath) next = setIn(next, alsoPath, union(getIn(next, alsoPath), [name]));
      return { db: next, value: name };
    },
    remove(db, value) {
      const list = getIn(db, path) || defaults;
      const next = setIn(db, path, list.filter((x) => !same(x, value)));
      const out = retireKey && usage(db, value) > 0 ? retire(next, retireKey, [value]) : next;
      return { db: treeKind ? { ...out, expenses: { ...out.expenses, catTree: forgetInTree(out.expenses, treeKind, value) } } : out };
    },
    usage,
  };
}

/* ---------- usage counters ---------- */

const txns = (db) => db?.expenses?.txns || [];
const invTxns = (db) => db?.investments?.txns || [];

/* ---------- the sources ---------- */


/**
 * Applies a credit card's fields from `patch` to `next` (a copy of the account): creditLimit, availableCredit, availableAsOf, statementDay,
 * dueDay. Empty values remove them; on an account that is not a credit card they are all removed. Returns { error } for a bad value.
 */
function applyCardFields(next, patch) {
  const FIELDS = ['creditLimit', 'availableCredit', 'availableAsOf', 'statementDay', 'dueDay', 'paidDue', 'outstandingAsOf', 'owedMode', 'statementFrom', 'statementDayBefore'];
  if (!/credit/i.test(String(next.kind || ''))) { for (const f of FIELDS) delete next[f]; return {}; }
  const money = (v) => Number(String(v).replace(/[, ₹]/g, ''));
  for (const f of ['creditLimit', 'availableCredit', 'outstandingAsOf']) {
    if (patch[f] == null) continue;
    const raw = String(patch[f]).trim();
    if (!raw) { delete next[f]; continue; }
    const n = money(raw);
    if (!Number.isFinite(n) || n < 0) return { error: f === 'creditLimit' ? 'Enter the total credit limit as a number.' : f === 'outstandingAsOf' ? 'Enter the outstanding amount as a number.' : 'Enter the available credit as a number.' };
    next[f] = Math.round(n * 100) / 100;
  }
  if (patch.owedMode != null) { if (patch.owedMode === 'outstanding') next.owedMode = 'outstanding'; else delete next.owedMode; }
  if (patch.paidDue != null) { if (/^\d{4}-\d{2}-\d{2}$/.test(String(patch.paidDue))) next.paidDue = String(patch.paidDue); else delete next.paidDue; }
  if (patch.availableAsOf != null) { if (/^\d{4}-\d{2}-\d{2}$/.test(String(patch.availableAsOf))) next.availableAsOf = String(patch.availableAsOf); else delete next.availableAsOf; }
  if (patch.statementFrom != null) { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(patch.statementFrom))) next.statementFrom = String(patch.statementFrom); else delete next.statementFrom; }
  if (patch.statementDayBefore != null) {
    const raw = String(patch.statementDayBefore).trim();
    const n = Number(raw);
    if (!raw) delete next.statementDayBefore;
    else if (!Number.isInteger(n) || n < 1 || n > 31) return { error: 'The earlier statement day is a day of the month, 1 to 31.' };
    else next.statementDayBefore = n;
  }
  if (!next.statementFrom || !next.statementDayBefore) { delete next.statementFrom; delete next.statementDayBefore; }   // one without the other means nothing
  for (const f of ['statementDay', 'dueDay']) {
    if (patch[f] == null) continue;
    const raw = String(patch[f]).trim();
    if (!raw) { delete next[f]; continue; }
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 31) return { error: f === 'statementDay' ? 'The statement day is a day of the month, 1 to 31.' : 'The due day is a day of the month, 1 to 31.' };
    next[f] = n;
  }
  if (next.owedMode === 'outstanding') { if (next.outstandingAsOf != null && !next.availableAsOf) { const d = new Date(); next.availableAsOf = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; } return {}; }
  if (next.creditLimit && next.availableCredit != null && next.availableCredit > next.creditLimit) return { error: 'The available credit cannot be more than the limit.' };
  if (next.creditLimit && next.availableCredit != null && !next.availableAsOf) { const d = new Date(); next.availableAsOf = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  return {};
}

export const SOURCES = {
  mainCategory: listSource({
    id: 'mainCategory', title: 'Main category', path: ['expenses', 'mainCategories'], icons: true, retireKey: 'mainCategories', treeKind: 'main',
    usage: (db, v) => txns(db).filter((x) => same(x.main, v)).length,
  }),
  // A combined, read-only-ish view of every category (spend + income) for
  // filters and search, where the transaction type isn't known in advance.
  category: listSource({
    id: 'category', title: 'Category', path: ['expenses', 'categories'], icons: true,
    usage: (db, v) => txns(db).filter((x) => same(x.category, v)).length,
  }),
  // Spend and income each pick from their own list, so a Spend never offers
  // an income-only category (Salary, Interest...) and vice versa.
  spendCategory: listSource({
    id: 'spendCategory', title: 'Category', path: ['expenses', 'spendCategories'], icons: true, alsoPath: ['expenses', 'categories'], retireKey: 'spendCategories', treeKind: 'category',
    usage: (db, v) => txns(db).filter((x) => x.type === 'spend' && same(x.category, v)).length,
  }),
  incomeCategory: listSource({
    id: 'incomeCategory', title: 'Category', path: ['expenses', 'incomeCategories'], icons: true, alsoPath: ['expenses', 'categories'], retireKey: 'incomeCategories',
    usage: (db, v) => txns(db).filter((x) => x.type === 'income' && same(x.category, v)).length,
  }),
  subCategoryList: listSource({
    id: 'subCategory', title: 'Sub-category', path: ['expenses', 'subCategoryList'], icons: true, retireKey: 'subCategoryList', treeKind: 'sub',
    usage: (db, v) => txns(db).filter((x) => same(x.sub, v)).length,
  }),
  // The fourth level, under the sub-category: its own list and its own symbol; an entry keeps it in `superSub`.
  superSubList: listSource({
    id: 'superSub', title: 'Super sub-category', path: ['expenses', 'superSubList'], icons: true, retireKey: 'superSubList', treeKind: 'super',
    usage: (db, v) => txns(db).filter((x) => same(x.superSub, v)).length,
  }),
  tag: listSource({
    id: 'tag', title: 'Tags', path: ['expenses', 'tags'], icons: 'tag',
    usage: (db, v) => txns(db).filter((x) => (x.tags || []).some((t) => same(t, v))).length,
  }),
  paymentMode: listSource({
    id: 'paymentMode', title: 'Payment mode', path: ['expenses', 'paymentModes'], icons: 'mode',
    usage: (db, v) => txns(db).filter((x) => same(x.mode, v)).length,
  }),
  assetType: listSource({
    id: 'assetType', title: 'Asset type', path: ['investments', 'assetTypes'],
    usage: (db, v) => invTxns(db).filter((x) => same(x.assetType, v)).length,
  }),
  assetName: listSource({
    id: 'assetName', title: 'Fund or stock', path: ['investments', 'assetNames'],
    usage: (db, v) => invTxns(db).filter((x) => same(x.assetName, v)).length,
  }),
  // Work Tracker is removed for now; its own SOURCES entries (wtCategory,
  // wtStatus, wtAssignee) go with it. The underlying workTracker data is left
  // alone in normaliseOptions() below so old data isn't lost from backups.
  // The Working Dashboard was removed the same way (wdCategory, wdPriority,
  // wdStatus, wdAssignee); its workingDashboard data is kept as it is.


  /**
   * Accounts are objects: the stored value is the id, the label the name.
   * An account that transactions still point at cannot be deleted, because
   * its balance would silently vanish from every total.
   */
  account: {
    id: 'account',
    title: 'Account',
    read: (db) => (db?.expenses?.accounts || []).map((a) => ({ value: a.id, label: a.name, kind: a.kind })),
    add(db, label, extra = {}) {
      const name = clean(label);
      if (!name) return { db, value: null, error: 'Enter a name.' };
      const accounts = db?.expenses?.accounts || [];
      const existing = accounts.find((a) => same(a.name, name));
      if (existing) return { db, value: existing.id, existed: true };
      // extra.id lets a caller compute the add twice (once to learn the id,
      // once inside a state updater) and get the same account both times.
      const id = extra.id || `acct_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}_${Date.now().toString(36)}`;
      const account = { id, name, kind: extra.kind || 'bank', opening: Number(extra.opening) || 0 };
      const l4 = cleanLast4(extra.last4);
      if (l4) account.last4 = l4;
      return { db: setIn(db, ['expenses', 'accounts'], [...accounts, account]), value: id };
    },
    remove(db, value) {
      const accounts = db?.expenses?.accounts || [];
      if (accounts.length <= 1) return { db, error: 'Keep at least one account.' };
      const used = txns(db).filter((x) => x.account === value || x.toAccount === value).length;
      if (used) return { db, error: `${used} transaction${used > 1 ? 's use' : ' uses'} this account. Move them first, or its balance would disappear from every total.` };
      return { db: setIn(db, ['expenses', 'accounts'], accounts.filter((a) => a.id !== value)) };
    },
    usage: (db, v) => txns(db).filter((x) => x.account === v || x.toAccount === v).length,

    /** Rename, change kind, or set the opening balance. The id never changes. */
    update(db, id, patch = {}) {
      const accounts = db?.expenses?.accounts || [];
      const current = accounts.find((a) => a.id === id);
      if (!current) return { db, error: 'That account no longer exists.' };
      const name = patch.name != null ? clean(patch.name) : current.name;
      if (!name) return { db, error: 'Enter a name.' };
      if (accounts.some((a) => a.id !== id && same(a.name, name))) return { db, error: `An account called "${name}" already exists.` };
      const opening = patch.opening != null ? Number(patch.opening) : current.opening;
      if (!Number.isFinite(opening)) return { db, error: 'Opening balance must be a number.' };
      const next = { ...current, name, kind: patch.kind || current.kind, opening };
      if (patch.last4 != null) { const l4 = cleanLast4(patch.last4); if (l4) next.last4 = l4; else delete next.last4; }
      // A credit card's limit, available credit (and the day it was read), statement day and due day (src/cardAccountCore.js).
      const cardFields = applyCardFields(next, patch);
      if (cardFields.error) return { db, error: cardFields.error };
      return { db: setIn(db, ['expenses', 'accounts'], accounts.map((a) => (a.id === id ? next : a))) };
    },
  },
};

/** Fixed lists that use the same picker but cannot be edited. */
export function fixedSource(id, title, values) {
  return {
    id, title, fixed: true,
    read: () => values.map((v) => (typeof v === 'string' ? { value: v, label: v } : v)),
    add: (db) => ({ db, value: null, error: 'This list is fixed.' }),
    remove: (db) => ({ db, error: 'This list is fixed.' }),
    usage: () => 0,
  };
}

/* ---------- one-time repair of existing data ---------- */

/**
 * Brings older databases onto the single-list model without losing anything.
 *
 *  - folds spend and income categories into one independent list
 *  - flattens per-category sub-categories into one independent list
 *  - adds back any value that a record still uses but that has dropped out of
 *    its list, so every existing record can still be selected and filtered
 *  - removes case-insensitive duplicates
 *
 * Idempotent: running it twice changes nothing the second time.
 */
export function normaliseOptions(db) {
  if (!db || typeof db !== 'object') return db;
  const ex = db.expenses || {};
  const all = ex.txns || [];
  const spends = all.filter((x) => x.type === 'spend');
  const incomes = all.filter((x) => x.type === 'income');

  // Spend and income keep their own category lists. Every value a record
  // still uses is kept selectable in its own list; `categories` stays as the
  // combined view for filters/search that don't know the transaction type.
  const live = (key, list) => list.filter((v) => !isRetired(ex, key, v));    // started over: what records still use is not added back to the picker
  const spendCategories = live('spendCategories', union(
    ex.spendCategories,
    spends.map((x) => x.category).filter((c) => c && c !== 'Transfer'),
  ));
  const incomeCategories = live('incomeCategories', union(
    ex.incomeCategories,
    incomes.map((x) => x.category).filter(Boolean),
  ));
  const categories = union(
    ex.categories, spendCategories, incomeCategories,
    all.map((x) => x.category).filter((c) => c && c !== 'Transfer'),
  );
  const subCategoryList = live('subCategoryList', union(
    ex.subCategoryList,
    ...Object.values(ex.subCategories || {}),
    all.map((x) => x.sub),
  ));

  const expenses = {
    ...ex,
    categories,
    spendCategories,
    incomeCategories,
    subCategoryList,
    superSubList: live('superSubList', union(ex.superSubList, all.map((x) => x.superSub))),
    mainCategories: live('mainCategories', union(ex.mainCategories, all.map((x) => x.main))),
    paymentModes: union(ex.paymentModes, all.map((x) => x.mode)),
    tags: union(ex.tags, all.flatMap((x) => x.tags || [])),
  };
  delete expenses.subCategories;

  const inv = db.investments || {};
  const investments = {
    ...inv,
    assetTypes: union(inv.assetTypes, (inv.txns || []).map((x) => x.assetType)),
    assetNames: union(inv.assetNames, (inv.txns || []).map((x) => x.assetName)),
  };

  const wt = db.workTracker || {};
  const workTracker = {
    ...wt,
    categories: union(wt.categories, (wt.tasks || []).map((x) => x.category)),
    statuses: union(wt.statuses, (wt.tasks || []).map((x) => x.status)),
    assignees: union(wt.assignees, (wt.tasks || []).map((x) => x.assignee)),
  };

  return {
    ...db,
    expenses,
    investments,
    workTracker,
  };
}

// Former alias: subCategory used to be a function returning the source.
SOURCES.subCategory = () => SOURCES.subCategoryList;

/**
 * Starts a new category structure: every main category, category and sub-category is cleared from the lists you pick from. Entries keep theirs
 * (nothing in them changes), filters and reports still find them, and a name added again is offered again. Returns { db, cleared }.
 */
export function startNewCategories(db) {
  const ex = db?.expenses || {};
  let next = db;
  let cleared = 0;
  for (const key of RETIRABLE) {
    const list = Array.isArray(ex[key]) ? ex[key] : [];
    cleared += list.length;
    next = retire(next, key, list);
    next = { ...next, expenses: { ...next.expenses, [key]: [] } };
  }
  return { db: normaliseOptions(next), cleared };
}
