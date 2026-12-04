import { spentCheck, possibleDoubles, findMatchingEntry, entriesMakingUp } from '../../src/expenseCheck.js';
import { expensesWidgetData } from '../../src/widgetData.js';
import { buildPositions } from '../../src/investmentMath.js';

export async function run({ ck, section }) {
  section('Checking a month\'s Spent against a total worked out by hand');
  const at = (d, h = 12) => new Date(2026, 9, d, h).toISOString();
  const month = [
    { id: 'a', type: 'spend', amount: 8137, party: 'House holding', at: at(2), source: 'manual' },
    { id: 'b', type: 'spend', amount: 662.16, party: 'BLINKIT', at: at(3, 10), source: 'manual' },
    { id: 'c', type: 'spend', amount: 662.16, party: 'Blinkit Commerce', at: at(3, 11), source: 'sms' },   // the same payment, saved again from its SMS
    { id: 'd', type: 'spend', amount: 500, party: 'Shop', at: at(1, 9), source: 'manual' },
    { id: 'e', type: 'spend', amount: 300, party: 'Gift', at: at(5), isExpense: false },
    { id: 'f', type: 'spend', amount: 999, party: 'Pending', at: at(6), needsReview: true },
    { id: 'g', type: 'transfer', amount: 2000, at: at(7) },
    { id: 'h', type: 'income', amount: 38022, at: at(4), category: 'Salary' },
  ];
  const c = spentCheck(month);
  ck('Spent counts only saved spends that count as expenses', c.counted.total === 9961.32 && c.counted.rows.length === 4);
  ck('...and lists what is left out: not counted, still to review, transfers', c.notCounted.total === 300 && c.unreviewed.total === 999 && c.transfers.total === 2000);
  ck('a payment typed in and saved again from its SMS is flagged as likely the same', c.doubles.length === 1 && c.doubles[0].likely && c.doubles[0].amount === 662.16);
  ck('two equal payments a week apart are not flagged', possibleDoubles([{ id: 1, amount: 100, at: at(1) }, { id: 2, amount: 100, at: at(9) }]).length === 0);
  ck('paise in the amounts are added up (0.16 + 0.16)', c.paise === 0.32);
  ck('entries on the 1st or the last day are listed to check the month', c.edges.rows.map((x) => x.id).join() === 'd');
  ck('the difference from a hand total is matched to the entry that makes it up', entriesMakingUp(c.counted.rows, 662.16).some((s) => s.length === 1 && s[0].amount === 662.16));
  ck('...or to two entries together', entriesMakingUp(c.counted.rows, 1162.16).some((s) => s.length === 2));

  const saved = month.filter((x) => !x.needsReview);
  ck('saving a payment that matches one already saved is caught', findMatchingEntry(saved, { type: 'spend', amount: 8137, at: at(3) })?.id === 'a');
  ck('...but not the entry being edited itself, another type, or 4 days apart', !findMatchingEntry(saved, { type: 'spend', amount: 8137, at: at(2) }, { excludeId: 'a' })
    && !findMatchingEntry(saved, { type: 'income', amount: 8137, at: at(2) }) && !findMatchingEntry(saved, { type: 'spend', amount: 8137, at: at(7) }));

  section('Totals agree across screens');
  const db = { expenses: { txns: [
    { id: 1, type: 'spend', amount: 20000, at: at(4), main: 'Needs' },
    { id: 2, type: 'spend', amount: 3000, at: at(4), main: 'Savings' },
  ], budgets: { '2026-10': 38022 }, mainCategoryBudgets: { '2026-10': { Needs: 15209, Wants: 11406, Savings: 11407 } } } };
  const w = expensesWidgetData(db, new Date(2026, 9, 10));
  ck('the widget measures against what can be spent (budget less savings), like the Expenses page', /of ₹26,615 to spend/.test(w.budgetLine), w.budgetLine);
  const p = buildPositions([
    { id: 1, assetName: 'X', assetType: 'Stock', txnType: 'Buy', amount: 10000, units: 100, at: '2026-01-01T00:00:00.000Z' },
    { id: 2, assetName: 'X', assetType: 'Stock', txnType: 'Sell', amount: 9000, units: 50, at: '2026-06-01T00:00:00.000Z' },
  ], {});
  ck('"Invested" after a profitable sale is the cost still held (5,000), not buys minus proceeds (1,000)', Math.round(p.totals.invested) === 5000, String(p.totals.invested));
}
