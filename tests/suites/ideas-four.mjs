import { paceTag, monthEndGuess } from '../../src/expensesHomeCore.js';
import { arrangeCards } from '../../src/dashboardCards.js';
import { usualEntries } from '../../src/usualEntries.js';
export async function run({ ck, section }) {
  section('pace, month-end guess, milk card, quick again');
  const mid = new Date(2026, 11, 15, 12);
  ck('no budget, no tag', paceTag(500, 0, mid) === null);
  ck('over the budget', paceTag(1200, 1000, mid).tone === 'over');
  ck('fast spending is over pace', paceTag(800, 1000, mid).tone === 'warn');
  ck('slow spending is on track', paceTag(300, 1000, mid).tone === 'good');
  ck('month end at this rate', monthEndGuess(1500, mid) === 3100);
  ck('nothing spent, no guess', monthEndGuess(0, mid) === null);
  ck('the milk card is in the list', arrangeCards({}).some((c) => c.key === 'milk'));
  const tx = [{ type: 'spend', amount: 90, party: 'Milk', at: '2026-12-01T10:00:00Z', id: 'a' }];
  ck('one entry is not usual', usualEntries(tx, { min: 2 }).length === 0);
  ck('one entry is offered as a recent one', usualEntries(tx, { min: 1 }).length === 1);
}
