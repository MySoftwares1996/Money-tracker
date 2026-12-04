import { dropCarriedBudgets, carryBudgets } from '../../src/expenseMore.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('A month\'s salary and budget belong to that month');
  const nov = { budgets: { '2026-11': 40423 }, categoryBudgets: { '2026-11': { Food: 1000 } }, mainCategoryBudgets: { '2026-11': { Needs: 20212 } } };
  const copied = carryBudgets(nov, '2026-12');            // what the app used to do on 1 December
  ck(copied.budgets['2026-12'] === 40423, 'the old carry copied the budget (the bug)');
  const fixed = dropCarriedBudgets(copied, '2026-12');
  ck(fixed.budgets['2026-12'] === undefined && fixed.budgets['2026-11'] === 40423, 'the copy is removed and November is untouched');
  ck(fixed.categoryBudgets['2026-12'] === undefined && fixed.mainCategoryBudgets['2026-12'] === undefined && fixed.budgetCarryOff === true, 'its limits and split go too, and it is done once');
  ck(dropCarriedBudgets(fixed, '2026-12') === null, 'a second run changes nothing');
  const typed = { ...nov, budgets: { '2026-11': 40423, '2026-12': 50000 }, categoryBudgets: {}, mainCategoryBudgets: {} };
  const kept = dropCarriedBudgets(typed, '2026-12');
  ck(kept.budgets['2026-12'] === 50000, 'a December budget that is not a copy of November is kept');
  const after = dropCarriedBudgets({ ...nov, budgetCarryOff: true, budgets: { '2026-11': 40423, '2026-12': 40423 }, categoryBudgets: nov.categoryBudgets, mainCategoryBudgets: nov.mainCategoryBudgets }, '2026-12');
  ck(after === null, 'once switched off, a month set to the same figure on purpose stays');
}
