import { SOURCES, normaliseOptions, startNewCategories, isRetired } from '../../src/optionSources.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('Starting a new category structure');
  const e = (id, over) => ({ id, type: 'spend', amount: 10, at: '2026-11-10T10:00:00.000Z', category: 'Groceries', main: 'Needs', sub: 'Veg', party: 'x', account: 'a', needsReview: false, ...over });
  const db0 = { expenses: { accounts: [{ id: 'a', name: 'Bank', kind: 'bank', opening: 0 }], txns: [e('1'), e('2', { category: 'Fuel', sub: 'Petrol' }), e('3', { type: 'income', category: 'Salary', main: null, sub: null })], mainCategories: ['Needs', 'Wants'], spendCategories: ['Groceries', 'Fuel', 'Unused'], incomeCategories: ['Salary'], subCategoryList: ['Veg', 'Petrol'], categories: ['Groceries', 'Fuel', 'Unused', 'Salary'] } };
  const db = normaliseOptions(db0);
  const before = JSON.stringify(db.expenses.txns);
  const r = startNewCategories(db);
  const ex = r.db.expenses;
  ck(ex.spendCategories.length === 0 && ex.mainCategories.length === 0 && ex.subCategoryList.length === 0 && ex.incomeCategories.length === 0, 'the lists you pick from are empty');
  ck(JSON.stringify(ex.txns) === before, 'every entry is exactly as it was');
  ck(r.cleared >= 8, 'it says how many were cleared: ' + r.cleared);
  const again = normaliseOptions(r.db).expenses;
  ck(again.spendCategories.length === 0 && again.mainCategories.length === 0 && again.subCategoryList.length === 0, 'what old entries still use is not added back');
  ck(again.categories.includes('Groceries') && again.categories.includes('Salary'), 'the combined list for filters still finds the old ones');
  const added = normaliseOptions(SOURCES.spendCategory.add(r.db, 'Home').db).expenses;
  ck(added.spendCategories.join() === 'Home', 'a new category is offered: ' + added.spendCategories.join());
  const back = normaliseOptions(SOURCES.spendCategory.add(r.db, 'Groceries').db).expenses;
  ck(back.spendCategories.join() === 'Groceries' && !isRetired(back, 'spendCategories', 'Groceries'), 'a name added again is offered again');
  // Deleting one used category keeps it off the list too (the dialog promises "it just stops being offered here").
  const one = normaliseOptions(SOURCES.spendCategory.remove(db, 'Fuel').db).expenses;
  ck(!one.spendCategories.includes('Fuel') && one.txns.some((x) => x.category === 'Fuel'), 'a deleted category stays off the list and on its entries');
}
