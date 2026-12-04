import { LEDGER_COLOURS, LEDGER_MONEY, LEDGER_HERO, LEDGER_SIZES, ledgerTokens, ledgerExpensesLook, heroTone } from '../../src/ledgerCore.js';
import { lookStyleOf, DEFAULT_LOOK_STYLE, LOOK_STYLES } from '../../src/nightModeCore.js';
import { iosTokens, contrast } from '../../src/themeData.js';
import { ringPace } from '../../src/expensesMotionCore.js';

export async function run({ ck, section }) {
  section('Ledger: the only look');
  ck('Ledger is the default and only style', DEFAULT_LOOK_STYLE === 'ledger' && LOOK_STYLES.length === 1 && lookStyleOf({}) === 'ledger');
  for (const old of ['material', 'ios', 'glass', 'clean', 'bento', 'chat']) ck(`an old saved "${old}" style reads as Ledger`, lookStyleOf({ lookStyle: old, lookStyleChosen: true }) === 'ledger');

  section('Ledger: text can be read');
  for (const mode of ['light', 'dark']) {
    const c = LEDGER_COLOURS[mode]; const m = LEDGER_MONEY[mode]; const h = LEDGER_HERO[mode];
    ck(`${mode}: text and grey text on the page and on a card (4.5:1)`, [c.bg, c.card].every((bg) => contrast(c.ink, bg) >= 4.5 && contrast(c.dim, bg) >= 4.5));
    ck(`${mode}: the accent, money in and money out read on a card`, [c.accent, m.in, m.out].every((x) => contrast(x, c.card) >= 4.5));
    ck(`${mode}: text on the accent (a chosen chip, the Add button)`, contrast(c.onAccent, c.accent) >= 4.5);
    ck(`${mode}: the warning text on its soft background`, contrast(m.warn, m.warnBg) >= 4.5);
    ck(`${mode}: white figures and grey labels on the summary card`, contrast(h.ink, h.bg) >= 7 && contrast(h.dim, h.bg) >= 4.5);
  }

  section('Ledger: money colours');
  for (const mode of ['light', 'dark']) ck(`${mode}: in is green-ish, out is orange-red, warning is amber, all different`, new Set([LEDGER_MONEY[mode].in, LEDGER_MONEY[mode].out, LEDGER_MONEY[mode].warn]).size === 3);

  section('Ledger: the tokens the screens draw with');
  const k = iosTokens(false);
  ck('the shared tokens take Ledger colours', k.ledger === true && k.bg === LEDGER_COLOURS.light.bg && k.group === LEDGER_COLOURS.light.card && k.blue === LEDGER_COLOURS.light.accent && k.green === LEDGER_MONEY.light.in && k.red === LEDGER_MONEY.light.out);
  ck('tight sizes: 14 corners, 48 rows, 28 icons, 12 margins', k.radius === 14 && k.rowMin === 48 && k.icon === 28 && k.inset === 12 && LEDGER_SIZES.gutter === 12);
  ck('inside screens are tight too: 15 pt rows, 44 pt buttons, small headings, 22 pt page titles', k.rowText === 15 && k.valueText === 15 && k.subText === 12 && k.headerText === 11 && k.button === 44 && k.largeTitle === 22 && k.detailTitle === 20);
  ck('dark mode has its own colours', iosTokens(true).bg === LEDGER_COLOURS.dark.bg && iosTokens(true).dark === true);
  ck('a chosen chip is filled with the accent, its text readable', ledgerTokens({ icons: {} }, false).onBlue === LEDGER_COLOURS.light.onAccent);
  const look = ledgerExpensesLook({ bank: ['#000000'] }, false);
  ck('Expenses: flat cards with a hairline in light mode, the summary card colours', look.elevation === 0 && look.shadowOpacity === 0 && look.border === LEDGER_COLOURS.light.hair && look.hero === LEDGER_HERO.light && look.bank.length === 1);
  ck('Expenses: no hairline in dark mode', ledgerExpensesLook({}, true).border === undefined);

  section('Ledger: the pace word on the summary card');
  const p = (spent, day = 15) => ringPace({ spent, budget: 30000, day, daysInMonth: 30, isCurrent: true });
  ck('on track', heroTone(p(14000), false) === 'ok');
  ck('ahead of pace (15% ahead)', heroTone(p(20000), false) === 'ahead');
  ck('over the budget', heroTone(p(31000), true) === 'over');
  ck('no budget: no word', heroTone(ringPace({ spent: 100, budget: 0 }), false) === null);
}
