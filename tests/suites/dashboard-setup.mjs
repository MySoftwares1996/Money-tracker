import { spendCalendar } from '../../src/spendCalendar.js';
import { dataGlance, cardsGlance, remindersGlance } from '../../src/settingsGlanceCore.js';
import { arrangeCards, moveCard, toggleCard, setupSteps, DASH_CARDS } from '../../src/dashboardCards.js';

export async function run({ ck, section }) {
  section('Spending calendar, Dashboard cards and the set-up steps');
  const now = new Date(2026, 11, 10, 12);
  const at = (d, h = 12) => new Date(2026, 11, d, h).toISOString();
  const cal = spendCalendar([
    { id: '1', type: 'spend', amount: 100, at: at(2) }, { id: '2', type: 'spend', amount: 400, at: at(2, 15) }, { id: '3', type: 'spend', amount: 100, at: at(5) },
    { id: '4', type: 'spend', amount: 50, at: at(20) }, { id: '5', type: 'income', amount: 9000, at: at(3) },
  ], '2026-12', now);
  ck('calendar: 31 days, 1 Dec 2026 is a Tuesday so one blank cell comes first', cal.days.length === 31 && cal.lead === 1);
  ck('calendar: a day adds its spends; the busiest day is the 2nd; income and dated-ahead entries are not spending', cal.days[1].amount === 500 && cal.busiest.day === 2 && cal.busiest.amount === 500 && cal.total === 600);
  ck('calendar: shades 0 to 4 against the busiest day', cal.days[1].level === 4 && cal.days[4].level === 1 && cal.days[0].level === 0);
  ck('calendar: no-spend days count only the days that have passed', cal.noSpend === 8 && cal.days[10].future === true && cal.days[9].future === false);
  const empty = spendCalendar([], '2026-12', now);
  ck('calendar: nothing spent means no busiest day', empty.busiest === null && empty.total === 0);

  const a = arrangeCards({});
  ck('cards: the default order shows all of them', a.length === DASH_CARDS.length && a.every((c) => c.shown) && a[0].key === 'shortcuts');
  const mv = moveCard({}, 'due', -1);
  ck('cards: moving one up swaps it with the one above and keeps the rest', mv.order.indexOf('due') === 6 && mv.order.indexOf('insights') === 7 && mv.order.length === DASH_CARDS.length);
  ck('cards: the first cannot go up and the last cannot go down', moveCard({}, 'shortcuts', -1).order[0] === 'shortcuts' && moveCard({}, 'invest', 1).order.at(-1) === 'invest');
  const off = toggleCard({}, 'loans');
  ck('cards: switching off hides it, switching on shows it again', arrangeCards(off).find((c) => c.key === 'loans').shown === false && arrangeCards(toggleCard(off, 'loans')).find((c) => c.key === 'loans').shown === true);
  ck('cards: unknown or repeated keys in a saved layout are dropped, and a new card appears after the saved ones', arrangeCards({ order: ['loans', 'zzz', 'loans', 'due'] }).map((c) => c.key).slice(0, 2).join() === 'loans,due' && arrangeCards({ order: ['loans'] }).length === DASH_CARDS.length);

  const data = { expenses: { txns: [], budgets: {}, accounts: [{ id: 'h', kind: 'credit card', creditLimit: 0 }] } };
  const s = setupSteps(data, { backupPlace: false, smsPossible: true, smsOn: false }, now);
  ck('steps: a fresh start has every step open (data, backup, budget, limits, messages)', s.map((x) => x.key).join() === 'data,backup,budget,limits,sms' && s.every((x) => !x.done));
  const done = setupSteps({ expenses: { txns: [{ id: 'x' }], budgets: { '2026-12': 50000 }, accounts: [{ id: 'h', kind: 'credit card', creditLimit: 100000 }] } }, { backupPlace: true, smsPossible: true, smsOn: true }, now);
  ck('steps: everything done is all done', done.every((x) => x.done));
  const noCards = setupSteps({ expenses: { accounts: [{ id: 'b', kind: 'bank' }] } }, { smsPossible: false }, now);
  ck('steps: no credit cards leaves out the limits step; a build without messages leaves out that step', noCards.map((x) => x.key).join() === 'data,backup,budget');
  const gd = { expenses: { txns: [{ id: 'a' }, { id: 'b', needsReview: true }], accounts: [{ kind: 'bank' }, { kind: 'credit card', creditLimit: 1000 }, { kind: 'credit card' }], recurring: [{}, {}, {}] }, loans: { items: [{ id: 1 }] } };
  ck('settings tiles: entries (without those waiting for review), accounts and loans', JSON.stringify(dataGlance(gd)) === JSON.stringify({ entries: 1, accounts: 3, loans: 1 }) && dataGlance({}).entries === 0);
  ck('settings tiles: credit cards and how many have a limit', cardsGlance(gd).count === 2 && cardsGlance(gd).withLimit === 1 && cardsGlance({}).count === 0);
  ck('settings tiles: repeating expenses and the review time', remindersGlance(gd, { enabled: true, time: '21:00' }).repeating === 3 && remindersGlance(gd, { enabled: true, time: '21:00' }).review === '21:00' && remindersGlance(gd, { enabled: false, time: '21:00' }).review === null);
}
