// The fixes from walking the whole app in a phone-size browser: wrong words, cut labels, controls that broke the chip rule,
// a flat payday chart, subscriptions that counted the rent, "Is this a loan?" on a ₹250 tea, and two values read before they
// were set (Hermes does not stop that, so on the phone they were silently undefined).
import { readFileSync } from 'node:fs';
import { clock12, clockOf } from '../../src/clockWords.js';
import { markTextSize } from '../../src/bankMarks.js';
import { typingExpiry, groupNumber } from '../../src/cardsCore.js';
import { chartRange } from '../../src/paydayCore.js';
import { isBill, subscriptionTotals } from '../../src/subscriptions.js';
import { loanPromptWanted } from '../../src/repayMatch.js';
import { parseQuickEntry } from '../../src/expenseSmart.js';
import { iconFor } from '../../src/categoryIcons.js';
import { planWords, DEFAULT_PLAN, NEEDS_NEW_BUILD } from '../../src/backupSchedule.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

export async function run({ ck, section }) {
  section('Browser test fixes: words and times');
  ck('one way to write a time: 21:00 is 9:00 PM, 06:00 is 6:00 AM, midnight and noon are 12', clock12('21:00') === '9:00 PM' && clock12('06:00') === '6:00 AM' && clock12('00:00') === '12:00 AM' && clock12('12:30') === '12:30 PM');
  ck('anything that is not a time comes back as it was', clock12('soon') === 'soon' && clock12(undefined) === '');
  ck('a date\'s time the same way', clockOf(new Date(2026, 11, 1, 18, 5)) === '6:05 PM');
  ck('Settings shows the daily review time as 9:00 PM, not 21:00', /value: review\.enabled \? clock12\(review\.time\)/.test(read('src/SettingsHome.js')) && read('src/SettingsHome.js').includes('label: clock12(tm)'));
  ck('Backup shows its times the same way', read('src/BackupSheet.js').includes('const clockLabel = (hhmm) => clock12(hhmm);') && read('src/backupSchedule.js').includes('const clock = (d) => clockOf(d);'));
  ck('auto backup with no place asks plainly', planWords(DEFAULT_PLAN, new Date(2026, 11, 1)).next === 'Pick a place below');
  ck('the Drive note says what to do until the new build', NEEDS_NEW_BUILD.includes('Until then, use a folder on this phone'));
  ck('"1 item", not "1 items"', /items === 1 \? '\{n\} item' : '\{n\} items'/.test(read('src/LedgerHome.js')));
  ck('the Cards footer no longer says "Daily Expenses"', read('src/screens/Cards.js').includes('No reminders, no link to Expenses.'));
  ck('the Dashboard card and the PDF title say Expenses', read('src/dashboardLayout.js').includes("label: 'Expenses', hint: 'Money in / out'") && read('src/expenseReport.js').includes("title = 'Money Hub · Expenses'"));

  section('Browser test fixes: labels that were cut');
  ck('PAYTM fits its 28 dp mark: five letters get a smaller size than two', markTextSize('PAYTM') < markTextSize('HD') && markTextSize('PAYTM') <= 8 && markTextSize('SBI') < markTextSize('AX'));
  ck('the mark text shrinks to fit on one line', /numberOfLines=\{1\} adjustsFontSizeToFit minimumFontScale=\{0\.6\}/.test(read('src/ExpensesAccountsTab.js')));
  const chrome = read('src/iosChrome.js');
  ck('the chosen tab is as wide as its name needs ("Transactions", not "Transacti…")', chrome.includes('const selNeed = Math.ceil(selLabel.length * t.fs(13) * 0.6)') && chrome.includes('Math.round(barW * 0.44)'));
  ck('"Save & add" gets the most room and 15 pt names, and the title shrinks before it is cut', /flex: 1\.3 \}\}><IosButton small/.test(read('src/screens/AddTransaction.js')) && read('src/kit/Glass.js').includes('numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}'));
  ck('the Drive row shows its whole note', read('src/BackupSheet.js').includes('subtitleLines={5}') && read('src/iosKit.js').includes('subtitleLines'));
  const loans = read('src/loansView.js');
  ck('"ICICI card", not "ICICI card · card"', loans.includes('/\\bcard\\b/i.test(String(c.person)) ? String(c.person)'));

  section('Browser test fixes: small chips for every choice');
  ck('the Insights tabs are chips that wrap, not a squeezed bar', /export function InsightTabBar[\s\S]{0,200}<ChipRow wrap>/.test(read('src/ExpensesInsightsTabs.js')));
  ck('People / Groups (and every page tab strip) are chips', /export function LookTabStrip[\s\S]{0,200}<ChipRow wrap>/.test(read('src/ExpensesTxnHeader.js')));
  ck('the review times in Reminders are chips', /<ChipRow wrap>\{TIMES\.map\(\(tm\) => <Chip /.test(read('src/RemindersPage.js')));
  ck('choices without a long press (card network, ...) are wrapping chips', /if \(!onLongPress\)[\s\S]{0,300}<ChipRow wrap>/.test(read('src/iosMoney.js')) || read('src/iosMoney.js').includes('<ChipRow wrap>'));
  ck('Cash / Wallet when adding an account are chips', read('src/ExpenseManage.js').includes("[['cash', 'Cash'], ['wallet', 'Wallet']].map(([k, label]) => <KitChip"));
  ck('every switch in the iOS look is the iOS 27 switch (Reminders, Ring settings, ...)', read('src/glass.js').includes('if (t.ios && !t.bento) return <IosSwitch'));
  ck('Cards and Add transaction have the round glass back button', read('App.js').includes('<GlassCircle size={40} onPress={() => navigation.goBack()}'));
  const loanSheet = read('src/LoansSheet.js');
  ck('Loans has the same floating bar as Expenses', loanSheet.includes('<IosTabBar tabs={tabs} value={tab}') && loanSheet.includes("{ key: '__add', label: 'Add a loan', center: true }"));
  ck('Loans bar icons exist', read('src/tabIcons.js').includes('moneyIn: (c, on)') && read('src/tabIcons.js').includes('moneyOut: (c, on)'));
  ck('Transport has a bus, Travel keeps the suitcase', iconFor('Transport') === '🚌' && iconFor('Travel') === '🧳');

  section('Browser test fixes: logic');
  const r = chartRange([478949, 478000, 477100, 476186]);
  ck('the payday chart starts under the lowest balance, not at ₹0, so the slope shows', r.lo > 400000 && r.lo < 476186 && r.hi === 478949);
  ck('below zero, zero stays in the chart', chartRange([500, -200]).lo === -200);
  ck('a flat balance still draws', chartRange([100, 100]).hi === 100 && chartRange([100, 100]).lo < 100 && chartRange([]).hi === 1);
  ck('rent, EMIs and trips are not "quiet" subscriptions', isBill({ name: 'Rent' }) && isBill({ name: 'HDFC', category: 'EMI' }) && isBill({ name: 'Goa', category: 'Travel' }) && !isBill({ name: 'Netflix', category: 'Entertainment' }));
  const t = subscriptionTotals([{ name: 'Netflix', yearly: 7788, known: false }, { name: 'Rent', yearly: 180000, known: false }]);
  ck('"You pay quietly" counts only the subscriptions', t.yearly === 7788 && t.count === 1);
  ck('subscription actions sit inside each row', read('src/SubscriptionsSheet.js').includes('<NoLine><IosRow') && !read('src/SubscriptionsSheet.js').includes('key={`a-${s.key}`}'));
  ck('no "Is this a loan?" for a ₹250 tea', !loanPromptWanted({ amount: 250, party: 'Tea', category: 'Food' }));
  ck('it asks for a loan word, a person a loan is open with, or ₹1,000 or more', loanPromptWanted({ amount: 250, category: 'Loan repayment' }) && loanPromptWanted({ amount: 300, party: 'ravi', targets: [{ person: 'Ravi Kumar' }] }) && loanPromptWanted({ amount: 1000 }) && loanPromptWanted({ amount: 5, picked: { kind: 'loan' } }));
  const q = parseQuickEntry('250 tea hdfc yesterday', { categories: ['Food'], accounts: [{ id: 'a1', name: 'HDFC Bank' }] });
  ck('"250 tea" fills Paid to with "Tea"', q.amount === 250 && q.party === '' && q.label === 'Tea' && q.account === 'a1' && q.daysAgo === 1 && read('src/screens/AddTransaction.js').includes('else if (q.label && !party.trim()) setParty(q.label);'));
  ck('an "at" payee still wins', parseQuickEntry('200 for tea at office').party === 'Office' && parseQuickEntry('200 for tea at office').label === '');
  ck('the card number is spaced in fours while typing', groupNumber('4111111111111111') === '4111 1111 1111 1111' && read('src/screens/Cards.js').includes('value={groupNumber(form.number)}'));
  ck('the expiry gets its slash while typing', typingExpiry('1228') === '12/28' && typingExpiry('12') === '12' && typingExpiry('12/2') === '12/2' && typingExpiry('ab1234567') === '12/34');
  ck('both show their format while you type, not only after leaving the field', (read('src/screens/Cards.js').match(/keyboardType="number-pad" live \/>/g) || []).length === 2 && read('src/ui.js').includes("const numeric = !live && ("));
  ck('one get-started checklist (the Dashboard one); Expenses Home no longer shows a second', !read('src/screens/Expenses.js').includes('firstRun={firstRun}'));
  ck('the Insights tick boxes say what they do', read('src/ExpensesInsightsTabs.js').includes('Tick categories to add them up in the ring above.'));
  const manage = read('src/ExpenseManage.js');
  ck('"Start a new category structure" is at the bottom, after the lists', manage.indexOf('label="Start a new category structure"') > manage.indexOf('showLists && MANAGE_LISTS.map'));
  ck('Repeating expenses and Subscriptions open each other', read('src/MoneyPanels.js').includes('title="Find them in your entries"') && read('src/SubscriptionsSheet.js').includes('title="Repeating expenses"'));
  ck('the empty Loans chart says so', read('src/LoansSheet.js').includes('No loan money moved in the last 6 months.'));

  section('Browser test fixes: values read before they were set');
  const dash = read('src/shell/Dashboard.js');
  ck('the Dashboard sets the backup plan before the cards read it', dash.indexOf('const [plan, setPlan] = useState(null);') < dash.indexOf('const blocks = {'));
  const multi = read('src/FilterTabMulti.js');
  ck('Filters knows spend or income before the summary uses it', multi.indexOf("const isSpend = side === 'spend';") < multi.indexOf('const summary = useMemo('));
}
