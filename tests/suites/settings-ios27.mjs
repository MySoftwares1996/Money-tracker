import { readFileSync } from 'node:fs';
import { SWITCH, BUTTON, MENU, menuPlace } from '../../src/kit/glassMotionCore.js';
import { SETTINGS_PAGE, unusualWords, everyWords } from '../../src/settingsListCore.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

export async function run({ ck, section }) {
  section('iOS 27 Settings: glass controls and one list');
  // The menu goes under its row when it fits, above it near the bottom, and never off the screen.
  const below = menuPlace({ y: 300, height: 46 }, 5, 844, 40, 30);
  ck('menu under the row when it fits', below.up === false && below.top === 300 + 46 + MENU.gap && below.height === 5 * MENU.rowHeight + 12);
  const above = menuPlace({ y: 700, height: 46 }, 5, 844, 40, 30);
  ck('menu above the row near the bottom', above.up === true && above.top + above.height + MENU.gap === 700);
  const tall = menuPlace({ y: 120, height: 46 }, 16, 600, 40, 30);
  ck('a menu taller than the screen starts at the top edge', tall.top === 48);
  ck('the switch knob grows into a lens and the button swells a little', SWITCH.LENS_X > 1 && SWITCH.LENS_Y > SWITCH.LENS_X && SWITCH.LENS_FILL < 1 && BUTTON.PRESS_GROW > 1 && BUTTON.PRESS_GROW < 1.1);
  ck('a Settings page slides in from the right', SETTINGS_PAGE.from > 0 && SETTINGS_PAGE.friction > 0);
  ck('unusual alerts value words', unusualWords('off') === 'Off' && unusualWords('big') === 'Big ones' && unusualWords('all') === 'All' && unusualWords('x') === 'Off');
  ck('auto backup value words', everyWords(1) === 'Daily' && everyWords(7) === 'Weekly' && everyWords(30) === 'Monthly' && everyWords(5) === 'Every 5 days' && everyWords(0) === '');

  const theme = src('src/themeData.js');
  ck('iOS 27 switch size: 64 x 28 track, 38 x 24 pill knob', /switchW: 64, switchH: 28, knob: 24, knobW: 38/.test(theme));
  ck('glass colours in light and dark', (theme.match(/glassFill:/g) || []).length === 2 && (theme.match(/menuBg:/g) || []).length === 2);

  const home = src('src/SettingsHome.js');
  // Every place Settings opened before is still a row (nothing removed).
  const targets = ['budget', 'loans', 'goals', 'repeat', 'subs', 'remind', 'split', 'lists', 'rules', 'dups', 'reconcile', 'ring', 'backup', 'accounts', 'paste', 'smsFrom', 'smsNow', 'delete', 'reset', 'cards'];
  const missing = targets.filter((g) => !home.includes(`go('${g}')`));
  ck('every setting is still reachable from the list', missing.length === 0, missing.join(', '));
  ck('quick switches on the rows: Daily review, Bank SMS, Auto backup', home.includes("title: 'Daily review'") && home.includes("title: 'Bank SMS'") && home.includes("title: 'Auto backup'"));
  ck('pages inside Settings: alerts, bank messages, appearance, import & export, about', ['alerts', 'sms', 'look', 'transfer', 'about'].every((p) => home.includes(`page === '${p}'`)));
  ck('rows use solid iOS icon squares', home.includes('solidIcon'));
  ck('choices stay small chips (theme, unusual alerts)', home.includes("UNUSUAL_LEVELS.map(([key, label]) => <Chip") && home.includes("['system', 'light', 'dark'].map((key) => <Chip"));
  ck('the daily review time is a pop-up menu under its switch', home.includes('<MenuRow key="reviewtime"'));
  ck('the phone Back returns from a page to the list', home.includes("hardwareBackPress"));

  const exp = src('src/screens/Expenses.js');
  ck('Cards in backups opens the Cards screen', exp.includes("case 'cards': close(); navigation.navigate('Cards'); break;"));

  const backup = src('src/BackupSheet.js');
  ck('Backup: one blue glass button and two clear ones', backup.includes("<GlassButton title={busy === 'now'") && backup.includes('title="Save a copy"') && backup.includes('title="Share"'));
  ck('Backup: how often, time and keep are pop-up menus', ['title="How often"', 'title="Time"', 'title="Keep"'].every((x) => backup.includes(`<MenuRow ${x}`)));
  ck('Backup: a typed number to keep is still there', backup.includes("n === 'other' ? setPanel('settings')") && backup.includes('cleanKeep(d)'));

  const chrome = src('src/iosChrome.js');
  ck('round glass back button on pages', chrome.includes('<GlassCircle glyph="chevronLeft" onPress={onBack}'));
  ck('the row passes the finger to its switch so the lens shows', chrome.includes('<IosSwitch decorative pressed={pressed}'));
  const glass = src('src/kit/Glass.js');
  ck('no see-through fill with a raised shadow (Android draws a grey square through it)', !/rgba|glassFill/.test(glass.slice(glass.indexOf('export function glassFace'), glass.indexOf('export function GlassButton'))));
  ck('no shine band on buttons or chips', !glass.includes('<Sheen') && !src('src/kit/Chip.js').includes('k.sheen'));
  ck('a page shows its name beside the round back button in the header', exp.includes('SETTINGS_PAGE_TITLES[settingsSub]') && exp.includes('onPress={() => setSettingsSub(null)}'));
  const ui = src('src/ui.js');
  ck('every button is a glass capsule in the iOS look', ui.includes('<GlassButton title={drawn || !icon ? rawTitle'));
}
