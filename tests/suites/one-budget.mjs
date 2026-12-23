import fs from 'node:fs';
import { needsWantsShare } from '../../src/ringCore.js';

const src = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

export async function run({ ck, section }) {
  section('One budget on every screen, Type it preview, tall-phone spacing');
  ck('Needs + Wants is the split without Savings (60/10/30 of 40423 gives 28296)', needsWantsShare({ Needs: 24254, Wants: 4042, Savings: 12127 }, 40423, 12127) === 28296);
  const e = src('src/screens/Expenses.js');
  ck('one shownBudget is used for Home, the summary captions, the budget bars and the health card', /const shownBudget = t\.ios/.test(e) && (e.match(/inr\(shownBudget\)/g) || []).length >= 2 && /budgetLines\(\{ spends, budget: shownBudget/.test(e) && /<HealthCard[^>]*budget=\{shownBudget\}/.test(e));
  ck('the budget sheet is Salary and budget, with a Budget = Needs + Wants line', /Salary and budget/.test(e) && /Budget = Needs \+ Wants/.test(e));
  ck('the old keypad sheet is no longer mounted by the Expenses screen', !/<QuickAddSheet/.test(e) && !/quickOpen/.test(e));
  const a = src('src/screens/AddTransaction.js');
  ck('Type it shows "I read" and has Cancel | Use', /tr\('I read'\)/.test(a) && /title="Cancel"/.test(a) && /title="Use"/.test(a));
  ck('the sections sit one even gap apart (Design 2.0), not spread over the screen', /paddingBottom: 16, flexGrow: 1 \}\}/.test(a) && !/justifyContent: 'space-evenly'/.test(a) && /const tight = \{ marginBottom: 14 \}/.test(a));
  ck('Account sits with the details, the bank message is a message card', /<IosPickRow title="Account" source=\{SOURCES\.account\}/.test(a) && !/5\. PAYMENT/.test(a) && /From the bank message/.test(a));
}
