import { weekLine } from '../../src/weekLine.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);
  section('Home: weekly line');
  const now = new Date(2026, 10, 20, 12);
  const day = (back, amount, extra = {}) => ({ type: 'spend', amount, at: new Date(2026, 10, 20 - back, 9).toISOString(), ...extra });
  const w = weekLine([day(1, 1000), day(3, 500), day(8, 1800), day(20, 99999)], now);
  ck(w.thisWeek === 1500 && w.before === 1800 && w.kind === 'less' && w.diff === 300, 'less than the week before: ' + JSON.stringify(w));
  ck(weekLine([day(1, 900), day(9, 100)], now).kind === 'more', 'more than the week before');
  ck(weekLine([day(2, 100)], now).kind === 'first', 'nothing the week before: no comparison');
  ck(weekLine([], now).kind === 'none', 'no spends at all');
  ck(weekLine([day(1, 500, { isExpense: false }), day(1, 400, { needsReview: true })], now).kind === 'none', 'not-expenses and unreviewed ones are left out');
  ck(weekLine([day(1, 100), day(8, 100)], now).kind === 'same', 'the same');
}
