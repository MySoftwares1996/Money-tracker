import { nextStatementDate, dueAfter } from '../../src/cardPlanCore.js';
import { cardAccountInfo, lastStatementDate, statementDayIn, statementIn, lastStatementFor, nextStatementFor, cardBill } from '../../src/cardAccountCore.js';

export async function run({ ck, section }) {
  section('Credit card: statement on the last day of every month');
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  ck('day 31 is the 30th in April and the 28th in February 2027', ymd(nextStatementDate(31, new Date(2026, 3, 10))) === '2026-04-30' && ymd(nextStatementDate(31, new Date(2027, 1, 10))) === '2027-02-28');
  ck('day 31 is the 29th in February of a leap year', ymd(nextStatementDate(31, new Date(2028, 1, 10))) === '2028-02-29');
  ck('the last statement before 4 Dec 2026 is 30 Nov, the next is 31 Dec', ymd(lastStatementDate(31, new Date(2026, 11, 4))) === '2026-11-30' && ymd(nextStatementDate(31, new Date(2026, 11, 4))) === '2026-12-31');
  ck('its bill is due on the 21st after the statement', ymd(dueAfter(new Date(2026, 10, 30), 21)) === '2026-12-21');
  const info = cardAccountInfo({ kind: 'credit card', statementDay: '31', dueDay: '21' }, 0, new Date(2026, 11, 4));
  ck('the account info carries the statement day so the screens can say "last day of the month"', info.statementDay === 31 && ymd(info.statement) === '2026-12-31');

  section('Credit card: the last day applies from a chosen month');
  const card = { id: 'h', kind: 'credit card', creditLimit: 100000, availableCredit: 5263.87, availableAsOf: '2026-11-16', statementDay: 31, dueDay: 21, statementFrom: '2026-11', statementDayBefore: 16 };
  ck('before the chosen month the earlier day is used, from it the last day', statementDayIn(card, 2026, 9) === 16 && statementDayIn(card, 2026, 10) === 31 && statementDayIn(card, 2027, 0) === 31);
  ck('October 2026 closed on the 16th, November on the 30th, December on the 31st', ymd(statementIn(card, 2026, 9)) === '2026-10-16' && ymd(statementIn(card, 2026, 10)) === '2026-11-30' && ymd(statementIn(card, 2026, 11)) === '2026-12-31');
  ck('on 4 Dec the last statement is 30 Nov and the next 31 Dec', ymd(lastStatementFor(card, new Date(2026, 11, 4))) === '2026-11-30' && ymd(nextStatementFor(card, new Date(2026, 11, 4))) === '2026-12-31');
  ck('on 20 Nov the last statement is still the 16 Oct one: November closes on the 30th', ymd(lastStatementFor(card, new Date(2026, 10, 20))) === '2026-10-16');
  const later = { ...card, statementFrom: '2026-12' };
  ck('with the change from December, November still closed on the 16th', ymd(statementIn(later, 2026, 10)) === '2026-11-16' && ymd(lastStatementFor(later, new Date(2026, 11, 4))) === '2026-11-16');
  ck('without a start month one day serves every month', statementDayIn({ statementDay: 31 }, 2025, 1) === 31 && statementDayIn({ statementDay: 31, statementDayBefore: 16 }, 2025, 1) === 31);
  ck('the bill shows the statement it belongs to', cardBill(card, [], new Date(2026, 11, 4)) && ymd(cardBill(card, [], new Date(2026, 11, 4)).statement) === '2026-11-30');
}
