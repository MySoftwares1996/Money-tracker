import fs from 'node:fs';
import { salaryDay, nextSalary, usualDaily, paydayPlan, ordinal } from '../../src/paydayCore.js';
import { unusualAlerts, unusualFlags, markOk, toNotify, unusualLevel } from '../../src/unusualCore.js';
const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const iso = (y, m, d, h = 10, mi = 0) => new Date(y, m - 1, d, h, mi).toISOString();

export async function run({ ck, section }) {
  section('Money until payday: the salary day, the usual daily spend, what is free');
  const now = new Date(2026, 11, 23, 12, 0);
  const salaries = [7, 8, 9, 10, 11, 12].map((m) => ({ id: `s${m}`, type: 'income', amount: 60000, category: 'Salary', account: 'sbi', at: iso(2026, m, m === 9 ? 30 : 1) }));
  salaries[2].at = iso(2026, 8, 31);  // paid the day before once: still "around the 1st"
  const sd = salaryDay(salaries, now);
  ck('the salary day is learnt from past salary entries (around the 1st, across month ends)', sd && sd.day === 1 && sd.months >= 4, JSON.stringify(sd));
  ck('one salary is not enough to be sure', salaryDay(salaries.slice(-1), now) === null);
  ck('the next salary is 1 Jan', nextSalary(1, now).getDate() === 1 && nextSalary(1, now).getMonth() === 0);
  ck('a 31st in a 30-day month is the 30th', nextSalary(31, new Date(2026, 10, 5)).getDate() === 30);
  ck('ordinal words', ordinal(1) === '1st' && ordinal(22) === '22nd' && ordinal(13) === '13th');

  const spends = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, type: 'spend', amount: 1200, account: 'sbi', party: 'Shop', at: new Date(now.getTime() - (i + 0.2) * 86400000).toISOString() }));
  ck('the usual daily spend is from the last 60 days of these accounts', usualDaily(spends, new Set(['sbi']), now) === 1200 && usualDaily(spends, new Set(['hdfc']), now) === 0);
  const rec = [{ id: 'r1', title: 'Rent', amount: 6500, frequency: 'monthly', day: 28, next: '2026-12-28', account: 'sbi' }];
  const db = (balance, extra = {}) => ({
    expenses: { accounts: [{ id: 'sbi', name: 'SBI', kind: 'bank', opening: balance, balanceAt: iso(2026, 12, 1) }], txns: [...salaries, ...spends], recurring: rec },
    settings: { payday: {}, ...extra }, loans: {},
  });
  // The balance moves by every entry since opening: work out what it is now.
  const start = 200000 + salaries.reduce((s, x) => s + x.amount, 0) - spends.reduce((s, x) => s + x.amount, 0);
  const plan = paydayPlan(db(200000), now);
  ck('free = in accounts - planned payments before salary - usual daily x days', plan.state === 'ok' && plan.days === 9 && plan.start === start && plan.free === start - 6500 - 1200 * 9, JSON.stringify({ s: plan.state, d: plan.days, f: plan.free, st: plan.start }));
  ck('the rent on 28 Dec is counted once, on its day', plan.events.length === 1 && plan.events[0].days === 5);
  const tight = paydayPlan(db(200000 - start + 18000), now);
  ck('little left before salary is "tight", with how much a day keeps the cushion', tight.state === 'tight' && tight.keepUnder >= 0 && tight.tightFrom, JSON.stringify({ s: tight.state, f: tight.free, k: tight.keepUnder }));
  ck('less than the bills is "short"', paydayPlan(db(200000 - start + 5000), now).state === 'short');
  ck('a picked salary day wins over the learnt one', paydayPlan(db(200000, { payday: { day: 28 } }), now).days === 5);
  ck('no balances set: asks for them instead of guessing', paydayPlan({ ...db(0), expenses: { ...db(0).expenses, accounts: [{ id: 'sbi', name: 'SBI', kind: 'bank' }] } }, now).state === 'noBalance');
  ck('no salary history and no day picked: asks for the day', paydayPlan({ ...db(5000), expenses: { ...db(5000).expenses, txns: spends } }, now).state === 'noSalary');
  ck('"Bank only" leaves wallets out', paydayPlan({ ...db(200000, { payday: { scope: 'bank' } }), expenses: { ...db(200000).expenses, accounts: [...db(200000).expenses.accounts, { id: 'w', name: 'Wallet', kind: 'wallet', opening: 999 }] } }, now).accounts.length === 1);

  section('Unusual charges: a double charge and far above the usual');
  const hist = Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, type: 'spend', amount: 300 + (i % 3) * 50, party: 'SWIGGY', account: 'hdfc', at: iso(2026, 11, i + 1, 20) }));
  const big = { id: 'big', type: 'spend', amount: 1890, party: 'Swiggy', account: 'hdfc', at: iso(2026, 12, 22, 21) };
  const a1 = { id: 'a1', type: 'spend', amount: 2499, party: 'AMAZON', account: 'hdfc', at: iso(2026, 12, 22, 14, 2) };
  const a2 = { id: 'a2', type: 'spend', amount: 2499, party: 'AMAZON', account: 'hdfc', at: iso(2026, 12, 22, 14, 5) };
  const base = { expenses: { txns: [...hist, big, a1, a2] }, settings: {} };
  const al = unusualAlerts(base, now);
  ck('the same shop, amount and account 3 minutes apart is a possible double charge', al.some((a) => a.kind === 'double' && a.txn.id === 'a2' && a.minutes === 3));
  ck('₹1,890 at a shop that usually costs ₹350 is higher than usual', al.some((a) => a.kind === 'high' && a.txn.id === 'big' && a.usual === 350 && a.count === 12), JSON.stringify(al.map((a) => [a.kind, a.usual])));
  ck('the default level is "Big ones only"', unusualLevel({}) === 'big');
  const mid = { ...base, expenses: { txns: [...hist, { ...big, amount: 800 }] } };
  ck('₹800 is not big (under 3x) but counts on "All"', !unusualAlerts(mid, now).length && unusualAlerts(mid, now, 'all').length === 1);
  ck('"Off" flags nothing', unusualAlerts(base, now, 'off').length === 0);
  ck('a shop with fewer than 5 entries is not judged', !unusualAlerts({ expenses: { txns: [...hist.slice(0, 3), big] } }, now).length);
  ck('older than a week is not flagged', !unusualAlerts({ expenses: { txns: [...hist, { ...big, at: iso(2026, 12, 10) }] } }, now).length);
  ck('different accounts are not a double charge', !unusualAlerts({ expenses: { txns: [a1, { ...a2, account: 'sbi' }] } }, now).length);
  ck('12 minutes apart is not a double charge', !unusualAlerts({ expenses: { txns: [a1, { ...a2, at: iso(2026, 12, 22, 14, 14) }] } }, now).length);
  ck('waiting bank messages are not judged', !unusualAlerts({ expenses: { txns: [a1, { ...a2, needsReview: true }] } }, now).length);
  const okd = { ...base, settings: { unusualOk: markOk({}, al.find((a) => a.kind === 'high').key) } };
  ck('"It\'s fine" is remembered and not asked again', !unusualAlerts(okd, now).some((a) => a.kind === 'high'));
  ck('row tags: "Twice?" and "Unusual" with the usual', unusualFlags(al).a2.kind === 'double' && unusualFlags(al).big.usual === 350);
  ck('each alert is notified once', toNotify(al, { unusualNotified: al.map((a) => a.key) }).length === 0 && toNotify(al, {}).length === al.length);
  ck('the remembered answers are capped', markOk({ unusualOk: Array.from({ length: 400 }, (_, i) => `k${i}`) }, 'x').length === 300);

  section('Batch 2 wiring');
  const dash = src('src/shell/Dashboard.js');
  ck('the payday card is first on the Dashboard', dash.indexOf('<PaydayCard') > 0 && dash.indexOf('<PaydayCard') < dash.indexOf('<MonthRecapCard recap'));
  ck('Delete one has Undo', /deleteCopy[\s\S]{0,300}undo\.show/.test(dash));
  const card = src('src/PaydayCard.js');
  ck('Salary day and Count from are chips', /Chip key=\{d\}/.test(card) && /PAY_SCOPES\.map/.test(card) && !/Segmented/.test(card));
  const set = src('src/SettingsHome.js');
  ck('Settings: unusual alerts are chips and Notify is a switch, off by default', /UNUSUAL_LEVELS\.map/.test(set) && /switchValue=\{!!data\?\.settings\?\.unusualNotify\}/.test(set) && /unusualNotify: false/.test(src('src/storeCore.js')));
  ck('the transaction rows carry the tags', /flag=\{rowFlags\[x\.id\]/.test(src('src/screens/Expenses.js')));
}
