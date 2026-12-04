import { parseAmountInput, budgetUsage, duesFromTxns, dueLabel, sameDayNextMonth, compareMonths, mainPcts, splitBudget, monthSavings, savingsLedger } from '../../src/expenseInsights.js';

export async function run({ ck, section }) {
  section('Expenses: amounts typed with commas or a rupee sign');
  ck('"1,250" reads as 1250', parseAmountInput('1,250') === 1250);
  ck('"₹ 1,25,000.50" reads', parseAmountInput('₹ 1,25,000.50') === 125000.5);
  ck('"Rs. 500" reads', parseAmountInput('Rs. 500') === 500);
  ck('plain numbers still read', parseAmountInput('99.9') === 99.9 && parseAmountInput(42) === 42);
  ck('text is rejected', Number.isNaN(parseAmountInput('abc')) && Number.isNaN(parseAmountInput('')) && Number.isNaN(parseAmountInput('1.2.3')));

  section('Expenses: budget limits against spending');
  const spends = [{ amount: 600, category: 'Food', main: 'Needs' }, { amount: 500, category: 'Food', main: 'Needs' }, { amount: 200, category: 'Movies', main: 'Wants' }];
  const u = budgetUsage(spends, { Food: 1000, Movies: 1000, Travel: 0 }, { Needs: 5000 });
  const food = u.find((r) => r.name === 'Food');
  ck('a category over its limit is flagged with how much over', food.over && food.spent === 1100 && food.left === -100);
  ck('main-category limits come first', u[0].kind === 'main' && u[0].name === 'Needs' && u[0].spent === 1100);
  ck('a zero limit is not listed', !u.some((r) => r.name === 'Travel'));
  ck('categories are ordered fullest first', u.filter((r) => r.kind === 'category').map((r) => r.name).join() === 'Food,Movies');

  section('Expenses: Dues & Reminders show real due dates');
  const now = new Date(2026, 9, 4, 12);
  const tx = (id, party, y, m, d, extra = {}) => ({ id, type: 'spend', party, amount: 100, at: new Date(y, m, d, 10).toISOString(), ...extra });
  const txns = [
    tx('a1', 'Rent', 2026, 6, 1), tx('a2', 'Rent', 2026, 7, 1), tx('a3', 'Rent', 2026, 8, 1),     // paid 1 Sep -> due 1 Oct, overdue
    tx('b1', 'Netflix', 2026, 8, 10, { repeats: true }),                                          // due 10 Oct
    tx('c1', 'Gym', 2026, 9, 2, { repeats: true }),                                               // paid this month
    tx('d1', 'Cafe', 2026, 8, 3), tx('d2', 'Cafe', 2026, 8, 20),                                  // one month only: not a due
    tx('e1', 'Phone', 2026, 8, 4, { repeats: true }),                                             // due today
  ];
  const dues = duesFromTxns(txns, now);
  const by = Object.fromEntries(dues.map((d) => [d.party, d]));
  ck('a payee paid in 3+ months is a due', !!by.Rent && by.Rent.state === 'overdue' && dueLabel(by.Rent) === 'Overdue by 3 days');
  ck('a payment marked repeating is a due, with days to go', by.Netflix.state === 'upcoming' && dueLabel(by.Netflix) === 'Due in 6 days');
  ck('due today says so', by.Phone.state === 'today' && dueLabel(by.Phone) === 'Due today');
  ck('paid this month says so', by.Gym.state === 'paid' && dueLabel(by.Gym) === 'Paid this month');
  ck('a payee seen in one month only is not a due', !by.Cafe);
  ck('overdue first, then today, then soonest, paid last', dues.map((d) => d.party).join() === 'Rent,Phone,Netflix,Gym');
  const old = [tx('s1', 'Old gym', 2025, 6, 1), tx('s2', 'Old gym', 2025, 7, 1), tx('s3', 'Old gym', 2025, 8, 1)];
  ck('a payment that stopped long ago is not "due" for ever', !duesFromTxns(old, now).length);
  ck('...but one a few weeks late still is', duesFromTxns([tx('t1', 'Rent', 2026, 5, 20), tx('t2', 'Rent', 2026, 6, 20), tx('t3', 'Rent', 2026, 7, 20)], now)[0]?.state === 'overdue');
  ck('the 31st rolls to the end of a short month', sameDayNextMonth(new Date(2026, 0, 31)).getDate() === 28);

  section('Expenses: comparing the last three months');
  const sp = (amount, y, m, extra = {}) => ({ type: 'spend', amount, at: new Date(y, m, 10).toISOString(), ...extra });
  const hist = [
    sp(100, 2026, 7, { category: 'Food', main: 'Needs', tags: ['home'] }),
    sp(300, 2026, 8, { category: 'Food', main: 'Needs', tags: ['home', 'kids'] }),
    sp(150, 2026, 9, { category: 'Food', main: 'Needs' }),
    sp(500, 2026, 9, { category: 'Travel', main: 'Wants', tags: ['office'] }),
    sp(999, 2026, 6, { category: 'Food' }),                      // four months back: left out
    sp(50, 2026, 9, { category: 'Food', isExpense: false }),    // not counted
    sp(70, 2026, 9, { category: 'Food', needsReview: true }),   // not reviewed yet
  ];
  const c = compareMonths(hist, '2026-10', 'category');
  ck('the shown month and the two before it', c.months.join() === '2026-08,2026-09,2026-10');
  const foodRow = c.rows.find((r) => r.label === 'Food');
  ck('each category has a value per month', foodRow.values.join() === '100,300,150' && foodRow.total === 550);
  ck('change from last month, with a percentage', foodRow.change === -150 && Math.round(foodRow.changePct * 100) === -50);
  ck('a category new this month has no percentage', c.rows.find((r) => r.label === 'Travel').changePct === null);
  ck('biggest this month first, and month totals', c.rows[0].label === 'Travel' && c.totals.join() === '100,300,650');
  const tg = compareMonths(hist, '2026-10', 'tag');
  ck('by tag: a spend with two tags counts under both, untagged under "No tag"', tg.rows.find((r) => r.label === 'kids').values.join() === '0,300,0' && tg.rows.find((r) => r.label === 'No tag').values.join() === '0,0,150');
  ck('by main category', compareMonths(hist, '2026-10', 'main').rows.find((r) => r.label === 'Wants').values[2] === 500);
  ck('across a year end', compareMonths([], '2026-01', 'category').months.join() === '2025-11,2025-12,2026-01');

  section('Expenses: the monthly budget split and savings');
  const pc = mainPcts({}, ['Needs', 'Wants', 'Savings', 'House Shifting']);
  ck('default split 40 / 20 / 40, a new main category starts at 0%', pc.Needs === 40 && pc.Wants === 20 && pc.Savings === 40 && pc['House Shifting'] === 0);
  ck('a percentage you set wins', mainPcts({ Needs: 50 }, ['Needs', 'Wants']).Needs === 50);
  const lim = splitBudget(41500, pc);
  ck('41,500 splits into 16,600 / 8,300 / 16,600', lim.Needs === 16600 && lim.Wants === 8300 && lim.Savings === 16600 && lim['House Shifting'] === 0);
  const s1 = (amount, main, d = 10, m = 9) => ({ type: 'spend', amount, main, at: new Date(2026, m, d).toISOString() });
  const within = monthSavings([s1(10000, 'Needs'), s1(5000, 'Wants')], '2026-10', 41500, lim);
  ck('within every limit, the full savings target is saved', within.saved === 16600 && within.overspend === 0);
  const overWants = monthSavings([s1(10000, 'Needs'), s1(10300, 'Wants')], '2026-10', 41500, lim);
  ck('Wants 2,000 over its limit: savings drop by 2,000', overWants.byMain.Wants === 2000 && overWants.saved === 14600);
  const overAll = monthSavings([s1(30000, 'Needs'), s1(20000, 'Wants')], '2026-10', 41500, lim);
  ck('spending 8,500 beyond the whole budget eats all savings, and 8,500 comes from earlier months', overAll.saved === -8500 && overAll.fromEarlier === 8500);
  ck('spending with no main category counts against the budget too', monthSavings([s1(30000, undefined)], '2026-10', 41500, lim).overspend === 5100);
  ck('money filed under Savings is not spending', monthSavings([s1(16600, 'Savings')], '2026-10', 41500, lim).saved === 16600);
  const led = savingsLedger([s1(5000, 'Needs', 10, 8), s1(50000, 'Needs', 10, 9)], { '2026-09': 41500, '2026-10': 41500 }, { '2026-09': lim, '2026-10': lim }, '2026-10');
  ck('a month whose overspend beats its savings draws on earlier savings in the running total', led.before === 16600 && led.months[1].saved === -16800 && led.total === -200);

  section('Expenses: one-tap category chips');
  const cats = ['Food', 'Groceries', 'Travel', 'Bills', 'Health', 'Shopping'];
  const used = [{ type: 'spend', category: 'Bills' }, { type: 'spend', category: 'Bills' }, { type: 'spend', category: 'Travel' }, { type: 'income', category: 'Food' }];

  section('Expenses: the daily review alert');
  const { daySummary, reviewMessage, reviewTimes, syncExpenseReview, REVIEW_KIND } = await import('../../src/expenseReview.js');
  const { __live, cancelAllScheduledNotificationsAsync } = await import('expo-notifications');
  const today = new Date(2026, 9, 4, 20, 0);
  const at = (h) => new Date(2026, 9, 4, h).toISOString();
  const tx2 = [
    { type: 'spend', amount: 500, at: at(10), category: 'Food' },
    { type: 'spend', amount: 250, at: at(12) },
    { type: 'spend', amount: 999, at: at(13), isExpense: false },
    { type: 'spend', amount: 80, at: at(14), needsReview: true },
    { type: 'spend', amount: 400, at: new Date(2026, 9, 3, 10).toISOString() },
  ];
  const sum = daySummary(tx2, today);
  ck('today\'s summary counts only today\'s counted spends', sum.spent === 750 && sum.count === 2 && sum.toReview === 1 && sum.uncategorised === 1);
  ck('the message says what was spent and what is left to do', /across 2 entries today/.test(reviewMessage(sum).body) && /1 bank message to review/.test(reviewMessage(sum).body) && /1 without a category/.test(reviewMessage(sum).body));
  ck('a day with nothing asks for cash spends', /Nothing recorded today/.test(reviewMessage(daySummary([], today)).body));
  const times = reviewTimes('21:00', today);
  ck('a week of alerts, today\'s included while still ahead', times.length === 7 && times[0].getDate() === 4 && times[0].getHours() === 21);
  ck('past today\'s time it starts tomorrow', reviewTimes('19:00', today)[0].getDate() === 5);
  await cancelAllScheduledNotificationsAsync();
  await syncExpenseReview(tx2, { enabled: true, time: '23:00' }, 'default');
  const booked = () => __live().filter((n) => n.content.data?.kind === REVIEW_KIND);
  ck('booking twice leaves one week, not two', (await syncExpenseReview(tx2, { enabled: true, time: '23:00' })) && booked().length === 7);
  await syncExpenseReview(tx2, { enabled: false });
  ck('turning it off cancels them all', booked().length === 0);
}
