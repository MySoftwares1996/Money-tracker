import fs from 'node:fs';
import { buildSplitRows, partsFromGroup, spreadParts, addMonthsTo, firstOfNextMonth, moveToNextMonth, moveBack, nearMonthEnd, splitProblem } from '../../src/expenseSplit.js';
import { accountSummaries, ALL_MONTHS, scopeToMonth } from '../../src/expenseFilter.js';

const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const mk = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

export async function run({ ck, section }) {
  section('Daily Expenses: a split by dates, across months');
  const at = new Date(2027, 0, 31, 10).toISOString();
  ck('the same day n months on (31 Jan + 1 month is 28 Feb)', mk(addMonthsTo(at, 1)) === '2027-02' && new Date(addMonthsTo(at, 1)).getDate() === 28 && mk(addMonthsTo(at, 12)) === '2028-01');
  const ps = spreadParts(12000, 12, at, { category: 'Insurance', main: 'Needs' });
  ck('spread over 12 months: 12 equal parts, one a month, adding up exactly', ps.length === 12 && ps.every((p) => p.amount === '1000' && p.category === 'Insurance') && !ps[0].at && mk(ps[11].at) === '2027-12' && splitProblem(12000, ps, Number) === null);
  ck('odd paise go to the first parts; under 2 or over 60 months, or no amount: nothing', spreadParts(100, 3, at).map((p) => p.amount).join() === '33.34,33.33,33.33' && spreadParts(100, 1, at).length === 0 && spreadParts(0, 3, at).length === 0 && spreadParts(100, 61, at).length === 0);
  const rows = buildSplitRows({ id: 'a', type: 'spend', at, account: 'sbi' }, ps, { total: 12000, splitId: 'S' });
  ck('each saved part keeps its own date, so each month counts its share', rows.length === 12 && mk(rows[0].at) === '2027-01' && mk(rows[5].at) === '2027-06' && scopeToMonth(rows, '2027-06').length === 1);
  ck('the bank balance today has the whole payment out (all the parts count in "today")', accountSummaries([{ id: 'sbi', opening: 20000 }], rows, ALL_MONTHS)[0].balance === 8000);
  ck('editing a split brings back each part\'s own date', partsFromGroup(rows)[3].at === rows[3].at && !('at' in partsFromGroup(rows)[0]));

  section('Daily Expenses: a month-end payment counted in next month');
  const x = { id: 'r', type: 'spend', amount: 15000, at: new Date(2027, 0, 30, 18).toISOString(), party: 'Rent' };
  const moved = moveToNextMonth(x);
  ck('moved: it counts in next month (dated the 1st) and keeps the day it was paid', mk(moved.at) === '2027-02' && new Date(moved.at).getDate() === 1 && moved.paidAt === x.at && mk(firstOfNextMonth(x.at)) === '2027-02');
  ck('moving twice changes nothing more; moving back puts the real date back', moveToNextMonth(moved).at === moved.at && moveBack(moved).at === x.at && !('paidAt' in moveBack(moved)) && moveBack(x) === x);
  ck('the month-end card shows in the last 3 days', nearMonthEnd(new Date(2027, 0, 29)) && nearMonthEnd(new Date(2027, 0, 31)) && !nearMonthEnd(new Date(2027, 0, 28)) && nearMonthEnd(new Date(2027, 1, 26)));
  const add = src('src/screens/AddTransaction.js'); const exp = src('src/screens/Expenses.js');
  ck('Add expense: a date on each part, Spread over months, and Count in month', /<DateTimeField label=\{tr\('Date'\)\} mode="date" value=\{p\.at \|\| at\}/.test(add) && /spreadParts\(parseAmount(?:Input|Expr)\(amount\), spreadN, at/.test(add) && /<CountMonthPick at=\{at\} paidAt=\{paidAt\} onChange=\{countIn\}/.test(add) && /if \(paidAt && type !== 'transfer'\) row\.paidAt = paidAt; else delete row\.paidAt;/.test(add));
  ck('Daily Expenses: the Month end card moves an entry; a moved one says when it was paid', /<MoreRow[^>]*title="Month end"/.test(exp) && /moveToNextMonth\(y\)/.test(exp) && /Paid on \{date\} · counted in this month/.test(exp));
}
