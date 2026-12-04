import { splitRemaining, splitProblem, buildSplitRows, splitGroup, partsFromGroup } from '../../src/expenseSplit.js';
import { findMatchingEntry, possibleDoubles } from '../../src/expenseCheck.js';
import { isDuplicate } from '../../src/sms.js';
import { parseAmountInput } from '../../src/expenseInsights.js';

export async function run({ ck, section }) {
  section('Expenses: one payment split into categories');
  const parts = [
    { main: 'Needs', category: 'Groceries', amount: '1,500' },
    { main: 'Wants', category: 'Snacks', amount: '650.50' },
    { main: 'Needs', category: 'Household', amount: '349.50' },
  ];
  ck('nothing left when the parts add up to the payment', splitRemaining(2500, parts, parseAmountInput) === 0);
  ck('what is left is shown while parts are being filled', splitRemaining(2500, [parts[0], { amount: '' }], parseAmountInput) === 1000);
  ck('a split that adds up can be saved', splitProblem(2500, parts, parseAmountInput) === null);
  ck('...one that does not cannot, and says how much is missing', /₹0\.5 of the payment is not in any part/.test(splitProblem(2500, [parts[0], { ...parts[1], amount: '650' }, parts[2]], parseAmountInput) || ''));
  ck('parts adding up to more than the payment are refused', /more than the payment/.test(splitProblem(2000, parts.slice(0, 2), parseAmountInput) || ''));
  ck('one part only is not a split', /at least two parts/.test(splitProblem(1500, [parts[0], { amount: '' }], parseAmountInput) || ''));
  ck('an empty part must be removed first', /remove the empty ones/.test(splitProblem(2150.5, [parts[0], parts[1], { amount: '' }], parseAmountInput) || ''));

  const base = { id: 'orig', type: 'spend', at: '2026-10-07T10:00:00.000Z', party: 'DMart', account: 'a1', tags: ['monthly'], source: 'sms', smsKey: 'K1', attachments: [{ uri: 'file:///r.jpg' }], isExpense: true };
  const rows = buildSplitRows(base, parts, { total: 2500, parse: parseAmountInput, splitId: 'S1' });
  ck('one entry per part, each in its own category with its own amount', rows.length === 3 && rows.map((r) => `${r.category}:${r.amount}`).join() === 'Groceries:1500,Snacks:650.5,Household:349.5');
  ck('the parts add up to the payment', Math.abs(rows.reduce((s, r) => s + r.amount, 0) - 2500) < 1e-9);
  ck('every part keeps the payee, time, account, tags and bank message', rows.every((r) => r.party === 'DMart' && r.at === base.at && r.account === 'a1' && r.tags[0] === 'monthly' && r.smsKey === 'K1'));
  ck('the first part keeps the original id, the others get new ones', rows[0].id === 'orig' && new Set(rows.map((r) => r.id)).size === 3);
  ck('linked as one split: part n of 3 of 2,500', rows.every((r, i) => r.splitId === 'S1' && r.splitIndex === i + 1 && r.splitCount === 3 && r.splitTotal === 2500));
  const tagged = buildSplitRows(base, [{ category: 'Groceries', amount: '100', tags: ['home'] }, { category: 'Gift', amount: '50', tags: ['family', 'festival'] }], { total: 150, splitId: 'S3' });
  ck('each part keeps its own tags', tagged[0].tags.join() === 'home' && tagged[1].tags.join() === 'family,festival');
  ck('...and they come back for editing', partsFromGroup(tagged).map((p) => p.tags.join('+')).join() === 'home,family+festival');
  ck('a part with no tags chosen has none (not the payment\'s)', buildSplitRows(base, [{ amount: '1', tags: [] }, { amount: '1', tags: ['x'] }], { total: 2 })[0].tags.length === 0);
  ck('receipts are kept once, on the first part', rows[0].attachments.length === 1 && rows[1].attachments.length === 0);

  const others = [{ id: 'x', type: 'spend', amount: 99, at: base.at }];
  const all = [rows[2], others[0], rows[0], rows[1]];
  ck('any part opens the whole split, in order', splitGroup(all, rows[1]).map((r) => r.splitIndex).join() === '1,2,3');
  ck('an ordinary entry is its own group', splitGroup(all, others[0]).length === 1);
  ck('the editor gets the parts back as text', partsFromGroup(rows).map((p) => p.amount).join() === '1500,650.5,349.5');

  section('Expenses: split payments and the duplicate checks');
  const smsTotal = { type: 'spend', amount: 2500, at: '2026-10-07T10:05:00.000Z', party: 'DMart' };
  ck('a bank message for the whole amount matches the split payment (not saved twice)', findMatchingEntry(all, smsTotal)?.splitId === 'S1');
  ck('...and the SMS importer sees it as already recorded', isDuplicate(rows, { ...smsTotal, party: 'DMart' }) === true);
  ck('a single part\'s amount alone does not match the split', findMatchingEntry(all, { ...smsTotal, amount: 1500 }) === null);
  const twin = buildSplitRows(base, [{ category: 'A', amount: '500' }, { category: 'B', amount: '500' }], { total: 1000, splitId: 'S2' });
  ck('two equal parts of one split are not flagged as a double payment', possibleDoubles(twin).length === 0);
}
