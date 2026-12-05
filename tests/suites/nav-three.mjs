import { shortcutItems } from '../../src/shell/dashboardCore.js';
import { sectionPath, JUMP_ITEMS, setJumpHandler, openJump, EXPENSE_PAGE } from '../../src/shell/jump.js';
import { arrangeCards } from '../../src/dashboardCards.js';
export async function run({ ck, section }) {
  section('navigation: shortcuts, jump sheet, path');
  const s = shortcutItems({ expenses: { txns: [], accounts: [] } }, new Date(2026, 11, 5));
  ck('add expense is first', s[0].key === 'add');
  ck('insights is always there', s.some((x) => x.key === 'insights'));
  ck('at most five', s.length <= 5);
  ck('milk shows once set up', shortcutItems({ expenses: { txns: [] }, deliveries: { items: [{ id: 'm' }] } }, new Date()).some((x) => x.key === 'milk'));
  ck('the shortcuts card is first in the list', arrangeCards({}).at(0).key === 'shortcuts');
  ck('six sections to jump to', JUMP_ITEMS.length === 6);
  ck('path with a page', sectionPath('expenses', 'Insights') === 'Expenses › Insights');
  ck('path without a page', sectionPath('loans', '') === 'Loans');
  ck('expense pages are named', EXPENSE_PAGE.insights === 'Insights');
  let n = 0; const off = setJumpHandler(() => { n += 1; }); openJump(); off(); openJump();
  ck('the jump handler runs once, then is gone', n === 1);
}
