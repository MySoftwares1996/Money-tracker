import { nameWaitingRows, waitingVpa } from '../../src/expenseSmart.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);
  section('Bank messages to review: name the sender or receiver');
  const row = (id, party, extra = {}) => ({ id, party, needsReview: true, type: 'income', amount: 5000, raw: `Rs 5000 credited from ${party}`, ...extra });
  const txns = [row('a', '0365@superyes'), row('b', '0365@superyes'), row('c', 'other@ybl'), row('d', 'Ravi'), row('e', '0365@superyes', { needsReview: false })];
  ck(waitingVpa(txns[0]) === '0365@superyes', 'the UPI id is found in the message');
  const out = nameWaitingRows(txns, '0365@superyes', ' Asha ');
  ck(out[0].party === 'Asha' && out[1].party === 'Asha', 'every waiting row with that id gets the name');
  ck(out[2].party === 'other@ybl' && out[3].party === 'Ravi', 'other rows stay');
  ck(out[4].party === '0365@superyes', 'a saved entry is not touched');
  ck(nameWaitingRows(txns, '0365@superyes', '  ') === txns, 'an empty name changes nothing');
  ck(nameWaitingRows(txns, 'nobody@ybl', 'X') === txns, 'an id with no waiting row changes nothing');
}
