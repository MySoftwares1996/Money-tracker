import { syncLinkedEntries, withoutLink } from '../../src/links.js';
import { restoreBackup, parseBackupText } from '../../src/jsonBackupCore.js';
import { buildBackup } from '../../src/backup.js';
import { DEFAULT_DB } from '../../src/storeCore.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

export async function run({ ck, section }) {
  const milk = { id: 'm1', type: 'spend', amount: 90, at: '2026-11-30T08:00:00.000Z', party: 'Milk', account: 'dues', tags: ['delivery'], link: { src: 'deliveries', key: '2026-11-30|milk' } };
  const loan = { id: 'l1', type: 'income', amount: 39000, at: '2026-11-29T08:00:00.000Z', party: 'Ravi repaid', account: 'hdfc', link: { src: 'loans', key: 'pay1' } };
  const plain = { id: 'p1', type: 'spend', amount: 10, at: '2026-11-28T08:00:00.000Z', party: 'Tea', account: 'cash' };

  section('Linked entries from the older app\'s tools');
  const db = { expenses: { accounts: [], txns: [milk, loan, plain] } };
  const out = syncLinkedEntries(db);
  ck('none is deleted when its tool record is missing (it used to be: spending, income and transfers vanished)', out.expenses.txns.length === 3);
  ck('amount, date, account and tags are kept; only the link goes', out.expenses.txns[0].amount === 90 && out.expenses.txns[0].tags[0] === 'delivery' && out.expenses.txns[1].amount === 39000 && out.expenses.txns[1].account === 'hdfc' && out.expenses.txns.every((x) => !('link' in x)));
  ck('the total spent and the bank balance are unchanged by the sync', out.expenses.txns.filter((x) => x.type === 'spend').reduce((s, x) => s + x.amount, 0) === 100 && out.expenses.txns.find((x) => x.id === 'l1').amount === 39000);
  ck('nothing linked: the same db comes back; a plain entry is the same object', syncLinkedEntries({ expenses: { txns: [plain] } }).expenses.txns[0] === plain && withoutLink(plain) === plain);
  ck('no entries or a broken db do not throw', syncLinkedEntries({ expenses: {} }) !== undefined && syncLinkedEntries(null) === null);

  section('Linked entries in a JSON backup');
  const src = clone(DEFAULT_DB); src.expenses.txns = [milk, loan, plain];
  const file = JSON.stringify(buildBackup(src, ['expenses']));
  const parsed = parseBackupText(file);
  const merged = restoreBackup(clone(DEFAULT_DB), parsed.backup, 'merge');
  ck('restored as ordinary entries: all three, no link, so they can be edited and deleted here', merged.expenses.txns.length === 3 && merged.expenses.txns.every((x) => !x.link));
}
