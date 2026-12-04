import fs from 'node:fs';
import { parseFinancialSms } from '../../src/sms.js';
import { capturedPlan, captureNow, captureStats } from '../../src/smsCapture.js';
import NativeTools from '../../modules/native-tools/index.js';
import { __setInbox, __setSmsQueue, __setSmsPermission } from '../stubs/native-tools.mjs';

const BODY = 'ICICI Bank Acc XX723 debited Rs. 5,068.70 on 29-Nov-26 InfoBIL*ONL*00126.Avl Bal Rs. 16,631.30.To dispute call 18002662 or SMS BLOCK 723 to 9215676766';
const at = new Date(2026, 10, 29, 8, 47);

export async function run({ ck, section }) {
  section('Bank SMS: the ICICI online bill debit from the owner\'s phone');
  const row = parseFinancialSms(BODY, 'BP-ICICIT-S', at);
  ck('it is read as a spend of 5,068.70 dated 29 Nov', row && row.type === 'spend' && row.amount === 5068.7 && new Date(row.at).getDate() === 29 && row.needsReview === true);
  ck('the payee is the merchant between the date and "Avl Bal" (InfoBIL), not the words after "To dispute call"', row && /^infobil/i.test(row.party) && !/dispute/i.test(row.party), row && row.party);
  const others = ['Rs.250 debited from A/c XX1234 on 01-11-26. To know more call 1800111. Avl bal Rs 100', 'Rs 100 spent at SWIGGY on 02-11-26. To report fraud SMS BLOCK 1234'];
  ck('an instruction after "To" is never the payee', others.every((b) => { const r = parseFinancialSms(b, 'HDFCBK', at); return r && !/^(know|report|dispute)$/i.test(r.party); }));
  ck('an ordinary "To NAME" payee is still read', parseFinancialSms('Sent Rs.30.00 from HDFC Bank A/c *0985 To Mir Shariyar Ali Khan On 26/11/26 Ref 633212345678', 'HDFCBK', at).party === 'Mir Shariyar Ali Khan');

  section('Bank SMS: what happens to every message is counted');
  const accounts = [{ id: 'cash', name: 'Cash', kind: 'cash' }, { id: 'icici', name: 'ICICI ••723', kind: 'bank', last4: '723' }];
  const t = at.getTime();
  const msgs = [{ id: '1', body: BODY, sender: 'BP-ICICIT-S', receivedAt: t }, { id: '2', body: 'Registration for ICICI Bank iMobile app has been initiated. If not done by you, call 1800 1080.', sender: 'BP-ICICIT-S', receivedAt: t - 900000 }];
  const first = capturedPlan(msgs, [], { accounts, now: t + 60000, from: new Date(2026, 10, 1).getTime() });
  ck('the money message becomes one entry waiting for review; the registration notice is counted as not a money message', first.rows.length === 1 && first.stats.new === 1 && first.stats.notMoney === 1 && first.stats.looked === 2);
  const again = capturedPlan(msgs, first.rows.map((r) => ({ ...r, needsReview: false })), { accounts, now: t + 60000, from: new Date(2026, 10, 1).getTime() });
  ck('a message already among the entries is counted as already in, so "Nothing new" can say so', again.rows.length === 0 && again.stats.already === 1);
  const gone = capturedPlan(msgs, [], { accounts, deleted: [first.rows[0].smsKey], now: t + 60000, from: new Date(2026, 10, 1).getTime() });
  ck('a message the person deleted earlier is counted as deleted', gone.rows.length === 0 && gone.stats.deleted === 1);

  section('Bank SMS: a read that never answers cannot block every later read');
  __setSmsPermission(true); __setInbox([]); __setSmsQueue([]);
  const real = NativeTools.getRecentSms;
  NativeTools.getRecentSms = () => new Promise(() => {});            // the phone never answers
  let saved = { settings: {}, expenses: { txns: [], accounts, deletedSms: [] } };
  const stuck = await captureNow((fn) => { saved = fn(saved); }, 3600, { timeoutMs: 40 });
  NativeTools.getRecentSms = real;
  __setInbox([msgs[0]]);
  const after = await captureNow((fn) => { saved = fn(saved); }, 3600);
  ck('the stuck read ends by itself and the next read works at once (it used to stay busy until the app was restarted)', stuck === 0 && after === 1 && saved.expenses.txns.length === 1);
  ck('Nothing new explains itself with the counts, and a failed read says so', /captureStats\(\)/.test(fs.readFileSync(new URL('../../src/screens/Expenses.js', import.meta.url), 'utf8')) && /messages looked at: \{already\} already in your entries/.test(fs.readFileSync(new URL('../../src/screens/Expenses.js', import.meta.url), 'utf8')) && captureStats() !== undefined);
}
