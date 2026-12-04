import { firstRunView } from '../../src/firstRun.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);
  section('Home: first-run checklist');
  const none = firstRunView({ accounts: 0, entries: 0, hasBudget: false, backedUp: false });
  ck(none.show && none.left === 4 && none.done === 0, 'a new app shows all four steps');
  const some = firstRunView({ accounts: 2, entries: 5, hasBudget: false, backedUp: false });
  ck(some.done === 2 && some.steps.find((s) => s.key === 'budget').done === false, 'two steps done, budget still open');
  ck(!firstRunView({ accounts: 1, entries: 1, hasBudget: true, backedUp: true }).show, 'all done: the card goes away');
  ck(!firstRunView({}, true).show, 'closed by the owner: the card stays away');
  ck(firstRunView(null).left === 4, 'no data does not crash');
}
