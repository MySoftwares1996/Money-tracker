import { buildSplitRows, partsFromGroup, spreadParts } from '../../src/expenseSplit.js';
export async function run({ ck, section }) {
  section('split super sub-category');
  const rows = buildSplitRows({ id: 'a', at: new Date().toISOString() }, [{ amount: '60', main: 'Needs', category: 'House', sub: 'Milk', superSub: 'Cow milk' }, { amount: '60', sub: 'Water' }], { total: 120 });
  ck('part keeps its super sub', rows[0].superSub === 'Cow milk');
  ck('part without one saves null', rows[1].superSub === null);
  ck('editing reads it back', partsFromGroup(rows)[0].superSub === 'Cow milk');
  ck('spread keeps it', spreadParts(120, 2, new Date().toISOString(), { superSub: 'X' })[1].superSub === 'X');
}
