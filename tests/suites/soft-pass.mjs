import fs from 'node:fs';
import { PANE_IN, SOFT_PRESS, FULL_SHEET, CHIP_FADE_MS, STAGGER_MS } from '../../src/kit/tokens.js';
import { LEDGER_SIZES, LEDGER_SHADOW } from '../../src/ledgerCore.js';
const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

export async function run({ ck, section }) {
  section('Soft pass: the numbers');
  ck('a section fades in over 340 ms and glides 6 points', PANE_IN.ms === 340 && PANE_IN.rise === 6);
  ck('a press eases to 98.5% and 92% over 160 ms', SOFT_PRESS.scale === 0.985 && SOFT_PRESS.dim === 0.92 && SOFT_PRESS.inMs === 160);
  ck('full pages: rounded 20, swipe down 110 points to close', FULL_SHEET.radius === 20 && FULL_SHEET.swipeClose === 110);
  ck('chips fade their colour over 280 ms', CHIP_FADE_MS === 280);
  ck('softer cards: 20 corners, a wider and lighter shadow', LEDGER_SIZES.radius === 20 && LEDGER_SHADOW.light.shadowRadius === 22 && LEDGER_SHADOW.light.shadowOpacity < 0.07);
  ck('lists ripple 45 ms apart (the kit timing)', STAGGER_MS === 45);

  section('Soft pass: the counting figures');
  // The money parsing behind CountText (kept free of React Native so it can be checked here).
  const body = src('src/kit/CountUp.js');
  const fn = new Function(`${body.match(/export function groupIN[\s\S]*?\n}\n/)[0].replace('export ', '')}\n${body.match(/export function moneyParts[\s\S]*?\n}\n/)[0].replace('export ', '')}\nreturn { groupIN, moneyParts };`)();
  ck('Indian grouping', fn.groupIN(1234567) === '12,34,567' && fn.groupIN(500) === '500' && fn.groupIN(1234.5, 2) === '1,234.50');
  const a = fn.moneyParts('−₹1,23,456.50');
  ck('a written amount is read with its sign, symbol and decimals', a && a.before === '−₹' && a.value === 123456.5 && a.decimals === 2);
  ck('"₹12.4 L" keeps its unit', fn.moneyParts('₹12.4 L').after === ' L');
  ck('a version number is not counted', fn.moneyParts('v1.2.8') === null && fn.moneyParts('No date') === null);

  section('Soft pass: where it is used');
  const ui = src('src/ui.js');
  ck('full pages rise as a card over a dimmed page, with swipe down', /animationType="none" transparent[\s\S]{0,600}t\.glass\.scrim/.test(ui.slice(ui.indexOf('if (full) {'))) && /useSwipeDown\(visible/.test(ui) && !/<Modal visible=\{visible\} animationType="slide"[^\n]*\n\s*<SafeAreaView style=\{\{ flex: 1, backgroundColor: k\.sheet/.test(ui));
  ck('a closing sheet keeps its content while it glides out', /lastKids\.current = children/.test(ui) && /\{kids\}/.test(ui));
  ck('sections fade in (reduce motion: they just appear)', /PANE_IN\.ms/.test(src('src/shell/MainTabs.js')) && /if \(!show \|\| reduce\)/.test(src('src/shell/MainTabs.js')));
  ck('rows in groups fade their highlight; cards and rows dip softly', /highlight=\{k\.pressed\}/.test(src('src/iosChrome.js')) && /<SoftPress/.test(src('src/shell/Dashboard.js')) && /<SoftPress scale=\{0\.985\}/.test(src('src/screens/Expenses.js')) && /<SoftPress/.test(src('src/LoansSheet.js')));
  ck('chips and buttons no longer flash on press', !/opacity: state\.pressed \? 0\.7 : 1 \}\]\}>/.test(src('src/iosMotion.js')));
  ck('hero figures count', /CountText/.test(src('src/detailKit.js')) && /CountText/.test(src('src/PaydayCard.js')) && /CountText/.test(src('src/LoansSheet.js')) && /CountText/.test(src('src/investments/screens/Dashboard.js')));
  ck('Dashboard cards and loan rows ripple in once', /StaggerItem key=\{c\.key\}/.test(src('src/shell/Dashboard.js')) && /<StaggerItem/.test(src('src/LoansSheet.js')));
  const sp = src('src/kit/SoftPress.js');
  ck('every soft motion follows reduce motion', /useReduceMotion/.test(sp) && /useReduceMotion/.test(src('src/kit/Chip.js')));
}
