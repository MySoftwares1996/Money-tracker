import { weekAhead, whenText } from '../../src/shell/weekAhead.js';
import { backupNudge } from '../../src/backupNudge.js';
import { metalHeld, ownerOf } from '../../src/investments/metalHeld.js';
import { reminderMessage, remindedAgo, REMIND_TONES } from '../../src/loanCore.js';
import { markReminded } from '../../src/loanActions.js';
import { arrangeCards } from '../../src/dashboardCards.js';
export async function run({ ck, section }) {
  section('four more ideas: next 7 days, reminders, backup strip, gold held');
  const now = new Date(2026, 11, 10, 12);
  const data = {
    expenses: { txns: [], accounts: [] },
    loans: { items: [{ id: 'l1', dir: 'lent', person: 'Pabbu', principal: 1500, start: '2026-11-12', due: '2026-11-26', rate: 0 }] },
    deliveries: { items: [{ id: 'm1', name: 'Milk', emoji: '🥛', unit: 'L', qty: 1, alt: 2, price: 90, days: [0, 1, 2, 3, 4, 5, 6], start: '2026-12-01', autoCount: true }] },
  };
  const w = weekAhead(data, now);
  ck('an overdue loan is in the week', w.some((x) => x.kind === 'loan' && x.days < 0));
  ck('it is sorted soonest first', w.every((x, i) => !i || w[i - 1].days <= x.days));
  ck('the milk bill is not shown 3 weeks early', !w.some((x) => x.kind === 'milk'));
  ck('the milk bill shows in the last week', weekAhead(data, new Date(2026, 11, 26, 12)).some((x) => x.kind === 'milk'));
  ck('nothing coming gives an empty list', weekAhead({ expenses: { txns: [] } }, now).length === 0);
  ck('words for the day', whenText(-14) === 'Overdue 14 days' && whenText(0) === 'Today' && whenText(1) === 'Tomorrow');
  ck('never backed up with data nudges', backupNudge({ lastOkAt: null }, now, true).kind === 'old');
  ck('never backed up with no data is quiet', backupNudge({ lastOkAt: null }, now, false) === null);
  ck('9 days old nudges', backupNudge({ lastOkAt: new Date(2026, 11, 1).toISOString() }, now).days === 9);
  ck('2 days old is quiet', backupNudge({ lastOkAt: new Date(2026, 11, 8, 12).toISOString() }, now) === null);
  ck('today shows the green note', backupNudge({ lastOkAt: new Date(2026, 11, 10, 9).toISOString() }, now).kind === 'ok');
  const loan = data.loans.items[0];
  ck('three tones', REMIND_TONES.length === 3);
  ck('short is one line', !reminderMessage(loan, now, 'short').includes('\n') && reminderMessage(loan, now, 'short').length < reminderMessage(loan, now, 'polite').length);
  ck('firm says it is unpaid', /unpaid/.test(reminderMessage(loan, now, 'firm')));
  ck('no reminder yet', remindedAgo(loan, now) === null);
  const after = markReminded({ loans: { items: [loan] } }, 'l1', new Date(2026, 11, 10, 9).toISOString());
  ck('marking keeps the loan and notes today', after.loans.items[0].person === 'Pabbu' && remindedAgo(after.loans.items[0], now) === 0);
  ck('a week later it says 7 days', remindedAgo(after.loans.items[0], new Date(2026, 11, 17, 10)) === 7);
  const held = metalHeld([{ metal: 'Gold', netWeight: 40.8, notes: 'Whose: Me · HUID: AB12CD' }, { metal: 'Gold', netWeight: 45.6, notes: 'Whose: Amma' }, { metal: 'Silver', grossWeight: 200 }]);
  ck('gold grams add up', held.byMetal.find((x) => x.metal === 'Gold').grams === 86.4);
  ck('owners are told apart', held.byOwner.some((x) => x.owner === 'Me' && x.grams === 40.8) && held.byOwner.some((x) => x.owner === 'Amma'));
  ck('no owner is "Not set"', held.byOwner.some((x) => x.owner === 'Not set'));
  ck('the owner is read from the notes', ownerOf({ notes: 'Whose: Me, Amma... · HUID: X' }) === 'Me, Amma');
  const keys = arrangeCards({}).map((c) => c.key);
  ck('the new cards are in the list', keys.includes('backup') && keys.includes('week'));
}
