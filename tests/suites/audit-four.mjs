import fs from 'node:fs';
import { appliedCount } from '../../src/smsCapture.js';
const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const MSG = { body: 'Sent Rs.242.00 From HDFC Bank A/C *0985 To Southern Power Telangana On 05/11/26 Ref 312345678901', address: 'AD-HDFCBK-S', date: Date.now() - 60000 };
const db = () => ({ expenses: { txns: [], accounts: [] }, settings: { smsFrom: '2020-01-01' } });

export async function run({ ck, section }) {
  section('Audit four: SMS read counts, waiting reads, backup and category page');
  // The store runs the update on the next render: the count must be read after it has run (it was 0 before).
  let state = db();
  const later = (fn) => setTimeout(() => { state = fn(state); }, 20);
  const n = await appliedCount(later, [MSG]);
  ck('a read whose update runs later still reports the entries it added', n === 1 && state.expenses.txns.length === 1);
  const never = await appliedCount(() => {}, [MSG], 50);
  ck('an update that never runs (screen gone) reports 0 instead of waiting for ever', never === 0);
  const now = await appliedCount((fn) => { state = fn(db()); }, [MSG]);
  ck('an update that runs at once is counted too', now === 1);

  const sms = src('src/smsCapture.js');
  ck('a second read waits for the one running when asked to (wait / interactive), others skip', /while \(current\)/.test(sms) && /if \(!wait && !interactive\) return 0/.test(sms) && /await current\.catch/.test(sms));
  ck('an interactive read lets its error through', /if \(interactive\) throw e/.test(sms));
  const ex = src('src/screens/Expenses.js');
  ck('"Read messages now" is interactive; switching capture on waits for the quick check', /smsWindowSeconds\(smsFrom\), \{ interactive: true \}\)/.test(ex) && /smsWindowSeconds\(smsFrom\), \{ wait: true \}\)/.test(ex));
  ck('the category page starts fresh for each category', /<CategoryDetailBody key=\{catDrill\}/.test(ex));
  ck('a backup setting that cannot be saved is reported', /catch \(e\) \{ quiet\('BackupSheet'\)\(e\); alertTr\('Could not save'/.test(src('src/BackupSheet.js')));
  const app = src('App.js');
  ck('the backup run after returning to the app is cleared with the screen and not stacked', /clearTimeout\(back\); back = setTimeout\(run, 2500\)/.test(app) && /clearTimeout\(back\); sub\.remove\(\)/.test(app));
}
