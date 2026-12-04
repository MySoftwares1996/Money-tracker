import { nextStatementDate, dueAfter } from '../../src/cardPlanCore.js';
import { cardAccountInfo, lastStatementDate } from '../../src/cardAccountCore.js';

export async function run({ ck, section }) {
  section('Credit card: statement on the last day of every month');
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  ck('day 31 is the 30th in April and the 28th in February 2027', ymd(nextStatementDate(31, new Date(2026, 3, 10))) === '2026-04-30' && ymd(nextStatementDate(31, new Date(2027, 1, 10))) === '2027-02-28');
  ck('day 31 is the 29th in February of a leap year', ymd(nextStatementDate(31, new Date(2028, 1, 10))) === '2028-02-29');
  ck('the last statement before 4 Dec 2026 is 30 Nov, the next is 31 Dec', ymd(lastStatementDate(31, new Date(2026, 11, 4))) === '2026-11-30' && ymd(nextStatementDate(31, new Date(2026, 11, 4))) === '2026-12-31');
  ck('its bill is due on the 21st after the statement', ymd(dueAfter(new Date(2026, 10, 30), 21)) === '2026-12-21');
  const info = cardAccountInfo({ kind: 'credit card', statementDay: '31', dueDay: '21' }, 0, new Date(2026, 11, 4));
  ck('the account info carries the statement day so the screens can say "last day of the month"', info.statementDay === 31 && ymd(info.statement) === '2026-12-31');
}
