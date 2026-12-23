import fs from 'node:fs';
import { reviewChoices, saveWithChoice, usualCategories, canQuickSave } from '../../src/quickReviewCore.js';
import { personTimeline } from '../../src/loanTimelineCore.js';
import { cellAmount, daySpends, spendCalendar } from '../../src/spendCalendar.js';
import { recapMonth, monthRecap, recapText, showRecap, vsLine } from '../../src/monthRecapCore.js';
const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

export async function run({ ck, section }) {
  section('Quick review of bank messages: suggested categories, one tap to save');
  const now = new Date('2026-12-22T12:00:00').getTime();
  const old = (d, extra) => ({ id: `o${d}${extra.category}`, type: 'spend', amount: 100, at: new Date(now - d * 86400000).toISOString(), isExpense: true, ...extra });
  const txns = [
    old(3, { party: 'SVBAKERS', category: 'Bakery', main: 'Outside Food' }),
    old(5, { party: 'X', category: 'Fuel', main: 'Vehicle' }), old(6, { party: 'Y', category: 'Fuel', main: 'Vehicle' }),
    old(7, { party: 'Z', category: 'Groceries', main: 'House Expenses' }),
    old(200, { party: 'W', category: 'Old', main: 'Old' }),
  ];
  const usual = usualCategories(txns, 'spend', now);
  ck('usual categories: most used in 90 days first, older ones left out', usual[0].category === 'Fuel' && !usual.some((c) => c.category === 'Old'));
  const rules = { svbakers: { type: 'spend', category: 'Bakery', main: 'Outside Food', sub: null, at: txns[0].at } };
  const row = { id: 'n1', type: 'spend', amount: 120, party: 'SVBAKERS', needsReview: true, at: new Date(now).toISOString(), raw: 'Rs 120 spent at SVBAKERS' };
  const ch = reviewChoices(row, { rules, txns, categories: ['Bakery', 'Fuel', 'Groceries'], now });
  ck('the payee memory is the best guess, marked best', ch[0].category === 'Bakery' && ch[0].best && ch[0].label === 'Outside Food › Bakery');
  ck('at most three choices, no repeats', ch.length === 3 && new Set(ch.map((c) => c.key)).size === 3);
  const unknown = reviewChoices({ ...row, party: 'NEWSHOP', raw: '' }, { rules, txns, now });
  ck('an unknown payee gets your usual categories, none marked as a sure guess', unknown.length > 0 && !unknown[0].best);
  ck('a transfer or a refund gets no choices', !reviewChoices({ ...row, type: 'transfer' }).length && !reviewChoices({ ...row, refundOf: 'x' }).length);
  ck('a suggested transfer can still be saved as filled in', canQuickSave({ type: 'transfer', suggested: true }, []) && !canQuickSave({ type: 'transfer' }, []));
  const db = { expenses: { txns: [{ ...row, suggested: true }, txns[0]] } };
  const saved = saveWithChoice(db, 'n1', ch[0]).expenses.txns.find((x) => x.id === 'n1');
  ck('saving sets the category path and leaves review', !saved.needsReview && saved.category === 'Bakery' && saved.main === 'Outside Food' && !('suggested' in saved));
  const inc = saveWithChoice({ expenses: { txns: [{ id: 'i', type: 'income', needsReview: true, main: 'x' }] } }, 'i', { category: 'Salary', main: 'M' }).expenses.txns[0];
  ck('an income gets the category only (no main category)', inc.category === 'Salary' && inc.main === null);
  ck('an entry already saved (or gone) leaves the data as it was', saveWithChoice(db, 'nope', ch[0]) === db);
  const e = src('src/screens/Expenses.js');
  ck('the review sheet shows a QuickReviewCard per message', /<QuickReviewCard key=\{x\.id\}/.test(e) && /saveWithChoice\(db, x\.id, c\)/.test(e));
  const card = src('src/QuickReviewCard.js');
  ck('the card uses the small chips, a Save button and a swipe to save', /from '\.\/kit\/Chip'/.test(card) && /actionLabel=\{loan \? 'Match' : 'Save'\}/.test(card) && /label="Other…"/.test(card));

  section('Loans: the story with one person');
  const items = [
    { id: 'a', dir: 'lent', person: 'Naga Gopi', principal: 5000, start: '2026-10-02', payments: [{ id: 't1_1', date: '2026-12-21', amount: 5000 }] },
    { id: 'b', dir: 'lent', person: 'naga  gopi', principal: 3500, start: '2026-11-12', payments: [{ id: 't1_2', date: '2026-12-21', amount: 3400 }] },
    { id: 'c', dir: 'borrowed', person: 'Naga Gopi', principal: 900, start: '2026-11-01', payments: [] },
  ];
  const tl = personTimeline(items, 'NAGA GOPI', 'lent');
  ck('both loans given (any case or spacing), not the borrowed one', tl.count === 2 && tl.steps.filter((s) => s.kind === 'gave').length === 2);
  const paid = tl.steps.find((s) => s.kind === 'paid');
  ck('one repayment over two loans is one step of ₹8,400 across 2 loans', tl.steps.filter((s) => s.kind === 'paid').length === 1 && paid.amount === 8400 && paid.cleared === 2);
  ck('oldest first, with what is left after each step', tl.steps.map((s) => s.left).join(',') === '5000,8500,100' && tl.left === 100);
  const two = personTimeline([{ id: 'x', person: 'A', principal: 100, start: '2026-01-01', payments: [{ id: 'p1', date: '2026-02-01', amount: 40 }, { id: 'p2', date: '2026-02-01', amount: 60 }] }], 'A');
  ck('two separate payments on one day stay two steps', two.steps.filter((s) => s.kind === 'paid').length === 2 && two.left === 0);
  ck('the loan sheet shows the story above Payments', /<Timeline items=\{data\.loans\?\.items/.test(src('src/LoansSheet.js')) && /See the story/.test(src('src/LoansSheet.js')));

  section('Spending calendar: amounts in the days, tap a day for its entries');
  ck('short amounts fit a cell', cellAmount(0) === '' && cellAmount(90) === '90' && cellAmount(1800) === '1.8k' && cellAmount(4000) === '4k' && cellAmount(12500) === '13k' && cellAmount(120000) === '1.2L');
  const cx = [
    { id: 'd1', type: 'spend', amount: 120, at: '2026-12-20T09:00:00', isExpense: true },
    { id: 'd2', type: 'spend', amount: 6500, at: '2026-12-20T10:00:00', isExpense: true },
    { id: 'd3', type: 'spend', amount: 50, at: '2026-12-19T10:00:00', isExpense: false },
  ];
  const day = daySpends(cx, '2026-12', 20, new Date('2026-12-22T12:00:00'));
  ck('a day lists its counted spends, biggest first', day.length === 2 && day[0].id === 'd2');
  ck('the 19th (not counted) is a no-spend day', spendCalendar(cx, '2026-12', new Date('2026-12-22T12:00:00')).days[18].amount === 0);
  const iv = src('src/ExpensesInsightsTabs.js');
  ck('days are buttons and the tapped day shows its entries', /onPress=\{\(\) => setPicked/.test(iv) && /rowsFor\(picked\)/.test(iv) && /no-spend days/.test(iv));

  section('Monthly recap on the Dashboard');
  ck('shown for the first 7 days, for last month', recapMonth(new Date('2027-01-03T10:00:00')) === '2026-12' && recapMonth(new Date('2027-01-08T10:00:00')) === null);
  const rx = [
    { id: 'r1', type: 'spend', amount: 6500, at: '2026-12-05T10:00:00', isExpense: true, party: 'House rent', category: 'House' },
    { id: 'r2', type: 'spend', amount: 500, at: '2026-12-10T10:00:00', isExpense: true, party: 'HP', category: 'Fuel' },
    { id: 'r3', type: 'income', amount: 52000, at: '2026-12-01T10:00:00', category: 'Salary' },
    { id: 'r4', type: 'spend', amount: 9000, at: '2026-11-10T10:00:00', isExpense: true, party: 'X', category: 'House' },
  ];
  const r = monthRecap(rx, '2026-12', new Date('2027-01-02T10:00:00'));
  ck('spent, saved, top category and biggest spend', r.spent === 7000 && r.saved === 45000 && r.top.label === 'House' && r.biggest.amount === 6500);
  ck('compared with the month before', r.vsLast.diff === -2000 && /less than the month before/.test(vsLine(r)));
  ck('a month with nothing spent has no card', monthRecap([], '2026-12', new Date('2027-01-02')) === null);
  ck('the share text has the figures', /Spent ₹7,000/.test(recapText(r, 'December 2026')) && /Saved: ₹45,000/.test(recapText(r, 'December 2026')));
  ck('Hide puts that month away only', !showRecap({ recapHidden: '2026-12' }, '2026-12') && showRecap({ recapHidden: '2026-11' }, '2026-12'));
  ck('the Dashboard shows the recap card above the cards', /<MonthRecapCard recap=\{recap\}/.test(src('src/shell/Dashboard.js')));
}
