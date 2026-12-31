// Count in month: a payment can count in the month it was paid, the next month, or any month and year, on every day of the month
// and for split payments too. Its date moves to that month (the 1st of a later month, the last day of an earlier one) so every
// total, budget and report counts it there, and `paidAt` keeps the day it was really paid.
import { readFileSync } from 'node:fs';
import { countInMonth, countedMonth, changePaidDay, tidyPaidAt, buildSplitRows } from '../../src/expenseSplit.js';
import { findMatchingEntry } from '../../src/expenseCheck.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const mk = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

export async function run({ ck, section }) {
  section('Count in month: the dates');
  const paid = new Date(2026, 11, 31, 8, 50).toISOString();          // 31 Dec 2026, 8:50 am
  const next = countInMonth(paid, 2027, 0);
  ck('next month: dated 1 Jan 2027 and keeps the day it was paid', mk(next.at) === '2027-01' && new Date(next.at).getDate() === 1 && next.paidAt === paid);
  const later = countInMonth(paid, 2027, 2);
  ck('any later month and year: the 1st of that month', mk(later.at) === '2027-03' && new Date(later.at).getDate() === 1 && later.paidAt === paid);
  const earlier = countInMonth(new Date(2027, 0, 2, 10).toISOString(), 2026, 11);
  ck('an earlier month (December rent paid on 2 Jan): the last day of that month', mk(earlier.at) === '2026-12' && new Date(earlier.at).getDate() === 31);
  ck('February\'s last day is the 28th (or 29th)', new Date(countInMonth(paid, 2027, 1).at).getDate() === 1 && new Date(countInMonth(new Date(2027, 2, 3).toISOString(), 2027, 1).at).getDate() === 28 && new Date(countInMonth(new Date(2028, 2, 3).toISOString(), 2028, 1).at).getDate() === 29);
  const back = countInMonth(paid, 2026, 11);
  ck('the month it was paid puts the real date back, with no paidAt', back.at === paid && back.paidAt === null);
  ck('it works on any day of the month, not only the last days', mk(countInMonth(new Date(2026, 11, 5).toISOString(), 2027, 0).at) === '2027-01');
  ck('a broken date comes back as it was', countInMonth('soon', 2027, 0).paidAt === null);
  ck('the month it counts in', countedMonth(next.at).y === 2027 && countedMonth(next.at).m === 0);

  section('Count in month: changing the day it was paid');
  const moved = changePaidDay(new Date(2026, 11, 29, 9).toISOString(), next.at, next.paidAt);
  ck('a new day keeps it counted in the chosen month', mk(moved.at) === '2027-01' && new Date(moved.paidAt).getDate() === 29);
  const into = changePaidDay(new Date(2027, 0, 3, 9).toISOString(), next.at, next.paidAt);
  ck('a new day inside the chosen month: no longer moved', mk(into.at) === '2027-01' && into.paidAt === null && new Date(into.at).getDate() === 3);
  const plain = changePaidDay(paid, new Date(2026, 11, 1).toISOString(), null);
  ck('an entry that was not moved just takes the new day', plain.at === paid && plain.paidAt === null);

  section('Count in month: split payments');
  const base = { id: 'p', type: 'spend', amount: 826, at: next.at, paidAt: next.paidAt, party: 'Meesho' };
  const rows = tidyPaidAt(buildSplitRows(base, [{ amount: '393', category: 'House Expenses' }, { amount: '433', category: 'Dresses' }], { total: 826 }));
  ck('every part counts in the chosen month and keeps the day it was paid', rows.length === 2 && rows.every((r) => mk(r.at) === '2027-01' && r.paidAt === paid));
  const own = tidyPaidAt(buildSplitRows(base, [{ amount: '400' }, { amount: '426', at: new Date(2026, 11, 31, 9).toISOString() }], { total: 826 }));
  ck('a part given its own date in the paid month is not marked as moved', own[0].paidAt === paid && !('paidAt' in own[1]));

  section('Count in month: the same payment saved twice');
  const saved = [{ id: 's', type: 'spend', amount: 826, at: next.at, paidAt: paid }];
  ck('a moved entry is matched by the day it was paid (its bank message on 31 Dec)', findMatchingEntry(saved, { type: 'spend', amount: 826, at: paid })?.id === 's');

  section('Count in month: on the screen');
  const add = read('src/screens/AddTransaction.js');
  const pick = read('src/CountMonthPick.js');
  ck('shown for spends and income on every day of the month, split payments too (no last-7-days rule)', !add.includes('nearMonthEnd(new Date(at), 7)') && /\{!folded && <CountMonthPick at=\{at\} paidAt=\{paidAt\} onChange=\{countIn\}/.test(add));
  ck('the older layout shows it too', /\{type !== 'transfer' && \(\s*<View[^>]*>\s*<CountMonthPick/.test(add));
  ck('small chips: Paid month, Next month, Pick month', /<Chip label="Paid month"/.test(pick) && /<Chip label="Next month"/.test(pick) && /<Chip label="Pick month"/.test(pick) && /<ChipRow wrap>/.test(pick));
  ck('Pick month opens year chips and the 12 month chips', /years\.map\(\(y\) => <Chip/.test(pick) && /MONTHS\.map\(\(m\) => <Chip/.test(pick) && /Array\.from\(\{ length: 12 \}/.test(pick));
  ck('the Date field shows the day it was paid; changing it keeps the chosen month', add.includes("value={type !== 'transfer' && paidAt ? paidAt : at}") && add.includes('setPaidDay(new Date(v).toISOString())'));
  ck('a transfer goes back to the day it was made', add.includes("if ((key === 'billpay' || key === 'transfer') && paidAt) { setAt(paidAt); setPaidAt(null); }"));
  ck('split parts keep paidAt only when moved', add.includes('tidyPaidAt(buildSplitRows('));
}
