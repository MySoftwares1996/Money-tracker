// Daily Expenses, QA round: planned payments kept out of the daily limit, entries dated ahead not counted yet, duplicate and
// odd-amount checks, sums in the amount box, remembered accounts, category rules, the pace against last month, when you spend,
// no-spend days, weekly / tag / envelope budgets, rollover, leftover to a goal, the health score, payment screenshots, the
// family summary and the speed fixes.
import { readFileSync } from 'node:fs';
import {
  isPlanned, isFuture, splitAhead, findDuplicate, unusualAmount, parseAmountExpr, isAmountSum, rememberAccount, makeRule, ruleFor, applyRules,
  samePoint, spendPattern, noSpendDays, uncategorised, weekStatus, tagBudgetLines, envelopeLines, leftoverOf, rolledCats, healthScore,
  parsePaymentShot, makeShareSummary, parseShareSummary, householdMonth,
} from '../../src/expensePlus.js';
import { dailyLimitStatus, refundCandidates } from '../../src/expenseSmart.js';
import { generateRecurring } from '../../src/moneyBudget.js';
import { carryBudgets } from '../../src/expenseMore.js';

const src = (f) => readFileSync(f, 'utf8');
let n = 0;
const sp = (amount, at, extra = {}) => ({ id: `s${n++}`, type: 'spend', amount, at: new Date(at).toISOString(), ...extra });

export async function run({ ck, section }) {
  const now = new Date(2026, 9, 30, 15, 0);

  section('Daily Expenses QA: planned payments and entries dated ahead');
  const today = [sp(300, now, { party: 'Tea' }), sp(12000, new Date(2026, 9, 30, 12), { source: 'recurring', party: 'Rent' }), sp(800, now, { source: 'bill' }), sp(5000, now, { link: { src: 'loan', key: 'k' } })];
  ck('rent, a paid bill and an EMI do not use up the daily limit', dailyLimitStatus(today, 500, now).spent === 300 && !dailyLimitStatus(today, 500, now).over);
  ck('...unless "Count rent, EMIs and bills" is on', dailyLimitStatus(today, 500, now, null, { countPlanned: true }).spent === 18100);
  ck('planned is recognised', isPlanned(today[1]) && isPlanned(today[2]) && isPlanned(today[3]) && !isPlanned(today[0]));
  const ah = splitAhead([sp(100, now), sp(250, new Date(2026, 9, 31))], now);
  ck('an entry dated ahead is not spent yet', isFuture(sp(1, new Date(2026, 9, 31)), now) && ah.done.length === 1 && ah.aheadTotal === 250);

  section('Daily Expenses QA: checks before saving, sums');
  const past = [sp(500, new Date(2026, 9, 30, 14, 55), { party: 'Swiggy' })];
  ck('the same entry a few minutes later is found; a different payee or an hour later is not', !!findDuplicate(past, { type: 'spend', amount: 500, party: 'swiggy', at: now }) && !findDuplicate(past, { type: 'spend', amount: 500, party: 'Zomato', at: now }) && !findDuplicate(past, { type: 'spend', amount: 500, party: 'Swiggy', at: new Date(2026, 9, 30, 16, 30) }));
  ck('editing an entry never finds itself', !findDuplicate(past, { type: 'spend', amount: 500, party: 'Swiggy', at: now }, { editingId: past[0].id }));
  const food = [100, 120, 150, 90, 200].map((a, i) => sp(a, new Date(2026, 9, i + 1), { category: 'Food' }));
  ck('₹1,50,000 for Food (usually ₹120) is asked about; ₹900 is not', unusualAmount(food, { category: 'Food', amount: 150000 })?.times >= 10 && unusualAmount(food, { category: 'Food', amount: 900 }) === null);
  ck('with little history only a lakh or more is asked about', !!unusualAmount([], { amount: 100000 }) && unusualAmount([], { amount: 50000 }) === null);
  ck('sums in the amount box', parseAmountExpr('120+45+30') === 195 && parseAmountExpr('1,000 - 50') === 950 && parseAmountExpr('₹250') === 250 && Number.isNaN(parseAmountExpr('12a')) && isAmountSum('120+45') && !isAmountSum('120') && !isAmountSum('-50'));

  section('Daily Expenses QA: remembered account, category rules');
  const mem = rememberAccount({}, 'Fuel', 'card1', 'Credit Card');
  ck('the account used for a category is remembered', mem.Fuel.account === 'card1' && rememberAccount(mem, 'Fuel', 'card1', 'Credit Card') === mem);
  const rules = [makeRule({ word: 'pump', category: 'Travel' }), makeRule({ word: 'petrol pump', category: 'Fuel' }), makeRule({ word: 'x', category: 'Food' })].filter(Boolean);
  ck('a rule needs a word of two letters and a category', rules.length === 2);
  ck('the longest matching word wins, in the payee or the note, any case', ruleFor(rules, { party: 'HP PETROL PUMP' }).category === 'Fuel' && ruleFor(rules, { party: 'x', note: 'air pump' }).category === 'Travel' && ruleFor(rules, { party: 'Swiggy' }) === null);
  const ruled = applyRules([sp(1, now, { party: 'Petrol pump' }), sp(1, now, { party: 'Petrol pump', category: 'Bills' }), { id: 't', type: 'transfer', party: 'pump' }], rules);
  ck('imported and pasted rows get a category only where they have none', ruled[0].category === 'Fuel' && ruled[1].category === 'Bills' && !ruled[2].category);

  section('Daily Expenses QA: views of the month');
  const pt = samePoint([sp(1000, new Date(2026, 8, 10)), sp(400, new Date(2026, 8, 29)), sp(1500, new Date(2026, 9, 12)), sp(999, new Date(2026, 9, 31))], now);
  ck('this month by the 30th against September by the 30th (an entry dated ahead left out)', pt.day === 30 && pt.now === 1500 && pt.before === 1400 && Math.round(pt.change * 100) === 7);
  const pat = spendPattern([sp(100, new Date(2026, 9, 24, 20), { main: 'Wants' }), sp(300, new Date(2026, 9, 26, 9)), sp(9999, new Date(2026, 9, 26, 9), { source: 'recurring' })]);
  ck('when you spend: weekday, time of day, weekends; planned payments left out', pat.total === 400 && pat.week[5] === 100 && pat.week[0] === 300 && pat.parts[2] === 100 && Math.round(pat.weekendShare * 100) === 25 && pat.wantsWeekendShare === 1 && pat.topDay === 'Mon');
  const ns = noSpendDays([sp(50, new Date(2026, 9, 2)), sp(12000, new Date(2026, 9, 5), { source: 'recurring' }), sp(70, new Date(2026, 9, 27))], '2026-10', now);
  ck('no-spend days: rent does not break one; the streak runs to today', ns.days === 28 && ns.streak === 3 && ns.of === 30);
  ck('entries with no category', uncategorised([sp(1, now), sp(1, now, { category: 'Unknown' }), sp(1, now, { category: 'Food' })]).length === 2);

  section('Daily Expenses QA: weekly, tag and envelope budgets, rollover, leftover');
  const wk = weekStatus([sp(3000, new Date(2026, 9, 26, 10)), sp(2500, new Date(2026, 9, 29)), sp(700, new Date(2026, 9, 25))], 5000, now);
  ck('the week runs Monday to now', wk.spent === 5500 && wk.over && wk.left === -500 && wk.key === '2026-10-26');
  const tg = tagBudgetLines([sp(8000, new Date(2026, 8, 1), { tags: ['Goa trip'] }), sp(5000, now, { tags: ['goa trip'] })], { 'Goa trip': 12000 });
  ck('a tag budget counts every month, any case', tg[0].spent === 13000 && tg[0].over && tg[0].count === 2);
  const env = envelopeLines([{ id: 'e', name: 'Groceries', category: 'Food', amount: 3000 }], [sp(1200, now, { account: 'cash', category: 'Food' }), sp(900, now, { account: 'bank', category: 'Food' })], 'cash', '2026-10');
  ck('an envelope counts only cash spends in its category', env[0].spent === 1200 && env[0].left === 1800);
  const ex = { txns: [sp(6000, new Date(2026, 9, 3), { category: 'Food' })], budgets: { '2026-10': 20000 }, categoryBudgets: { '2026-10': { Food: 8000, Fuel: 2000 } }, budgetRollover: true };
  ck('rollover adds what was not spent of each category limit', rolledCats(ex, '2026-10').Food === 10000 && rolledCats(ex, '2026-10').Fuel === 4000 && carryBudgets(ex, '2026-11').categoryBudgets['2026-11'].Food === 10000);
  ck('without rollover the limits are copied as they are', carryBudgets({ ...ex, budgetRollover: false }, '2026-11').categoryBudgets['2026-11'].Food === 8000);
  ck('what was left of a month\'s budget', leftoverOf(ex, '2026-10') === 14000 && leftoverOf({}, '2026-10') === 0);

  section('Daily Expenses QA: repeating expenses after a long gap');
  const g = generateRecurring([{ id: 'w', title: 'Milk', amount: 50, frequency: 'weekly', day: 1, next: '2026-01-05' }], [], now);
  ck('dates past the catch-up limit are counted, so the app can say so', g.added.length === 12 && g.missed[0].count > 0 && g.missed[0].title === 'Milk');

  section('Daily Expenses QA: health score, screenshot, family');
  const good = healthScore({ budget: 30000, spent: 10000, income: 50000, uncategorisedCount: 0, entries: 20, noSpend: 8, daysSoFar: 30, daysInMonth: 30 });
  const bad = healthScore({ budget: 30000, spent: 45000, income: 40000, uncategorisedCount: 10, entries: 20, noSpend: 0, daysSoFar: 30, daysInMonth: 30 });
  ck('the health score: 100 for a good month, low for a poor one, with a tip', good.score === 100 && !good.tip && bad.score < 50 && !!bad.tip && bad.level === 'low');
  const shot = parsePaymentShot(['Payment successful', '₹1,250', 'Paid to', 'Sri Lakshmi Stores', 'UPI Transaction ID 1234567890', '30 Oct 2026, 3:01 pm']);
  ck('a UPI "paid" screenshot gives the amount and the payee', shot.amount === 1250 && shot.party === 'Sri Lakshmi Stores' && !shot.failed);
  ck('a failed payment is said to be failed; "To: name" on one line works', parsePaymentShot(['Payment failed', '₹500', 'To: Ravi Kumar']).failed && parsePaymentShot(['₹500', 'To: Ravi Kumar']).party === 'Ravi Kumar');
  const pp = parsePaymentShot(['3:25 pm on 04 Dec 2026', 'Paid to', 'SG SRI SAI RAM MEDICAL AND ₹20', 'G', 'SBIBHIM.INSTANT5845@sbipay', 'Transfer Details', 'Message', 'StaticQR', 'PhonePe Transaction ID', 'T2612041524593833943743', 'Debited from', '356139XXXXXXXX09 ₹20', 'UTR: 955791488382']);
  ck('PhonePe: the name loses its avatar letters and the amount, the wrapped letter is kept', pp.amount === 20 && pp.party === 'SRI SAI RAM MEDICAL AND G' && !pp.income);
  ck('PhonePe: the UTR is the reference, the app is named, the date and time are read', pp.ref === '955791488382' && pp.app === 'PhonePe' && new Date(pp.at).getFullYear() === 2026 && new Date(pp.at).getMonth() === 11 && new Date(pp.at).getHours() === 15 && new Date(pp.at).getMinutes() === 25);
  const gp = parsePaymentShot(['₹500', 'Completed', 'Dec 4, 2026, 9:05 AM', 'Paid to Ravi Kumar', 'Google transaction ID', 'CICAgIC1234567890']);
  ck('Google Pay: the name on the "Paid to" row, the date in month-first form, the transaction id when there is no UTR', gp.party === 'Ravi Kumar' && gp.ref === 'CICAgIC1234567890' && gp.app === 'Google Pay' && new Date(gp.at).getHours() === 9);
  const inc = parsePaymentShot(['Money received', '₹1,500', 'Received from', 'Anita Rao', '4 Dec 2026, 11:10 am', 'UPI Ref No 123456789012', 'Paytm']);
  ck('Paytm: money received is income from the sender', inc.income === true && inc.party === 'Anita Rao' && inc.amount === 1500 && inc.app === 'Paytm' && inc.ref === '123456789012' && new Date(inc.at).getHours() === 11);
  const rc = refundCandidates([
    { id: 'a', type: 'spend', amount: 20, party: 'Pujitha', category: 'Food', at: new Date(2026, 11, 3).toISOString() },
    { id: 'b', type: 'spend', amount: 500, party: 'Big Mart', category: 'Grocery', at: new Date(2026, 10, 20).toISOString() },
    { id: 'c', type: 'spend', amount: 90, party: 'Old', at: new Date(2024, 0, 1).toISOString() },
    { id: 'd', type: 'spend', amount: -20, refundOf: 'b', at: new Date(2026, 11, 2).toISOString() },
  ], { amount: 20, at: new Date(2026, 11, 4, 15).toISOString(), party: 'Pujitha' });
  ck('refund candidates: the same payee and amount first, a year back only, refunds themselves left out', rc.length === 2 && rc[0].txn.id === 'a' && rc[1].txn.id === 'b' && rc[1].left === 480);
  const sum = makeShareSummary({ txns: [sp(1000, now, { category: 'Food', party: 'Secret shop', note: 'private' })] }, '2026-10', 'Ravi');
  ck('the family summary has totals only: no payees or notes', sum.total === 1000 && sum.byCategory.Food === 1000 && !JSON.stringify(sum).includes('Secret') && !JSON.stringify(sum).includes('private'));
  const back = parseShareSummary(JSON.stringify(sum));
  ck('a summary is read back; anything else is refused', back.name === 'Ravi' && parseShareSummary('{"kind":"x"}') === null && parseShareSummary('not json') === null);
  ck('the household total: you plus each member\'s latest summary', householdMonth([back, { ...back, total: 1500 }], 2000, '2026-10').total === 3500);

  section('Daily Expenses QA: wired in');
  const scr = src('src/screens/Expenses.js'); const add = src('src/screens/AddTransaction.js');
  ck('the month\'s totals are worked out once, not on every redraw; the 6-month chart in one pass', /const \{ spends, income, ahead \} = useMemo\(/.test(scr) && /One pass over the entries for all six months/.test(scr));
  ck('rows slide to delete (with Undo) or copy to today', /<SwipeRow onDelete=\{\(\) => deleteOne\(x\)\} onCopy=\{\(\) => copyToToday\(x\)\}>/.test(scr));
  ck('the Add page checks duplicates and odd amounts, takes sums, remembers the account, uses rules and reads a UPI screenshot', /findDuplicate\(ex\.txns/.test(add) && /unusualAmount\(ex\.txns/.test(add) && /parseAmountExpr\(amount\)/.test(add) && /rememberAccount\(expenses\.categoryAccounts/.test(add) && /ruleFor\(ex\.categoryRules/.test(add) && /parsePaymentShot\(ocrRows/.test(add));
  ck('pasted and imported entries get the rules', /applyRules\(\[prepareSmsRow/.test(scr) && /applyRules\(res\.txns/.test(scr));
  ck('Overview and Insights show the new cards', ['PaceCard', 'LeftoverGoalCard', 'WeekCard', 'EnvelopesCard', 'HealthCard', 'PatternCard', 'TagBudgetsCard', 'HouseholdCard', 'RulesCard'].every((c) => scr.includes(`<${c}`)));
  ck('the app tells about skipped repeat dates and a weekly budget used up', /Some repeating expenses were not added/.test(src('src/expenseChores.js')) && /weekStatus\(ex\.txns/.test(src('src/expenseChores.js')));
  const words = ['Count rent, EMIs and bills', 'Copy to today', 'When you spend', 'Money health', 'Trips and events', 'Category rules', 'Carry unspent category money over', 'UPI shot', 'Save anyway'];
}
