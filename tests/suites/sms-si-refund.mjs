import { parseFinancialSms, looksLikeUrl } from '../../src/sms.js';
import { relation, tidyReview, isMandateNotice } from '../../src/smsPairing.js';
import { capturedPlan } from '../../src/smsCapture.js';
import { findRefundTarget, linkRefunds, syncRefundCategories, isRefundCredit } from '../../src/expenseSmart.js';

const T = (h, m = 0) => new Date(2026, 10, 11, h, m).getTime();
const msg = (id, body, h, m = 0, sender = 'AX-AXISBK-S') => ({ id, body, sender, receivedAt: T(h, m) });

export async function run({ ck, section }) {
  section('Bank messages: a web link is never the payee');
  const si = parseFinancialSms('Rs 1999 debited towards SI. Manage at https://www.sihub.in/managesi/axisbank W', 'AX-AXISBK-S', new Date(T(10)));
  ck('the link in a standing-instruction notice is not read as the name', !!si && !looksLikeUrl(si.party) && !/sihub|https|www/i.test(si.party));
  ck('links of every kind are recognised, shop names are not', looksLikeUrl('https://www.sihub.in/managesi/axisbank') && looksLikeUrl('www.hdfc.bank.in') && looksLikeUrl('bit.ly/x1') && !looksLikeUrl('Big Bazaar') && !looksLikeUrl('GOOGLEPLAY'));
  const named = parseFinancialSms('Rs 499 debited from A/c XX1234 to SWIGGY on 11-11-26. Details: https://axis.bank.in/t/abc', 'AX-AXISBK-S', new Date(T(10)));
  ck('a real shop before a link is still the payee', named?.party === 'SWIGGY');

  section('Bank messages: an advance notice is not a payment');
  ck('"scheduled on" and "pre-debit" notices are skipped', !parseFinancialSms('Your SI of INR 1999 for GOOGLEPLAY on Axis Bank Card XX7937 is scheduled on 12-11-26. To manage visit https://www.sihub.in/managesi/axisbank', 'AX-AXISBK-S', new Date(T(9)))
    && !parseFinancialSms('Pre-debit notification: INR 1999 for GOOGLEPLAY on your Axis Bank Credit Card XX7937 on 12-11-26.', 'AX-AXISBK-S', new Date(T(9))));

  section('Bank messages: one recurring card charge, told by the card alert and the SI notice, is ONE entry');
  const card = 'Spent INR 1999 On GOOGLEPLAY With Axis Bank Credit Card XX7937 on 11-11-26. Avl Lmt INR 48001';
  const notice = 'INR 1999.00 debited towards SI on 11-11-26. To manage SI visit https://www.sihub.in/managesi/axisbank W';
  const plan = capturedPlan([msg('a', card, 10, 2), msg('b', notice, 10, 3)], []);
  ck('the two messages become one entry', plan.rows.length === 1, JSON.stringify(plan.rows.map((r) => r.party)));
  ck('...keeping the card alert\'s shop, card and digits', plan.rows[0]?.party === 'GOOGLEPLAY' && plan.rows[0]?.mode === 'Credit Card' && plan.rows[0]?.accountLast4 === '7937' && plan.rows[0]?.smsKeys?.length === 2);
  const reverse = capturedPlan([msg('b', notice, 9, 58), msg('a', card, 10, 2)], []);
  ck('...in either order', reverse.rows.length === 1 && reverse.rows[0].party === 'GOOGLEPLAY');
  const p1 = parseFinancialSms(card, 'AX-AXISBK-S', new Date(T(10))); const p2 = parseFinancialSms(notice, 'AX-AXISBK-S', new Date(T(10)));
  ck('the notice is recognised as a standing instruction, the card alert is not', isMandateNotice(p2) && !isMandateNotice(p1));
  ck('a notice naming another shop is not paired', relation({ ...p1 }, { ...p2, party: 'NETFLIX' }) === null);
  ck('a different amount, or two days apart, is not paired', relation(p1, { ...p2, amount: 199 }) === null && relation(p1, { ...p2, at: new Date(T(10) + 2 * 86400000).toISOString() }) === null);
  ck('two ordinary purchases of the same amount stay two', capturedPlan([msg('c', 'Spent INR 1999 On MYNTRA With Axis Bank Credit Card XX7937 on 11-11-26', 10), msg('d', card, 11)], []).rows.length === 2);

  section('Bank messages: the pair already waiting in the review list is tidied when it opens');
  const waitingCard = { id: 'w1', type: 'spend', amount: 1999, party: 'GOOGLEPLAY', mode: 'Credit Card', accountLast4: '7937', source: 'sms', sender: 'AX-AXISBK-S', needsReview: true, at: new Date(T(10)).toISOString(), raw: card, smsKey: 'k1' };
  const waitingSi = { id: 'w2', type: 'spend', amount: 1999, party: 'https://www.sihub.in/managesi/axisbank W', mode: 'Bank', accountLast4: null, source: 'sms', sender: 'AX-AXISBK-S', needsReview: true, at: new Date(T(10, 1)).toISOString(), raw: notice, smsKey: 'k2' };
  const upi = { id: 'w3', type: 'income', amount: 552, party: '10-2@ybl', mode: 'UPI', source: 'sms', needsReview: true, at: new Date(T(9)).toISOString(), raw: 'Rs 552 credited by 10-2@ybl', smsKey: 'k3' };
  const tidy = tidyReview([waitingCard, waitingSi, upi]);
  ck('the two waiting rows of your screenshot become one GOOGLEPLAY entry; the others stay', tidy.changed && tidy.txns.length === 2 && tidy.txns.find((x) => x.id === 'w1')?.party === 'GOOGLEPLAY' && !tidy.txns.some((x) => x.id === 'w2'));

  section('Refunds: an out-of-stock refund reduces its payment, even while the payment waits for review');
  const buy = { id: 'p1', type: 'spend', amount: 1450, party: 'AMAZON', mode: 'UPI', source: 'sms', needsReview: true, isExpense: true, at: new Date(T(9)).toISOString(), raw: 'Rs 1450 debited to AMAZON', smsKey: 'p' };
  const refund = parseFinancialSms('Rs 450.00 credited to your A/c XX1234 on 11-11-26 as refund from AMAZON for order cancelled - item out of stock', 'AX-AXISBK-S', new Date(T(15)));
  ck('a refund message is money back, recognised as a refund', refund?.type === 'income' && isRefundCredit(refund));
  ck('it finds its payment while that payment still waits for review (only when asked to)', findRefundTarget([buy], refund, { waiting: true })?.id === 'p1' && findRefundTarget([buy], refund) === null);
  const linked = linkRefunds([buy, { ...refund, needsReview: true }]);
  const r = linked.find((x) => x.refundOf);
  ck('linked as a negative spend of that payment (a partial refund: 450 of 1450), not as income', !!r && r.type === 'spend' && r.amount === -450 && r.refundOf === 'p1' && r.isExpense === true);
  const saved = syncRefundCategories(linked.map((x) => (x.id === 'p1' ? { ...x, category: 'Shopping', main: 'Wants', needsReview: false } : x)));
  ck('when the payment is saved with a category, the refund takes it, so Shopping goes down by 450', saved.find((x) => x.refundOf)?.category === 'Shopping' && saved.find((x) => x.refundOf)?.main === 'Wants');
  ck('a refund given its own category keeps it; nothing to change returns the same list', syncRefundCategories([{ id: 'p1', category: 'Shopping' }, { id: 'r', refundOf: 'p1', category: 'Gifts' }])[1].category === 'Gifts' && syncRefundCategories(saved) === saved);
  const early = capturedPlan([msg('r', 'Rs 1450.00 credited to your A/c XX1234 on 11-11-26 as refund from AMAZON, item out of stock', 15), msg('p', 'Rs 1450.00 debited from A/c XX1234 to AMAZON on 11-11-26', 9)], []);
  ck('a refund read before its purchase in the same batch is linked too', early.rows.length === 2 && early.rows.some((x) => x.refundOf && x.amount === -1450));
  ck('an unrelated credit is not taken as a refund', !linkRefunds([buy, { ...upi }]).some((x) => x.refundOf));
}
