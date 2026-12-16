import { readFileSync } from 'node:fs';
import { groupBySubSuper } from '../../src/monthDetail.js';
import { requestCategory, onCategoryRequest } from '../../src/shell/jump.js';
export async function run({ ck, section }) {
  section('a category opens grouped by sub-category and super sub-category');
  const rows = [
    { id: 1, sub: 'Outside Food', superSub: 'Bakery', amount: 120, at: '2026-12-10T10:00:00Z' },
    { id: 2, sub: 'Outside Food', superSub: 'Bakery', amount: 80, at: '2026-12-12T10:00:00Z' },
    { id: 3, sub: 'Outside Food', superSub: 'Hotel', amount: 270, at: '2026-12-08T10:00:00Z' },
    { id: 4, sub: 'Outside Food', amount: 45, at: '2026-12-09T10:00:00Z' },
    { id: 5, sub: 'Groceries', amount: 640, at: '2026-12-05T10:00:00Z' },
    { id: 6, amount: 20, at: '2026-12-01T10:00:00Z' },
  ];
  const g = groupBySubSuper(rows);
  ck('sub-categories, biggest first, the unnamed one last', g.map((x) => x.sub).join() === 'Groceries,Outside Food,' && g[2].sub === null);
  const of = g[1];
  ck('a sub-category total and count', of.total === 515 && of.count === 4);
  ck('super sub-categories inside it, biggest first, unnamed last', of.supers.map((x) => x.superSub).join() === 'Hotel,Bakery,' && of.supers[2].superSub === null);
  ck('entries newest first', of.supers[1].rows.map((x) => x.id).join() === '2,1');
  ck('nothing: empty', groupBySubSuper([]).length === 0);
  let got = null;
  requestCategory('House Expenses');                     // asked before Expenses is listening: it waits
  const off = onCategoryRequest((c) => { got = c; });
  ck('a waiting request reaches Expenses when it listens', got === 'House Expenses');
  requestCategory('Bills');
  ck('a request goes straight to it', got === 'Bills');
  off();
  const ex = readFileSync(new URL('../../src/screens/Expenses.js', import.meta.url), 'utf8');
  ck('a category tap opens its sheet', /const openCategory = \(label\) => setCatDrill\(/.test(ex));
  ck('the sheet still offers the plain list', /openCategoryList\(c\)/.test(ex));
  const dash = readFileSync(new URL('../../src/shell/Dashboard.js', import.meta.url), 'utf8');
  ck('the Dashboard top categories open it too', /requestCategory\(c\.name\)/.test(dash));
}
