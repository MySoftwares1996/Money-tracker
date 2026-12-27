import { tidyReview, reconcile, relation, cardIssuer, cardPaymentRow } from '../../src/smsPairing.js';

export async function run({ ck, section }) {
  section('One card bill payment told by three messages is one entry');
  const T = (m) => new Date(2026, 11, 26, 9, m).toISOString();
  const acc = [{ id: 'hd', name: 'HDFC Bank AC', last4: '0985' }];
  const card = { id: 'c', type: 'transfer', kind: 'cardpay', cardPay: true, party: 'Payment to SBI Card Credit Card', mode: 'Credit Card', amount: 14053.75, tags: ['card payment'], needsReview: true, source: 'sms', smsKeys: ['k1'], at: T(5) };
  const bank = { id: 'b', type: 'spend', party: 'SBI Cards', mode: 'UPI', accountLast4: '0985', amount: 14053.75, needsReview: true, source: 'sms', smsKey: 'k2', raw: 'Sent Rs.14053.75 From HDFC Bank A/C *0985 To SBI Cards On 26/12/26', sender: 'AX-HDFCBK-S', at: T(1) };
  const note = { id: 'n', type: 'spend', party: 'VM-SBICRD-S', mode: 'Credit Card', amount: 14053.75, needsReview: true, source: 'sms', smsKey: 'k3', raw: 'Your payment is being processed', at: T(7) };
  const zepto = { id: 'z', type: 'spend', party: 'Zepto', amount: 988, needsReview: true, source: 'sms', at: T(2) };

  ck('the card bank is read from the payment ("SBI Card")', cardIssuer(card) === 'SBI Card' && cardIssuer({ party: 'HDFC Bank AC → SBI Card' }) === 'SBI Card');
  ck('"To SBI Cards" is the debit that paid the SBI card', relation(card, bank) === 'cardpay');
  ck('SBI Card\'s own extra note (no shop, from VM-SBICRD-S) is the same payment', relation(card, note) === 'cardnote');
  const r = tidyReview([note, bank, card, zepto], acc);
  const pay = r.txns.find((x) => x.type === 'transfer');
  ck('waiting for review: the three become one card payment, other entries stay', r.changed && r.txns.length === 2 && !!pay && r.txns.some((x) => x.id === 'z'));
  ck('the payment goes from the bank account to the card and remembers all three messages', pay.party === 'HDFC Bank AC → SBI Card Credit Card' && ['k1', 'k2', 'k3'].every((k) => pay.smsKeys.includes(k)));

  const apply = (ex, p) => [...ex.filter((x) => !p.drops.has(x.id)).map((x) => (p.patches[x.id] ? { ...x, ...p.patches[x.id] } : x)), ...p.rows.map((x) => ({ ...x, needsReview: true, source: 'sms' }))];
  const card0 = { id: 'c9', type: 'transfer', kind: 'cardpay', party: 'SBI Card Credit Card', mode: 'Credit Card', amount: 14053.75, tags: ['card payment'], smsKey: 'k1', source: 'sms', at: T(5) };
  for (const order of [[bank, card0, note], [note, card0, bank], [card0, note, bank]]) {
    let db = [];
    for (const c of order) db = apply(db, reconcile([c], db, { accounts: acc }));
    ck(`arriving one by one (${order.map((x) => x.id).join(', ')}): one entry`, db.length === 1 && db[0].type === 'transfer');
  }
  // Once saved, a late note about it is not added again.
  const saved = { ...pay, needsReview: false };
  ck('a late note about a saved payment is skipped', reconcile([{ ...note, id: 'late' }], [saved], { accounts: acc }).rows.length === 0);

  section('...and nothing real is swallowed');
  const amazon = { id: 'a', type: 'spend', party: 'Amazon', mode: 'Credit Card', amount: 14053.75, needsReview: true, source: 'sms', raw: 'Rs.14053.75 spent on your SBI Card ending 6909 at Amazon', sender: 'VM-SBICRD-S', at: T(9) };
  ck('a purchase ON the SBI card of the same amount stays a purchase', relation(card, amazon) === null);
  const hdfcNote = { ...note, id: 'h', party: 'AX-HDFCBK-S' };
  ck('a note from another bank is not folded in', relation(card, hdfcNote) === null);
  ck('a different amount is not folded in', relation(card, { ...note, amount: 500 }) === null);
  ck('days later (over 3 days) is not folded in', relation(card, { ...note, at: new Date(2026, 11, 30, 12).toISOString() }) === null);
  ck('the card title never reads "Payment to Payment to"', cardPaymentRow({ ...card, party: 'Payment to HDFC Credit Card' }, bank, acc).party === 'HDFC Bank AC → HDFC Credit Card');
}
