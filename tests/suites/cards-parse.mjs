import { parseCardBalanceSms, parseFinancialSms } from '../../src/sms.js';

const NOW = new Date(2026, 9, 25, 10, 0, 0);          // 25 Oct 2026

export async function run({ ck, section }) {
  const p = (text) => parseCardBalanceSms(text, NOW);

  section('Cards: a credit card bill message gives total due, minimum due and due date');
  let r = p('HDFC Bank Credit Card ending 4821: Total Amt Due Rs.12,345.00, Min Amt Due Rs.617.00. Pay by 05-Nov-26 to avoid late fee.');
  ck('HDFC style: total, minimum and due date', r && r.kind === 'credit' && r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '2026-11-05');
  ck('HDFC style: bank and last four digits', r.bank === 'HDFC' && r.last4 === '4821');
  r = p('Total Amt Due Rs.12,345.00 Min Amt Due Rs.617.00 due on 05-Nov-26');
  ck('"due on 05-Nov-26" after the two amounts is the due date', r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '2026-11-05');
  r = p('Your ICICI Bank Credit Card XX4821 statement: Total Amount due INR 1,23,456.78, Minimum Amount Due INR 6,173.00 by 05-Nov-2026.');
  ck('ICICI style with INR and lakh grouping', r.outstanding === 123456.78 && r.minDue === 6173 && r.dueDate === '2026-11-05' && r.bank === 'ICICI' && r.last4 === '4821');
  r = p('Your SBI Card ending 4821 statement dated 25/10/2026: Total Amt Due ₹12,345.00, Min Amt Due ₹617.00. Please pay by 14-Nov-2026.');
  ck('SBI Card style with the rupee sign', r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '2026-11-14' && r.bank === 'SBI Card');
  ck('"statement dated" gives the as-of date', r.asOf === '2026-10-25');
  r = p('Payment Due Date: 05-11-2026. Total Payment Due: INR 12,345.00 Minimum Payment Due: INR 617');
  ck('Axis style: due date first, then total and minimum payment due', r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '2026-11-05');
  r = p('Total Amount Due is Rs.8,000.50. Minimum Amount Due is Rs. 400.00. Due Date is 05-Nov-2026');
  ck('Kotak style with "is" between label and figure', r.outstanding === 8000.5 && r.minDue === 400 && r.dueDate === '2026-11-05');
  r = p('Your statement balance is INR 12,345.00; minimum payment INR 617; payment due Nov 05, 2026');
  ck('Amex style: statement balance and "Nov 05, 2026"', r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '2026-11-05');
  r = p('Rs 12,345.00 is your total amount due. Minimum due Rs 617. Last date to pay 05/11/2026');
  ck('the figure can come before the label', r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '2026-11-05');
  r = p('TAD Rs.5,432.10 MAD Rs.271.00 due 05-Nov-26 on card XX4821');
  ck('TAD / MAD short forms', r.outstanding === 5432.1 && r.minDue === 271 && r.dueDate === '2026-11-05');
  r = p('Total Amt Due: 9500 Min Amt Due: 475 Due Date: 7 Nov 2026');
  ck('no currency sign at all', r.outstanding === 9500 && r.minDue === 475 && r.dueDate === '2026-11-07');
  r = p('Total Amt Due Rs.0.00. Min Amt Due Rs.0.00. No payment is required.');
  ck('a nil bill reads as zero', r.outstanding === 0 && r.minDue === 0);
  r = p('TOTAL AMT DUE RS.12,345.00 MIN AMT DUE RS.617.00 DUE ON 05-NOV-26');
  ck('capital letters', r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '2026-11-05');
  r = p('Dear Customer, your Credit Card bill of Rs.4,500.00 is generated. Pay on or before 10-11-26.');
  ck('"bill of" with "on or before"', r.outstanding === 4500 && r.dueDate === '2026-11-10');
  r = p('Total Amt Due Rs.12,345.00\nMin Amt Due Rs.617.00\nDue on 05-Nov-26');
  ck('the same on separate lines', r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '2026-11-05');

  section('Cards: outstanding and available limit alerts');
  r = p('Outstanding balance on your HDFC credit card XX4821 is Rs 12,345.67 as of 25-Oct-26. Available limit Rs 87,654.33.');
  ck('outstanding, available limit and the as-of date', r.kind === 'credit' && r.outstanding === 12345.67 && r.availableLimit === 87654.33 && r.asOf === '2026-10-25');
  r = p('Credit limit Rs 1,00,000. Available limit Rs 55,000 on your Axis Bank credit card XX9988.');
  ck('outstanding is worked out from the limit and the available limit', r.outstanding === 45000 && r.creditLimit === 100000 && r.availableLimit === 55000);
  r = p('Payment of Rs 5,000 received on your SBI Card ending 4821. Total outstanding Rs 7,345.00. Available credit limit Rs 92,655.00');
  ck('after a payment: the outstanding is the new total', r.outstanding === 7345 && r.availableLimit === 92655 && r.last4 === '4821');
  r = p('Rs.1,299.00 spent on your HDFC Bank Credit Card ending 4821 at AMAZON on 25-10-26. Avl Cr Limit: Rs.87,000.00');
  ck('a spend alert with "Avl Cr Limit"-style text is not mistaken for a bill', r === null || (r.outstanding == null && r.minDue == null));
  r = p('Outstanding: Rs. 3,210.50 | Available credit: Rs. 46,789.50');
  ck('"Available credit"', r.outstanding === 3210.5 && r.availableLimit === 46789.5);

  section('Cards: debit card and account alerts give the available balance');
  r = p('Rs 500.00 debited from A/c XX1234 on 25-10-26 to ZOMATO. Avl Bal Rs.45,678.90');
  ck('Avl Bal after a debit', r.kind === 'debit' && r.available === 45678.9 && r.last4 === '1234' && r.outstanding === null);
  r = p('Your A/c XX1234 has Avl Bal: INR 1,234.00 as on 25-Oct-26');
  ck('Avl Bal with INR and "as on" date', r.available === 1234 && r.asOf === '2026-10-25');
  r = p('Available balance is Rs 9,876.54 in your account ending 5566');
  ck('"Available balance is"', r.kind === 'debit' && r.available === 9876.54 && r.last4 === '5566');
  r = p('Your a/c no. XX4321 is credited with Rs 25,000 on 24-Oct-26. Clear Bal Rs 31,250.75 CR');
  ck('Clear Bal with a trailing CR', r.available === 31250.75);
  r = p('Avbl Bal ₹ 1,50,000.25');
  ck('Avbl Bal with the rupee sign and lakh grouping', r.available === 150000.25);
  r = p('A/c XX1234 balance is Rs 800.00');
  ck('a plain "balance is"', r.available === 800);

  section('Cards: the due date is read in each common way');
  const due = (s) => (p(`Total Amt Due Rs.100.00 ${s}`) || {}).dueDate;
  ck('due on 05-Nov-26', due('due on 05-Nov-26') === '2026-11-05');
  ck('due by 5th November 2026', due('due by 5th November 2026') === '2026-11-05');
  ck('payment due date 05/11/2026', due('payment due date 05/11/2026') === '2026-11-05');
  ck('pay by 05-11-26', due('pay by 05-11-26') === '2026-11-05');
  ck('due date: 5 Nov (the next 5 Nov)', due('due date: 5 Nov') === '2026-11-05');
  ck('payable by 31-Dec-2026', due('payable by 31-Dec-2026') === '2026-12-31');
  ck('a date that does not exist is ignored', due('due on 31-Nov-26') === '');
  ck('no date in the message', due('') === '');

  section('Cards: more bank styles');
  r = p('Total Amt Due:Rs.12,345.00 Min Amt Due:Rs.617.00 Due Date:05-Nov-26');
  ck('no spaces after the colons', r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '2026-11-05');
  r = p('Total Amt Due INR12345.00, Min Amt Due INR617.00');
  ck('INR stuck to the figure, no due date in the message', r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '');
  ck('Avl Bal:Rs.45,678.90 on its own', p('Avl Bal:Rs.45,678.90').available === 45678.9);
  r = p('Avl Bal INR 0.00 as on 25-10-2026');
  ck('a nil balance is zero, with its date', r.available === 0 && r.asOf === '2026-10-25');
  r = p('Dear Cardmember, your HDFC Bank Credit Card ending 4821 statement is generated. Total Amount Due: Rs.12,345.00. Minimum Amount Due: Rs.617.00. Payment Due Date: 05/11/2026.');
  ck('a full statement notice, sentence by sentence', r.outstanding === 12345 && r.minDue === 617 && r.dueDate === '2026-11-05' && r.last4 === '4821' && r.bank === 'HDFC');
  r = p('Rs.617.00 is the minimum amount due on your card ending 4821, pay by 05-Nov-26');
  ck('only the minimum is given: the total stays empty, not filled with the minimum', r.minDue === 617 && r.outstanding === null && r.dueDate === '2026-11-05');
  r = p('Your Axis Bank Credit Card no. XX9988 has a total outstanding of Rs.1,500.00 with available limit of Rs.48,500.00');
  ck('"total outstanding of" with the available limit', r.outstanding === 1500 && r.availableLimit === 48500 && r.last4 === '9988' && r.bank === 'Axis');
  r = p('Your A/c XXXXXX1234 is debited for Rs.2,000.00 on 25-10-26. Available Bal is Rs.10,500.40. Not you? Call 1800');
  ck('the debited amount is not taken for the balance', r.available === 10500.4 && r.kind === 'debit');
  r = p('BOB Card: Total Amount Due Rs 3,450.75 Minimum Due Rs 345. Pay before 12 Nov 2026 to avoid charges');
  ck('"Pay before 12 Nov 2026"', r.outstanding === 3450.75 && r.minDue === 345 && r.dueDate === '2026-11-12' && r.bank === 'BoB');
  ck('a message is read the same with extra spaces and line breaks', JSON.stringify(p('Total   Amt Due   Rs.100.00 \n\n Min Amt Due   Rs.5.00')) === JSON.stringify(p('Total Amt Due Rs.100.00 Min Amt Due Rs.5.00')));
  ck('a due date in the past is still read as written', p('Total Amt Due Rs.100 due on 01-Oct-26').dueDate === '2026-10-01');
  section('Cards: a message with only the available limit');
  r = p('Available limit on your HDFC credit card XX4821 is Rs 87,654.33.');
  ck('outstanding stays empty (the screen works it out from the saved credit limit)', r.kind === 'credit' && r.outstanding === null && r.availableLimit === 87654.33 && r.last4 === '4821');
  r = p('Credit limit Rs 1,00,000, available limit Rs 87,654.33 on card XX4821');
  ck('with the credit limit in the message the parser works it out itself', r.outstanding === 12345.67 && r.creditLimit === 100000);

  section('Cards: messages that are not a card balance');
  ck('an OTP message', p('123456 is your OTP for HDFC credit card payment. Do not share.') === null);
  ck('plain chat', p('Hi, are we meeting tomorrow at 5?') === null);
  ck('an advert with no figure of that kind', p('Pre-approved personal loan of Rs 5,00,000 for you. Apply now!') === null);
  ck('empty and missing text', p('') === null && p(undefined) === null && p(null) === null);
  ck('a date alone is not a balance', p('Your appointment is on 05-Nov-26') === null);
  r = p('Rs 500 debited from A/c XX1234 on 25-10-26. Ref 998877665544');
  ck('a debit alert with no balance in it', r === null);

  section('Cards: this stays a parser - nothing about SMS permission, and the old parsers still behave');
  const old = parseFinancialSms('Rs 450.00 debited from A/c XX1234 on 25-10-26 to SWIGGY. Avl Bal Rs.5,000.00', 'HDFCBK', NOW);
  ck('the expense parser still reads a debit and ignores the balance', old && old.amount === 450 && old.type === 'spend');
  ck('the result holds figures and dates only', r === null && Object.keys(p('Total Amt Due Rs.100 due on 05-Nov-26')).sort().join() === 'asOf,available,availableLimit,bank,creditLimit,dueDate,kind,last4,minDue,outstanding');
}
