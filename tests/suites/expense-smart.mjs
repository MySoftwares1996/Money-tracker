import {
  payeeKey, learnPayeeRules, suggestForPayee, findRefundTarget, asRefundOf, isRefundCredit, isAtmWithdrawal, asCashWithdrawal,
  prepareSmsRow, guessCategory, parseQuickEntry, dailySpend, monthCalendar, dailyLimitStatus, loanOutstanding, loansSummary,
} from '../../src/expenseSmart.js';
import { ocrRows, parseReceipt, receiptToParts } from '../../src/receiptScan.js';
import { monthReport, reportPdfBase64 } from '../../src/expenseReport.js';

const at = (d, h = 12, m = 0) => new Date(2026, 9, d, h, m).toISOString();
const CATS = ['Groceries', 'Food', 'Travel', 'Health', 'Household', 'Shopping', 'Bills'];

export async function run({ ck, section }) {
  section('Expenses: payee memory');
  ck('payee names reduce to what identifies them', payeeKey('SWIGGY LIMITED') === 'swiggy' && payeeKey('Swiggy') === 'swiggy' && payeeKey('swiggy@axisbank') === 'swiggy');
  const saved = [
    { id: 1, type: 'spend', party: 'DMart', category: 'Groceries', main: 'Needs', tags: ['home'], at: at(1) },
    { id: 2, type: 'spend', party: 'DMART PVT LTD', category: 'Household', main: 'Needs', tags: [], at: at(3) },
    { id: 3, type: 'spend', party: 'Uber India', category: 'Travel', at: at(2) },
    { id: 4, type: 'spend', party: 'Unknown', category: 'Food', at: at(2) },
    { id: 5, type: 'spend', party: 'Zomato', category: 'Food', at: at(2), needsReview: true },
    { id: 6, type: 'spend', party: 'Amazon Pay', category: 'Shopping', at: at(1) },
    { id: 7, type: 'spend', party: 'Amazon Prime', category: 'Bills', at: at(1) },
  ];
  const rules = learnPayeeRules(saved);
  ck('the newest choice for a payee wins', rules.dmart.category === 'Household');
  ck('bank messages still to review and "Unknown" payees teach nothing', !rules.zomato && !rules.unknown);
  ck('a new message from the same payee gets its category', suggestForPayee(rules, 'DMart Ltd', 'spend')?.category === 'Household');
  ck('...matched by the first word too ("Uber Trip" -> Uber)', suggestForPayee(rules, 'Uber trip', 'spend')?.category === 'Travel');
  ck('...but not when payees sharing that word were given different categories', suggestForPayee(rules, 'Amazon Fresh', 'spend') === null);
  ck('income is not given a spend payee\'s category', suggestForPayee(rules, 'DMart', 'income') === null);
  const sms = { id: 's', type: 'spend', party: 'DMART', amount: 300, at: at(5), needsReview: true, category: null, raw: 'Rs 300 debited to DMART' };
  const prepared = prepareSmsRow(sms, { txns: saved });
  ck('a pasted bank message is pre-filled', prepared.category === 'Household' && prepared.needsReview && prepared.suggested);

  section('Expenses: refunds reduce the payment they refund');
  const pay = { id: 'p1', type: 'spend', party: 'Amazon', amount: 1200, category: 'Shopping', main: 'Wants', at: at(2) };
  const other = { id: 'p2', type: 'spend', party: 'Big Bazaar', amount: 5000, category: 'Groceries', at: at(3) };
  const refundSms = { id: 'r1', type: 'income', party: 'Amazon', amount: 1200, at: at(6), raw: 'Rs 1200 credited to your a/c, refund from Amazon', needsReview: true };
  ck('a credit saying refund is a refund; cashback is not', isRefundCredit(refundSms) && !isRefundCredit({ ...refundSms, raw: 'cashback of Rs 50 credited' }));
  ck('it is matched to the payment from the same payee', findRefundTarget([pay, other], refundSms)?.id === 'p1');
  ck('a payment after the refund, or smaller than it, is not matched', findRefundTarget([{ ...pay, at: at(9) }], refundSms) === null && findRefundTarget([{ ...pay, amount: 100 }], refundSms) === null);
  ck('a stranger\'s larger payment with a different amount is not guessed', findRefundTarget([other], { ...refundSms, party: 'Flipkart' }) === null);
  const linked = asRefundOf(refundSms, pay);
  ck('saved as a negative spend in the payment\'s category', linked.type === 'spend' && linked.amount === -1200 && linked.category === 'Shopping' && linked.refundOf === 'p1');
  ck('a payment refunded in full is not matched again', findRefundTarget([pay, linked], { ...refundSms, id: 'r2' }) === null);
  ck('a pasted refund message is linked to it', prepareSmsRow(refundSms, { txns: [pay] }).refundOf === 'p1');

  section('Expenses: ATM withdrawals go to the Cash wallet');
  const accounts = [{ id: 'cash', name: 'Cash', kind: 'cash' }, { id: 'hdfc', name: 'HDFC', kind: 'bank', last4: '1234' }];
  const atm = { id: 'a', type: 'spend', amount: 2000, party: 'ATM', accountLast4: '1234', raw: 'Rs.2000 withdrawn at ATM from A/c XX1234', at: at(4) };
  ck('an ATM withdrawal is recognised', isAtmWithdrawal(atm) && !isAtmWithdrawal({ ...atm, raw: 'Rs 200 paid by card at Cafe' }));
  const moved = asCashWithdrawal(atm, accounts);
  ck('the bank account named with the card digits is used', asCashWithdrawal(atm, [{ id: 'cash', name: 'Cash', kind: 'cash' }, { id: 'sbi', name: 'SBI' }, { id: 'h', name: 'HDFC 1234' }]).account === 'h');
  ck('...and is money moved from the bank to Cash, not spending', moved.type === 'transfer' && moved.account === 'hdfc' && moved.toAccount === 'cash' && moved.isExpense === false);

  section('Expenses: category from words');
  ck('items and notes point to your own categories', guessCategory('Amul milk 1L', CATS) === 'Groceries' && guessCategory('petrol', CATS) === 'Travel' && guessCategory('Dolo 650 tablet', CATS) === 'Health');
  ck('your own category named in the text wins', guessCategory('paid for household stuff', CATS) === 'Household');
  ck('a word with no category in your list gives nothing', guessCategory('petrol', ['Food']) === null && guessCategory('xyz', CATS) === null);

  section('Expenses: typed or spoken entries');
  const q = (s) => parseQuickEntry(s, { categories: [...CATS, 'Snacks'], incomeCategories: ['Salary', 'Refund'], rules });
  const tea = q('200 for tea at office');
  ck('"200 for tea at office"', tea.type === 'spend' && tea.amount === 200 && tea.party === 'Office' && tea.what === 'tea' && tea.category === 'Groceries');
  ck('"spent 1.5k on petrol"', q('spent 1.5k on petrol').amount === 1500 && q('spent 1.5k on petrol').category === 'Travel');
  const ravi = q('paid rs 450 to ravi for vegetables');
  ck('"paid rs 450 to ravi for vegetables"', ravi.amount === 450 && ravi.party === 'Ravi' && ravi.category === 'Groceries');
  ck('"received 5,000 salary" is income', q('received 5,000 salary').type === 'income' && q('received 5,000 salary').amount === 5000 && q('received 5,000 salary').category === 'Salary');
  ck('a remembered payee fills the category', q('₹350 at dmart').category === 'Household');
  ck('no amount, no entry', q('tea at office') === null);

  section('Expenses: scanning a bill');
  const lines = [
    { t: 'SRI LAKSHMI SUPERMARKET', l: 10, tp: 0, r: 300, b: 20 },
    { t: 'TAX INVOICE', l: 10, tp: 25, r: 200, b: 45 },
    { t: 'Amul Milk 1L', l: 10, tp: 60, r: 150, b: 80 }, { t: '62.00', l: 250, tp: 61, r: 300, b: 79 },
    { t: 'Aashirvaad Atta 5kg', l: 10, tp: 90, r: 180, b: 110 }, { t: '289.00', l: 250, tp: 91, r: 300, b: 109 },
    { t: 'Vim Bar', l: 10, tp: 120, r: 150, b: 140 }, { t: '30.00', l: 250, tp: 121, r: 300, b: 139 },
    { t: 'Colgate Toothpaste', l: 10, tp: 150, r: 150, b: 170 }, { t: '98.00', l: 250, tp: 151, r: 300, b: 169 },
    { t: 'Sub Total', l: 10, tp: 180, r: 150, b: 200 }, { t: '479.00', l: 250, tp: 181, r: 300, b: 199 },
    { t: 'CGST 2.5%', l: 10, tp: 210, r: 150, b: 230 }, { t: '10.50', l: 250, tp: 211, r: 300, b: 229 },
    { t: 'Grand Total', l: 10, tp: 240, r: 150, b: 260 }, { t: '490.00', l: 250, tp: 241, r: 300, b: 259 },
  ];
  const rows = ocrRows(lines);
  ck('item names and their amounts read side by side are joined', rows.includes('Amul Milk 1L 62.00'));
  const bill = parseReceipt(rows);
  ck('the shop, the grand total and the items are read', bill.shop === 'SRI LAKSHMI SUPERMARKET' && bill.total === 490 && bill.items.length === 4);
  ck('totals, tax and headings are not items', !bill.items.some((i) => /total|gst|invoice/i.test(i.name)));
  const split = receiptToParts(bill, [...CATS, 'Personal care']);
  ck('items grouped by category, largest first', split.map((p) => p.category).join() === 'Groceries,Personal care,Household');
  ck('tax is added to the largest part so the split equals the total', Math.abs(split.reduce((s, p) => s + p.amount, 0) - 490) < 1e-9 && split[0].amount === 351 + 11);
  ck('an item that cannot be told goes to the chosen category', receiptToParts({ total: 50, items: [{ name: 'XYZ thing', amount: 50 }] }, CATS, 'Shopping')[0].category === 'Shopping');
  const mrp = parseReceipt(['FRESH MART', 'Rice 1kg 250.00', 'Oil 1L 150.00', 'MRP Total 400.00', 'Total 320.00', 'Net Amount 300.00']);
  ck('the bill total is the net amount, not the MRP total or the plain total', mrp.total === 300);
  ck('the net amount line is not an item', mrp.items.length === 2 && !mrp.items.some((x) => /net|mrp/i.test(x.name)));

  section('Expenses: calendar and daily limit');
  const days = [
    { type: 'spend', amount: 100, at: at(5, 9) }, { type: 'spend', amount: 250, at: at(5, 20) },
    { type: 'spend', amount: -50, at: at(5, 21), refundOf: 'x' }, { type: 'spend', amount: 80, at: at(6), isExpense: false },
    { type: 'income', amount: 999, at: at(6) }, { type: 'spend', amount: 40, at: at(7), needsReview: true },
  ];
  const per = dailySpend(days);
  ck('each day\'s counted spending, refunds taken off', per['2026-10-05'] === 300 && !per['2026-10-06'] && !per['2026-10-07']);
  const cal = monthCalendar('2026-10', per);
  ck('the month as Monday-first weeks (1 Oct 2026 is a Thursday)', cal.weeks[0].slice(0, 3).every((c) => c === null) && cal.weeks[0][3].day === 1 && cal.max === 300);
  const st = dailyLimitStatus(days, 250, new Date(2026, 9, 5, 22));
  ck('over the daily limit, alert once', st.spent === 300 && st.over && st.alert && st.left === -50);
  ck('...not again the same day', dailyLimitStatus(days, 250, new Date(2026, 9, 5, 22), '2026-10-05').alert === false);
  ck('no limit set: never over', dailyLimitStatus(days, 0, new Date(2026, 9, 5, 22)).over === false);

  section('Expenses: lent and borrowed');
  const loans = [
    { id: 'l1', person: 'Ravi', direction: 'lent', amount: 2000, at: at(1), dueAt: at(20), repayments: [{ amount: 500, at: at(4) }] },
    { id: 'l2', person: 'Anil', direction: 'borrowed', amount: 1000, at: at(2) },
    { id: 'l3', person: 'Sita', direction: 'lent', amount: 300, at: at(1), repayments: [{ amount: 300, at: at(3) }] },
    { id: 'l4', person: 'Kumar', direction: 'lent', amount: 700, at: at(1), dueAt: at(4) },
  ];
  ck('what is still owed after repayments', loanOutstanding(loans[0]) === 1500 && loanOutstanding(loans[2]) === 0);
  const sum = loansSummary(loans, new Date(2026, 9, 10));
  ck('others owe you / you owe', sum.owedToYou === 2200 && sum.youOwe === 1000);
  ck('open first (soonest due first), settled kept apart, overdue flagged', sum.open.map((l) => l.id).join() === 'l4,l1,l2' && sum.settled[0].id === 'l3' && sum.open[0].overdue);

  section('Expenses: monthly report');
  const ex = {
    budgets: { '2026-10': 10000 },
    txns: [
      { type: 'spend', amount: 3000, category: 'Groceries', main: 'Needs', party: 'DMart', at: at(2) },
      { type: 'spend', amount: 1200, category: 'Shopping', main: 'Wants', party: 'Amazon', at: at(3) },
      { type: 'spend', amount: -200, category: 'Shopping', main: 'Wants', party: 'Refund · Amazon', refundOf: 'x', at: at(5) },
      { type: 'income', amount: 50000, category: 'Salary', at: at(1) },
      { type: 'spend', amount: 800, category: 'Food', party: 'Zomato', at: new Date(2026, 8, 20).toISOString() },
    ],
    loans,
  };
  const rep = monthReport(ex, '2026-10', new Date(2026, 9, 10));
  ck('spent nets refunds; received, net and per day', rep.spent === 4000 && rep.earned === 50000 && rep.net === 46000 && rep.perDay === 400);
  ck('by category, biggest first', rep.byCategory.map((c) => `${c.label}:${c.amount}`).join() === 'Groceries:3000,Shopping:1000');
  ck('compared with last month', rep.lastMonthSpent === 800 && rep.vsLastMonth.some((c) => c.label === 'Food' && c.change === -800));
  const pdf = await reportPdfBase64({ ...rep, byCategory: [...rep.byCategory, { label: 'Café ☕ ಕನ್ನಡ', amount: 1 }] });
  ck('the PDF is made, letters the font lacks do not break it', typeof pdf === 'string' && pdf.length > 1000 && Buffer.from(pdf, 'base64').subarray(0, 4).toString() === '%PDF');
}
