import { isAhead } from '../../src/dayAhead.js';
import { isFuture } from '../../src/expensePlus.js';
import { countState } from '../../src/txnWhereCore.js';
import { monthDetail } from '../../src/monthDetail.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('An entry dated today counts today');
  const now = new Date(2026, 11, 1, 8, 0);
  const at = (d, h) => new Date(2026, 11, d, h, 0).toISOString();
  ck(!isAhead(at(1, 9), now), '9 am today is not ahead at 8 am');
  ck(!isAhead(at(1, 23), now), 'late tonight is not ahead either');
  ck(isAhead(at(2, 0), now), 'tomorrow is ahead');
  ck(!isFuture({ at: at(1, 9) }, now), 'isFuture follows the day');
  ck(countState({ type: 'spend', at: at(1, 9), isExpense: true }, now.getTime()).state === 'counted', 'a bill moved to the 1st counts on the 1st');
  ck(countState({ type: 'spend', at: at(3, 9), isExpense: true }, now.getTime()).state === 'planned', 'a later day is planned');
  const moved = [{ id: 'm', type: 'spend', isExpense: true, amount: 1300.84, at: at(1, 9), category: 'House', needsReview: false }, { id: 'n', type: 'spend', isExpense: true, amount: 50, at: at(4, 9), category: 'House', needsReview: false }];
  ck(monthDetail(moved, '2026-12', now).spent === 1300.84, 'the month detail counts today\'s and leaves later days out');
}
