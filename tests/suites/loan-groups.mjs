import { groupByPerson, groupRowTitle } from '../../src/loanGroups.js';
export async function run({ ck, section }) {
  section('loans grouped by person');
  const rows = [
    { kind: 'loan', id: 'p', person: 'PABBU NAGESH', dir: 'lent', amount: 1500, state: 'overdue' },
    { kind: 'loan', id: 'y1', person: 'YARRAM NAGA GOPI', dir: 'lent', amount: 6000 },
    { kind: 'loan', id: 'y2', person: 'Yarram  Naga Gopi ', dir: 'lent', amount: 1200 },
    { kind: 'loan', id: 'y3', person: 'YARRAM NAGA GOPI', dir: 'lent', amount: 700 },
    { kind: 'loan', id: 'y4', person: 'YARRAM NAGA GOPI', dir: 'lent', amount: 600, state: 'overdue' },
    { kind: 'loan', id: 'b', person: 'Bhanu Prakash', dir: 'lent', amount: 200 },
    { kind: 'shared', person: '1st Floor', amount: 3 },
  ];
  const g = groupByPerson(rows);
  ck('four items: Pabbu, the Gopi group, Bhanu, the shared bill', g.length === 4);
  ck('a single loan stays a row', g[0].type === 'row' && g[0].r.id === 'p');
  const y = g[1];
  ck('the group has all four loans (case and spaces ignored)', y.type === 'group' && y.count === 4 && y.rows.map((r) => r.id).join() === 'y1,y2,y3,y4');
  ck('the group total', y.amount === 8500);
  ck('a late loan marks the group', y.late === true);
  ck('the order is kept', g[2].r.id === 'b' && g[3].r.kind === 'shared');
  const mixed = groupByPerson([{ kind: 'loan', id: 1, person: 'Ravi', dir: 'lent', amount: 10 }, { kind: 'loan', id: 2, person: 'Ravi', dir: 'borrowed', amount: 5 }]);
  ck('lent and borrowed with one person are not mixed', mixed.length === 2 && mixed.every((x) => x.type === 'row'));
  ck('empty list', groupByPerson([]).length === 0 && groupByPerson().length === 0);
  ck('a loan in a group is named by its day', groupRowTitle({ dir: 'lent', start: '2026-11-12' }) === 'Given 12 Nov 2026' && groupRowTitle({ dir: 'borrowed', start: '2026-10-03' }) === 'Taken 3 Oct 2026');
  ck('no date says so', groupRowTitle({ dir: 'lent' }) === 'Given (no date)');
}
