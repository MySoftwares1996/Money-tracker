import { parseFinancialSms, isDuplicate, isAlreadyImported, isReminderSms } from '../../src/sms.js';

export async function run({ ck, section }) {
  const RX = new Date('2026-09-20T14:30:00');

  section('Paste a message: real bank formats');
  const a = parseFinancialSms('Dear Customer, Avl Bal Rs.45,230.18 in A/c XX4417. Rs.850.00 debited on 19-09-26 towards SWIGGY via UPI. -HDFC Bank', 'HDFCBK', RX);
  ck('amount is the txn, not the balance', a.amount === 850, `got ${a?.amount}`);
  ck('classified as spend', a.type === 'spend');
  ck('card last4 captured', a.accountLast4 === '4417');
  ck('date comes from the message', a.at.slice(0, 10) === '2026-09-19');

  const b = parseFinancialSms('INR 75,000.00 credited to A/c XX1234 on 01-09-2026 being SALARY. Avl Bal INR 92,110.55 Cr. -ICICI', 'ICICIB', RX);
  ck('salary is income despite "Cr" in balance line', b.type === 'income');

  ck('OTP ignored', parseFinancialSms('Your OTP is 445566. Do not share.', 'VM-OTP', RX) === null);

  section('Paste a message: loan and marketing rejected');
  for (const [name, body] of [
    ['pre-approved loan', 'Congratulations! Eligible for a PRE-APPROVED personal loan of Rs 5,00,000. Amount credited within 24 hours. Apply now!'],
    ['credit limit offer', 'Your credit card limit can be increased to Rs 2,50,000. Click here to apply. T&C apply.'],
    ['cashback marketing', 'Get flat 20% off! Rs 500 cashback offer credited on your first order. Book now!'],
    ['EMI advert', 'Instant loan up to Rs 10,00,000 with EMI starting Rs 2,499. Lowest interest rate.'],
  ]) ck('ignored: ' + name, parseFinancialSms(body, 'AD-BANK', RX) === null);

  ck('genuine debit still parses', parseFinancialSms('Rs.1,250.00 debited from A/c XX4417 on 20-09-26 to SWIGGY via UPI', 'HDFCBK', RX)?.amount === 1250);

  section('Paste a message: duplicate detection');
  const base = { source: 'sms', amount: 50, type: 'spend', party: 'zomato', accountLast4: '4417', at: '2026-09-20T13:00:00.000Z' };
  ck('true duplicate caught', isDuplicate([base], { ...base, at: '2026-09-20T13:05:00.000Z' }));
  ck('same amount 4h later is not a duplicate', !isDuplicate([base], { ...base, at: '2026-09-20T17:00:00.000Z' }));
  ck('different payee is not a duplicate', !isDuplicate([base], { ...base, party: 'blinkit', accountLast4: null, at: '2026-09-20T13:05:00.000Z' }));
  ck('same card, different payee is not a duplicate', !isDuplicate([base], { ...base, party: 'chai stall', at: '2026-09-20T13:05:00.000Z' }));
  ck('same card, payee unknown on one side is a duplicate', isDuplicate([base], { ...base, party: 'Unknown', at: '2026-09-20T13:05:00.000Z' }));
  const reread = { ...base, smsKey: 'K-50' };
  ck('...and the same message pasted again is still caught after its payee was renamed', isAlreadyImported([{ ...reread, party: 'Lunch' }], reread));

  section('Paste a message: bills, dues and failed payments are not transactions');
  const NOT = {
    'credit card bill due': 'Your HDFC Credit Card statement is generated. Total amount due Rs.12,450.00, minimum amount due Rs.620.00 by 25-10-26. Pay now to avoid late fee.',
    'electricity bill reminder': 'Dear customer, your electricity bill of Rs.1,240 is due on 12-Oct-26. Kindly pay before the due date to avoid disconnection.',
    'upcoming auto-debit': 'Your SIP of Rs.5,000 will be debited from A/c XX4417 on 05-Oct-26. Maintain sufficient balance.',
    'e-mandate notice': 'E-mandate: Rs.499.00 will be auto-debited on 03-Oct-26 towards NETFLIX. Reply STOP to cancel.',
    'UPI collect request': 'ZOMATO has requested money Rs.350.00 from you on UPI. Approve the request in your UPI app.',
    'failed UPI payment': 'Your UPI payment of Rs.850.00 to SWIGGY has failed. Amount debited, if any, will be refunded in 3-5 days.',
    'declined card transaction': 'Your transaction of Rs.2,100 at AMAZON on card XX1234 was declined due to insufficient balance.',
    'recharge reminder': 'Your Jio plan expires today. Recharge now with Rs.299 and keep enjoying. Ignore if already paid.',
  };
  for (const [name, body] of Object.entries(NOT)) ck(`not recorded: ${name}`, parseFinancialSms(body, 'AD-TEST', new Date()) === null && isReminderSms(body));

  section('Paste a message: real transactions that mention bills still record');
  const OK = {
    'bill payment debit': 'Rs.1,236.00 debited from A/c XX4417 on 03-10-26 towards AIRTEL BILL PAYMENT via UPI. Avl Bal Rs.45,230.18. -HDFC Bank',
    'electricity bill paid': 'Rs 1,240.00 paid to BESCOM for electricity bill on 02-10-26 using card XX1234. Thank you.',
    'card bill payment received': 'Payment of Rs.12,450.00 received towards your HDFC Credit Card XX1234 on 03-10-26. Thank you for the payment.',
    'salary credit': 'Rs.85,000.00 credited to A/c XX4417 on 01-10-26 by NEFT SALARY. Avl Bal Rs.1,20,000.00.',
  };
  for (const [name, body] of Object.entries(OK)) ck(`still recorded: ${name}`, parseFinancialSms(body, 'HDFCBK', new Date()) !== null && !isReminderSms(body));
}

export async function runExtra({ ck, section }) {
  const { parseFinancialSms, isAlreadyImported } = await import('../../src/sms.js');
  section('Paste a message: a transaction equal to the balance is still read');
  const same = parseFinancialSms('Rs 500.00 debited from a/c XX1234 on 03-10-26 to SWIGGY. Avl Bal Rs 500.00', 'VM-HDFCBK', new Date(2026, 9, 3, 12, 0));
  ck('the amount is found even though the balance is the same figure', same && same.amount === 500);
  const two = parseFinancialSms('Rs 1,250.00 spent on card XX9876 at AMAZON. Avl Bal Rs 8,000.00', 'AD-ICICIB', new Date(2026, 9, 3, 12, 0));
  ck('the balance is still left out when it differs', two && two.amount === 1250);

  section('Paste a message: an impossible date in the message falls back to when it arrived');
  const got = new Date(2026, 9, 3, 9, 30);
  const bad = parseFinancialSms('Rs 300 debited from a/c XX1234 on 31-09-26 to ZOMATO', 'VM-HDFCBK', got);
  ck('31 September is not turned into 1 October', bad && new Date(bad.at).getTime() === got.getTime());
  const good = parseFinancialSms('Rs 300 debited from a/c XX1234 on 30-09-26 to ZOMATO', 'VM-HDFCBK', got);
  ck('a real date in the message is still used', good && new Date(good.at).getDate() === 30 && new Date(good.at).getMonth() === 8);

  section('Paste a message: a message already saved is recognised after its row was edited');
  const row = parseFinancialSms('Rs 450.00 debited from a/c XX1234 on 03-10-26 to SWIGGY via UPI', 'VM-HDFCBK', new Date(2026, 9, 3, 13, 0));
  const reviewed = { ...row, party: 'Swiggy dinner', amount: 445, needsReview: false };    // corrected while reviewing
  ck('pasting the same message again is recognised by its fingerprint', isAlreadyImported([reviewed], { ...row }));
  ck('a different message is not', !isAlreadyImported([reviewed], parseFinancialSms('Rs 99.00 debited from a/c XX1234 to UBER', 'VM-HDFCBK', new Date(2026, 9, 3, 18, 0))));

  section('HDFC credit card "Txn Rs." alerts are expenses');
  const cc = 'Txn Rs.7565.52\nOn HDFC Bank Card 8691\nAt RATNADEEPVIKRAMPURI@ybl\nby UPI 636420299867\nOn 04-10\nNot You?\nCall 18002586161/SMS BLOCK CC 8691 to 7308080808';
  const ccRow = parseFinancialSms(cc, 'JD-HDFCBK-S', new Date(2026, 9, 4, 14, 0));
  ck('as a spend of 7,565.52', ccRow && ccRow.type === 'spend' && ccRow.amount === 7565.52, JSON.stringify(ccRow));
  ck('the payment mode is the credit card, not UPI', ccRow?.mode === 'Credit Card', ccRow?.mode);
  ck('paid to the UPI payee', /ratnadeep/i.test(ccRow?.party || ''), ccRow?.party);
  ck('a statement notice is still not a transaction', !parseFinancialSms('Statement Generated:\nFor HDFC Bank Credit Card XX8691.\nView: https://x.in/a\nPay: https://x.in/b', 'AD-HDFCBK-S', new Date(2026, 9, 4, 14, 0)));
}
