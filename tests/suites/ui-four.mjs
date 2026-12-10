import { rowSwipeActions, duplicateDraft, dayHeaderText, categoryDeltas, deltaTag } from '../../src/expensesHomeCore.js';
import { searchSettings, pushRecent, recentEntries } from '../../src/settingsSearchCore.js';
import { allocationVsTarget, stepTarget } from '../../src/investments/allocation.js';
export async function run({ ck, section }) {
  section('ui four: day headers & swipe, vs last month, settings search, allocation vs target');
  const now = new Date(2026, 11, 10, 9);
  const x = { id: 't1', type: 'spend', amount: 500, at: '2026-12-01T10:00:00.000Z', party: 'Shop', category: 'Food', smsKey: 'k', recurringId: 'r', needsReview: false };
  const d = duplicateDraft(x, now);
  ck('duplicate has no id', d.id === undefined && d.smsKey === undefined && d.recurringId === undefined);
  ck('duplicate keeps party, amount and category', d.party === 'Shop' && d.amount === 500 && d.category === 'Food');
  ck('duplicate is dated now', d.at === now.toISOString());
  ck('a spend can be split', rowSwipeActions(x).canSplit === true);
  ck('a split part cannot be split again', rowSwipeActions({ ...x, splitId: 's' }).canSplit === false);
  ck('income cannot be split', rowSwipeActions({ ...x, type: 'income' }).canSplit === false);
  ck('a refund cannot be split', rowSwipeActions({ ...x, refundOf: 'z' }).canSplit === false);
  ck('header counts entries', dayHeaderText({ data: [1, 2, 3] }) === '3 entries' && dayHeaderText({ data: [1] }) === '1 entry');

  const v = categoryDeltas([{ label: 'Food', value: 5000 }, { label: 'Fuel', value: 1000 }, { label: 'Gifts', value: 800 }], [{ label: 'Food', value: 3800 }, { label: 'Fuel', value: 1500 }, { label: 'Rent', value: 9000 }]);
  ck('food rose 1200', v.by.Food.diff === 1200 && v.by.Food.last === 3800);
  ck('fuel fell 500', v.by.Fuel.diff === -500);
  ck('gifts is new', v.by.Gifts.last === 0 && deltaTag(v.by.Gifts).text === 'new');
  ck('the biggest jump is Food', v.jump.label === 'Food' && v.jump.diff === 1200);
  ck('totals', v.now === 6800 && v.last === 14300 && v.diff === -7500 && v.pct === -52);
  ck('tags', deltaTag(v.by.Food, (n) => `₹${n}`).text === '▲ ₹1200' && deltaTag(v.by.Fuel, (n) => `₹${n}`).tone === 'good');
  ck('no change, no tag', deltaTag({ last: 10, diff: 0 }) === null);
  ck('no last month: no jump, pct null', categoryDeltas([{ label: 'A', value: 1 }], []).pct === null);

  const idx = [
    { key: 'a', title: 'Appearance', where: 'Look', words: 'theme dark' },
    { key: 'b', title: 'Backup & restore', where: 'Data', words: 'drive' },
    { key: 'c', title: 'Export entries (CSV)', where: 'Data › Import & export', words: 'excel' },
    { key: 'd', title: 'Daily review', where: 'Money', words: '' },
  ];
  ck('empty query finds nothing', searchSettings(idx, '  ').length === 0);
  ck('name start comes first', searchSettings(idx, 'back')[0].key === 'b');
  ck('words match', searchSettings(idx, 'dark')[0].key === 'a');
  ck('place matches', searchSettings(idx, 'import').some((e) => e.key === 'c'));
  ck('several words match anywhere', searchSettings(idx, 'excel csv')[0].key === 'c');
  ck('no match', searchSettings(idx, 'zzz').length === 0);
  ck('recent puts first, no repeats, max 4', JSON.stringify(pushRecent(['a', 'b', 'c', 'd'], 'c')) === '["c","a","b","d"]' && pushRecent(['a', 'b', 'c', 'd'], 'e').length === 4);
  ck('recent entries skip gone keys', recentEntries(idx, ['z', 'b']).map((e) => e.key).join() === 'b');

  const cats = [{ id: 'stocks', label: 'Stocks', current: 60000 }, { id: 'mf', label: 'Funds', current: 30000 }, { id: 'metals', label: 'Gold', current: 10000 }, { id: 'epf', label: 'EPF', current: 0 }];
  const none = allocationVsTarget(cats, {});
  ck('no targets: not set', none.set === false && none.total === 100000);
  ck('empty classes are left out', !none.rows.some((r) => r.id === 'epf'));
  const a = allocationVsTarget(cats, { stocks: 50, mf: 30, metals: 20 });
  const g = a.rows.find((r) => r.id === 'metals');
  ck('gold is 10% now, target 20', g.pct === 10 && g.target === 20 && g.gap === 10);
  ck('gold needs 12,500 more', g.add === 12500);   // (0.2·100000 − 10000) / 0.8
  ck('after adding it gold is at 20%', Math.abs((10000 + g.add) / (100000 + g.add) - 0.2) < 0.001);
  ck('stocks above target: add nothing', a.rows.find((r) => r.id === 'stocks').add === 0 && a.rows.find((r) => r.id === 'stocks').gap === -10);
  ck('funds on target', a.rows.find((r) => r.id === 'mf').add === 0);
  ck('targets add up', a.targetSum === 100);
  ck('a target on an empty class shows', allocationVsTarget(cats, { epf: 10 }).rows.some((r) => r.id === 'epf'));
  ck('steps', stepTarget(20, 1) === 25 && stepTarget(0, -1) === 0 && stepTarget(100, 1) === 100 && stepTarget(12, 1) === 15);
}
