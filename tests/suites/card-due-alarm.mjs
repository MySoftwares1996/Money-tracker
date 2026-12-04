import { mock } from 'node:test';
import { __live } from 'expo-notifications';
import { __scheduledAlarms } from '../stubs/native-tools.mjs';
import { cardDueReminders, cardDueAlarmId, isCardDueAlarm, ALARM_DAY } from '../../src/cardAccountCore.js';
import { syncCardDueReminders } from '../../src/cardDueNotify.js';

// Axis Bank NEO as on the owner's phone: statement on the 10th, due on the 30th, ₹5,602.24 to pay.
const axis = { id: 'axis', name: 'Axis Bank NEO ••9356', kind: 'credit card', opening: 0, creditLimit: 52000, availableCredit: 46397.76, availableAsOf: '2026-11-10', statementDay: 10, dueDay: 30 };
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function run({ ck, section }) {
  section('Card bill reminders: notifications first, an alarm on the last day to pay');
  const now = new Date(2026, 10, 26, 8, 0);       // 26 Nov: the bill is due on 30 Nov
  const plan = cardDueReminders([axis], { axis: -5602.24 }, now);
  ck('a reminder 3, 2 and 1 days before the due date and on it, all at 9 am', plan.map((r) => `${r.daysBefore}d ${key(r.at)} ${r.at.getHours()}:00`).join() === '3d 2026-11-27 9:00,2d 2026-11-28 9:00,1d 2026-11-29 9:00,0d 2026-11-30 9:00');
  ck('only the day before the due date (the last day to pay in time) is an alarm; the others are notifications', plan.filter((r) => r.alarm).map((r) => r.daysBefore).join() === String(ALARM_DAY) && ALARM_DAY === 1 && plan.filter((r) => !r.alarm).length === 3);
  ck('the alarm has an id of its own that names the card and the due date, and reads as a bill on the ring screen', plan.find((r) => r.alarm).alarmId === cardDueAlarmId('axis', '2026-11-30') && isCardDueAlarm('bill:card:axis:2026-11-30') && !isCardDueAlarm('todo:1'));

  section('Card bill reminders: booking, and nothing once it is paid');
  // The phone books only what is still ahead of its own clock, so the clock is set to 26 Nov for these.
  mock.timers.enable({ apis: ['Date'], now: now.getTime() });
  try {
  for (const k of Object.keys(__scheduledAlarms())) delete __scheduledAlarms()[k];
  const ex = { accounts: [axis], txns: [] };
  // Owed: no transaction yet, so the amount comes from the limit less the available credit (₹5,602.24).
  const booked = await syncCardDueReminders(ex, 'default', now);
  const alarms = Object.keys(__scheduledAlarms()).filter(isCardDueAlarm);
  const notes = __live().filter((n) => n.content?.data?.kind === 'card-due');
  ck('3, 2 and the due day are booked as notifications and the day before as one alarm, with the card, the amount and the date in the words', booked === 4 && alarms.join() === 'bill:card:axis:2026-11-30' && notes.length === 3 && /Axis Bank NEO/.test(__scheduledAlarms()[alarms[0]].title) && /5,602\.24/.test(__scheduledAlarms()[alarms[0]].body) && /30 Nov/.test(__scheduledAlarms()[alarms[0]].body));
  ck('the alarm is for 9 am the day before (29 Nov)', new Date(__scheduledAlarms()[alarms[0]].atMs).getDate() === 29 && new Date(__scheduledAlarms()[alarms[0]].atMs).getHours() === 9);
  // Paid: the account's available credit is back to the limit, so nothing is owed.
  const paid = { accounts: [{ ...axis, availableCredit: 52000 }], txns: [] };
  const again = await syncCardDueReminders(paid, 'default', now);
  ck('once the bill is paid nothing is booked and the alarm is cancelled too (it rings only while something is unpaid)', again === 0 && Object.keys(__scheduledAlarms()).filter(isCardDueAlarm).length === 0 && __live().filter((n) => n.content?.data?.kind === 'card-due').length === 0);
  const later = await syncCardDueReminders(ex, 'default', new Date(2026, 10, 29, 12, 0));
  ck('after the alarm time has passed it is not booked again, only what is still ahead (the due day)', later === 1 && Object.keys(__scheduledAlarms()).filter(isCardDueAlarm).length === 0);
  for (const k of Object.keys(__scheduledAlarms())) delete __scheduledAlarms()[k];
  } finally { mock.timers.reset(); }
}
