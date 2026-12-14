import { savedName, addSaved, removeSaved, cleanSaved, sameFilters, filterSummary } from '../../src/savedFiltersCore.js';
import { categoryTint, TINT_KEYS } from '../../src/categoryIcons.js';
import { searchAll } from '../../src/shell/searchAllCore.js';
import { emptySide } from '../../src/multiFilterCore.js';
export async function run({ ck, section }) {
  section('ideas five: saved filters, filtered summary, category tints, search everything');
  const f = { ...emptySide(), sub: ['Outside Food'], date: '7d' };
  ck('name from the choices and the date', savedName(f, (k, v) => v, 'Last 7 days') === 'Outside Food · Last 7 days');
  ck('nothing chosen is "Filters"', savedName(emptySide()) === 'Filters');
  ck('more than one value shows +n', savedName({ ...emptySide(), category: ['Food', 'Fuel', 'Rent'] }) === 'Food +2');
  ck('same filters in another order are the same', sameFilters('spend', { ...emptySide(), tags: ['a', 'B'] }, 'spend', { ...emptySide(), tags: ['b', 'a'], sort: 'high' }));
  ck('spend and income differ', !sameFilters('spend', f, 'income', f));
  let list = addSaved([], { id: '1', side: 'spend', f, name: 'A' });
  list = addSaved(list, { id: '2', side: 'spend', f: { ...f }, name: 'A again' });
  ck('saving the same filters replaces, not repeats', list.length === 1 && list[0].id === '2');
  for (let i = 0; i < 12; i++) list = addSaved(list, { id: `x${i}`, side: 'spend', f: { ...emptySide(), tags: [`t${i}`] }, name: `t${i}` });
  ck('at most 8 kept, newest first', list.length === 8 && list[0].id === 'x11');
  ck('remove', removeSaved(list, 'x11').length === 7);
  ck('clean drops broken entries', cleanSaved([{ id: 'a', side: 'spend', f: {} }, { id: 2 }, null, { id: 'b', side: 'x', f: {} }]).length === 1 && cleanSaved('junk').length === 0);
  const rows = [
    { at: new Date(2026, 11, 2, 10).toISOString(), amount: 120, party: 'SVBAKERS' },
    { at: new Date(2026, 11, 3, 10).toISOString(), amount: 80, party: 'svbakers' },
    { at: new Date(2026, 11, 10, 10).toISOString(), amount: 270, party: 'Patnam Flavours' },
    { at: new Date(2026, 11, 30, 10).toISOString(), amount: 70, party: 'Kings Bakers' },
    { at: new Date(2026, 11, 30, 11).toISOString(), amount: 999, party: 'Not counted', isExpense: false },
  ];
  const sm = filterSummary(rows, true);
  ck('weeks of one month', sm.by === 'week' && sm.buckets.length === 5 && sm.buckets[0].label === '1–7' && sm.buckets[4].label === '29–31');
  ck('week totals', sm.buckets[0].total === 200 && sm.buckets[1].total === 270 && sm.buckets[4].total === 70);
  ck('top shops join names in any case', sm.top[0].name === 'Patnam Flavours' && sm.top[1].total === 200 && sm.top[1].count === 2);
  ck('not counted is left out', !sm.top.some((x) => x.name === 'Not counted'));
  const mm = filterSummary([{ at: new Date(2026, 10, 5).toISOString(), amount: 50, party: 'A' }, { at: new Date(2026, 11, 5).toISOString(), amount: 70, party: 'A' }]);
  ck('across months: by month', mm.by === 'month' && mm.buckets.map((b) => b.label).join() === 'Nov,Dec');
  ck('nothing matched: empty', filterSummary([]).buckets.length === 0);
  ck('a tint is always the same', categoryTint('Food') === categoryTint('food') && TINT_KEYS.includes(categoryTint('Food')));
  ck('no tint for none', categoryTint('') === null && categoryTint('Uncategorised') === null);
  const db = {
    txns: [{ id: 't1', party: 'SVBAKERS', category: 'Food', amount: 120, at: '2026-12-10T10:00:00Z' }, { id: 't2', party: 'Fuel', category: 'Fuel', amount: 1500, at: '2026-12-11T10:00:00Z' }, { id: 't3', party: 'SVBAKERS', needsReview: true, amount: 5, at: '2026-12-12' }],
    loans: [{ id: 'l1', person: 'Ravi', principal: 1100, dir: 'lent' }],
    accounts: [{ id: 'a1', name: 'SBI Card', kind: 'Credit card' }],
    holdings: { metals: [{ id: 'g1', description: 'Gold chain', metal: 'Gold' }] },
    categories: [{ id: 'metals', label: 'Gold & Silver', titleKey: 'description' }],
  };
  ck('a short query finds nothing', searchAll(db, 's').length === 0);
  const g1 = searchAll(db, 'svbak');
  ck('expenses found, review entries left out', g1.length === 1 && g1[0].key === 'expenses' && g1[0].rows.length === 1 && g1[0].rows[0].amount === -120);
  ck('a loan by person', searchAll(db, 'ravi')[0].key === 'loans');
  ck('a card by name', searchAll(db, 'sbi card')[0].key === 'accounts');
  ck('a holding by name', searchAll(db, 'gold chain')[0].key === 'investments');
  ck('an amount finds the entry', searchAll(db, '1500')[0].rows[0].id === 't2');
  ck('every word must match', searchAll(db, 'svbakers fuel').length === 0);
}
