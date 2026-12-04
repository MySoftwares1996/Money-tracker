import { parseFinancialSms } from '../../src/sms.js';

/**
 * Formats taken from the real alert templates the major Indian banks send.
 * Each case records what a person reading the SMS would write down.
 */
export const REAL = [
  // HDFC UPI: multi-line, "Sent" not "sent to", and "From HDFC Bank" appears
  // BEFORE the payee - the old parser took the bank as the merchant.
  { name: 'HDFC UPI sent', sender: 'VM-HDFCBK',
    body: 'Sent Rs.500.00\nFrom HDFC Bank A/C *1234\nTo ZOMATO\nOn 21/09/26\nRef 123456789012\nNot You?\nCall 18002586161/SMS BLOCK UPI to 7308080808',
    expect: { type: 'spend', amount: 500, party: /zomato/i } },

  // SBI UPI: NO currency marker at all ("debited by 250.0").
  { name: 'SBI UPI debit', sender: 'JD-SBIUPI',
    body: 'Dear UPI user A/C X1234 debited by 250.0 on date 21Sep26 trf to SWIGGY Refno 123456789012. If not u? call 1800111109. -SBI',
    expect: { type: 'spend', amount: 250, party: /swiggy/i } },

  { name: 'SBI UPI credit', sender: 'JD-SBIUPI',
    body: 'Dear SBI UPI User, ur A/cX1234 credited by Rs1000 on 21Sep26 by  (Ref no 123456789012)',
    expect: { type: 'income', amount: 1000 } },

  // A real credit that carries a safety warning mentioning OTP. The old rule
  // rejected ANY message containing the word "OTP", losing this salary.
  { name: 'salary with an OTP safety warning', sender: 'VM-HDFCBK',
    body: 'Rs.75,000.00 credited to A/c XX1234 on 01-09-26 by NEFT from ACME CORP. Avl Bal Rs.92,110.55. Never share your OTP, PIN or CVV with anyone. -HDFC Bank',
    expect: { type: 'income', amount: 75000, party: /acme/i } },

  { name: 'ICICI debit, payee before "credited"', sender: 'AD-ICICIB',
    body: 'ICICI Bank Acct XX123 debited for Rs 1,250.00 on 21-Sep-26; AMAZON credited. UPI:123456789012. Call 18002662 for dispute.',
    expect: { type: 'spend', amount: 1250, party: /amazon/i } },

  { name: 'Axis UPI, payee in the UPI path', sender: 'AX-AXISBK',
    body: 'INR 350.00 debited\nA/c no. XX1234\n21-09-26, 14:32:11\nUPI/P2M/123456789012/SWIGGY\nNot you? SMS BLOCKUPI Cust ID to 919951860002\nAxis Bank',
    expect: { type: 'spend', amount: 350, party: /swiggy/i } },

  { name: 'Kotak UPI to a VPA', sender: 'VK-KOTAKB',
    body: 'Sent Rs.199.00 from Kotak Bank AC X1234 to paytmqr@paytm on 21-09-26.UPI Ref 123456789012. Not you, https://kotak.com/KBANKT/Fraud',
    expect: { type: 'spend', amount: 199, party: /paytm/i } },

  { name: 'HDFC credit card spend', sender: 'VM-HDFCBK',
    body: 'Spent Rs.2,499 On HDFC Bank Card 1234 At AMAZON On 2026-09-21:14:32:11 Not You? To Block+Reissue Call 18002586161',
    expect: { type: 'spend', amount: 2499, party: /amazon/i } },

  { name: 'card alert worded "Thank you for using your card"', sender: 'VM-AXISBK',
    body: 'Thank you for using your Axis Bank Credit Card ending 1234 for Rs.3,500.00 at BIGBASKET on 21-09-26. Not you? Call 18001035577',
    expect: { type: 'spend', amount: 3500, party: /bigbasket/i } },

  { name: 'currency glued to amount (Rs500)', sender: 'VM-HDFCBK',
    body: 'Rs500 debited from A/c XX1234 to FLIPKART on 21-09-26.',
    expect: { type: 'spend', amount: 500, party: /flipkart/i } },
];

/** Messages that must NOT become transactions. */
export const REJECT = [
  { name: 'a real OTP that mentions an amount', body: '123456 is your OTP for txn of Rs.2,499.00 at AMAZON. Valid for 10 mins. Do not share. -HDFC' },
  { name: 'OTP in "OTP is 1234" form', body: 'Your OTP is 884213 for payment of Rs 500 to SWIGGY. Do not share this with anyone.' },
  { name: 'pre-approved loan', body: 'Congratulations! You are eligible for a PRE-APPROVED personal loan of Rs 5,00,000. Amount credited within 24 hours. Apply now!' },
  { name: 'credit limit offer', body: 'Your credit card limit can be increased to Rs 2,50,000. Click here to apply. T&C apply.' },
  { name: 'Airtel overdue-bill reminder (says "already paid")', body: 'IMPORTANT! The services of your Airtel Black ID 10101022843692 are already suspended and will be discontinued on 13-NOV-2026 as the bill of Rs. 1636.16 is overdue. Please pay via i.airtel.in/blackpaybills . Ignore if already paid.' },
  { name: 'cashback marketing', body: 'Get flat 20% off! Rs 500 cashback offer credited on your first order. Book now!' },
];

export async function run({ ck, section }) {
  const RX = new Date('2026-09-21T14:30:00');

  section('Paste a message: real bank templates are recorded correctly');
  for (const c of REAL) {
    const r = parseFinancialSms(c.body, c.sender, RX);
    if (!r) { ck(`${c.name}: recorded`, false, 'parser returned null'); continue; }
    ck(`${c.name}: type ${c.expect.type}`, r.type === c.expect.type, `got ${r.type}`);
    ck(`${c.name}: amount ${c.expect.amount}`, r.amount === c.expect.amount, `got ${r.amount}`);
    if (c.expect.party) ck(`${c.name}: payee`, c.expect.party.test(r.party), `got "${r.party}"`);
  }

  section('Paste a message: non-transactions are still rejected');
  for (const c of REJECT) {
    const r = parseFinancialSms(c.body, 'AD-X', RX);
    ck(`rejected: ${c.name}`, r === null, r ? `parsed as ${r.type} ${r.amount}` : '');
  }
}
