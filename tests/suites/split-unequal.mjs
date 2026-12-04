import fs from 'node:fs';
import { splitShares, shareProblem, buildShared, balances, equalShares } from '../../src/billSplit.js';

export async function run({ ck, section }) {
  section('Split bill: equal, manual, percent, shares');
  const ppl = ['Ravi', 'Asha'];
  const sum = (o) => Math.round(Object.values(o).reduce((s, v) => s + v * 100, 0)) / 100;
  ck('equal stays as before', JSON.stringify(splitShares(100, ppl, null).shares) === JSON.stringify(equalShares(100, ppl)) && sum(splitShares(100, ppl).shares) === 100);
  const man = splitShares(242, ['1st Floor', 'Ravi'], { mode: 'manual', values: { me: '100', '1st Floor': '90', Ravi: '52' } });
  ck('manual: typed parts are kept and add up (left 0)', man.shares.me === 100 && man.shares['1st Floor'] === 90 && man.shares.Ravi === 52 && man.left === 0);
  const short = splitShares(242, ['1st Floor', 'Ravi'], { mode: 'manual', values: { me: '100', '1st Floor': '90' } });
  ck('manual: left shows what is not yet shared, negative when too much', short.left === 52 && splitShares(100, ppl, { mode: 'manual', values: { me: '60', Ravi: '50' } }).left === -10);
  ck('manual blocks saving until it adds up, with clear messages', /do not add up/.test(shareProblem(242, ['A'], 'me', { mode: 'manual', values: { me: '100', A: '10' } })) && /more than/.test(shareProblem(100, ['A'], 'me', { mode: 'manual', values: { me: '100', A: '10' } })) && shareProblem(100, ['A'], 'me', { mode: 'manual', values: { me: '60', A: '40' } }) === null);
  const pc = splitShares(100, ppl, { mode: 'percent', values: { me: '50', Ravi: '25', Asha: '25' } });
  ck('percent: 50/25/25 of 100', pc.shares.me === 50 && pc.shares.Ravi === 25 && pc.shares.Asha === 25);
  const odd = splitShares(100, ppl, { mode: 'percent', values: { me: '33.33', Ravi: '33.33', Asha: '33.34' } });
  ck('percent: paise add up exactly', sum(odd.shares) === 100);
  ck('percent must total 100', /100/.test(shareProblem(100, ppl, 'me', { mode: 'percent', values: { me: '50', Ravi: '30' } })) && shareProblem(100, ppl, 'me', { mode: 'percent', values: { me: '50', Ravi: '25', Asha: '25' } }) === null);
  const sh = splitShares(100, ppl, { mode: 'shares', values: { me: '2', Ravi: '1', Asha: '1' } });
  ck('shares 2:1:1 of 100', sh.shares.me === 50 && sh.shares.Ravi === 25 && sh.shares.Asha === 25);
  const sh3 = splitShares(100, ppl, { mode: 'shares', values: { me: '1', Ravi: '1', Asha: '1' } });
  ck('shares 1:1:1 of 100: rounding adds up to 100.00', sum(sh3.shares) === 100 && Object.values(sh3.shares).every((v) => v >= 33.33 && v <= 33.34));
  ck('shares need at least one share', /share/.test(shareProblem(100, ppl, 'me', { mode: 'shares', values: {} })));
  const b = buildShared(242, ['1st Floor', 'Ravi'], 'me', { mode: 'manual', values: { me: '100', '1st Floor': '90', Ravi: '52' } });
  ck('saved: shares per person, total, split kept for editing; amount = whole bill when I paid', b.amount === 242 && b.shared.shares['1st Floor'] === 90 && b.shared.total === 242 && b.shared.split.mode === 'manual' && b.shared.split.values.Ravi === '52');
  const b2 = buildShared(242, ['1st Floor', 'Ravi'], 'Ravi', { mode: 'manual', values: { me: '100', '1st Floor': '90', Ravi: '52' } });
  ck('someone else paid: my amount is my part', b2.amount === 100 && b2.shared.paidBy === 'Ravi');
  ck('equal saves no split field (older data shape)', buildShared(90, ppl, 'me').shared.split === undefined && buildShared(90, ppl, 'me', { mode: 'equal' }).shared.split === undefined);
  const bal = balances([{ shared: b.shared }]);
  ck('balances use each person\'s exact part', bal.find((r) => r.person === '1st Floor').net === 90 && bal.find((r) => r.person === 'Ravi').net === 52);

  section('Split bill: screen');
  const a = fs.readFileSync('src/screens/AddTransaction.js', 'utf8');
  const parts = fs.readFileSync('src/addTxnIosParts.js', 'utf8');
  ck('Split how switch with Equal | Manual ₹ | Percent % | Shares is in the More sheet', /<SplitHow /.test(a) && /label: 'Manual ₹'/.test(parts) && /label: 'Percent %'/.test(parts) && /label: 'Shares'/.test(parts));
  ck('Save is checked with the split (shareProblem and buildShared get it)', /shareProblem\(amt, people, payer, splitSpec\)/.test(a) && /buildShared\(amt, people, payer, splitSpec\)/.test(a));
  ck('typing a name adds a person; Put ₹ on the last person', /onAddPerson/.test(parts) && /Put \{amt\} on \{name\}/.test(parts));
  ck('editing restores the saved split', /seed\.shared\?\.split\?\.mode/.test(a));
}
