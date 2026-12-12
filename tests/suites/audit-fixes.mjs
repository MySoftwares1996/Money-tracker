import { readFileSync } from 'node:fs';
import { sameDaysSoFar, vsMonthLabel } from '../../src/expensesHomeCore.js';
import { recentEntries } from '../../src/settingsSearchCore.js';
export async function run({ ck, section }) {
  section('audit fixes: card bill reminders booked, same days last month, recent chips');
  const app = readFileSync(new URL('../../App.js', import.meta.url), 'utf8');
  ck('App books the card bill reminders', /syncCardDueReminders\(/.test(app) && /from '\.\/src\/cardDueNotify'/.test(app));
  ck('they are booked again when the cards or a new day change', /cardDueSignature\(/.test(app) && /cardDay/.test(app));
  ck('any day when no limit', sameDaysSoFar('2026-11-28T10:00:00', 0));
  ck('the 12th counts up to the 12th', sameDaysSoFar(new Date(2026, 10, 12, 20).toISOString(), 12));
  ck('the 13th does not', !sameDaysSoFar(new Date(2026, 10, 13, 9).toISOString(), 12));
  ck('a bad date does not', !sameDaysSoFar('nope', 12));
  ck('whole month label', vsMonthLabel('2026-11') === 'November');
  ck('so-far label', vsMonthLabel('2026-11', 12) === '1–12 Nov');
  ck('clamped to the month', vsMonthLabel('2026-02', 31) === '1–28 Feb');
  const idx = [{ key: 'a', title: 'A', onPress: () => {} }, { key: 'b', title: 'B', onSwitch: () => {} }];
  ck('a switch row is not a recent chip', recentEntries(idx, ['b', 'a']).filter((e) => !!e.onPress).map((e) => e.key).join() === 'a');
}
