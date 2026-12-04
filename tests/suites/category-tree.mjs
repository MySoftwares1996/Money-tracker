import { setMainParent, setSubParents, filterMains, filterSubs, mainParent, subParents, forget, renamed } from '../../src/categoryTree.js';
import { SOURCES } from '../../src/optionSources.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);
  section('Main categories and sub-categories under their parents');
  let db = { expenses: { spendCategories: ['Home', 'Travel'], mainCategories: ['Needs', 'Fun', 'Legacy'], subCategoryList: ['Oil', 'Taxi', 'Old sub'], txns: [] } };
  db = setMainParent(db, 'Needs', 'Home');
  db = setMainParent(db, 'Fun', 'Travel');
  db = setSubParents(db, 'Oil', 'Needs', 'Home');
  db = setSubParents(db, 'Taxi', 'Fun', 'Travel');
  ck(mainParent(db.expenses, 'needs') === 'Home', 'a main category remembers its category');
  ck(subParents(db.expenses, 'Oil').main === 'Needs' && subParents(db.expenses, 'Oil').category === 'Home', 'a sub-category remembers both');
  const mains = ['Needs', 'Fun', 'Legacy'].map((value) => ({ value }));
  ck(filterMains(db.expenses, mains, 'Home').map((o) => o.value).join() === 'Needs', 'under Home: only what is saved under it');
  ck(filterMains(db.expenses, mains, 'Elsewhere').map((o) => o.value).join() === 'Legacy', 'a category with nothing saved under it offers the older names with no parent');
  ck(filterMains(db.expenses, mains, '').length === 3, 'nothing chosen: all of them');
  const subs = ['Oil', 'Taxi', 'Old sub'].map((value) => ({ value }));
  ck(filterSubs(db.expenses, subs, { main: 'Needs', category: 'Home' }).map((o) => o.value).join() === 'Oil', 'under Needs / Home: only Oil');
  ck(filterSubs(db.expenses, subs, { main: 'Wants', category: 'Home' }).map((o) => o.value).join() === 'Old sub', 'a main category with nothing under it offers the older ones');
  ck(filterSubs(db.expenses, subs, { category: 'Travel' }).map((o) => o.value).join() === 'Taxi', 'by category alone');
  ck(filterSubs(db.expenses, subs, {}).length === 3, 'nothing chosen: all');
  const gone = SOURCES.mainCategory.remove(db, 'Needs').db;
  ck(mainParent(gone.expenses, 'Needs') === '' && subParents(gone.expenses, 'Oil').main === '', 'deleting a main category forgets its link, and its sub-categories keep their category');
  const catGone = SOURCES.spendCategory.remove(db, 'Home').db;
  ck(mainParent(catGone.expenses, 'Needs') === '', 'deleting a category frees its main categories');
  const ren = renamed(db.expenses, 'category', 'Home', 'House');
  ck(ren.main.Needs === 'House' && ren.sub.Oil.category === 'House', 'renaming a category follows through');
  ck(forget(db.expenses, 'sub', 'Oil').sub.Oil === undefined, 'a deleted sub-category is forgotten');
}

export async function runExtra({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);
  const T = await import('../../src/categoryTree.js');
  const { SOURCES, normaliseOptions, startNewCategories } = await import('../../src/optionSources.js');
  section('Super sub-categories');
  let db = { expenses: { spendCategories: ['Home'], mainCategories: ['Needs'], subCategoryList: ['Oil'], superSubList: [], txns: [{ id: 't', type: 'spend', amount: 5, at: '2026-12-02T10:00:00.000Z', category: 'Home', main: 'Needs', sub: 'Oil', superSub: 'Sunflower', account: 'a' }] } };
  db = normaliseOptions(db);
  ck(db.expenses.superSubList.includes('Sunflower'), 'a super sub-category an entry uses is in the list');
  db = T.setSuperParents(db, 'Sunflower', 'Oil', 'Needs', 'Home');
  ck(T.superParents(db.expenses, 'sunflower').sub === 'Oil' && T.superParents(db.expenses, 'Sunflower').category === 'Home', 'it remembers sub, main and category');
  const opts = [{ value: 'Sunflower' }, { value: 'Plain' }];
  ck(T.filterSupers(db.expenses, opts, { sub: 'Oil' }).map((o) => o.value).join() === 'Sunflower' && T.filterSupers(db.expenses, opts, { sub: 'Taxi' }).map((o) => o.value).join() === 'Plain', 'offered under its sub-category; a sub-category with none saved offers the older ones');
  const gone = SOURCES.subCategoryList.remove(db, 'Oil').db;
  ck(T.superParents(gone.expenses, 'Sunflower').sub === '', 'deleting the sub-category frees its super sub-categories');
  const rem = SOURCES.superSubList.remove(db, 'Sunflower').db;
  ck(!rem.expenses.superSubList.includes('Sunflower') && rem.expenses.txns[0].superSub === 'Sunflower', 'a deleted one stays off the list and on its entries');
  const fresh = startNewCategories(db).db.expenses;
  ck(fresh.superSubList.length === 0 && normaliseOptions(startNewCategories(db).db).expenses.superSubList.length === 0, 'starting a new structure clears this list too');
  const { entrySymbol } = await import('../../src/categoryIcons.js');
  ck(entrySymbol({ type: 'spend', category: 'Home', sub: 'Oil', superSub: 'Taxi' }) === '🚕', 'the row symbol comes from the super sub-category first');
}
