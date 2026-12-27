import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { rowPill, accountLabel, rowTitle, rowSpeech } from '../txnRowCore';
import { flagPill, setExpenseFlag, setEntryAccount, withMerchantFlag, flagWord } from '../txnFlagCore';
import TxnFlagSheet from '../TxnFlagSheet';
import { useScreenActions } from '../screenBar';
import { shortPeriod, ExpensesBack } from '../ExpensesHeader';
import { smsReaderAvailable, requestSmsPermission, captureNow, captureStats, smsSettingsOf, tidyReviewDb, smsFromOf, smsWindowSeconds } from '../smsCapture';
import SmsFromPicker, { smsFromText } from '../SmsFromPicker';
import ResetExpensesSheet from '../ResetExpensesSheet';
import { requestTrackingPermissions, startTracking, openAppSettings } from '../tracker';
import { countState, whereOf } from '../txnWhereCore';
import ExpensesHome from '../ExpensesHome';
import LedgerHome, { HeroCard } from '../LedgerHome';
import { normaliseAppearance, SHORT_APPEARANCES } from '../nightModeCore';
import { addSampleData, removeSampleData, hasSampleData } from '../sampleData';
import AppUpdate from '../AppUpdate';
import DeliveriesSheet from '../DeliveriesSheet';
import LoansSheet from '../LoansSheet';
import DuplicatesSheet from '../DuplicatesSheet';
import StatementReconcileSheet from '../StatementReconcileSheet';
import { findDuplicateGroups } from '../dupEntries';
import { loanSuggestions } from '../loanSms';
import { accountEmoji } from '../bankMarks';
import BackupSheet from '../BackupSheet';
import { GlassCircle } from '../kit/Glass';
import { SETTINGS_PAGE_TITLES } from '../settingsListCore';
import SettingsHome from '../SettingsHome';
import { restorePhoneLocal, loadPlan, cardsRestoreResult } from '../autoBackup';
import { restoreCardsWords } from '../cardsBackupCore';
import { holdingCount } from '../portfolioCore';
import { checkIntegrity } from '../backupSchedule';
import { CategoryDetailBody, MonthDetailSheet, PayDetailSheet } from '../MonthDetailSheets';
import { adoptEntry } from '../repayMatch';
import { duesView } from '../duesView';
import { loanLine } from '../loanCore';
import { pickJsonBackupText, withPhotosRestored } from '../jsonBackup';
import { parseBackupText, backupSummary, restoreBackup, restoreImpact } from '../jsonBackupCore';
import ExpensesRing from '../ExpensesRing';
import FilterTabMulti from '../FilterTabMulti';
import { emptyFilters, activeCountOf } from '../multiFilterCore';
import { useExpensesLook, LookCard, RoundIconButton, LookPill, DarkButton, SquareIconButton } from '../expensesLook';
import ExpensesAccountsTab from '../ExpensesAccountsTab';
import { InsightTabBar, CategoryCards, MerchantsList, TrendsView, CalendarView } from '../ExpensesInsightsTabs';
import { spendCalendar, daySpends } from '../spendCalendar';
import TxnTopHeader, { LookTabStrip, TXN_TABS } from '../ExpensesTxnHeader';
import MerchantPage from '../MerchantPage';
import SplitPeople from '../SplitPeople';
import RemindersPage from '../RemindersPage';
import RingSettingsSheet from '../RingSettingsSheet';
import { ringModel, needsWantsShare } from '../ringCore';
import { tabFor, barTabOf, NEW_TABS, todayEntries, merchantsRanking, monthSeries, selectedBreakdown, toggleLabel, weekSpend } from '../expensesHomeCore';
import { liftOf } from '../smoothMode';
import { quiet } from '../errorLog';
import { View, Text, Pressable, ScrollView, SectionList, useWindowDimensions, TextInput } from 'react-native';
import { GlassSwitch as Switch } from '../glass';
import { alertTr } from '../alertTr';
import KeyboardScroll from '../KeyboardScroll';
import { UiGlyph, UiIcon } from '../uiIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SheetCtx } from '../sheetCtx';
import { tintGlass } from '../glassCore';
import { ownAmount, ownRow, owedToMe } from '../ownShare';
import { H2, P, Small, Row, Field, Sheet, Pill, OptionPicker, SwipeTabs, DateTimeField, Group, Item, BottomTabs, useAboveBottomBar, useBottomBarSpace, BOTTOM_BAR_SPACE, PageHeader, UndoBar, Backdrop, glassBox, glassField, glassPill, chipGlass, CHIP_ROW } from '../ui';
import { BlurTarget } from '../blurSafe';
import { withDashboardTab } from '../shell/shellCore';
import { EXPENSE_PAGE, onCategoryRequest } from '../shell/jump';
import { IosSegmented, IosSearchBar, IosBadge, IosGroup, IosRow } from '../iosKit';
import { Btn, OptionChips, usePal } from '../iosMoney';
import { AdaptCard as Card, Caption, BigFigure, Status, Tile, MBtn, InCardCtx } from '../iosDaily';
import { listTransactions, filterChoices, daySections, dayHeading, activeFilterCount, TXN_TYPES, TXN_SORTS, EMPTY_LIST_FILTER } from '../expenseList';
import { takePendingUndo, runPendingUndo, setPendingUndo } from '../undoStore';
import { firstRunView } from '../firstRun';
import SubscriptionsSheet from '../SubscriptionsSheet';
import SavingsGoalsSheet from '../SavingsGoalsSheet';
import { weekLine } from '../weekLine';
import { SwipeRow as KitSwipeRow, StaggerItem, EmptyState, Skeleton, SkeletonList } from '../kit';
import { useAfterInteractions } from '../HomeMotion';
import { rowSwipeActions, duplicateDraft, dayHeaderText, categoryDeltas, sameDaysSoFar, vsMonthLabel } from '../expensesHomeCore';
import { MonthSlide, IosTabFade, IconPop } from '../ExpensesMotion';
import { SOURCES, normaliseOptions } from '../optionSources';
import { creditSetup, cardAccountInfo, dueChoice, isBillPayment, lastStatementFor } from '../cardAccountCore';
import { cleanDay } from '../cardPlanCore';
import { Chip as KitChip, ChipRow as KitChipRow } from '../kit/Chip';
import { filterTxns, isEmptyFilter, isExcluded, filterByCounting, countSplit, ALL_MONTHS, scopeToMonth, monthsWithTxns, accountSummaries, splitForDelete } from '../expenseFilter';
import { BarChart, ProgressBar, PALETTE } from '../charts';
import { useTheme, blend, BRAND, BENTO, keyboardLook } from '../theme';
import { iconFor, plainName, withIcon, entrySymbol, categoryTint } from '../categoryIcons';
import { useStore, monthKey, addMonths, monthLabel, inr, uid } from '../store';
import { budgetUsage, duesFromTxns, dueLabel, parseAmountInput, compareMonths, mainPcts, splitBudget, savingsLedger, isSavingsMain, spendPlan } from '../expenseInsights';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Polyline } from 'react-native-svg';
import { parseFinancialSms, isAlreadyImported, deleteExpenseTxns, restoreExpenseTxns } from '../sms';
import { prepareSmsRow, syncRefundCategories, isVpaParty, nameWaitingRows, waitingVpa, payeeRulesOf } from '../expenseSmart';
import { reviewChoices, saveWithChoice, canQuickSave, usualCategories, confidentPick, saveConfident, restoreRows } from '../quickReviewCore';
import QuickReviewCard from '../QuickReviewCard';
import SoftPress from '../kit/SoftPress';
import { unusualAlerts, unusualFlags } from '../unusualCore';
import { tr, trf } from '../i18n';
import { pageOf, nextLimit, sameProps } from '../pageCore';
import { deleteFile } from '../attachments';
import { shareCsv, pickCsvText } from '../csv';
import { expensesToCsvRows, csvRowsToExpenses, expenseRowsFromCsv, EXPENSE_CSV_COLUMNS } from '../expenseCsv';
import { useTabHistory } from '../useStepBack';
import { spentCheck, entriesMakingUp } from '../expenseCheck';
import { balances as splitBalances } from '../billSplit';
import { BudgetBars, YearCard, RecurringCard, BalanceCard, PayeesCard } from '../MoneyPanels';
import { budgetLines, generateRecurring } from '../moneyBudget';
import { topPayees, lastBudgetMonth, budgetsOf } from '../expenseMore';
import { isFuture, applyRules, makeRule } from '../expensePlus';
import { cleanLast4 } from '../expensesStageBCore';
import { SwipeRow, PaceCard, WeekCard, EnvelopesCard, LeftoverGoalCard, PatternCard, TagBudgetsCard, HealthCard, RulesCard, HouseholdCard } from '../ExpensePlusPanels';
import { HeroSurface, BentoBack, BentoFill, bentoHeroInk } from '../bento';
import { topCategories, categorySeries, seriesFor, sparkPoints, statusLine, limitText, rowLabel, urgentDues, TOP_COUNT } from '../expenseOverview';
import { dailyLimitStatus, cashAccountId } from '../expenseSmart';
import ManageTab from '../ExpenseManage';
import { moveToNextMonth, nearMonthEnd } from '../expenseSplit';
import { isLiability } from '../links';
import { TodayCard, SpendCalendar, LoansCard, shareMonthReport, shareMoneySummary, checkDailyLimit, checkBudgets } from '../ExpenseExtras';
import { panel } from '../panelStyle';

/** Ledger's page title for each tab (the header row names the tab you are on). */
const LEDGER_TITLES = { home: 'Expenses', dashboard: 'Month', all: 'Transactions', manage: 'Accounts', insights: 'Insights', settings: 'Settings' };

// Shared empties: a fresh [] / {} on each render made the memos below recompute every time.
const NO_LIST = [];
const NO_MAP = {};

const groupSum = (rows, pick) => {
  const map = new Map();
  for (const r of rows) {
    const k = pick(r) || 'Unknown';
    map.set(k, (map.get(k) || 0) + Number(r.amount || 0));
  }
  return [...map.entries()]
    // A category whose refunds are larger than its spends this month has nothing to show in a chart.
    .filter(([, value]) => value > 0.004)
    .map(([label, value], i) => ({ label, value, color: PALETTE[i % PALETTE.length] }))
    .sort((a, b) => b.value - a.value);
};

/** "Expense" or "Not counted" next to a spend, so the two are never confused. Nothing for income / transfers. */
function CountBadge({ x }) {
  const t = useTheme();
  const K = usePal();
  if (x.type !== 'spend') return null;
  const off = x.isExpense === false;
  return (
    <View style={{ marginLeft: 6, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: off ? t.surfaceAlt : blend(K.danger, 0.12, t.surface), borderWidth: off ? 1 : 0, borderColor: K.sep, borderStyle: off ? 'dashed' : 'solid' }}>
      <Text style={{ color: off ? K.dim : K.danger, fontWeight: '800', fontSize: t.fs(10.5) }}>{off ? 'NOT COUNTED' : 'EXPENSE'}</Text>
    </View>
  );
}

// A symbol for every category, including ones you add (categoryIcons.js).
const getIcon = (cat) => iconFor(cat || 'Uncategorised');

/** A section title with an optional link on the right ("See all", "Edit"). */

/** One entry in the "Check this total" sheet; tap to open it. */
function CheckLine({ x, onOpen }) {
  const t = useTheme();
  const K = usePal();
  return (
    <Pressable accessibilityRole="button" onPress={() => onOpen(x)} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: 0.5, borderTopColor: K.sep }}>
      <View style={{ flex: 1, marginRight: 8 }}>
        <Text style={{ color: K.text, fontSize: t.fs(13.5) }} numberOfLines={1}>{`${entrySymbol(x) ? `${entrySymbol(x)} ` : ''}${x.party || 'Unknown'}`}</Text>
        <Small>{new Date(x.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{x.source === 'sms' ? ' · from bank SMS' : ' · typed in'}{x.category ? ` · ${x.category}` : ''}</Small>
      </View>
      <Text style={{ color: K.text, fontWeight: '700' }}>{inr(x.amount)}</Text>
    </Pressable>
  );
}

function SectionHead({ title, right, rightIcon, onRight }) {
  const t = useTheme();
  const K = usePal();
  const k = t.iosTok;
  if (t.ios) {
    // iOS: a small grey upper-case header above the group; the link on the right in system blue.
    return (
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 5, paddingHorizontal: 4 }}>
        <Text accessibilityRole="header" style={{ color: k.secondary, fontSize: t.fs(13), fontWeight: '600', flexShrink: 1 }}>{tr(title)}</Text>
        {!!right && <Pressable accessibilityRole="button" onPress={onRight} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 28 }}>{!!rightIcon && <UiGlyph name={rightIcon} size={16} color={k.blue} />}<Text style={{ color: k.blue, fontSize: t.fs(k.headerText + 1) }}>{tr(right)}</Text></Pressable>}
      </Row>
    );
  }
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 8, paddingHorizontal: 2 }}>
      <Text style={{ color: K.text, fontSize: t.fs(19), fontWeight: '800' }}>{tr(title)}</Text>
      {!!right && <Pressable accessibilityRole="button" onPress={onRight} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>{!!rightIcon && <UiGlyph name={rightIcon} size={16} color={K.blue} />}<Text style={{ color: K.blue, fontWeight: '700', fontSize: t.fs(14) }}>{tr(right)}</Text></Pressable>}
    </Row>
  );
}

/** Three figures side by side in one card, divided by hairlines: the summary line every tab opens with. */
function SummaryStrip({ items }) {
  const t = useTheme();
  const K = usePal();
  const k = t.iosTok;
  return (
    <View style={{ flexDirection: 'row', ...(t.ios ? { ...panel(t) } : glassBox(t, { radius: 22 })), paddingVertical: 8, marginBottom: 10 }}>
      {items.map(([label, value, tone], i) => (
        <View key={label} style={{ flex: 1, alignItems: 'flex-start', paddingHorizontal: 10, borderLeftWidth: i ? (t.ios ? k.sepWidth : 1) : 0, borderLeftColor: t.ios ? k.sep : t.glass.line }}>
          <Caption numberOfLines={1}>{label}</Caption>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: t.ios ? k.label : tone || K.text, fontWeight: '800', fontSize: t.fs(16), marginTop: 1, fontVariant: ['tabular-nums'] }}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

/** A row of rounded choice chips; the chosen one is filled. */
function ChipRow({ options, value, onChange, segmented }) {
  const t = useTheme();
  const K = usePal();
  // Ledger: always a row of small chips (never the big segmented bar).
  if (t.ledger) return <KitChipRow style={{ marginBottom: 6 }}>{options.map(([key, label]) => <KitChip key={key} label={label} selected={value === key} onPress={() => onChange(key)} />)}</KitChipRow>;
  if (t.ios && segmented && options.length <= 4) return <View style={{ marginBottom: 12 }}><IosSegmented options={options} value={value} onChange={onChange} accessibilityLabel="Show" /></View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[CHIP_ROW.frame, { marginBottom: 6 }]} contentContainerStyle={[CHIP_ROW.content, { gap: 8 }]}>
      {options.map(([key, label]) => {
        const on = value === key;
        return (
          <Pressable key={key} onPress={() => onChange(key)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 16, ...chipGlass(t, on) }}>
            <Text style={{ color: on ? BRAND.white : K.text, fontWeight: on ? '700' : '500', fontSize: t.fs(14) }}>{label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** The accounts the rows read their bank / card names from (set by the Expenses screen each time it draws). */
const ROW_ACCOUNTS = { list: [] };
/** What a row's pill does: opens the expense / bank sheet for that entry (set by the Expenses screen each time it draws). */
const ROW_ACTIONS = { openFlag: null };

/** A small rounded tag on a transaction row: counted or not, and the bank or card. */
function TxnPill({ tone, text }) {
  const t = useTheme();
  const K = usePal();
  const colour = { ok: K.ok, off: K.dim, plan: K.warn, acct: K.blue, card: K.violet || K.blue, sms: K.violet || K.bar || K.blue }[tone] || K.dim;
  return (
    <View style={{ borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: blend(colour, 0.14, t.surface), maxWidth: '100%' }}>
      <Text numberOfLines={1} style={{ color: tone === 'off' ? K.dim : colour, fontSize: t.fs(10.5), fontWeight: '700' }}>{text}</Text>
    </View>
  );
}

/** One transaction: icon, payee, time and category, amount. The same row on every tab; inside a day group the date is left out. */
const TxnRow = React.memo(function TxnRow({ x, first, onPress, onLongPress, showDate = true, enter = null, flag = null }) {
  const t = useTheme();
  const K = usePal();
  const L = useExpensesLook();
  const cs = countState(x);
  const where = whereOf(x, ROW_ACCOUNTS.list);
  const off = isExcluded(x);
  const refund = x.type === 'spend' && Number(x.amount) < 0;      // a refund, saved against the payment it gives back
  const sign = x.type === 'income' || refund ? '+' : x.type === 'transfer' ? '' : '−';
  if (t.ios) {
    // The cleaner row: icon, a real name (a bank's sender code becomes "Yes Bank · UPI"), one grey line, the amount with the account under it,
    // and at most ONE small pill (not counted, or planned). Counted / from SMS and the rest open with the entry.
    const k = t.iosTok;
    const led = !!t.ledger;   // Ledger: a 48 dp row, a 28 dp rounded-square icon, figures in even-width digits
    const amountText = `${sign}${inr(Math.abs(Number(x.amount) || 0))}`;
    const pill = flagPill(x);
    const bank = whereOf(x, ROW_ACCOUNTS.list);
    const when = new Date(x.at);
    const day = when.toLocaleDateString([], { day: 'numeric', month: 'short' });
    // ONE compact row (~54px): icon, name + a small ✓ (counted) or a small grey pill (not expense / planned), one grey line, the amount with
    // "bank · date" under it. The ✓ and the pills open the expense / bank sheet; the rest of the row opens the entry.
    const isIn = x.type === 'income' || refund;
    const arrow = x.type === 'transfer' ? '⇄' : isIn ? '↙' : '↗';
    const arrowColour = x.type === 'transfer' ? L.secondary : isIn ? L.moneyIn : L.blue;
    const symbol = entrySymbol(x);     // the sub-category's (else the category's) symbol where the arrow was
    // Each category's icon sits on its own soft colour (the same colour every time), so a list reads at a glance; transfers stay grey.
    const tintKey = x.type === 'transfer' ? null : categoryTint(x.category || x.main);
    const tintBg = tintKey && k.icons && k.icons[tintKey] ? blend(k.icons[tintKey], k.dark ? 0.26 : 0.16, k.group) : L.chip;
    const metaLine = [
      refund ? `${tr('Refund')} · ${x.category || tr('the payment')}` : x.type === 'transfer' ? tr(isBillPayment(x, ROW_ACCOUNTS.list) ? 'Bill payment' : 'Transfer') : x.category ? `${x.main ? `${x.main} › ` : ''}${x.category}` : x.main || '',
      x.tags?.length ? `#${x.tags.slice(0, 3).join(' #')}` : '',
      x.source === 'sms' ? '✉' : '',
      owedToMe(x) > 0 ? trf('Your share {amt}', { amt: inr(ownAmount(x)) }) : '',
      flag && flag.kind === 'high' && flag.usual ? trf('usually about {amt}', { amt: inr(flag.usual) }) : '',
    ].filter(Boolean).join(' · ');
    const openFlag = () => ROW_ACTIONS.openFlag && ROW_ACTIONS.openFlag(x);
    return (
      <SoftPress scale={0.985} accessibilityRole="button" accessibilityLabel={rowSpeech(x, ROW_ACCOUNTS.list, { tr, amount: amountText })} onPress={onPress} onLongPress={onLongPress}
        style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: led ? 9 : 7, minHeight: led ? k.rowMin + 6 : 54, borderTopWidth: first || led ? 0 : k.sepWidth, borderTopColor: L.hair, opacity: off ? 0.8 : 1 }}>
        {led && !first && <View style={{ position: 'absolute', top: 0, left: k.icon + 12, right: 0, height: 1, backgroundColor: L.hair }} />}
        <IconPop enter={enter} style={{ width: led ? k.icon : 32, height: led ? k.icon : 32, borderRadius: led ? k.iconRadius : 16, backgroundColor: tintBg, alignItems: 'center', justifyContent: 'center', marginRight: led ? 12 : 9 }}>
          {symbol ? <Text style={{ fontSize: t.fs(17) }}>{symbol}</Text> : <Text style={{ color: arrowColour, fontSize: t.fs(16), fontWeight: '800' }}>{arrow}</Text>}
        </IconPop>
        <View style={{ flex: 1, marginRight: 8, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '600', flexShrink: 1 }}>{rowTitle(x)}{!!x.splitId && <Text style={{ color: L.blue, fontSize: t.fs(12), fontWeight: '600' }}>{`  ${x.splitIndex}/${x.splitCount}`}</Text>}</Text>
            {!!flag && (
              // An unusual charge (src/unusualCore.js): "Twice?" for a possible double charge, "Unusual" for far above this shop's usual.
              <View accessible accessibilityLabel={tr(flag.kind === 'double' ? 'Possible double charge' : 'Higher than usual')}
                style={{ marginLeft: 6, height: 20, borderRadius: 10, paddingHorizontal: 7, justifyContent: 'center', backgroundColor: blend(k.icons.orange, k.dark ? 0.28 : 0.16, k.group), flexShrink: 0 }}>
                <Text style={{ color: k.dark ? k.icons.orange : blend(k.icons.orange, 0.7, k.label), fontSize: t.fs(11), fontWeight: '700' }}>{tr(flag.kind === 'double' ? 'Twice?' : 'Unusual')}</Text>
              </View>
            )}
            {!!pill && (
              <Pressable accessibilityRole="button" accessibilityLabel={`${pill.tone === 'off' ? tr('Not expense') : pill.tone === 'plan' ? tr('Planned') : tr('Expense')}. ${tr('Change')}`} hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                onPress={openFlag} style={{ marginLeft: 6, flexShrink: 0 }}>
                {pill.tone === 'ok'
                  ? <Text style={{ color: K.ok, fontSize: t.fs(13), fontWeight: '800' }}>✓</Text>
                  : <TxnPill tone={pill.tone} text={pill.tone === 'off' ? tr('Not expense') : tr('Planned')} />}
              </Pressable>
            )}
          </View>
          {!!metaLine && <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(12.5), marginTop: 2 }}>{metaLine}</Text>}
        </View>
        <View style={{ width: 136, alignItems: 'flex-end', flexShrink: 0 }}>
          <Text numberOfLines={1} style={{ color: isIn ? L.moneyIn : x.type === 'transfer' || off ? L.secondary : L.ink, fontWeight: '700', fontSize: t.fs(15), textAlign: 'right', fontVariant: led ? ['tabular-nums'] : undefined }}>{amountText}</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', maxWidth: '100%' }}>
            {!!bank && <Text numberOfLines={1} ellipsizeMode="tail" style={{ color: L.blue, fontSize: t.fs(12), fontWeight: '500', flexShrink: 1, marginTop: 2 }}>{String(bank.text).replace(/\s*\(\s*to pay\s*\)\s*$/i, '')}</Text>}
            <Text numberOfLines={1} style={{ color: bank ? L.blue : L.secondary, fontSize: t.fs(12), fontWeight: '500', flexShrink: 0, marginTop: 2 }}>{`${bank ? ' · ' : ''}${day}`}</Text>
          </View>
        </View>
      </SoftPress>
    );
  }
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, minHeight: t.ios ? 56 : undefined, borderTopWidth: first ? 0 : t.ios ? t.iosTok.sepWidth : 1, borderTopColor: t.ios ? t.iosTok.sep : t.glass.line, opacity: off ? 0.6 : 1 }}>
      <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: blend(x.type === 'income' ? K.ok : x.type === 'transfer' ? K.dim : K.bar, 0.14, t.surface), alignItems: 'center', justifyContent: 'center', marginRight: 12, borderWidth: off ? 1.5 : 0, borderColor: K.dim, borderStyle: 'dashed' }}>
        <Text style={{ fontSize: t.fs(18) }}>{x.type === 'transfer' ? '🔁' : getIcon(x.category)}</Text>
      </View>
      <View style={{ flex: 1, marginRight: 8 }}>
        <Row style={{ alignItems: 'center' }}>
          <Text style={{ color: K.text, fontSize: t.fs(15), fontWeight: '700', flexShrink: 1 }} numberOfLines={2}>{x.party || 'Unknown'}</Text>
        </Row>
        <Small numberOfLines={1}>
          {showDate ? `${new Date(x.at).toLocaleDateString([], { day: 'numeric', month: 'short' })}, ` : ''}{new Date(x.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          {x.type === 'transfer' ? ' · Transfer' : x.category ? ` · ${x.main ? `${x.main} › ` : ''}${x.category}` : x.main ? ` · ${x.main}` : ''}
          {x.attachments?.length ? ' · 📎' : ''}
          {owedToMe(x) > 0 ? ` · ${trf('Your share {amt}', { amt: inr(ownAmount(x)) })}` : ''}
        </Small>
        {(!!cs.state || !!where) && (
          <Row gap={5} style={{ flexWrap: 'wrap', marginTop: 3 }}>
            {cs.state === 'counted' && <TxnPill tone="ok" text={`✓ ${tr('Counted')}`} />}
            {cs.state === 'off' && <TxnPill tone="off" text={`${tr('Not counted')} · ${tr(cs.reason)}`} />}
            {cs.state === 'planned' && <TxnPill tone="plan" text={trf('Planned · counts on {date}', { date: new Date(x.at).toLocaleDateString([], { day: 'numeric', month: 'short' }) })} />}
            {x.source === 'sms' && <TxnPill tone="sms" text={`✉ ${tr('from SMS')}`} />}
            {!!where && <TxnPill tone={where.kind === 'card' ? 'card' : 'acct'} text={`${where.kind === 'card' ? '💳' : where.kind === 'cash' ? '💵' : where.kind === 'transfer' ? '🔁' : '🏦'} ${where.text}`} />}
          </Row>
        )}
        {refund && <Row gap={4} style={{ alignItems: 'center' }}><UiGlyph name="undo" size={13} color={K.green} /><Small numberOfLines={1} style={{ color: K.green, flexShrink: 1 }}>Refund · taken off {x.category || 'the payment'}</Small></Row>}
        {!!x.paidAt && <Small numberOfLines={1} style={{ color: K.blue }}>{trf('Paid on {date} · counted in this month', { date: new Date(x.paidAt).toLocaleDateString([], { day: 'numeric', month: 'short' }) })}</Small>}
        {!!x.splitId && <Row gap={4} style={{ alignItems: 'center' }}><UiGlyph name="scissors" size={13} color={K.blue} /><Small numberOfLines={1} style={{ color: K.blue, flexShrink: 1 }}>Split: part {x.splitIndex} of {x.splitCount} · {inr(x.splitTotal)} paid</Small></Row>}
        {!!x.tags?.length && <Small numberOfLines={1} style={{ color: K.blue }}>#{x.tags.join('  #')}</Small>}
      </View>
      <Text style={{ color: t.ios ? (x.type === 'income' || refund ? t.iosTok.green : x.type === 'transfer' || off ? t.iosTok.secondary : t.iosTok.label) : x.type === 'income' || refund ? K.ok : x.type === 'transfer' || off ? K.dim : K.text, fontWeight: t.ios ? '600' : '800', fontSize: t.fs(15), textDecorationLine: off ? 'line-through' : 'none' }}>
        {sign}{inr(Math.abs(Number(x.amount) || 0))}
      </Text>
    </Pressable>
  );
}, sameProps(['x', 'first', 'showDate']));   // onPress only closes over x and navigation

/**
 * Filter tab: narrow transactions by main category, category, sub-category
 * and tags, with totals. The numbers come from filterTxns(), which is tested.
 */
// Overview answers "how am I doing this month"; Transactions is the full list; Insights holds budgets, trends, accounts and filters.
const EXPENSE_TABS = [['dashboard', 'Overview'], ['all', 'Transactions'], ['insights', 'Insights'], ['manage', 'Manage']];

/** "September 2026", or "All months" when no month is picked. */
const localDayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The account sheet's draft: the account with every field as text (a credit card's limit, available credit and the day it was read, statement day, due day). */
const acctDraft = (a) => ({
  id: a.id, name: a.name, kind: a.kind || 'bank', opening: String(a.opening ?? 0), last4: cleanLast4(a.last4),
  creditLimit: a.creditLimit != null ? String(a.creditLimit) : '', availableCredit: a.availableCredit != null ? String(a.availableCredit) : '',
  outstandingAsOf: a.outstandingAsOf != null ? String(a.outstandingAsOf) : '', owedMode: a.owedMode === 'outstanding' ? 'outstanding' : 'available',
  availableAsOf: a.availableAsOf || localDayKey(), statementDay: a.statementDay ? String(a.statementDay) : '', statementFrom: a.statementFrom || '', statementDayBefore: a.statementDayBefore ? String(a.statementDayBefore) : '', dueDay: a.dueDay ? String(a.dueDay) : '', paidDue: a.paidDue || '',
});
const periodLabel = (mk) => (mk === ALL_MONTHS ? 'All months' : monthLabel(mk));

function FilterTab({ txns, navigation, period }) {
  const t = useTheme();
  const K = usePal();
  const [f, setF] = useState({ type: null, counting: null, main: null, category: null, sub: null, tags: [], tagMode: 'any' });
  const result = useMemo(() => filterTxns(txns, f), [txns, f]);
  const [limit, setLimit] = useState(20);
  const [open, setOpen] = useState(false);
  useEffect(() => setLimit(20), [f]);

  const set = (patch) => setF((cur) => ({ ...cur, ...patch }));
  const active = !isEmptyFilter(f);
  // Spend and Income each have their own category list; showing the merged
  // list regardless of which type is selected was the "filters aren't
  // separated" problem - the picker below now matches whichever type filter
  // is active, and resets the chosen category if you switch types so a
  // leftover income category doesn't linger while filtering spends.
  const categorySource = f.type === 'income' ? SOURCES.incomeCategory : f.type === 'spend' ? SOURCES.spendCategory : SOURCES.category;
  // Income hides the spends-only "Counting" filter, so it is cleared too - left on, it emptied the list.
  const setType = (v) => set(v === 'income' ? { type: v, counting: null, category: null, main: null, sub: null, tags: [] } : { type: v, category: null });

  const activeCount = [f.type, f.counting, f.main, f.category, f.sub].filter(Boolean).length + (f.tags.length ? 1 : 0);
  return (
    <View>
      <Card style={{ marginBottom: 14 }}>
        <Pressable onPress={() => setOpen((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: open ? 14 : 0 }} accessibilityRole="button">
          <Text style={{ flex: 1, color: K.text, fontWeight: '700', fontSize: t.fs(15) }}>
            {tr('Filters')}{activeCount ? `  ·  ${activeCount} ${tr('on')}` : ''}
          </Text>
          {active && (
            <Pressable accessibilityRole="button" onPress={() => setF({ type: null, counting: null, main: null, category: null, sub: null, tags: [], tagMode: 'any' })} hitSlop={8} style={{ marginRight: 14 }}>
              <Text style={{ color: K.blue, fontWeight: '600' }}>{tr('Clear')}</Text>
            </Pressable>
          )}
          <Text style={{ color: K.dim, fontSize: t.fs(16) }}>{open ? '▴' : '▾'}</Text>
        </Pressable>
        {open && (<>
        <IosSegmented
          style={{ marginBottom: 14 }}
          options={[{ key: 'all', label: 'All' }, { key: 'spend', label: 'Spends' }, { key: 'income', label: 'Income' }]}
          value={f.type || 'all'}
          onChange={(v) => setType(v === 'all' ? null : v)}
        />
        {f.type !== 'income' && (
          <>
            <Small style={{ marginBottom: 6 }}>Counting</Small>
            <IosSegmented
              style={{ marginBottom: 14 }}
              options={[{ key: 'all', label: 'All' }, { key: 'counted', label: 'Counts as expense' }, { key: 'excluded', label: 'Not counted' }]}
              value={f.counting || 'all'}
              onChange={(v) => set({ counting: v === 'all' ? null : v })}
            />
          </>
        )}
        <OptionPicker label="Category" source={categorySource} value={f.category} onChange={(v) => set({ category: v })} allowAny />
        {/* Income entries never have a main category, sub-category or tags
            (see AddTransaction.js), so filtering by them makes no sense here
            and would just be empty, unused controls when Income is selected. */}
        {f.type !== 'income' && (
          <>
            <OptionPicker label="Main category" source={SOURCES.mainCategory} value={f.main} onChange={(v) => set({ main: v })} allowAny />
            <OptionPicker label="Sub-category" source={SOURCES.subCategoryList} value={f.sub} onChange={(v) => set({ sub: v })} allowAny />
            <OptionPicker label="Tags" source={SOURCES.tag} value={f.tags} onChange={(v) => set({ tags: v })} multi allowAny anyLabel="Any tag" />
            {f.tags.length > 1 && (
              <IosSegmented
                options={[{ key: 'any', label: 'Match any tag' }, { key: 'all', label: 'Match all tags' }]}
                value={f.tagMode}
                onChange={(v) => set({ tagMode: v })}
              />
            )}
          </>
        )}
        </>)}
      </Card>

      <SummaryStrip items={[
        ['Spent', inr(result.spent), K.danger],
        ['Received', inr(result.received), K.ok],
        ['Entries', String(result.count)],
      ]} />

      {result.notCounted > 0 && (
        <Small style={{ marginBottom: 8, textAlign: 'center' }}>
          {tr('Spent leaves out')} {inr(result.notCounted)} {tr('marked')} <Text style={{ fontWeight: '800' }}>{tr('Not counted')}</Text> ({tr('dimmed below')}).
        </Small>
      )}
      <Card style={{ paddingVertical: 2, paddingHorizontal: 12 }}>
        {!result.rows.length && (
          <P dim style={{ padding: 16, textAlign: 'center' }}>
            {active ? `Nothing in ${period} matches these filters.` : `No transactions in ${period}.`}
          </P>
        )}
        {result.rows.slice(0, limit).map((x, i) => (
          <TxnRow key={x.id} x={x} first={!i} onPress={() => navigation.navigate('AddTransaction', { edit: x })} />
        ))}
        {result.rows.length > limit && (
          <Pressable accessibilityRole="button" onPress={() => setLimit((n) => nextLimit(n, result.rows.length, 20))} style={{ paddingVertical: 14, alignItems: 'center', borderTopWidth: K.hair, borderTopColor: K.sep }}>
            <Text style={{ color: K.blue, fontWeight: '700' }}>{tr('Show more')} ({result.rows.length - limit} {tr('left')})</Text>
          </Pressable>
        )}
      </Card>
    </View>
  );
}

// Overview: which "More this month" rows are open, kept for the session only (a new launch starts them all closed).
let MORE_OPEN = {};

/** One category on the Overview: a coloured tile, name and amount, a plain-words line, and its last 7 days as a small line. */
const CatRow = React.memo(function CatRow({ item, status, series, first, onPress }) {
  const t = useTheme();
  const K = usePal();
  const over = status.kind === 'over';
  const name = plainName(item.label);
  const flat = !series.some((v) => v > 0);
  const k = t.iosTok;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={rowLabel({ name, amount: item.value, status: status.text })} accessibilityHint={tr('Opens the transactions for this category')} onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 6, borderTopWidth: first ? 0 : t.ios ? 1 : 1, borderTopColor: t.ios ? k.sep : K.sep }}>
      <View style={{ width: t.ios ? k.icon : 40, height: t.ios ? k.icon : 40, borderRadius: t.ios ? k.iconRadius : 13, backgroundColor: blend(item.color || K.bar, 0.18, t.surface), alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
        <Text style={{ fontSize: t.fs(t.ios ? 16 : 20) }}>{getIcon(item.label)}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Row style={{ alignItems: 'center' }}>
          <Text style={{ flex: 1, color: t.ios ? k.label : K.text, fontWeight: '700', fontSize: t.fs(t.ios ? 14 : 16.5) }} numberOfLines={1}>{name}</Text>
          <Text style={{ color: t.ios ? k.label : K.text, fontWeight: '800', fontSize: t.fs(t.ios ? 14 : 16.5), marginLeft: 8, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{inr(item.value)}</Text>
        </Row>
        {!!status.text && <Text style={{ color: t.ios ? (over ? k.red : k.secondary) : over ? K.red : K.dim, fontWeight: over ? '700' : '500', fontSize: t.fs(11.5), marginTop: 1 }} numberOfLines={1}>{status.text}</Text>}
      </View>
      <View style={{ marginLeft: 10, opacity: flat ? 0.4 : 1 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width={48} height={22}>
          <Polyline points={sparkPoints(series, 48, 22)} fill="none" stroke={t.ios ? (flat ? k.secondary : k.blue) : item.color || K.bar} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </View>
      {t.ios && <Text accessibilityElementsHidden importantForAccessibility="no" style={{ color: k.chevron, fontSize: t.fs(22), fontWeight: '600', marginLeft: 6, marginTop: -2 }}>›</Text>}
    </Pressable>
  );
});

/** A figure tile of the Overview ("Today", "Cash in hand"): a colour-filled card in the clean look, the gradient tile in Gradient bento. */
function FigureTile({ grad, tone, label, value, sub, danger, onPress, a11y }) {
  const t = useTheme();
  const K = usePal();
  if (t.ios) {
    // iOS: a flat widget-like tile, the figure in the label colour (red when over).
    return <Tile label={label} figure={value} sub={sub} figureColor={danger ? t.iosTok.red : undefined} subColor={t.iosTok.blue} accessibilityLabel={a11y} onPress={onPress} />;
  }
  const ink = t.bento ? BENTO.onTile : null;
  const body = (
    <>
      <Text style={{ color: ink ? ink.dim : K.dim, fontSize: t.fs(13), fontWeight: '700' }} numberOfLines={1}>{label}</Text>
      <Text style={{ color: ink ? ink.text : danger ? K.red : K.text, fontSize: t.fs(22), fontWeight: '800', marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {!!sub && <Text style={{ color: ink ? ink.dim : K.blue, fontSize: t.fs(12), fontWeight: '600', marginTop: 2 }} numberOfLines={1}>{sub}</Text>}
    </>
  );
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} style={{ flex: 1, minWidth: 0, minHeight: 56 }}>
      {t.bento
        ? <BentoFill grad={grad} style={{ flex: 0, padding: 14, minHeight: t.fs(84) }}>{body}</BentoFill>
        : <View style={{ ...glassBox(t, { radius: 22 }), backgroundColor: tintGlass(t, blend(tone, 0.14, t.surface)), padding: 14, minHeight: t.fs(84) }}>{body}</View>}
    </Pressable>
  );
}

/** A row of "More this month": opens its content right below it (`children`), or runs `onPress` instead (a sheet, another tab). */
function MoreRow({ title, sub, badge, badgeDanger, open, onToggle, onPress, first, children }) {
  const t = useTheme();
  const K = usePal();
  const expandable = !onPress;
  const k = t.iosTok;
  if (t.ios) {
    return (
      <View style={{ borderTopWidth: first ? 0 : k.sepWidth, borderTopColor: k.sep }}>
        <Pressable accessibilityRole="button" accessibilityState={expandable ? { expanded: !!open } : undefined}
          accessibilityLabel={[tr(title), sub, badge ? String(badge) : ''].filter(Boolean).join(', ')}
          onPress={expandable ? onToggle : onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: k.rowMin, paddingVertical: 6, backgroundColor: pressed ? k.pressed : 'transparent' })}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: k.label, fontSize: t.fs(k.rowText) }} numberOfLines={2}>{tr(title)}</Text>
            {!!sub && <Text style={{ color: badgeDanger ? k.red : k.secondary, fontSize: t.fs(k.subText), marginTop: 1 }} numberOfLines={2}>{sub}</Text>}
          </View>
          {!!badge && <View style={{ marginLeft: 8 }}><IosBadge count={Number(badge)} tone={badgeDanger ? 'red' : 'blue'} /></View>}
          <Text style={{ color: k.chevron, fontSize: t.fs(22), fontWeight: '600', marginLeft: 8, width: 16, textAlign: 'center', marginTop: expandable && open ? 0 : -2 }}>{expandable && open ? '⌄' : '›'}</Text>
        </Pressable>
        {expandable && open && <InCardCtx.Provider value><View style={{ paddingBottom: 6 }}>{children}</View></InCardCtx.Provider>}
      </View>
    );
  }
  return (
    <View style={{ borderTopWidth: first ? 0 : K.hair, borderTopColor: K.sep }}>
      <Pressable accessibilityRole="button" accessibilityState={expandable ? { expanded: !!open } : undefined}
        accessibilityLabel={[tr(title), sub, badge ? String(badge) : ''].filter(Boolean).join(', ')}
        onPress={expandable ? onToggle : onPress} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: K.text, fontWeight: '700', fontSize: t.fs(16) }} numberOfLines={2}>{tr(title)}</Text>
          {!!sub && <Text style={{ color: badgeDanger ? K.red : K.dim, fontWeight: badgeDanger ? '700' : '500', fontSize: t.fs(13), marginTop: 1 }} numberOfLines={2}>{sub}</Text>}
        </View>
        {!!badge && (
          <View style={{ minWidth: 26, height: 26, paddingHorizontal: 8, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginLeft: 8, backgroundColor: badgeDanger ? blend(K.danger, 0.14, t.surface) : blend(K.bar, 0.14, t.surface) }}>
            <Text style={{ color: badgeDanger ? K.red : K.blue, fontWeight: '800', fontSize: t.fs(13) }}>{badge}</Text>
          </View>
        )}
        <Text style={{ color: K.dim, fontSize: t.fs(22), marginLeft: 10, width: 18, textAlign: 'center' }}>{expandable && open ? '⌄' : '›'}</Text>
      </Pressable>
      {expandable && open && <InCardCtx.Provider value><View style={{ paddingBottom: 6 }}>{children}</View></InCardCtx.Provider>}
    </View>
  );
}

export default function Expenses({ navigation, route, section = 'expenses', onSection, onPage }) {
  const t = useTheme();
  const { ready: drawn } = useAfterInteractions(true);      // the page opens at once; its heavy lists draw on the next idle moment, soft grey shapes meanwhile
  const K = usePal();
  const inSheet = !!React.useContext(SheetCtx);
  const { data, update } = useStore();
  useScreenActions(t.ios ? { ownHeader: true } : undefined);          // iOS look: the screen draws its own top row, so no shared Back / Done bar
  ROW_ACCOUNTS.list = data?.expenses?.accounts || [];
  const [flagId, setFlagId] = useState(null);                  // the entry whose expense / bank sheet is open
  ROW_ACTIONS.openFlag = (x) => setFlagId(x.id);
  const { width } = useWindowDimensions();
  
  // The month every tab on this screen shows; ALL_MONTHS lifts the limit.
  const [mk, setMk] = useState(monthKey());
  // Transactions list: everything, only spends that count, or only spends marked "Not counted".
  const [countMode, setCountMode] = useState('all');
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  // Bulk delete: one button, then choose a day, the shown month, or everything.
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteScope, setDeleteScope] = useState('day');
  const [deleteDay, setDeleteDay] = useState(new Date().toISOString());
  const isAll = mk === ALL_MONTHS;
  // Money Hub: Settings is a tab of the app's own bottom bar (src/shell/MainTabs.js), not of this screen's bar. `section` says which one is shown.
  const [tabState, setTabState] = useTabHistory(t.ios ? tabFor(route?.params?.tab) : (route?.params?.tab || 'dashboard'));
  const inSettings = section === 'settings';
  const activeTab = inSettings ? 'settings' : (tabState === 'settings' ? (t.ios ? 'home' : 'dashboard') : tabState);
  useEffect(() => { onPage?.(EXPENSE_PAGE[activeTab] || ''); }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps
  const setActiveTab = (next) => {
    if (next === 'settings') { onSection?.('settings'); return; }
    if (inSettings) onSection?.('expenses');
    setTabState(next);
  };       // iOS: Home | History | + | Insights | Accounts ('dashboard' is the Month overview behind Home)
  const L = useExpensesLook();
  const [monthDetailOpen, setMonthDetailOpen] = useState(false);   // the whole month in detail
  const [payDetailOpen, setPayDetailOpen] = useState(false);       // everything to pay, in order
  const [goalsOpen, setGoalsOpen] = useState(false);            // Settings > Money > Savings goals
  const [subsOpen, setSubsOpen] = useState(false);              // Settings > Money > Subscriptions
  const [backupOpen, setBackupOpen] = useState(false);          // Settings > Data > Backup & restore
  const [dupOpen, setDupOpen] = useState(false);                // Settings > Data > Duplicate entries
  const [reconcileOpen, setReconcileOpen] = useState(false);    // Settings > Organise > Reconcile a statement (PhonePe PDF)
  const [settingsSub, setSettingsSub] = useState(null);       // a page inside Settings (src/settingsListCore.js SETTINGS_PAGE_TITLES), or null for the list
  const [loansOpen, setLoansOpen] = useState(false);              // Loans: money given and taken, what is owed on cards and shared bills
  const [milkOpen, setMilkOpen] = useState(false);               // Milk & Water: the daily deliveries kept as a bill to pay
  const [txnMoreOpen, setTxnMoreOpen] = useState(false);       // Transactions: the ⋯ menu (bank messages, paste, export)
  const [txnTab, setTxnTab] = useState('txns');                // Transactions: Transactions | Categories | Merchants
  const [merchantOpen, setMerchantOpen] = useState(null);        // the merchant page's name
  const [splitOpen, setSplitOpen] = useState(false);
  const [remindOpen, setRemindOpen] = useState(false);
  const [insightTab, setInsightTab] = useState('categories');   // Insights: Categories | Merchants | Trends | Budgets
  const [moreSheet, setMoreSheet] = useState(null);             // settings: 'lists' (categories and tags) | 'rules' | 'repeat'
  const [catSel, setCatSel] = useState([]);                  // Insights > Categories: the ticked category names
  const fabBottom = useAboveBottomBar();
  const barSpace = useBottomBarSpace();
  // Light tints of the theme's colours, readable on the gradient hero card.
  // The hero card is the logo's navy, so white text and the logo's teal, amber and coral read clearly on it
  // (on a violet card the pale green and pink figures blended into the background).
  // The summary card: a white card with dark text and soft violet tiles.
  // Settings > Appearance > Style: in Gradient bento the same card is an orange gradient with white text (src/bento.js).
  const hero = t.bento ? bentoHeroInk() : {
    text: K.text, dim: K.dim,
    tile: blend(K.bar, 0.07, t.surface), chip: blend(K.bar, 0.12, t.surface), track: t.bgAlt,
    good: K.green, warn: t.warnText, bad: K.red,
    card: { ...glassBox(t, { radius: 26 }) },
  };
  // Opened from the daily review alert: show the list even if the screen was already open.
  useEffect(() => { if (route?.params?.tab) setActiveTab(t.ios ? tabFor(route.params.tab) : route.params.tab); }, [route?.params?.tab]);  // eslint-disable-line react-hooks/exhaustive-deps
  const [query, setQuery] = useState('');
  
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [ringOpen, setRingOpen] = useState(false);          // the Home ring's settings
  const [smsOpen, setSmsOpen] = useState(false);
  const setSetOpen = (v) => { if (v) onSection?.('settings'); };       // old callers: opening Settings now means going to its tab
  const [budgetDraft, setBudgetDraft] = useState('');
  const [catBudgets, setCatBudgets] = useState({});
  const [pctDraft, setPctDraft] = useState({});        // the budget sheet's % per main category, as typed
  const [smsText, setSmsText] = useState('');
  const [showAll, setShowAll] = useState(false);
  // Transactions tab: type, payment mode, account, category and sort (expenseList.js), set in the Filter sheet.
  const [listFilter, setListFilter] = useState(EMPTY_LIST_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const [multiOpen, setMultiOpen] = useState(false);          // iOS look: the Spend | Income multi-choice filters (Transactions button, Insights chip)
  const [multiF, setMultiF] = useState(emptyFilters);
  const setLF = (patch) => setListFilter((f) => ({ ...f, ...patch }));
  const [undo, setUndo] = useState(null);           // { id, message }: an entry deleted on the edit screen, offered back here
  const [catDrill, setCatDrill] = useState(null);
  const [smsReviewOpen, setSmsReviewOpen] = useState(false);
  const plusSign = (x) => (x.type === 'income' || x.amount < 0 ? '+' : '−');
  const [nameFor, setNameFor] = useState(null);       // a waiting bank row with no name: { row, text } while its "Who was it?" sheet is open
  useEffect(() => { if (smsReviewOpen) update((db) => tidyReviewDb(db)); }, [smsReviewOpen]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Bank-SMS capture (the downloaded app only): the switch, and the explanation shown before Android's own permission dialog.
  const smsCfg = smsSettingsOf(data.settings);
  const canReadSms = smsReaderAvailable();
  const [smsDisclose, setSmsDisclose] = useState(false);
  const smsFrom = smsFromOf(data.settings);
  const [smsFromOpen, setSmsFromOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const setSmsFrom = (ymd) => update({ settings: { smsFrom: ymd } });
  const readMessagesNow = () => captureNow(update, smsWindowSeconds(smsFrom), { interactive: true }).then((n) => { const s = captureStats(); alertTr(n ? 'Messages read' : 'Nothing new', n ? trf('{n} new bank messages are waiting to be checked.', { n }) : (s && s.looked ? trf('{looked} messages looked at: {already} already in your entries, {deleted} deleted by you earlier, {merged} joined to another entry, {notMoney} not money messages.', { looked: s.looked, already: s.already, deleted: s.deleted, merged: s.merged, notMoney: s.notMoney }) : 'No new bank messages dated on or after the start date.')); }).catch((e) => { quiet('Expenses')(e); alertTr('Could not read the messages', e?.message || 'Try again.'); });
  const toggleSmsCapture = (on) => {
    if (!on) { update({ settings: { smsCapture: false } }); return; }
    setSmsDisclose(true);
  };
  const allowSmsCapture = async () => {
    setSmsDisclose(false);
    const perm = await requestSmsPermission();
    if (!perm.granted) {
      if (perm.blocked) alertTr('Allow it in the phone settings', 'Android keeps the SMS permission off for apps installed from a file until you allow it: open the app info, tap the three dots, choose "Allow restricted settings", then switch this on again.', [{ text: 'Not now' }, { text: 'Open app settings', onPress: () => openAppSettings() }]);
      else alertTr('Permission needed', 'Without SMS access the app cannot read bank messages.');
      return;
    }
    update({ settings: { smsCapture: true } });
    requestTrackingPermissions().then(() => startTracking()).catch(quiet('Expenses'));      // the service that sees a new message at once
    captureNow(update, smsWindowSeconds(smsFrom), { wait: true }).catch(quiet('Expenses'));    // the messages from the start date straight away (after any quick check running now)
  };
  // Back on this screen: anything captured meanwhile.
  useFocusEffect(useCallback(() => {
    if (smsCfg.capture && canReadSms) captureNow(update, 24 * 60 * 60).catch(quiet('Expenses'));
  }, [smsCfg.capture, canReadSms])); // eslint-disable-line react-hooks/exhaustive-deps
  const [checkOpen, setCheckOpen] = useState(false);       // "Check this total"
  const [myTotal, setMyTotal] = useState('');
  const [editAcct, setEditAcct] = useState(null);

  const PAGE = 25;

  const review = { enabled: true, time: '21:00', ...(data.settings?.expenseReview || {}) };
  const setLook = (patch) => update((db) => ({ ...db, settings: { ...db.settings, ...patch } }));   // Settings > Look: style and light / dark
  const setReview = (patch) => update((db) => ({ ...db, settings: { ...db.settings, expenseReview: { ...review, ...(db.settings?.expenseReview || {}), ...patch } } }));
  /** Account edits live here, beside the balances they change. */
  const saveAcct = () => {
    const probe = SOURCES.account.update(data, editAcct.id, editAcct);
    if (probe.error) { alertTr('Cannot save', probe.error); return; }
    update((db) => SOURCES.account.update(db, editAcct.id, editAcct).db);
    setEditAcct(null);
  };
  const deleteAcct = () => {
    const probe = SOURCES.account.remove(data, editAcct.id);
    if (probe.error) { alertTr('Cannot delete', probe.error); return; }
    alertTr(trf('Delete "{name}"?', { name: editAcct.name }), 'No transactions use it, so no balances change.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { update((db) => SOURCES.account.remove(db, editAcct.id).db); setEditAcct(null); } },
    ]);
  };

  const txns = data.expenses.txns || NO_LIST;
  // The Home's last seven days (counted spends, refunds taken off), only while Home is the tab in front.
  const weekLineNow = useMemo(() => (t.ios && activeTab === 'home' ? weekLine(txns, new Date()) : null), [txns, t.ios, activeTab]);
  const homeWeek = useMemo(() => (t.ios && (activeTab === 'home' || activeTab === 'dashboard') ? weekSpend(txns, new Date()) : null), [txns, t.ios, activeTab]);
  // The daily limit's one notification a day, checked whenever entries change (a save, a delete).
  // Repeating expenses turn into entries on their day when the screen opens; an entry is never made twice for one date.
  useEffect(() => {
    const rec = data.expenses.recurring || [];
    if (!rec.length) return;
    update((db) => {
      const ex = db.expenses;
      const r = generateRecurring(ex.recurring || [], ex.txns || [], new Date());
      if (!r.added.length && r.recurring.every((x, i) => x === (ex.recurring || [])[i])) return db;
      return { ...db, expenses: { ...ex, txns: [...r.added, ...(ex.txns || [])], recurring: r.recurring } };
    });
  }, [data.expenses.recurring]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { checkBudgets(data.expenses, update).catch(quiet('Expenses')); }, [txns, data.expenses.budgets, data.expenses.categoryBudgets, data.expenses.mainCategoryBudgets]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { checkDailyLimit(data.expenses, update).catch(quiet('Expenses')); }, [txns, data.expenses.dailyLimit]); // eslint-disable-line react-hooks/exhaustive-deps
  const isCurrent = mk === monthKey();

  const month = useMemo(() => scopeToMonth(txns, mk), [txns, mk]);
  const months = useMemo(() => monthsWithTxns(txns, monthKey()), [txns]);
  const stepMonth = (n) => setMk((cur) => addMonths(cur === ALL_MONTHS ? monthKey() : cur, n));
  
  // Bank messages an older version read by itself and that still wait for review (no new ones are added).
  const unreviewed = useMemo(() => txns.filter((x) => x.needsReview), [txns]);
  // The unusual-charge tags on the list's rows (src/unusualCore.js), the same alerts the Dashboard shows.
  const rowFlags = useMemo(() => unusualFlags(unusualAlerts(data, new Date())), [txns, data.settings?.unusual, data.settings?.unusualOk]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (route?.params?.review && unreviewed.length) setSmsReviewOpen(true); }, [route?.params?.review, route?.params?.at]);   // eslint-disable-line react-hooks/exhaustive-deps  Home's bank message card opens the review sheet
  const [reviewLimit, setReviewLimit] = useState(40);   // the bank-message sheet draws 40 rows, then more on request
  const reviewPage = pageOf(unreviewed, reviewLimit);
  // The quick review choices for every waiting entry, worked out once per change (not on every redraw): the payee memory and your usual
  // categories go through all entries, so they are built once for the whole list, not once per card.
  const reviewChoiceMap = useMemo(() => {
    if (!smsReviewOpen || !unreviewed.length) return {};
    const E = data.expenses;
    const rules = payeeRulesOf(txns);
    const now = Date.now();
    const usual = { spend: usualCategories(txns, 'spend', now), income: usualCategories(txns, 'income', now) };
    const out = {};
    for (const x of unreviewed) {
      const kind = x.type === 'income' ? 'income' : 'spend';
      out[x.id] = reviewChoices(x, { rules, categoryRules: E.categoryRules || [], categories: kind === 'income' ? E.incomeCategories || [] : E.spendCategories || [], txns, now, usual: usual[kind] });
    }
    return out;
  }, [smsReviewOpen, unreviewed, txns, data.expenses.categoryRules, data.expenses.incomeCategories, data.expenses.spendCategories]);   // eslint-disable-line react-hooks/exhaustive-deps
  const confidentPicks = useMemo(() => {
    const out = {};
    for (const x of unreviewed) { const p = confidentPick(x, reviewChoiceMap[x.id] || []); if (p && !isVpaParty(x.party)) out[x.id] = p; }
    return out;
  }, [unreviewed, reviewChoiceMap]);
  const confidentCount = Object.keys(confidentPicks).length;
  const [bulkUndo, setBulkUndo] = useState(null);   // { message, undo }: the Undo inside the review sheet after a bulk save
  const bulkUndoTimer = useRef(null);
  useEffect(() => () => clearTimeout(bulkUndoTimer.current), []);
  // "Save N with a suggestion": only entries with a filled-in or sure category are saved; the rest stay for review. Undo puts them back.
  const saveAllConfident = () => {
    const picks = confidentPicks;
    const n = Object.keys(picks).length;
    let before = [];
    update((db) => { const r = saveConfident(db, picks); before = r.before; return r.db; });
    const message = trf(n === 1 ? 'Saved {n} entry' : 'Saved {n} entries', { n });
    const undoIt = () => update((db) => restoreRows(db, before));
    if (n < unreviewed.length) {
      // Some stay, so the sheet stays open over the screen's Undo bar: the Undo shows inside the sheet for a few seconds instead.
      clearTimeout(bulkUndoTimer.current);
      setBulkUndo({ message, undo: undoIt });
      bulkUndoTimer.current = setTimeout(() => setBulkUndo(null), 8000);
      return;
    }
    // All saved: the sheet closes by itself and the screen's Undo bar shows.
    setPendingUndo('Expenses', { message, undo: undoIt });
    const u = takePendingUndo('Expenses');
    if (u) setUndo(u);
  };
  // Overview's "Recent": the newest three saved entries of the month.
  const recent = useMemo(() => month.filter((x) => !x.needsReview).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 3), [month]);
  // Read messages that look like a loan being paid (the person's name, or exactly what is owed): one tap makes them that loan's payment.
  const loanHits = useMemo(() => loanSuggestions(data, unreviewed), [unreviewed, data.loans]);   // eslint-disable-line react-hooks/exhaustive-deps
  const matchLoan = (hit) => update((db) => adoptEntry(db, hit.txn.id, hit.target).db);
  const dupCount = useMemo(() => findDuplicateGroups(data).length, [data.expenses?.txns, data.loans, data.settings?.dupKept]);   // eslint-disable-line react-hooks/exhaustive-deps
  const duesNow = useMemo(() => duesView(data, new Date()), [data.expenses, data.loans, data.deliveries]);   // eslint-disable-line react-hooks/exhaustive-deps
  const todayRows = useMemo(() => todayEntries(txns, new Date()), [txns]);       // Home's "Today" (the new Daily Expenses)
  // Ledger's Home also lists yesterday under its own heading.
  const yesterdayRows = useMemo(() => { if (!t.ledger) return NO_LIST; const n = new Date(); return todayEntries(txns, new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1, 12)); }, [txns, t.ledger]);

  // Worked out once per change of the month's entries (not on every redraw). An entry dated ahead is planned, not spent yet:
  // it is left out of "spent", the budget bars and the plan, and shown as planned.
  const { spends, income, ahead } = useMemo(() => {
    const now = new Date(); const sp = []; const inc = []; let later = 0;
    for (const x of month) {
      if (x.needsReview) continue;
      const fut = isFuture(x, now);
      if (x.type === 'spend' && x.isExpense !== false) { if (fut) later += ownAmount(x); else sp.push(ownRow(x)); } else if (x.type === 'income' && !fut) inc.push(x);
    }
    return { spends: sp, income: inc, ahead: Math.round(later * 100) / 100 };
  }, [month]);

  const spent = useMemo(() => spends.reduce((s, x) => s + Number(x.amount || 0), 0), [spends]);
  const earned = useMemo(() => income.reduce((s, x) => s + Number(x.amount || 0), 0), [income]);
  // Budgets are per month, so there is none to show for "All months".
  const budget = isAll ? 0 : Number(data.expenses.budgets[mk] || 0);
  // Savings: this month's target, what overspending took off it, and the running total across months.
  const ledger = useMemo(() => savingsLedger(txns, data.expenses.budgets, data.expenses.mainCategoryBudgets, isAll ? monthKey() : mk), [txns, data.expenses.budgets, data.expenses.mainCategoryBudgets, mk, isAll]);
  const monthSaving = isAll ? null : ledger.months.find((x) => x.mk === mk) || null;
  const catBudget = (!isAll && data.expenses.categoryBudgets[mk]) || NO_MAP;
  const mainCatBudget = (!isAll && data.expenses.mainCategoryBudgets?.[mk]) || NO_MAP;
  const remaining = Math.max(0, budget - spent);

  const daysLeft = useMemo(() => {
    if (!isCurrent) return 1;
    const now = new Date();
    return Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1);
  }, [isCurrent]);
  
  // What can go on spending each day for the rest of the month without touching the Savings share.
  const spendAllowance = monthSaving && monthSaving.target > 0 ? Math.max(0, budget - monthSaving.target - monthSaving.spent) : remaining;
  const safeToSpend = budget ? spendAllowance / daysLeft : 0;
  // What can be spent this month: the budget less the Savings share, against spending that is not Savings.
  const hasSavingsShare = !!monthSaving && monthSaving.target > 0;
  const spendCap = hasSavingsShare ? Math.max(0, budget - monthSaving.target) : budget;
  const spendBase = hasSavingsShare ? monthSaving.spent : spent;
  // The one 'Budget' every iOS screen shows: Needs + Wants (the salary less the Savings share), so Home, Transactions and Insights agree.
  const shownBudget = t.ios && budget > 0 ? needsWantsShare(mainCatBudget, budget, monthSaving ? monthSaving.target : 0) : budget;
  // The Home ring: what it counts and its limit are the user's choice (settings.ringCfg); by default it is as before.
  const ring = useMemo(() => ringModel({ spends, cfg: data.settings?.ringCfg, share: needsWantsShare(mainCatBudget, budget, monthSaving ? monthSaving.target : 0), salary: budget, daysLeft, isCurrent }), [spends, data.settings?.ringCfg, mainCatBudget, monthSaving, budget, daysLeft, isCurrent]);
  const formatK = (n) => n >= 1000 ? `₹${(n / 1000).toFixed(1)}K` : inr(n);

  // An entry with no category chosen groups as "Uncategorised", not "null".
  const breakdownData = useMemo(() => groupSum(spends, (r) => r.category || 'Uncategorised'), [spends]);
  const catPick = useMemo(() => selectedBreakdown(breakdownData, catSel), [breakdownData, catSel]);
  // Insights → Categories against last month: last month's counted spends by category (the same rules as `spends`).
  const lastMk = isAll ? null : addMonths(mk, -1);
  const catVs = useMemo(() => {
    if (!lastMk) return null;
    const rows = [];
    // This month is compared with the same days of last month (1st to today's date), not with the whole of it.
    const upTo = isCurrent ? new Date().getDate() : 0;
    for (const x of scopeToMonth(txns, lastMk)) if (!x.needsReview && x.type === 'spend' && x.isExpense !== false && sameDaysSoFar(x.at, upTo)) rows.push(ownRow(x));
    return categoryDeltas(breakdownData, groupSum(rows, (r) => r.category || 'Uncategorised'));
  }, [txns, lastMk, breakdownData, isCurrent]);
  const catVsLabel = lastMk ? vsMonthLabel(lastMk, isCurrent ? new Date().getDate() : 0) : '';

  // Repeating payments with their real next due date (a month after the last payment).
  const dues = useMemo(() => duesFromTxns(txns, new Date(), monthKey), [txns]);
  // What is left to spend for the rest of this month, for planning the days ahead.
  const plan = useMemo(
    () => (isCurrent && !isAll && budget > 0 ? spendPlan({ budget, monthSaving, limits: mainCatBudget, spends, dues }) : null),
    [isCurrent, isAll, budget, monthSaving, mainCatBudget, spends, dues],
  );
  const [showAllDues, setShowAllDues] = useState(false);
  // Category and Needs/Wants/Savings limits for the month against what was spent.
  const limits = useMemo(() => budgetUsage(spends, catBudget, Object.fromEntries(Object.entries(mainCatBudget).filter(([k]) => !isSavingsMain(k)))), [spends, catBudget, mainCatBudget]);
  const budgetBars = useMemo(() => (isAll ? null : budgetLines({ spends, budget: shownBudget, catBudgets: catBudget, mk })), [spends, shownBudget, catBudget, mk, isAll]);
  const limitFor = (name) => limits.find((l) => l.kind === 'category' && l.name === name);
  const payAgain = (d) => navigation.navigate('AddTransaction', { prefill: {
    type: 'spend', party: d.last.party, amount: d.last.amount, main: d.last.main, category: d.last.category,
    sub: d.last.sub, mode: d.last.mode, account: d.last.account, tags: d.last.tags, repeats: true,
  } });

  // Balance at the end of the chosen month, with that month's money in / out.
  const balances = useMemo(() => accountSummaries(data.expenses.accounts, txns, mk), [data.expenses.accounts, txns, mk]);

  /**
   * Transactions in the chosen month (or every month), newest first. Search
   * covers payee, every category level, tags, mode and the amount.
   */
  const listed = useMemo(
    () => listTransactions(filterByCounting(month.filter((x) => !x.needsReview), countMode), { ...listFilter, query }),
    [month, query, countMode, listFilter],
  );
  const choices = useMemo(() => filterChoices(month, data.expenses.accounts), [month, data.expenses.accounts]);
  const filterN = activeFilterCount(listFilter);
  const split = useMemo(() => countSplit(month.filter((x) => !x.needsReview)), [month]);

  // Only the first ten render until the user asks for the rest.
  const visible = useMemo(() => (showAll ? listed : listed.slice(0, PAGE)), [listed, showAll]);
  const hiddenCount = Math.max(0, listed.length - PAGE);

  // A new search or month should collapse the list again.
  useEffect(() => { setShowAll(false); }, [query, mk, countMode]);   // a new search, month or Counted / Not counted filter starts collapsed
  useEffect(() => { setShowAll(false); }, [listFilter]);
  const sections = useMemo(() => daySections(visible, listFilter.sort), [visible, listFilter.sort]);

  // An entry deleted on the edit screen: Undo here, on the list it came back to.
  useFocusEffect(useCallback(() => { const u = takePendingUndo('Expenses'); if (u) setUndo(u); }, []));
  // A statement line opened in the entry form: coming back reopens the reconcile sheet where it was, to go on down the list.
  const backToReconcile = useRef(false);
  useFocusEffect(useCallback(() => { if (backToReconcile.current) { backToReconcile.current = false; setReconcileOpen(true); } }, []));
  // Opened for one entry (search, a notification): { openId, at } opens it for editing.
  // "Open Loans" / "Open Milk & Water" on an entry those tools keep (AddTransaction's LinkedEntry): back here with the tool's sheet open.
  const openTool = route?.params?.openTool;
  useEffect(() => {
    if (!openTool) return;
    if (openTool === 'Loans') setLoansOpen(true); else if (openTool === 'Deliveries') setMilkOpen(true);
    navigation.setParams({ openTool: undefined });
  }, [openTool, route?.params?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const openId = route?.params?.openId;
  useEffect(() => {
    if (!openId) return;
    const x = txns.find((y) => y.id === openId);
    navigation.setParams({ openId: undefined });
    if (x) navigation.navigate('AddTransaction', { edit: x });
  }, [openId, route?.params?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  // Insights > Compare 3 months: the shown month and the two before it (this month when "All months").
  const [compareBy, setCompareBy] = useState('category');
  const [showAllCompare, setShowAllCompare] = useState(false);
  const compare = useMemo(() => compareMonths(txns, isAll ? monthKey() : mk, compareBy, 3), [txns, mk, isAll, compareBy]);

  const trend = useMemo(() => {
    const keys = [];
    const end = isAll ? monthKey() : mk;
    for (let i = 5; i >= 0; i--) keys.push(addMonths(end, -i));
    // One pass over the entries for all six months (it was twelve).
    const at = new Map(keys.map((k, i) => [k, i]));
    const spend = keys.map(() => 0); const inc = keys.map(() => 0);
    for (const x of txns) {
      if (x.needsReview || (x.type !== 'spend' && x.type !== 'income')) continue;
      const i = at.get(monthKey(new Date(x.at)));
      if (i === undefined) continue;
      if (x.type === 'income') inc[i] += Number(x.amount || 0); else if (x.isExpense !== false) spend[i] += Number(x.amount || 0);
    }
    return { keys, labels: keys.map((k) => monthLabel(k).slice(0, 3)), spend, income: inc };
  }, [txns, mk, isAll]);

  /**
   * Trend-by-month drill-down: tap a month -> main-category breakdown for
   * that month -> tap a main category -> category breakdown -> tap a
   * category -> sub-category breakdown -> tap a sub-category -> tag
   * breakdown. `drill` holds however far down the chain the user has gone;
   * each field set narrows the transactions the next level groups.
   */
  const [drill, setDrill] = useState(null); // { month, main, category, sub }

  const drillView = useMemo(() => {
    if (!drill) return null;
    let rows = txns.filter((x) => x.type === 'spend' && x.isExpense !== false && !x.needsReview && monthKey(new Date(x.at)) === drill.month);
    if (drill.main) rows = rows.filter((x) => (x.main || 'Uncategorised') === drill.main);
    if (drill.category) rows = rows.filter((x) => (x.category || 'Uncategorised') === drill.category);
    if (drill.sub) rows = rows.filter((x) => (x.sub || 'Uncategorised') === drill.sub);

    const total = rows.reduce((s, x) => s + Number(x.amount || 0), 0);
    let level, title, data;
    if (!drill.main) {
      level = 'main'; title = 'By main category';
      data = groupSum(rows, (x) => x.main || 'Uncategorised');
    } else if (!drill.category) {
      level = 'category'; title = 'By category';
      data = groupSum(rows, (x) => x.category || 'Uncategorised');
    } else if (!drill.sub) {
      level = 'sub'; title = 'By sub-category';
      data = groupSum(rows, (x) => x.sub || 'Uncategorised');
    } else {
      level = 'tags'; title = 'By tag';
      const map = new Map();
      for (const x of rows) {
        const tags = x.tags?.length ? x.tags : ['No tag'];
        for (const tg of tags) map.set(tg, (map.get(tg) || 0) + Number(x.amount || 0));
      }
      data = [...map.entries()].map(([label, value], i) => ({ label, value, color: PALETTE[i % PALETTE.length] })).sort((a, b) => b.value - a.value);
    }

    const crumbs = [monthLabel(drill.month), drill.main, drill.category, drill.sub].filter(Boolean);
    return { level, title, data, total, crumbs };
  }, [drill, txns]);

  const drillPress = (label) => {
    if (!drill) return;
    if (drillView.level === 'main') setDrill({ ...drill, main: label });
    else if (drillView.level === 'category') setDrill({ ...drill, category: label });
    else if (drillView.level === 'sub') setDrill({ ...drill, sub: label });
    // 'tags' is the last level - nothing further to open.
  };

  const drillBack = () => {
    if (!drill) return;
    if (drill.sub) setDrill({ ...drill, sub: null });
    else if (drill.category) setDrill({ ...drill, category: null });
    else if (drill.main) setDrill({ ...drill, main: null });
    else setDrill(null);
  };

  // First-run checklist on Home (src/firstRun.js).
  const [backedUp, setBackedUp] = useState(false);
  useEffect(() => { loadPlan().then((p) => setBackedUp(!!p.lastOkAt)).catch(() => {}); }, [backupOpen]);
  const firstRun = firstRunView({ accounts: (data.expenses.accounts || []).length, entries: (data.expenses.txns || []).length, hasBudget: Number(data.expenses.budgets?.[mk] || 0) > 0, backedUp }, !!data.settings?.hideFirstRun);
  const onFirstStep = (key) => {
    if (key === 'account') setActiveTab('manage');
    else if (key === 'entry') navigation.navigate('AddTransaction', {});
    else if (key === 'budget') openBudget();
    else if (key === 'backup') setBackupOpen(true);
  };

  const mainCats = data.expenses.mainCategories || [];
  const openBudget = () => {
    if (isAll) return alertTr('Pick a month', 'Budgets are set per month. Choose a month at the top first.');
    setBudgetDraft(String(budget || ''));
    setCatBudgets({ ...catBudget });
    const pcts = mainPcts(data.expenses.mainCategoryPcts, mainCats);
    setPctDraft(Object.fromEntries(Object.entries(pcts).map(([k, v]) => [k, String(v)])));
    setBudgetOpen(true);
  };
  const draftPcts = Object.fromEntries(mainCats.map((c) => [c, Math.max(0, Number(String(pctDraft[c] ?? '').replace(',', '.')) || 0)]));
  const draftPctTotal = Object.values(draftPcts).reduce((x, y) => x + y, 0);
  const draftSplit = splitBudget(parseAmountInput(budgetDraft) || 0, draftPcts);

  const saveBudget = () => {
    const amount = parseAmountInput(budgetDraft) || 0;
    const doSave = () => {
      update((db) => ({
        ...db,
        expenses: {
          ...db.expenses,
          budgets: { ...db.expenses.budgets, [mk]: amount },
          // The percentages are yours for every month; the amounts are this month's budget split by them.
          mainCategoryPcts: { ...(db.expenses.mainCategoryPcts || {}), ...draftPcts },
          mainCategoryBudgets: { ...db.expenses.mainCategoryBudgets, [mk]: Object.fromEntries(Object.entries(splitBudget(amount, draftPcts)).filter(([, v]) => v > 0)) },
          categoryBudgets: { ...db.expenses.categoryBudgets, [mk]: Object.fromEntries(Object.entries(catBudgets).filter(([, v]) => parseAmountInput(v) > 0).map(([k, v]) => [k, parseAmountInput(v)])) },
        },
      }));
      setBudgetOpen(false);
    };
    if (amount > 0 && Math.round(draftPctTotal) !== 100) {
      return alertTr(trf('The split adds up to {pct}%', { pct: Math.round(draftPctTotal * 10) / 10 }), 'Usually it is 100% of the budget. Save anyway?', [{ text: 'Fix it' }, { text: 'Save anyway', onPress: doSave }]);
    }
    doSave();
  };

  const importSms = () => {
    const parsed = parseFinancialSms(smsText);
    if (!parsed) return alertTr('Nothing recognised', 'No amount or direction found in that message.');
    if (isAlreadyImported(txns, parsed)) return alertTr('Already logged', 'A matching entry (same amount and payee, within a few minutes) is already recorded.');
    setSmsOpen(false); setSmsText('');
    // Pre-filled from what you saved before: the payee's remembered category, an ATM withdrawal as cash moved to the
    // Cash wallet, a refund linked to the payment it refunds (expenseSmart.js). You check and save it on the next screen.
    navigation.navigate('AddTransaction', { prefill: applyRules([prepareSmsRow(parsed, { txns, accounts: data.expenses.accounts || [], accountMap: data.settings?.smsAccountMap || {} })], data.expenses.categoryRules || [])[0] });
  };

  /** The chosen month's transactions (or all of them) as a CSV file, shared to Drive / email / Files. */
  const exportCsv = async () => {
    const rows = expensesToCsvRows(month, data.expenses.accounts);
    if (!rows.length) return alertTr('Nothing to export', trf('No transactions in {period}.', { period: periodLabel(mk) }));
    try {
      await shareCsv(rows, `daily-expenses-${isAll ? 'all' : mk}.csv`, EXPENSE_CSV_COLUMNS);
    } catch (e) { alertTr('Export failed', e.message); }
  };

  /**
   * Adds transactions from a CSV (this app's export, an axio expense report,
   * or a sheet with Date / Amount / Type columns). Nothing is replaced: rows already here are skipped.
   */
  const importCsv = async () => {
    try {
      const text = await pickCsvText();
      if (text == null) return;
      const rows = expenseRowsFromCsv(text);
      const res = csvRowsToExpenses(rows, { accounts: data.expenses.accounts, existing: txns });
      const skippedNote = res.skipped.length
        ? `\n\n${trf(res.skipped.length === 1 ? '{n} row could not be read:' : '{n} rows could not be read:', { n: res.skipped.length })}\n` + res.skipped.slice(0, 5).map((x) => `• ${trf('line {n}', { n: x.line })}: ${tr(x.reason)}`).join('\n') + (res.skipped.length > 5 ? '\n…' : '')
        : '';
      const dupNote = res.duplicates ? `\n${trf('{n} already here, skipped.', { n: res.duplicates })}` : '';
      if (!res.txns.length) return alertTr('Nothing new to import', `${tr('No new transactions found.')}${dupNote}${skippedNote}`);
      alertTr(
        'Import transactions',
        `${trf(res.txns.length === 1 ? 'Add {n} transaction?' : 'Add {n} transactions?', { n: res.txns.length })}${dupNote}${skippedNote}\n\n${tr('After importing, open Accounts > Set up accounts to match each account\'s type and balance.')}`,
        [
          { text: 'Cancel' },
          {
            text: 'Import',
            onPress: () => update((db) => normaliseOptions({
              ...db,
              expenses: { ...db.expenses, accounts: res.accounts, txns: [...applyRules(res.txns, db.expenses.categoryRules || []), ...db.expenses.txns] },
            })),
          },
        ],
      );
    } catch (e) { alertTr('Import failed', e.message); }
  };

  // The JSON backup: save a file (entries, accounts with their types and balances, budgets, receipts, settings), or restore one by adding
  // what is missing or replacing everything. A backup locked with an account key cannot be opened here (src/jsonBackupCore.js).
  const restoreBackupFile = async (given) => {
    try {
      const text = typeof given === 'string' ? given : await pickJsonBackupText();
      if (text == null) return;
      const parsed = parseBackupText(text);
      if (parsed.error) return alertTr('Cannot restore', parsed.error);
      if (parsed.backup.portfolioOnly) {   // an old Investment Tracker file: only the portfolio comes in
        const n = holdingCount(parsed.backup.local.portfolio);
        const put = async (mode) => { await restorePhoneLocal(parsed.backup.local, mode); alertTr('Restored', trf('{n} investment holdings were in this file. They are in Investments now.', { n })); };
        return alertTr(
          'Restore Investment Tracker file',
          trf('This is an Investment Tracker backup with {n} holdings. Only Investments changes; your expenses and loans are not touched.', { n }),
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Add what is missing', onPress: () => put('merge') },
            { text: 'Replace Investments', style: 'destructive', onPress: () => alertTr('Replace Investments?', 'Holdings that are not in the file will be gone from Investments. Add what is missing is safer.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Replace', style: 'destructive', onPress: () => put('replace') }]) },
          ],
        );
      }
      const sound = checkIntegrity(parsed.backup);
      if (!sound.ok) return alertTr('Cannot restore', `This backup file is damaged (${sound.problem}). Nothing was changed. Try an earlier backup.`);
      const sum = backupSummary(parsed.backup);
      const impact = restoreImpact(data, parsed.backup);
      const when = sum.exportedAt ? new Date(sum.exportedAt).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '';
      const apply = async (mode) => {
        try {
          const restored = await withPhotosRestored(parsed.backup);
          update((db) => restoreBackup(db, restored, mode));
          if (restored.full) await restorePhoneLocal(restored.local, mode);
          const cardWords = restored.full ? restoreCardsWords(cardsRestoreResult()) : '';
          alertTr('Restored', `${trf('{n} entries and {a} accounts are in this backup.', { n: sum.entries, a: sum.accounts })}${cardWords ? `\n\n${tr(cardWords)}` : ''}`);
        } catch (e) { alertTr('Restore failed', e.message); }
      };
      alertTr(
        'Restore backup',
        `${when ? `${trf('Backup from {date}', { date: when })}: ` : ''}${trf('{n} entries, {a} accounts.', { n: sum.entries, a: sum.accounts })}\n${trf('Here now: {n} entries.', { n: impact.mine })}\n\n${tr('Add what is missing keeps everything you have here and adds')} ${impact.added}. ${tr('Replace everything makes this app match the backup')}${impact.lost > 0 ? `: ${trf('{n} entries here are not in the backup and would be deleted.', { n: impact.lost })}` : '.'}`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Add what is missing', onPress: () => apply('merge') },
          { text: 'Replace everything', style: 'destructive', onPress: () => alertTr('Replace everything?', impact.lost > 0 ? trf('{n} entries that are not in the backup will be gone from this app, and income or transfers among them change your balances. Add what is missing is safer.', { n: impact.lost }) : 'Entries and accounts that are not in the backup will be gone from this app.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Replace', style: 'destructive', onPress: () => apply('replace') }]) },
        ],
      );
    } catch (e) { alertTr('Restore failed', e.message); }
  };

  const deletePlan = useMemo(
    () => splitForDelete(txns, deleteScope, { day: deleteDay, month: mk }),
    [txns, deleteScope, deleteDay, mk],
  );
  const deleteWhat = deleteScope === 'all'
    ? tr('every daily-expense transaction')
    : deleteScope === 'month'
      ? trf('all transactions in {period}', { period: periodLabel(mk) })
      : trf('all transactions on {day}', { day: new Date(deleteDay).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) });
  // Swipe on a row: left deletes it (Undo for a few seconds), right copies it to now. An entry kept by Loans and the like
  // is changed in its own tool.
  const deleteOne = (x) => {
    if (x.link) return alertTr('Kept by another tool', 'This entry comes from another tool (a loan, a goal ...). Change or delete it there.');
    update((db) => deleteExpenseTxns(db, new Set([x.id])));
    setPendingUndo('Expenses', {
      message: trf('{party} deleted', { party: x.party || tr('Entry') }),
      undo: () => update((db) => restoreExpenseTxns(db, [x])),
      commit: () => (x.attachments || []).forEach((a) => deleteFile(a.uri)),
    });
    const u = takePendingUndo('Expenses');
    if (u) setUndo(u);
  };
  const copyToToday = (x) => {
    if (x.link || x.splitId) return navigation.navigate('AddTransaction', { prefill: { ...x, id: undefined, link: undefined, splitId: undefined, at: new Date().toISOString(), attachments: [] } });
    const copy = { ...x, id: uid(), at: new Date().toISOString(), attachments: [], recurringId: undefined, recurringOn: undefined, source: 'manual', smsKey: undefined, raw: undefined };
    update((db) => ({ ...db, expenses: { ...db.expenses, txns: [copy, ...(db.expenses.txns || [])] } }));
    setPendingUndo('Expenses', { message: trf('{party} copied to today', { party: x.party || tr('Entry') }), undo: () => update((db) => deleteExpenseTxns(db, new Set([copy.id]))) });
    const u = takePendingUndo('Expenses');
    if (u) setUndo(u);
  };
  // Swipe "Duplicate": opens Add with a copy dated today, to change before it is saved (a long press still copies at once).
  const duplicateTxn = (x) => navigation.navigate('AddTransaction', { prefill: duplicateDraft(x) });
  // Swipe "Not expense" / "Count as expense" on a spend: flips whether it counts (the same change the ✓ sheet makes), with an Undo.
  const flipExpense = (x) => {
    const acts = rowSwipeActions(x);
    if (!acts.notExpense) return;
    const next = acts.notExpenseNext;
    update((db) => ({ ...db, expenses: { ...db.expenses, txns: setExpenseFlag(db.expenses.txns || [], x.id, next) } }));
    setPendingUndo('Expenses', {
      message: next === false ? tr('Marked not an expense') : tr('Counted as an expense'),
      undo: () => update((db) => ({ ...db, expenses: { ...db.expenses, txns: setExpenseFlag(db.expenses.txns || [], x.id, !(next === false)) } })),
    });
    const u = takePendingUndo('Expenses');
    if (u) setUndo(u);
  };
  const runDelete = () => {
    const n = deletePlan.remove.length;
    if (!n) return;
    alertTr(
      trf(n === 1 ? 'Delete {n} transaction?' : 'Delete {n} transactions?', { n }),
      `${trf('This removes {what}.', { what: deleteWhat })} ${tr('You can undo it for a few seconds after.')}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            const rows = deletePlan.remove;
            const gone = new Set(rows.map((x) => x.id));
            update((db) => deleteExpenseTxns(db, gone));
            // Undo for a few seconds; their receipt photos are removed only once the undo has passed, so an undo brings them back whole.
            setPendingUndo('Expenses', {
              message: trf(rows.length === 1 ? '{n} transaction deleted' : '{n} transactions deleted', { n: rows.length }),
              undo: () => update((db) => restoreExpenseTxns(db, rows)),
              commit: () => rows.forEach((x) => (x.attachments || []).forEach((a) => deleteFile(a.uri))),
            });
            const u = takePendingUndo('Expenses');
            if (u) setUndo(u);
            setDeleteOpen(false);
          },
        },
      ],
    );
  };

  // ---- Overview (first tab): category-first (src/expenseOverview.js) ----
  const nowD = new Date();
  const series7 = useMemo(() => categorySeries(txns, new Date()), [txns]);
  const topCats = useMemo(() => topCategories(breakdownData, TOP_COUNT), [breakdownData]);
  const sumStatus = !isAll && budget > 0 ? statusLine({ budget: Math.max(spendCap, 0.005), spent: spendBase }) : statusLine({});
  const acctNow = useMemo(() => accountSummaries(data.expenses.accounts, txns, ALL_MONTHS), [data.expenses.accounts, txns]);
  const owed = useMemo(() => acctNow.filter((a) => isLiability(a) && a.balance < -0.005), [acctNow]);
  const owedTotal = owed.reduce((sum, a) => sum - a.balance, 0);
  const cashId = cashAccountId(data.expenses.accounts || []);
  const cashNow = cashId ? acctNow.find((a) => a.id === cashId) : null;
  const todaySt = dailyLimitStatus(txns, data.expenses.dailyLimit, nowD, null, { countPlanned: data.expenses.dailyLimitCountsPlanned === true });
  const openDues = dues.filter((d) => d.state !== 'paid');
  const urgent = urgentDues(openDues);
  const monthEndRows = (() => {
    if (!nearMonthEnd(nowD) || mk !== monthKey()) return [];
    const from = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() - 3).getTime();
    return month.filter((x) => x.type === 'spend' && !x.needsReview && !x.link && !x.splitId && !x.paidAt && Date.parse(x.at) >= from).slice(0, 6);
  })();
  const nextMonthName = new Date(nowD.getFullYear(), nowD.getMonth() + 1, 1).toLocaleDateString('en-IN', { month: 'long' });
  // Rows of "More this month" open in place; which are open is kept for the session (MORE_OPEN).
  const [moreOpen, setMoreOpen] = useState(() => ({ ...MORE_OPEN }));
  const toggleMore = (k) => setMoreOpen((o) => { const n = { ...o, [k]: !o[k] }; MORE_OPEN = n; return n; });
  const toTransactions = (filter, counting = 'all') => { setListFilter(filter); setQuery(''); setCountMode(counting); setActiveTab('all'); };
  // A category tapped anywhere opens its sheet, entries grouped by sub-category and super sub-category; "Open in Transactions" there
  // still gives the plain filtered list.
  const openCategory = (label) => setCatDrill(label || 'Uncategorised');
  const openCategoryList = (label) => {
    if (label === 'Uncategorised') return setCatDrill(label);
    toTransactions({ ...EMPTY_LIST_FILTER, type: 'spend', category: label }, 'counted');
  };
  useEffect(() => onCategoryRequest((label) => { if (onSection) onSection('expenses'); setMk(monthKey()); setCatDrill(label); }), []);   // eslint-disable-line react-hooks/exhaustive-deps
  const openToday = () => { setMk(monthKey()); toTransactions(EMPTY_LIST_FILTER); };
  const withdrawCash = () => navigation.navigate('AddTransaction', { prefill: { type: 'transfer', toAccount: cashId, party: 'ATM cash withdrawal → Cash' } });

  const pillLook = (h) => (t.ios ? { backgroundColor: t.iosTok.fill, borderRadius: h / 2 } : glassPill(t));
  const headRight = (
          <Row gap={6} style={{ alignItems: 'center' }}>
          {!(t.ios && activeTab === 'all') && <Row style={{ alignItems: 'center', gap: 0, ...pillLook(40), paddingHorizontal: 2 }}>
            <Pressable accessibilityRole="button" onPress={() => stepMonth(-1)} hitSlop={8} accessibilityLabel={tr('Previous month')}
              style={{ width: 30, height: 36, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: K.text, fontSize: t.fs(20), fontWeight: '700' }}>‹</Text>
            </Pressable>
            <Pressable hitSlop={4} accessibilityRole="button" onPress={() => setMonthPickerOpen(true)} accessibilityLabel={tr('Choose month')}
              style={{ minHeight: 36, justifyContent: 'center' }}>
              <Text style={{ color: K.text, fontWeight: '700', fontSize: t.fs(14) }} numberOfLines={1}>{t.ios ? shortPeriod(mk) : periodLabel(mk)} ▾</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => stepMonth(1)} hitSlop={8} accessibilityLabel={tr('Next month')}
              style={{ width: 30, height: 36, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: K.text, fontSize: t.fs(20), fontWeight: '700' }}>›</Text>
            </Pressable>
          </Row>}
          <Pressable accessibilityRole="button" onPress={() => setSetOpen(true)} hitSlop={8} accessibilityLabel={tr('Expense settings')}
            style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', ...pillLook(36) }}>
            <UiGlyph name="config" size={19} color={t.ios ? t.iosTok.blue : K.dim} />
          </Pressable>
          </Row>
  );

  // Settings is the last tab of the bottom bar (no longer a sheet behind a gear). Other sheets it opens leave it where it is.
  // Leaving the Settings tab closes the page that was open in it.
  useEffect(() => { if (activeTab !== 'settings') setSettingsSub(null); }, [activeTab]);
  const settingsPage = (
    <SettingsHome page={settingsSub} setPage={setSettingsSub} data={data} mk={mk} isAll={isAll} monthName={monthLabel(mk)} budget={budget} review={review} setReview={setReview} setLook={setLook}
      hasSample={hasSampleData(data)} onSample={() => update((db) => (hasSampleData(db) ? removeSampleData(db) : addSampleData(db, new Date())))}
      dupCount={dupCount} canReadSms={canReadSms} smsCfg={smsCfg} smsFromText={smsFromText(smsFrom)} toggleSms={toggleSmsCapture}
      tools={{ restoreBackupFile: () => restoreBackupFile(), exportCsv, importCsv }}
      go={(where) => {
        const close = () => setSetOpen(false);
        switch (where) {
          case 'budget': if (!isAll) { close(); openBudget(); } break;
          case 'loans': onSection ? onSection('loans') : setLoansOpen(true); break;
          case 'milk': setMilkOpen(true); break;
          case 'backup': close(); setBackupOpen(true); break;
          case 'cards': close(); navigation.navigate('Cards'); break;
          case 'split': close(); setSplitOpen(true); break;
          case 'remind': close(); setRemindOpen(true); break;
          case 'ring': close(); setRingOpen(true); break;
          case 'repeat': close(); setMoreSheet('repeat'); break;
          case 'subs': close(); setSubsOpen(true); break;
          case 'goals': close(); setGoalsOpen(true); break;
          case 'lists': close(); setMoreSheet('lists'); break;
          case 'rules': close(); setMoreSheet('rules'); break;
          case 'accounts': onSection ? onSection('expenses') : null; setActiveTab('manage'); break;
          case 'dups': setDupOpen(true); break;
          case 'reconcile': setReconcileOpen(true); break;
          case 'smsFrom': setSmsFromOpen(true); break;
          case 'smsNow': readMessagesNow(); break;
          case 'paste': close(); setSmsOpen(true); break;
          case 'delete': close(); setDeleteScope(isAll ? 'all' : 'month'); setDeleteOpen(true); break;
          case 'reset': close(); setResetOpen(true); break;
          default: break;
        }
      }} />
  );

  if (!drawn) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.ios ? L.bg : 'transparent' }} edges={inSheet ? ['left', 'right'] : ['top', 'left', 'right']}>
        <View accessible accessibilityLabel="Loading" style={{ padding: 16 }}>
          <Skeleton height={28} width="45%" style={{ marginBottom: 16 }} />
          <Skeleton height={96} radius={20} style={{ marginBottom: 16 }} />
          <SkeletonList rows={5} loading />
        </View>
      </SafeAreaView>
    );
  }

  return (
    // In a tool sheet the sheet already starts below the status bar: the top edge is not added again (no blank band).
    <SafeAreaView style={{ flex: 1, backgroundColor: t.ios ? L.bg : 'transparent' }} edges={inSheet ? ['left', 'right'] : ['top', 'left', 'right']}>
      {(!t.ios || L.bg === 'transparent') && <Backdrop />}
      {/* Header: back, title and settings on one line, then the month and the tabs. It stays put while
          the content scrolls, so the month being shown and the way to switch tab are always in view. */}
      <View style={{ paddingHorizontal: 12, paddingTop: t.ledger ? 2 : 8, paddingBottom: t.ledger ? 2 : 4, backgroundColor: 'transparent' }}>
        {/* One header row: the title, the month switcher, the settings gear and (in a tool sheet) the ✕. Back is the ✕ or a swipe down. */}
        {t.ledger ? (
          // Ledger: one 44 dp row: the tab's title, the month as a small chip, search and settings. No back arrow (Expenses is the app's first screen).
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
            {activeTab === 'settings' && settingsSub && <GlassCircle glyph="chevronLeft" size={40} onPress={() => setSettingsSub(null)} accessibilityLabel={tr('Back')} accessibilityHint={tr('Settings')} />}
            <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flexShrink: 1, color: t.iosTok.label, fontSize: t.fs(20), fontWeight: '800', letterSpacing: -0.2 }}>{tr(activeTab === 'settings' && settingsSub ? SETTINGS_PAGE_TITLES[settingsSub] : LEDGER_TITLES[activeTab] || 'Expenses')}</Text>
            {activeTab !== 'settings' && <KitChip label={`${shortPeriod(mk)} ▾`} accessibilityLabel={`${tr('Choose month')}: ${shortPeriod(mk)}`} onPress={() => setMonthPickerOpen(true)} />}
            <View style={{ flex: 1 }} />
            {activeTab !== 'all' && activeTab !== 'settings' && (
              <Pressable accessibilityRole="button" accessibilityLabel={tr('Search transactions')} onPress={() => toTransactions(EMPTY_LIST_FILTER)} hitSlop={6} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                <UiGlyph name="search" size={19} color={t.iosTok.secondary} />
              </Pressable>
            )}
          </View>
        ) : t.ios ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6, paddingHorizontal: 4 }}>
            <Row gap={2} style={{ alignItems: 'center', flexShrink: 1 }}>
              <ExpensesBack onPress={() => (navigation.canGoBack?.() ? navigation.goBack() : null)} />
              <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flexShrink: 1, color: t.iosTok.label, fontSize: t.fs(24), fontWeight: '700', letterSpacing: 0.3 }}>{tr('Expenses')}</Text>
            </Row>
            {headRight}
          </View>
        ) : <PageHeader kicker="Money" title="Daily Expenses" style={{ marginBottom: 6 }} right={headRight} />}
      </View>

      {/* What the dock blurs on a build with expo-blur (src/blurSafe.js); nothing extra on one without. */}
      <BlurTarget style={{ flex: 1 }}>
      {activeTab === 'all' ? (
        <SwipeTabs tabs={(t.ios ? NEW_TABS : EXPENSE_TABS).map((x) => x[0])} value={t.ios ? barTabOf(activeTab) : activeTab} onChange={setActiveTab} style={{ flex: 1 }}>
          {/* A virtualised list: with "Show all" and "All months" thousands of entries are drawn only as they scroll in. */}
          <SectionList
            sections={t.ios && txnTab !== 'txns' ? [] : sections}
            keyExtractor={(x) => x.id}
            keyboardShouldPersistTaps="handled"
            stickySectionHeadersEnabled={!!t.ios}
            initialNumToRender={14}
            maxToRenderPerBatch={10}
            windowSize={7}
            contentContainerStyle={{ paddingBottom: 62 + barSpace }}
            ListHeaderComponent={<View style={{ paddingHorizontal: 12, paddingTop: t.ledger ? 4 : 16 }}>
              {t.ledger ? (
                // Ledger: search right on the page with filter / bank messages / export beside it, then the tabs as small chips.
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', height: 36, borderRadius: t.iosTok.searchRadius, backgroundColor: t.iosTok.fill, paddingHorizontal: 10, gap: 8 }}>
                      <UiGlyph name="search" size={16} color={t.iosTok.secondary} />
                      <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel="Search payee, category, tag or amount" value={query} onChangeText={setQuery} placeholder={tr('Search name, #tag or amount')} placeholderTextColor={t.iosTok.secondary} numberOfLines={1} style={{ flex: 1, minWidth: 0, color: t.iosTok.label, fontSize: t.fs(14), paddingVertical: 0 }} />
                      {!!query && <Pressable accessibilityLabel={tr('Clear search')} accessibilityRole="button" onPress={() => setQuery('')} hitSlop={8}><Text style={{ color: t.iosTok.secondary, fontSize: t.fs(14) }}>✕</Text></Pressable>}
                    </View>
                    <KitChip label={(() => { const n = filterN + activeCountOf(multiF.spend) + activeCountOf(multiF.income); return n > 0 ? `${tr('Filter')} · ${n}` : tr('Filter'); })()} accessibilityLabel={tr('Filter and sort')} selected={filterN + activeCountOf(multiF.spend) + activeCountOf(multiF.income) > 0} onPress={() => setMultiOpen(true)} />
                    <SquareIconButton glyph="⋯" label={unreviewed.length ? `${tr('More')}: ${tr('Bank messages to review')} ${unreviewed.length}` : tr('More')} badge={unreviewed.length} onPress={() => setTxnMoreOpen(true)} />
                  </View>
                  <KitChipRow style={{ marginBottom: 2 }}>
                    {TXN_TABS.map(([key, lbl]) => <KitChip key={key} label={lbl} selected={txnTab === key} onPress={() => setTxnTab(key)} />)}
                  </KitChipRow>
                  {txnTab === 'cats' && (breakdownData.length
                    ? <CategoryCards rows={breakdownData} now={!isAll && mk === monthKey() ? new Date() : null} vs={catVs} vsLabel={catVsLabel} total={spent} budgets={catBudget} onPick={openCategory} onBudget={openBudget} onCategorise={openCategory} />
                    : <P dim style={{ textAlign: 'center', marginVertical: 24 }}>No spending in {periodLabel(mk)} yet.</P>)}
                  {txnTab === 'merchants' && <MerchantsList rows={merchantsRanking(txns, isAll ? undefined : mk, 50)} onPick={(name) => setMerchantOpen(name)} />}
                </>
              ) : t.ios ? (
                <>
                  <TxnTopHeader monthText={shortPeriod(mk)} onMonth={() => setMonthPickerOpen(true)} messages={unreviewed.length} onMessages={() => (unreviewed.length ? setSmsReviewOpen(true) : setSmsOpen(true))}
                    filters={filterN + (query.trim() ? 1 : 0) + activeCountOf(multiF.spend) + activeCountOf(multiF.income)} onFilter={() => setMultiOpen(true)} onExport={exportCsv} />
                  <LookTabStrip value={txnTab} onChange={setTxnTab} />
                  {txnTab === 'cats' && (breakdownData.length
                    ? <CategoryCards rows={breakdownData} now={!isAll && mk === monthKey() ? new Date() : null} vs={catVs} vsLabel={catVsLabel} total={spent} budgets={catBudget} onPick={openCategory} onBudget={openBudget} onCategorise={openCategory} />
                    : <P dim style={{ textAlign: 'center', marginVertical: 24 }}>No spending in {periodLabel(mk)} yet.</P>)}
                  {txnTab === 'merchants' && <MerchantsList rows={merchantsRanking(txns, isAll ? undefined : mk, 50)} onPick={(name) => setMerchantOpen(name)} />}
                </>
              ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', ...glassField(t, { radius: 24 }), paddingHorizontal: 14, marginBottom: 12, height: 48 }}>
                <View style={{ marginRight: 8 }}><UiGlyph name="search" size={17} color={K.dim} /></View>
                <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel="Search payee, category, tag or amount" value={query} onChangeText={setQuery} placeholder={tr('Search payee, category, tag or amount')} placeholderTextColor={K.dim} style={{ flex: 1, color: K.text, fontSize: t.fs(15), paddingVertical: 0 }} />
                {!!query && <Pressable accessibilityLabel={tr('Clear search')} accessibilityRole="button" onPress={() => setQuery('')} hitSlop={8}><Text style={{ color: K.dim }}>✕</Text></Pressable>}
              </View>
              )}
              {(!t.ios || txnTab === 'txns') && (<>
              {!t.ledger && <ChipRow
                options={[['all', tr('All')], ['counted', `${tr('Counted')} · ${split.countedN}`], ['excluded', `${tr('Not counted')} · ${split.notCountedN}`]]}
                value={countMode}
                onChange={setCountMode}
                segmented
              />}
              {t.ios ? ((filterN > 0 || !!query.trim()) && (
                <Pressable accessibilityRole="button" onPress={() => { setQuery(''); setListFilter((f) => ({ ...EMPTY_LIST_FILTER, sort: f.sort })); }} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', marginTop: -6 }}>
                  <Text style={{ color: t.iosTok.blue, fontSize: t.fs(13.5) }}>{tr('Clear filters')}</Text>
                </Pressable>
              )) : (
              <Row style={{ gap: 8, marginTop: -6, marginBottom: 14, flexWrap: 'wrap' }}>
                <Pressable accessibilityRole="button" accessibilityLabel="Filter and sort" onPress={() => setFilterOpen(true)}
                  style={{ paddingHorizontal: 14, paddingVertical: 8, minHeight: 44, justifyContent: 'center', ...(t.ios ? { borderRadius: 20, backgroundColor: filterN ? t.iosTok.blue : t.iosTok.fill } : chipGlass(t, !!filterN)) }}>
                  <Text style={{ color: t.ios ? (filterN ? t.iosTok.onBlue : t.iosTok.blue) : filterN ? BRAND.white : K.text, fontWeight: '700', fontSize: t.fs(13.5) }}>☰ {tr('Filters')}{filterN ? ` · ${filterN}` : ''}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Filter and sort" onPress={() => setFilterOpen(true)}
                  style={{ paddingHorizontal: 14, paddingVertical: 8, minHeight: t.ios ? 44 : undefined, justifyContent: 'center', ...pillLook(40) }}>
                  <Text style={{ color: t.ios ? t.iosTok.blue : K.text, fontWeight: '600', fontSize: t.fs(13.5) }}>↕ {tr((TXN_SORTS.find((x) => x[0] === listFilter.sort) || TXN_SORTS[0])[1])}</Text>
                </Pressable>
                {filterN > 0 && (
                  <Pressable accessibilityRole="button" onPress={() => setListFilter((f) => ({ ...EMPTY_LIST_FILTER, sort: f.sort }))} hitSlop={8} style={{ justifyContent: 'center' }}>
                    <Text style={{ color: t.ios ? t.iosTok.blue : K.blue, fontWeight: t.ios ? '400' : '700', fontSize: t.fs(13.5) }}>{tr('Clear filters')}</Text>
                  </Pressable>
                )}
              </Row>
              )}
              {/* Ledger: the three figures side by side in one slim card. */}
              {t.ledger ? (
                <View accessible accessibilityRole="summary" accessibilityLabel={`${inr(split.counted)} ${tr('counted')}, ${inr(split.notCounted)} ${tr('not counted')}, ${trf(listed.length === 1 ? '{n} entry' : '{n} entries', { n: listed.length })}`}
                  style={{ flexDirection: 'row', backgroundColor: L.card, borderRadius: 12, borderWidth: L.border ? 1 : 0, borderColor: L.border, padding: 3, marginBottom: 6 }}>
                  {/* Tap a figure to show just those entries: Counted, Not counted, or Entries (all). */}
                  {[['counted', tr('Counted'), inr(split.counted), L.ink], ['excluded', tr('Not counted'), inr(split.notCounted), L.secondary], ['all', tr('Entries'), String(listed.length), L.ink]].map(([mode, lbl, val, ink]) => (
                    <Pressable key={mode} accessibilityRole="button" accessibilityState={{ selected: countMode === mode }} accessibilityLabel={`${lbl}: ${val}`} onPress={() => setCountMode(countMode === mode ? 'all' : mode)}
                      style={{ flex: 1, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 9, backgroundColor: countMode === mode && mode !== 'all' ? blend(L.blue, 0.14, L.card) : 'transparent' }}>
                      <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(10.5) }}>{lbl}</Text>
                      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: ink, fontSize: t.fs(15), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{val}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : (<>
              {/* One line instead of three boxes: what counts, what does not (when any), how many entries. */}
              <Text accessibilityRole="summary" style={{ color: K.dim, fontSize: t.fs(13.5), marginBottom: 10, marginLeft: 4 }}>
                <Text style={{ color: K.text, fontWeight: '700' }}>{inr(split.counted)}</Text>{` ${tr('counted')}`}
                {split.notCounted > 0 ? ` · ${inr(split.notCounted)} ${tr('not counted')}` : ''}{` · ${trf(listed.length === 1 ? '{n} entry' : '{n} entries', { n: listed.length })}`}
              </Text>
              </>)}

              {unreviewed.length > 0 && (
                <Pressable accessibilityRole="button" onPress={() => setSmsReviewOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, ...(t.ios ? { backgroundColor: t.iosTok.group, borderRadius: t.iosTok.radius } : { ...glassBox(t, { radius: t.radius - 6, flat: true }), backgroundColor: tintGlass(t, blend(K.warn, 0.14, t.surface)) }), paddingVertical: 11, paddingHorizontal: 14, marginBottom: 14 }}>
                  <View style={{ marginRight: 10 }}><UiIcon name="mail" size={30} tone={K.warn} /></View>
                  <Text style={{ flex: 1, minWidth: 0, color: K.text, fontWeight: '700' }}>{unreviewed.length} {unreviewed.length === 1 ? tr('bank message to review') : tr('bank messages to review')}</Text>
                  <Text style={{ color: K.dim, fontSize: t.fs(20) }}>›</Text>
                </Pressable>
              )}

              {/* No overflow:'hidden' here: on Android that, with the card's
                  elevation inside the sliding tab, clipped every row away and
                  left an empty white card. Rows are grouped under day headings. */}
              {!listed.length && (t.ios ? (
                <EmptyState icon={query.trim() || filterN ? '🔍' : '🧾'}
                  title={query.trim() || filterN ? tr('Nothing matches that search.') : `${tr('No transactions in')} ${periodLabel(mk)}`}
                  body={query.trim() || filterN ? tr('Try fewer filters or another word.') : tr('Tap Add to enter the first one.')}
                  actionLabel={query.trim() || filterN ? 'Clear filters' : '＋ Add entry'}
                  onAction={query.trim() || filterN ? () => { setQuery(''); setListFilter(EMPTY_LIST_FILTER); } : () => navigation.navigate('AddTransaction', {})} />
              ) : (
                <Card style={{ marginBottom: 24 }}>
                  <P dim>{query.trim() || filterN ? 'Nothing matches that search.' : `${tr('No transactions in')} ${periodLabel(mk)}.`}</P>
                </Card>
              ))}
              </>)}
            </View>}
            renderSectionHeader={({ section: day }) => (day.byAmount ? null : t.ledger ? (
              <Row style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 6, backgroundColor: t.bg }}>
                <Text accessibilityRole="header" style={{ color: L.secondary, fontSize: t.fs(13), fontWeight: '600' }}>
                  {day.label}{day.spent > 0 && <Text style={{ color: L.ink, fontVariant: ['tabular-nums'] }}>{` · ${inr(day.spent)}`}</Text>}
                </Text>
                {day.notCounted > 0 && <Text style={{ color: L.secondary, fontSize: t.fs(10.5), textDecorationLine: 'line-through' }}>{inr(day.notCounted)}</Text>}
              </Row>
            ) : t.chat ? (
              <Text accessibilityRole="header" style={{ color: t.iosTok.blue, fontSize: t.fs(13), fontWeight: '600', marginBottom: 1, paddingTop: 6, paddingBottom: 4, paddingHorizontal: 16, backgroundColor: t.bg }}>{`${tr(dayHeading(day))}${day.spent > 0 ? ` · ${inr(day.spent)}` : ''}`}</Text>
            ) : (
              <Row style={{ justifyContent: 'space-between', marginBottom: 2, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 4, backgroundColor: t.bg }}>
                <Small style={{ fontWeight: t.ios ? '400' : '700', color: t.ios ? t.iosTok.secondary : K.dim, letterSpacing: t.ios ? 0 : 0.6, textTransform: 'uppercase' }}>{day.label}</Small>
                <Row style={{ alignItems: 'center', gap: 8 }}>
                  {t.ios && <Small style={{ color: t.iosTok.secondary }}>{dayHeaderText(day)}</Small>}
                  {day.notCounted > 0 && <Small style={{ textDecorationLine: 'line-through' }}>{inr(day.notCounted)}</Small>}
                  {day.spent > 0 && <Small>−{inr(day.spent)}</Small>}
                </Row>
              </Row>
            ))}
            renderItem={({ item: x, index, section }) => {
              const last = index === section.data.length - 1;
              const r = t.ios ? t.iosTok.radius : t.radius - 4;   // the day's rows as one glass card (the rim drawn on its outer edges); iOS: one flat rounded group
              const edge = t.ledger && L.border ? L.border : 'transparent';   // Ledger (light): a hairline round the day's card on the grey page
              const g = t.ios ? { ...t.glass, fill: t.iosTok.group, rim: { top: edge, left: edge, right: edge, bottom: edge } } : t.glass;        // the light list variant: a fill and a hairline rim, no gradient layers per row
              return (
                <View style={{ marginHorizontal: 16, paddingHorizontal: 14, backgroundColor: g.fill, borderTopLeftRadius: index ? 0 : r, borderTopRightRadius: index ? 0 : r, borderBottomLeftRadius: last ? r : 0, borderBottomRightRadius: last ? r : 0, paddingTop: index ? 0 : 2, paddingBottom: last ? 2 : 0, borderTopColor: g.rim.top, borderLeftColor: g.rim.left, borderRightColor: g.rim.right, borderBottomColor: g.rim.bottom, borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: index ? 0 : 1, borderBottomWidth: last ? 1 : 0 }}>
                  {t.ios ? (() => {
                    const acts = rowSwipeActions(x);
                    const row = <TxnRow x={x} first={!index} showDate={!!section.byAmount} flag={rowFlags[x.id] || null} onPress={() => navigation.navigate('AddTransaction', { edit: x })} onLongPress={() => copyToToday(x)} />;
                    return (
                      <StaggerItem index={index}>
                        {acts.canDelete ? (
                          <KitSwipeRow label={rowTitle(x)} actionLabel="Delete" tone="bad" separator={false} last onCommit={() => deleteOne(x)}
                            secondary={[
                              { actionLabel: 'Duplicate', tone: 'blue', onPress: () => duplicateTxn(x) },
                              acts.canSplit && { actionLabel: 'Split', tone: 'good', onPress: () => navigation.navigate('AddTransaction', { edit: x, split: true }) },
                              acts.notExpense && { actionLabel: acts.notExpenseWord, tone: 'plain', onPress: () => flipExpense(x) },
                            ]}>
                            {row}
                          </KitSwipeRow>
                        ) : row}
                      </StaggerItem>
                    );
                  })() : (
                  <SwipeRow onDelete={() => deleteOne(x)} onCopy={() => copyToToday(x)}>
                    <TxnRow x={x} first={!index} showDate={!!section.byAmount} onPress={() => navigation.navigate('AddTransaction', { edit: x })} />
                  </SwipeRow>)}
                </View>
              );
            }}
            renderSectionFooter={() => <View style={{ height: t.ledger ? 10 : 14 }} />}
            ListFooterComponent={<View style={{ paddingHorizontal: 12 }}>
              {hiddenCount > 0 && (
                <MBtn
                  kind="plain" classic="soft"
                  style={{ marginBottom: 24 }}
                  title={showAll ? 'Show less' : `Show all ${listed.length} transactions`}
                  onPress={() => setShowAll((v) => !v)}
                />
              )}

            </View>}
          />
        </SwipeTabs>
      ) : (
      <KeyboardScroll contentContainerStyle={{ paddingBottom: 62 + barSpace + 32 }} keyboardShouldPersistTaps="handled">
        <SwipeTabs tabs={(t.ios ? NEW_TABS : EXPENSE_TABS).map((x) => x[0])} value={t.ios ? barTabOf(activeTab) : activeTab} onChange={setActiveTab}>

        <IosTabFade on={t.ios} tabKey={activeTab} order={['home', 'all', 'manage', 'insights', 'dashboard']}>
        <View style={{ padding: t.ledger ? 12 : 16, paddingTop: t.ledger ? 4 : 16 }}>

          {t.ledger && activeTab === 'home' ? (
            <LedgerHome weekLineData={weekLineNow} firstRun={firstRun} onFirstStep={onFirstStep} onFirstClose={() => update({ settings: { hideFirstRun: true } })} dues={duesNow} duesHidden={!!data.settings?.hideDues} onToggleDues={() => update({ settings: { hideDues: !data.settings?.hideDues } })} onOpenLoans={() => setLoansOpen(true)}
              label={periodLabel(mk)} isCurrent={isCurrent} spent={ring.spent} budget={ring.limit} income={earned} daysLeft={daysLeft} perDay={ring.perDay}
              rows={todayRows} yesterday={yesterdayRows} reviewCount={unreviewed.length}
              onTrends={() => { setInsightTab('trends'); setActiveTab('insights'); }}
              onCategories={() => { setInsightTab('categories'); setActiveTab('insights'); }}
              onAdd={() => navigation.navigate('AddTransaction', {})}
              renderRow={(x, i) => <TxnRow key={x.id} x={x} first={!i} enter={i} onPress={() => navigation.navigate('AddTransaction', { edit: x })} />}
              ring={ring} onRing={() => setRingOpen(true)} week={homeWeek}
              onReview={() => setSmsReviewOpen(true)}
              onSeeAll={() => { setMk(monthKey()); toTransactions(EMPTY_LIST_FILTER); }}
              onOverview={() => setActiveTab('dashboard')}
              onBudget={openBudget}
            />
          ) : t.ios && activeTab === 'home' ? (
            <ExpensesHome
              label={periodLabel(mk)} isCurrent={isCurrent} spent={ring.spent} budget={ring.limit} income={earned} daysLeft={daysLeft} perDay={ring.perDay}
              rows={todayRows} reviewCount={unreviewed.length}
              onTrends={() => { setInsightTab('trends'); setActiveTab('insights'); }}
              onCategories={() => { setInsightTab('categories'); setActiveTab('insights'); }}
              onAdd={() => navigation.navigate('AddTransaction', {})}
              renderRow={(x, i) => <TxnRow key={x.id} x={x} first={!i} enter={i} onPress={() => navigation.navigate('AddTransaction', { edit: x })} />}
              ring={ring} onRing={() => setRingOpen(true)} week={homeWeek}
              onReview={() => setSmsReviewOpen(true)}
              onSeeAll={() => { setMk(monthKey()); toTransactions(EMPTY_LIST_FILTER); }}
              onOverview={() => setActiveTab('dashboard')}
              onBudget={openBudget}
            />
          ) : activeTab === 'dashboard' ? (
            <>
              {/* 1. Summary: what was spent this month, and where it stands against the budget. */}
              {t.ledger ? (
                // Ledger: the same ink summary card as Home; "Check this total" and the budget are chips under it.
                <View style={{ marginBottom: 10 }}>
                  <HeroCard label={periodLabel(mk)} isCurrent={isCurrent} spent={ring.spent} budget={ring.limit} income={earned} perDay={ring.perDay} showSafe={ring.limit > 0 && isCurrent && daysLeft > 0} ring={ring} week={isCurrent ? homeWeek : null} onBudget={openBudget} />
                  <KitChipRow style={{ marginTop: 6 }}>
                    <KitChip tone="blue" label="Check this total" onPress={() => setCheckOpen(true)} />
                    <KitChip tone="blue" label="Month in detail" onPress={() => setMonthDetailOpen(true)} />
                    {hasSavingsShare && <KitChip label={`${inr(monthSaving.target)} ${tr('kept for savings')}`} />}
                  </KitChipRow>
                </View>
              ) : t.ios ? (
                // iOS: a flat summary card: grey caption, the month's spend as one large number, the budget and a status with an icon and words.
                <Card style={{ marginBottom: 14, padding: 18 }}>
                  <Pressable accessibilityRole="button" onPress={() => setCheckOpen(true)} accessibilityLabel={`${isCurrent ? tr('Spent this month') : `${tr('Spent in')} ${periodLabel(mk)}`}, ${inr(spent)}. ${tr('Check this total')}`} style={{ minHeight: 56 }}>
                    <Caption style={{ fontWeight: '600' }} numberOfLines={1}>{isCurrent ? tr('Spent this month') : `${tr('Spent in')} ${periodLabel(mk)}`}</Caption>
                    <BigFigure size={34} style={{ marginTop: 2 }}>{inr(spent)}</BigFigure>
                  </Pressable>
                  {!isAll && (budget > 0 ? (
                    <View style={{ marginTop: 6 }}>
                      <Pressable accessibilityRole="button" accessibilityLabel={`${trf('Budget {amt}', { amt: inr(shownBudget) })}. ${tr('Edit budget')}`} onPress={openBudget} hitSlop={8} style={{ minHeight: 28, justifyContent: 'center' }}>
                        <Caption numberOfLines={1}>{trf('Budget {amt}', { amt: inr(shownBudget) })}</Caption>
                      </Pressable>
                      <Status style={{ marginTop: 6 }} tone={sumStatus.kind === 'over' ? 'bad' : 'ok'} text={sumStatus.text} />
                      {hasSavingsShare && <Caption style={{ marginTop: 4 }} numberOfLines={1}>{inr(monthSaving.target)} {tr('kept for savings')}</Caption>}
                    </View>
                  ) : (
                    <MBtn kind="plain" title="Set a budget" accessibilityLabel={tr('Set a budget')} onPress={openBudget} style={{ alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 0 }} />
                  ))}
                </Card>
              ) : (
              <HeroSurface grad="violet" tool="Expenses" style={[hero.card, { marginBottom: 14, padding: 18 }, !t.bento && { backgroundColor: tintGlass(t, blend(K.bar, 0.12, t.surface)) }]}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <Pressable accessibilityRole="button" onPress={() => setCheckOpen(true)} accessibilityLabel={`${isCurrent ? tr('Spent this month') : `${tr('Spent in')} ${periodLabel(mk)}`}, ${inr(spent)}. ${tr('Check this total')}`} style={{ flex: 1, minWidth: 0, minHeight: 56 }}>
                    <Text style={{ color: hero.dim, fontSize: t.fs(13), fontWeight: '600' }} numberOfLines={1}>{isCurrent ? tr('Spent this month') : `${tr('Spent in')} ${periodLabel(mk)}`}</Text>
                    <Text style={{ color: hero.text, fontSize: t.fs(30), fontWeight: '800', marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{inr(spent)}</Text>
                  </Pressable>
                  {!isAll && (
                    <View style={{ alignItems: 'flex-end', marginLeft: 12, flexShrink: 1 }}>
                      {budget > 0 ? (
                        <>
                          <Pressable accessibilityRole="button" accessibilityLabel={`${trf('Budget {amt}', { amt: inr(shownBudget) })}. ${tr('Edit budget')}`} onPress={openBudget} hitSlop={8}>
                            <Text style={{ color: hero.dim, fontSize: t.fs(13), fontWeight: '600' }} numberOfLines={1}>{trf('Budget {amt}', { amt: inr(shownBudget) })}</Text>
                          </Pressable>
                          <Text style={{ color: sumStatus.kind === 'over' ? hero.bad : hero.good, fontSize: t.fs(16), fontWeight: '800', marginTop: 6 }} numberOfLines={2}>{sumStatus.text}</Text>
                          {hasSavingsShare && <Text style={{ color: hero.dim, fontSize: t.fs(11.5), marginTop: 2 }} numberOfLines={1}>{inr(monthSaving.target)} {tr('kept for savings')}</Text>}
                        </>
                      ) : (
                        <Pressable accessibilityRole="button" accessibilityLabel={tr('Set a budget')} onPress={openBudget} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, backgroundColor: hero.chip }}>
                          <Text style={{ color: hero.text, fontWeight: '800', fontSize: t.fs(14) }}>{tr('Set a budget')}</Text>
                        </Pressable>
                      )}
                    </View>
                  )}
                </Row>
              </HeroSurface>
              )}

              {/* 2. Where it went: the biggest categories, each with its last 7 days. A tap lists that category's entries. */}
              <SectionHead title="Where it went" />
              <Card style={{ marginBottom: 10, paddingVertical: 2, paddingHorizontal: 12 }}>
                {!topCats.top.length && <P dim style={{ paddingVertical: 12 }}>No spending in {periodLabel(mk)} yet.</P>}
                {topCats.top.map((item, i) => {
                  const lim = limitFor(item.label);
                  return <CatRow key={item.label} item={item} first={!i} series={seriesFor(series7, item.label)} status={limitText({ spent: item.value, limit: lim ? lim.limit : 0 })} onPress={() => setCatDrill(item.label)} />;
                })}
                {topCats.top.length > 0 && (
                  <Pressable accessibilityRole="button" onPress={() => setActiveTab('insights')} accessibilityLabel={topCats.hasMore ? `${tr('All categories')}, ${trf('{n} more', { n: topCats.rest.count })}` : tr('All categories')}
                    style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, borderTopWidth: 1, borderTopColor: t.ios ? t.iosTok.sep : K.sep }}>
                    <Text style={{ flex: 1, color: t.ios ? t.iosTok.blue : K.blue, fontWeight: '600', fontSize: t.fs(t.ios ? 14 : 16) }}>{tr('All categories')}{topCats.hasMore ? <Text style={{ color: t.ios ? t.iosTok.secondary : K.dim, fontWeight: '500', fontSize: t.fs(14) }}>{`  ·  ${trf('{n} more', { n: topCats.rest.count })}`}</Text> : null}</Text>
                    <Text style={{ color: t.ios ? t.iosTok.chevron : K.blue, fontSize: t.fs(t.ios ? 26 : 22) }}>›</Text>
                  </Pressable>
                )}
              </Card>

              {/* 3. Today and the cash in hand. */}
              <Row gap={8} style={{ marginBottom: 10 }}>
                <FigureTile grad="teal" tone={K.bar} label={tr('Today')} value={inr(todaySt.spent)} danger={todaySt.over} a11y={`${tr('Today')}, ${inr(todaySt.spent)}. ${tr('Opens the transactions for today')}`} onPress={openToday} />
                {!!cashNow && (
                  <FigureTile grad={cashNow.balance < 0 ? 'coral' : 'amber'} tone={cashNow.balance < 0 ? K.danger : K.ok} label={tr('Cash in hand')} value={cashNow.balance < 0 ? `⚠ ${inr(cashNow.balance)}` : inr(cashNow.balance)} danger={cashNow.balance < 0} sub={tr('＋ Withdrew cash')} a11y={`${tr('Cash in hand')}, ${inr(cashNow.balance)}. ${tr('Withdrew cash')}`} onPress={withdrawCash} />
                )}
              </Row>

              {/* 4. The newest three entries. */}
              <SectionHead title="Recent" right={month.length ? 'See all' : null} onRight={() => toTransactions(EMPTY_LIST_FILTER)} />
              <Card style={{ marginBottom: 10, paddingVertical: 2, paddingHorizontal: 12 }}>
                {!recent.length && <P dim style={{ paddingVertical: 12 }}>Nothing recorded in {periodLabel(mk)}.</P>}
                {recent.map((x, i) => <TxnRow key={x.id} x={x} first={!i} onPress={() => navigation.navigate('AddTransaction', { edit: x })} />)}
              </Card>

              {/* 5. More this month: everything else the Overview used to show, one tap away and closed to begin with. */}
              <SectionHead title="More this month" />
              <Card style={{ marginBottom: 16, paddingVertical: 0, paddingHorizontal: 12 }}>
                {/* MORE_KEYS (src/expenseOverview.js): topay, due, sms, monthend, today, pace, plan, loans, savings, calendar, insights. */}
                {owed.length > 0 && (
                  <MoreRow first title="To pay" sub={trf('{amt} owed', { amt: inr(owedTotal) })} badge={owed.length} badgeDanger open={!!moreOpen.topay} onToggle={() => toggleMore('topay')}>
                    {/* What is owed until it is paid: credit cards and Milk & Water (src/links.js). */}
                    <KitChipRow style={{ marginBottom: 4 }}><KitChip tone="blue" label="Pay plan and details" onPress={() => setPayDetailOpen(true)} /></KitChipRow>
                    {owed.map((a, i) => (
                      <Pressable accessibilityRole="button" key={a.id} accessibilityLabel={`${a.name}, ${tr('to pay')} ${inr(-a.balance)}`}
                        onPress={/payable/i.test(a.kind || '') ? () => setMilkOpen(true) : undefined}
                        style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingVertical: 11, borderTopWidth: i ? K.hair : 0, borderTopColor: K.sep }}>
                        <View style={{ flex: 1, marginRight: 10 }}>
                          <Text style={{ flexShrink: 1, color: K.text, fontWeight: '600', fontSize: t.fs(15) }} numberOfLines={2}>{a.name}</Text>
                          <Small>{tr(/payable/i.test(a.kind || '') ? 'Delivered, not paid yet' : 'Spent on the card, bill not paid yet')}</Small>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ color: K.red, fontWeight: '800' }}>{inr(-a.balance)}</Text>
                          <Small style={{ color: K.blue }}>{tr('Pay ›')}</Small>
                        </View>
                      </Pressable>
                    ))}
                  </MoreRow>
                )}

                {openDues.length > 0 && (
                  <MoreRow first={!owed.length} title="Due soon" sub={urgent > 0 ? trf('{n} late or due today', { n: urgent }) : trf('{n} coming up', { n: openDues.length })} badge={urgent || openDues.length} badgeDanger={urgent > 0} open={!!moreOpen.due} onToggle={() => toggleMore('due')}>
                    {/* Due soon: repeating payments not yet paid this month. */}
                    {(showAllDues ? openDues : openDues.slice(0, 3)).map((d, i) => {
                      const tone = d.state === 'overdue' ? K.red : d.state === 'today' ? t.warnText : K.dim;
                      return (
                        <Pressable accessibilityRole="button" key={d.id} onPress={() => payAgain(d)} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingVertical: 11, borderTopWidth: i ? K.hair : 0, borderTopColor: K.sep }}>
                          <View style={{ flex: 1, marginRight: 10 }}>
                            <Text style={{ flexShrink: 1, color: K.text, fontWeight: '600', fontSize: t.fs(15) }} numberOfLines={2}>{d.party}</Text>
                            <Small style={{ color: tone, fontWeight: d.state === 'upcoming' ? '400' : '700' }}>
                              {dueLabel(d)} · {new Date(d.dueAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}
                            </Small>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={{ color: K.text, fontWeight: '700' }}>{inr(d.amount)}</Text>
                            <Small style={{ color: K.blue }}>Pay ›</Small>
                          </View>
                        </Pressable>
                      );
                    })}
                    {openDues.length > 3 && (
                      <Pressable accessibilityRole="button" onPress={() => setShowAllDues((v) => !v)} style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
                        <Text style={{ color: K.blue, fontWeight: '700', fontSize: t.fs(14) }}>{showAllDues ? 'Show fewer' : `All ${openDues.length}`}</Text>
                      </Pressable>
                    )}
                  </MoreRow>
                )}

                {/* Bank messages waiting: the list is in a sheet. */}
                {unreviewed.length > 0 && (
                  <MoreRow first={!owed.length && !openDues.length} title="Bank messages to review" sub={tr('Check the amount and category, then save.')} badge={unreviewed.length} onPress={() => setSmsReviewOpen(true)} />
                )}

                {/* Month end: the last 3 days' spends can be counted in next month (rent or a fee paid early for it). */}
                {monthEndRows.length > 0 && (
                  <MoreRow first={!owed.length && !openDues.length && !unreviewed.length} title="Month end" sub={trf('Move it, and it counts in {month}', { month: nextMonthName })} open={!!moreOpen.monthend} onToggle={() => toggleMore('monthend')}>
                    <Small style={{ paddingTop: 2 }}>{trf('Paid now for {month}? Move it, and it counts in {month} (it keeps the day it was paid).', { month: nextMonthName })}</Small>
                    {monthEndRows.map((x, i) => (
                      <Row key={x.id} style={{ alignItems: 'center', minHeight: 48, borderTopWidth: i ? K.hair : 0, borderTopColor: K.sep }}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={{ color: K.text, fontWeight: '600' }} numberOfLines={1}>{x.party || 'Unknown'}</Text>
                          <Small>{`${new Date(x.at).toLocaleDateString([], { day: 'numeric', month: 'short' })} · ${inr(x.amount)}`}</Small>
                        </View>
                        <Pressable accessibilityRole="button" accessibilityLabel={trf('Move {name} to {month}', { name: x.party || '', month: nextMonthName })}
                          onPress={() => update((db) => ({ ...db, expenses: { ...db.expenses, txns: (db.expenses.txns || []).map((y) => (y.id === x.id ? moveToNextMonth(y) : y)) } }))}
                          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}>
                          <Text style={{ color: K.blue, fontWeight: '700' }}>{trf('Move to {month}', { month: nextMonthName })}</Text>
                        </Pressable>
                      </Row>
                    ))}
                  </MoreRow>
                )}

                {/* Plan the rest of the month: what can still be spent, per day, per week and per main category. */}
                {!!plan && (
                  <MoreRow title="Plan the month" sub={`${plan.over > 0 ? `−${inr(Math.round(plan.over))}` : inr(Math.round(plan.available))} · ${plan.daysLeft} ${tr('days left')}`} open={!!moreOpen.plan} onToggle={() => toggleMore('plan')}>
                    <View style={{ paddingTop: 4, paddingBottom: 8 }}>
                      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                        <Row gap={8} style={{ alignItems: 'center', flex: 1, minWidth: 0 }}><UiIcon name="calendar" size={28} /><Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(16), flexShrink: 1 }}>{tr('Plan the rest of')} {new Date().toLocaleDateString('en-IN', { month: 'long' })}</Text></Row>
                        <Small>{plan.daysLeft} day{plan.daysLeft === 1 ? '' : 's'} left</Small>
                      </Row>
                      <Text style={{ color: plan.over > 0 ? K.red : K.green, fontSize: t.fs(30), fontWeight: '800', marginTop: 8 }} numberOfLines={1} adjustsFontSizeToFit>
                        {plan.over > 0 ? `−${inr(Math.round(plan.over))}` : inr(Math.round(plan.available))}
                      </Text>
                      <Small>{plan.over > 0 ? 'spent beyond what the budget allows after the savings share' : 'available to spend, with the savings share kept aside'}</Small>
                      <Row gap={8} style={{ marginTop: 12 }}>
                        {[['☀️', 'Per day', inr(Math.floor(plan.perDay))], ['🗓️', 'Per week', inr(Math.floor(plan.perWeek))], ['💳', 'Spendable', inr(Math.round(plan.spendable))]].map(([icon, label, value]) => (
                          <View key={label} style={{ flex: 1, padding: 10, ...(t.ios ? { backgroundColor: K.fill, borderRadius: 10 } : glassBox(t, { radius: 14, flat: true })) }}>
                            <Small>{icon} {label}</Small>
                            <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(15.5), marginTop: 3 }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
                          </View>
                        ))}
                      </Row>
                      {plan.dues.length > 0 && (
                        <View style={{ marginTop: 12, padding: 10, ...(t.ios ? { backgroundColor: K.fill, borderRadius: 10 } : { ...glassBox(t, { radius: 12, flat: true }), backgroundColor: tintGlass(t, blend(K.warn, 0.12, t.surface)) }) }}>
                          <Row style={{ justifyContent: 'space-between' }}>
                            <Small style={{ fontWeight: '700', color: K.text }}>Payments still due this month ({plan.dues.length})</Small>
                            <Small style={{ fontWeight: '800', color: K.text }}>{inr(Math.round(plan.duesTotal))}</Small>
                          </Row>
                          {plan.dues.slice(0, 4).map((d) => (
                            <Small key={d.id || d.party} numberOfLines={1}>{d.party} · {new Date(d.dueAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {inr(Math.round(d.amount))}</Small>
                          ))}
                          <Small style={{ marginTop: 4, fontWeight: '700', color: plan.afterDues > 0 ? K.green : K.red }}>Free to spend after these: {inr(Math.round(plan.afterDues))} · {inr(Math.floor(plan.afterDues / plan.daysLeft))} a day</Small>
                        </View>
                      )}
                      {plan.mains.length > 0 && (
                        <View style={{ marginTop: 12 }}>
                          {plan.mains.map((m) => (
                            <View key={m.name} style={{ marginBottom: 8 }}>
                              <Row style={{ justifyContent: 'space-between' }}>
                                <Small style={{ color: K.text, fontWeight: '700' }}>{withIcon(m.name)}</Small>
                                <Small style={{ color: m.over > 0 ? K.red : K.text, fontWeight: '700' }}>{m.over > 0 ? `${inr(Math.round(m.over))} over` : `${inr(Math.round(m.left))} left · ${inr(Math.floor(m.perDay))} a day`}</Small>
                              </Row>
                              <ProgressBar grow value={m.spent} max={m.limit} color={m.over > 0 ? K.danger : m.spent / m.limit >= 0.8 ? K.warn : K.ok} height={6} />
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  </MoreRow>
                )}

                {/* Each day of the month, shaded by what was spent; and the month's report to share. */}
                {!isAll && (
                  <MoreRow title="Calendar and report" sub={tr('Each day shaded by spending, PDF report')} open={!!moreOpen.calendar} onToggle={() => toggleMore('calendar')}>
                    <Row style={{ justifyContent: 'flex-end', gap: 16 }}>
                      <Pressable accessibilityRole="button" onPress={() => shareMonthReport(data.expenses, mk)} style={{ minHeight: 44, justifyContent: 'center' }}><Row gap={5} style={{ alignItems: 'center' }}><UiGlyph name="doc" size={15} color={K.blue} /><Text style={{ color: K.blue, fontWeight: '700', fontSize: t.fs(13) }}>{tr('Report')}</Text></Row></Pressable>
                      <Pressable accessibilityRole="button" onPress={() => shareMoneySummary(data, mk)} style={{ minHeight: 44, justifyContent: 'center' }}><Row gap={5} style={{ alignItems: 'center' }}><UiGlyph name="chart" size={15} color={K.blue} /><Text style={{ color: K.blue, fontWeight: '700', fontSize: t.fs(13) }}>{tr('Whole-month money summary (PDF)')}</Text></Row></Pressable>
                    </Row>
                    <SpendCalendar mk={mk} renderRow={(x, i, close) => <TxnRow key={x.id} x={x} first={!i} onPress={() => { close(); navigation.navigate('AddTransaction', { edit: x }); }} />} />
                  </MoreRow>
                )}

                <MoreRow first={!owed.length && !openDues.length && !unreviewed.length && !monthEndRows.length} title="More" sub={tr('Cash, pace, loans, budget and savings')} open={!!moreOpen.more} onToggle={() => toggleMore('more')}>
                <MoreRow first title="Today's limit and cash" sub={ahead > 0 ? trf('{amt} planned later this month', { amt: inr(ahead) }) : tr('Daily limit, count my cash')} open={!!moreOpen.today} onToggle={() => toggleMore('today')}>
                  {/* Today against the daily limit, and the cash in hand. */}
                  <TodayCard navigation={navigation} />
                  {ahead > 0 && <Small style={{ marginTop: -6, marginBottom: 12, color: K.blue }}>{trf('{amt} more is planned later this month (counted on its day).', { amt: inr(ahead) })}</Small>}
                </MoreRow>
                <MoreRow title="Pace and weekly budget" sub={tr('Pace, weekly budget, envelopes, leftover goal')} open={!!moreOpen.pace} onToggle={() => toggleMore('pace')}>
                  {!isAll && <PaceCard mk={mk} isCurrent={isCurrent} />}
                  <LeftoverGoalCard isCurrent={isCurrent} />
                  {isCurrent && <WeekCard />}
                  {!isAll && <EnvelopesCard mk={mk} />}
                </MoreRow>
                {/* Money lent and borrowed: not spending, but owed. */}
                <MoreRow title="Money lent and borrowed" sub={tr('Loans and shared bills')} open={!!moreOpen.loans} onToggle={() => toggleMore('loans')}>
                  <KitChipRow style={{ marginBottom: 6 }}><KitChip tone="blue" label="Open Loans" onPress={() => setLoansOpen(true)} /></KitChipRow>
                  <LoansCard navigation={navigation} />
                </MoreRow>

                {/* The month's budget, savings and money in (what the old summary card held), and the "Check this total" list. */}
                <MoreRow title="Budget and savings" sub={`${tr('Money in')} ${inr(earned)} · ${spends.length} ${tr('entries')}`} open={!!moreOpen.savings} onToggle={() => toggleMore('savings')}>
                  <Row gap={8} style={{ marginTop: 2 }}>
                    <View style={{ flex: 1, padding: 10, borderRadius: 16, backgroundColor: t.ios ? K.fill : blend(K.bar, 0.07, t.surface) }}>
                      <Text style={{ color: K.dim, fontSize: t.fs(12) }}>{tr('Money in')}</Text>
                      <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(15), marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{inr(earned)}</Text>
                    </View>
                    <View style={{ flex: 1, padding: 10, borderRadius: 16, backgroundColor: t.ios ? K.fill : blend(K.bar, 0.07, t.surface) }}>
                      {monthSaving && monthSaving.target > 0 ? (
                        <>
                          <Text style={{ color: K.dim, fontSize: t.fs(12) }}>{tr('Savings')}</Text>
                          <Text style={{ color: monthSaving.saved >= monthSaving.target ? K.green : monthSaving.saved > 0 ? K.text : K.red, fontWeight: '800', fontSize: t.fs(15), marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{inr(Math.max(0, monthSaving.saved))}</Text>
                        </>
                      ) : (
                        <>
                          <Text style={{ color: K.dim, fontSize: t.fs(12) }}>{tr('Entries')}</Text>
                          <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(15), marginTop: 2 }} numberOfLines={1}>{spends.length}</Text>
                        </>
                      )}
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel={tr('Edit budget')} onPress={openBudget} disabled={isAll} style={({ pressed }) => [{ flex: 1, minHeight: 56, padding: 10, borderRadius: 16, backgroundColor: t.ios ? (pressed ? t.iosTok.pressed : K.fill) : blend(K.bar, pressed ? 0.14 : 0.07, t.surface) }]}>
                      <Text style={{ color: K.dim, fontSize: t.fs(12) }}>{tr('Budget')}</Text>
                      <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(15), marginTop: 2 }} numberOfLines={1}>{isAll ? '—' : budget ? 'Edit ›' : 'Set ›'}</Text>
                    </Pressable>
                  </Row>
                  {budget > 0 && (
                    <View style={{ marginTop: 12 }}>
                      {/* With a Savings share, the bar and "left" are against what can be SPENT (budget less savings), so
                          it agrees with "Plan the rest of the month" - not against the whole budget. */}
                      <View style={{ height: 10, borderRadius: 5, backgroundColor: t.bgAlt, overflow: 'hidden' }}>
                        <View style={{ width: `${Math.min(100, (spendBase / Math.max(1, spendCap)) * 100)}%`, height: '100%', borderRadius: 5, backgroundColor: spendBase > spendCap ? K.danger : spendBase / Math.max(1, spendCap) >= 0.8 ? K.warn : K.ok }} />
                      </View>
                      <Row style={{ justifyContent: 'space-between', marginTop: 6 }}>
                        <Text style={{ color: spendBase > spendCap ? K.red : K.text, fontWeight: '700', fontSize: t.fs(13) }}>
                          {spendBase > spendCap ? `Over by ${inr(spendBase - spendCap)}` : `${inr(spendCap - spendBase)} left of ${inr(spendCap)}`}
                        </Text>
                        <Text style={{ color: K.dim, fontSize: t.fs(12.5) }}>{Math.round((spendBase / Math.max(1, spendCap)) * 100)}% {tr('used')}</Text>
                      </Row>
                      {isCurrent && spendBase <= spendCap && <Text style={{ color: K.dim, fontSize: t.fs(12.5), marginTop: 2 }}>{formatK(Math.floor(safeToSpend))} {tr('a day')}</Text>}
                      {hasSavingsShare && <Text style={{ color: K.dim, fontSize: t.fs(12) , marginTop: 2 }}>{inr(budget)} {tr('budget')} − {inr(monthSaving.target)} {tr('kept for savings')}</Text>}
                      {!!monthSaving && monthSaving.target > 0 && (
                        <View style={{ marginTop: 12, padding: 12, borderRadius: 14, backgroundColor: t.ios ? K.fill : blend(K.bar, 0.07, t.surface) }}>
                          <Row style={{ justifyContent: 'space-between' }}>
                            <Row gap={5} style={{ alignItems: 'center', flexShrink: 1 }}><UiGlyph name="money" size={15} color={K.text} /><Text style={{ fontWeight: '700', color: K.text, fontSize: t.fs(13), flexShrink: 1 }}>{tr('Savings')} {isCurrent ? tr('so far') : ''}</Text></Row>
                            <Text style={{ fontWeight: '800', color: monthSaving.saved >= 0 ? K.green : K.red, fontSize: t.fs(13) }}>{inr(Math.max(0, monthSaving.saved))} / {inr(monthSaving.target)}</Text>
                          </Row>
                          {Object.entries(monthSaving.byMain).map(([k, v]) => (
                            <Text key={k} style={{ color: K.red, marginTop: 3, fontSize: t.fs(12) }}>− {inr(v)} {tr('over the limit')}: {k}</Text>
                          ))}
                          {monthSaving.overspend > 0 && !Object.keys(monthSaving.byMain).length && <Text style={{ color: K.red, marginTop: 3, fontSize: t.fs(12) }}>− {inr(monthSaving.overspend)} {tr('spent beyond the budget')}</Text>}
                          {monthSaving.fromEarlier > 0 && (
                            <Text style={{ color: K.red, marginTop: 3, fontWeight: '700', fontSize: t.fs(12) }}>{inr(monthSaving.fromEarlier)} {tr("more than the budget, taken from earlier months' savings")}</Text>
                          )}
                          <Text style={{ marginTop: 4, color: K.dim, fontSize: t.fs(12) }}>{tr('Total saved across months')}: <Text style={{ fontWeight: '800', color: ledger.total >= 0 ? K.text : K.red }}>{inr(ledger.total)}</Text></Text>
                        </View>
                      )}
                    </View>
                  )}
                  <Pressable accessibilityRole="button" onPress={() => setCheckOpen(true)} accessibilityLabel={tr('Check this total')} style={{ minHeight: 48, justifyContent: 'center' }}>
                    <Text style={{ color: K.blue, fontWeight: '700', fontSize: t.fs(14) }}>{spends.length} {tr('entries')} · {tr('Check this total')} ›</Text>
                  </Pressable>
                </MoreRow>

                {/* Money health, When you spend, trips, family and the rest live on Insights. */}
                <MoreRow title="Money health" sub={tr('Opens Insights')} onPress={() => setActiveTab('insights')} />
                </MoreRow>
              </Card>
            </>
          ) : activeTab === 'insights' ? (
            <>
              {t.ios && <InsightTabBar value={insightTab} onChange={setInsightTab} />}
              {t.ios && <MonthSlide monthKey={isAll ? 'all' : mk}>
              {t.ios && insightTab === 'categories' && (
                <>
                  <ExpensesRing rows={catPick.rows} total={catPick.total} label={catPick.count ? trf('{n} selected', { n: catPick.count }) : periodLabel(mk)} />
                  <CategoryCards rows={breakdownData} now={!isAll && mk === monthKey() ? new Date() : null} vs={catVs} vsLabel={catVsLabel} total={spent} budgets={catBudget} onPick={openCategory} onBudget={openBudget} onCategorise={openCategory} selected={catSel} onToggle={(l) => setCatSel((c) => toggleLabel(c, l))} />
                  <IosGroup><IosRow title="Month overview" subtitle="The summary, planning and recent entries of the month" onPress={() => setActiveTab('dashboard')} /></IosGroup>
                </>
              )}
              {t.ios && insightTab === 'filters' && <FilterTabMulti all={multiF} setAll={setMultiF} txns={month.filter((x) => !x.needsReview)} accounts={data.expenses.accounts || []} period={periodLabel(mk)} renderRow={(x, i) => <TxnRow key={x.id} x={x} first={!i} onPress={() => navigation.navigate('AddTransaction', { edit: x })} />} />}
              {t.ios && insightTab === 'merchants' && <MerchantsList rows={merchantsRanking(txns, isAll ? undefined : mk, 30)} onPick={(name) => setMerchantOpen(name)} />}
              {t.ios && insightTab === 'calendar' && <CalendarView cal={spendCalendar(txns, isAll ? monthKey() : mk, new Date())} title={isAll ? periodLabel(monthKey()) : periodLabel(mk)}
                rowsFor={(d) => daySpends(txns, isAll ? monthKey() : mk, d, new Date())} renderRow={(x, i) => <TxnRow key={x.id} x={x} first={!i} onPress={() => navigation.navigate('AddTransaction', { edit: x })} />} />}
              {t.ios && insightTab === 'trends' && <TrendsView series={monthSeries(txns, isAll ? monthKey() : mk, 6)} selected={isAll ? monthKey() : mk} onSelect={(m) => setMk(m)} onReview={(m) => { setMk(m); setInsightTab('categories'); }} />}
              </MonthSlide>}
              {(!t.ios || insightTab === 'budgets') && (<>
              {ledger.months.length > 0 && (
                <>
                  <SectionHead title="Savings" right="Budget" onRight={openBudget} />
                  {t.ios ? (
                  <IosGroup footer={tr("Saved counts only entries filed under Savings (money you set aside, for example a transfer to a savings account or an investment). The planned share is a target, not money in the bank.")}>
                    <IosRow title="Total saved" subtitle={tr('money you set aside')} value={inr(ledger.setAsideTotal)} valueColor={ledger.setAsideTotal > 0 ? K.green : K.text} />
                    {ledger.months.slice(-6).reverse().map((x) => (
                      <IosRow key={x.mk} title={monthLabel(x.mk)} value={`${inr(x.setAside)} ${tr('saved')}`} valueColor={x.setAside > 0 ? K.green : K.text}
                        subtitle={`${trf('Planned {amt}', { amt: inr(x.target) })} · ${trf('budget left {amt}', { amt: inr(x.budgetLeft) })}${x.overspend > 0 ? ` · ${inr(x.overspend)} ${tr('over budget')}` : ''}`} />
                    ))}
                    <IosRow icon="plus" tint="green" title="Add savings entry" onPress={() => navigation.navigate('AddTransaction', { prefill: { type: 'spend', main: 'Savings' } })} />
                  </IosGroup>
                  ) : (
                  <Card style={{ marginBottom: 18 }}>
                    <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                      <Text style={{ color: K.text, fontWeight: '700' }}>{tr('Total saved')}</Text>
                      <Text style={{ color: ledger.setAsideTotal > 0 ? K.ok : K.text, fontWeight: '800', fontSize: t.fs(17) }}>{inr(ledger.setAsideTotal)}</Text>
                    </Row>
                    {ledger.months.slice(-6).reverse().map((x) => (
                      <View key={x.mk} style={{ paddingVertical: 8, borderTopWidth: K.hair, borderTopColor: K.sep }}>
                        <Row style={{ justifyContent: 'space-between' }}>
                          <Text style={{ color: K.text, fontWeight: '600' }}>{monthLabel(x.mk)}</Text>
                          <Text style={{ color: x.setAside > 0 ? K.ok : K.text, fontWeight: '700' }}>{inr(x.setAside)}<Text style={{ color: K.dim, fontWeight: '400' }}> {tr('saved')} · {trf('Planned {amt}', { amt: inr(x.target) })}</Text></Text>
                        </Row>
                        {x.overspend > 0 && (
                          <Small style={{ color: K.red }}>
                            {Object.entries(x.byMain).map(([k, v]) => `${k} +${inr(v)}`).join(' · ') || `${inr(x.overspend)} over budget`}
                            {x.fromEarlier > 0 ? ` · ${inr(x.fromEarlier)} from earlier savings` : ''}
                          </Small>
                        )}
                      </View>
                    ))}
                    <Small style={{ marginTop: 6 }}>{tr("Saved counts only entries filed under Savings (money you set aside, for example a transfer to a savings account or an investment). The planned share is a target, not money in the bank.")}</Small>
                  </Card>

                  )}                </>
              )}

              {!!budgetBars && (budgetBars.month || budgetBars.cats.length > 0) && (
                <>
                  <SectionHead title="Budgets" right="Edit" onRight={openBudget} />
                  <BudgetBars lines={budgetBars} current={isCurrent} onEdit={openBudget} />
                </>
              )}

              {limits.some((l) => l.kind === 'main') && (
                <>
                  <SectionHead title="Budget limits" right="Edit" onRight={openBudget} />
                  <Card style={{ marginBottom: 18 }}>
                    {limits.filter((l) => l.kind === 'main').map((l, i) => (
                      <View key={`${l.kind}-${l.name}`} style={{ paddingTop: i ? 12 : 0, marginTop: i ? 12 : 0, borderTopWidth: i ? K.hair : 0, borderTopColor: K.sep }}>
                        <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                          <Text style={{ color: K.text, fontWeight: '600', flex: 1 }} numberOfLines={2}>{l.kind === 'main' ? `${l.name} (main)` : l.name}</Text>
                          <Text style={{ color: l.over ? K.danger : K.text, fontWeight: '700' }}>{inr(l.spent)} / {inr(l.limit)}</Text>
                        </Row>
                        <ProgressBar grow value={l.spent} max={l.limit} color={l.over ? K.danger : l.pct >= 0.8 ? K.warn : K.ok} height={8} />
                        <Small style={{ marginTop: 4, color: l.over ? K.danger : K.dim }}>{l.over ? `Over by ${inr(-l.left)}` : `${inr(l.left)} left`}</Small>
                      </View>
                    ))}
                  </Card>
                </>
              )}

              {/* The last three months side by side, by category, main category or tag. */}
              <SectionHead title="Compare 3 months" />
              <Card style={{ marginBottom: 18 }}>
                <IosSegmented style={{ marginBottom: 12 }} value={compareBy} onChange={setCompareBy}
                  options={[{ key: 'category', label: 'Category' }, { key: 'main', label: 'Needs/Wants' }, { key: 'tag', label: 'Tags' }]} />
                {!compare.rows.length ? (
                  <P dim>No spending in {compare.months.map((k) => monthLabel(k).slice(0, 3)).join(', ')}.</P>
                ) : (
                  <>
                    <BarChart
                      // One colour per category; its months are shades of it, oldest lightest (the legend shows the shades).
                      series={compare.months.map((k, i, all) => {
                        const shade = all.length > 1 ? 0.35 + (0.65 * i) / (all.length - 1) : 1;
                        return {
                          label: monthLabel(k).slice(0, 3),
                          points: compare.rows.slice(0, 5).map((r) => r.values[i]),
                          colors: compare.rows.slice(0, 5).map((r, ci) => blend(PALETTE[ci % PALETTE.length], shade, t.surface)),
                          color: blend(K.dim, shade, t.surface),
                        };
                      })}
                      // Categories show only their symbol: five names never fit under the bars (the table below names them).
                      labels={compare.rows.slice(0, 5).map((r) => (compareBy === 'category' ? iconFor(r.label) : r.label.length > 9 ? `${r.label.slice(0, 8)}…` : r.label))}
                      labelSize={compareBy === 'category' ? 18 : 11}
                      height={190}
                    />
                    {/* Table: one row per category / tag, a column per month, and the change from last month. */}
                    <Row style={{ marginTop: 14, paddingBottom: 6, borderBottomWidth: K.hair, borderBottomColor: K.sep }}>
                      <Small style={{ flex: 1.6, fontWeight: '700' }}>{compareBy === 'tag' ? 'Tag' : compareBy === 'main' ? 'Main' : 'Category'}</Small>
                      {compare.months.map((k) => <Small key={k} style={{ flex: 1, textAlign: 'right', fontWeight: '700' }}>{monthLabel(k).slice(0, 3)}</Small>)}
                      <Small style={{ width: 54, textAlign: 'right', fontWeight: '700' }}>Change</Small>
                    </Row>
                    {(showAllCompare ? compare.rows : compare.rows.slice(0, 8)).map((r) => {
                      const up = r.change > 0;
                      const pct = r.changePct == null ? (r.change > 0 ? 'new' : '—') : `${up ? '▲' : r.change < 0 ? '▼' : ''}${Math.abs(Math.round(r.changePct * 100))}%`;
                      return (
                        <Pressable accessibilityRole="button" key={r.label} onPress={compareBy === 'category' ? () => setCatDrill(r.label) : undefined}
                          style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: K.hair, borderBottomColor: K.sep }}>
                          <Text style={{ flex: 1.6, color: K.text, fontSize: t.fs(13.5), fontWeight: '600' }} numberOfLines={1}>{r.label}</Text>
                          {r.values.map((v, i) => (
                            <Text key={i} style={{ flex: 1, textAlign: 'right', color: v ? K.text : K.dim, fontSize: t.fs(12.5), fontWeight: i === r.values.length - 1 ? '700' : '400' }} numberOfLines={1}>{v ? formatK(v) : '—'}</Text>
                          ))}
                          <Text style={{ width: 54, textAlign: 'right', fontSize: t.fs(12), fontWeight: '700', color: up ? K.danger : r.change < 0 ? K.ok : K.dim }}>{pct}</Text>
                        </Pressable>
                      );
                    })}
                    <Row style={{ paddingTop: 8 }}>
                      <Text style={{ flex: 1.6, color: K.text, fontWeight: '800', fontSize: t.fs(13.5) }}>{tr('Total')}</Text>
                      {compare.totals.map((v, i) => <Text key={i} style={{ flex: 1, textAlign: 'right', color: K.text, fontWeight: '800', fontSize: t.fs(12.5) }} numberOfLines={1}>{formatK(v)}</Text>)}
                      <View style={{ width: 54 }} />
                    </Row>
                    {compare.rows.length > 8 && (
                      <Pressable accessibilityRole="button" onPress={() => setShowAllCompare((v) => !v)} style={{ paddingTop: 10, alignItems: 'center' }}>
                        <Text style={{ color: K.blue, fontWeight: '700' }}>{showAllCompare ? 'Show fewer' : `Show all ${compare.rows.length}`}</Text>
                      </Pressable>
                    )}
                    <Small style={{ marginTop: 8 }}>▲ spent more than the month before, ▼ less.{compareBy === 'category' ? ' Tap a category to see its entries.' : ''}</Small>
                  </>
                )}
              </Card>

              {splitBalances(txns, data.expenses.settlements || NO_LIST).length > 0 && <SectionHead title="Who owes whom" />}
              <BalanceCard txns={txns} settlements={data.expenses.settlements || NO_LIST}
                onSettle={(e) => update((db) => {
                  // Into (or out of) the first bank account, so the money shows there (src/links.js); Loans offers a choice.
                  const acct = (db.expenses.accounts || []).find((x) => /bank/i.test(x.kind || ''))?.id;
                  return { ...db, expenses: { ...db.expenses, settlements: [...(db.expenses.settlements || []), { ...e, ...(acct ? { account: acct } : {}) }] } };
                })} />

              {!isAll && <SectionHead title="Money health" />}
              {!isAll && <HealthCard mk={mk} isCurrent={isCurrent} budget={shownBudget} spent={spent} income={earned} monthRows={month} />}

              {spends.length > 0 && <SectionHead title="When you spend" />}
              <PatternCard rows={spends} />

              <SectionHead title="Trips and events" />
              <TagBudgetsCard />

              {!isAll && <SectionHead title="Family" />}
              {!isAll && <HouseholdCard mk={mk} mine={spent} />}

              {topPayees(month, 1).length > 0 && <SectionHead title="Who you paid most" />}
              <PayeesCard txns={month} />

              <SectionHead title="This year" />
              <YearCard txns={txns} />

              <SectionHead title="Category rules" />
              <RulesCard />

              <SectionHead title="Repeating expenses" />
              <RecurringCard recurring={data.expenses.recurring || NO_LIST} categories={data.expenses.spendCategories || NO_LIST}
                onSave={(list) => update((db) => ({ ...db, expenses: { ...db.expenses, recurring: list } }))} />

              <SectionHead title="Spending by month" />
              <Card style={{ marginBottom: 18 }}>
                <BarChart series={[{ label: 'Spend', points: trend.spend, color: K.blue }]} labels={trend.labels} height={170} showValues onBarPress={(gi) => setDrill({ month: trend.keys[gi] })} />
                <Small style={{ marginTop: 6 }}>Six months. Tap a month to see it by category.</Small>
              </Card>

              <SectionHead title="Accounts" />
              <Small style={{ marginBottom: 8 }}>{isAll ? 'Balance today.' : `Balance at the end of ${periodLabel(mk)}.`} Tap one to edit it.</Small>
              {t.ios ? (
              <IosGroup>
                {balances.map((a) => (
                  <IosRow key={a.id} icon={accountEmoji(a.name, a.kind)} title={a.name} value={inr(a.balance)} valueColor={a.balance < 0 ? K.red : K.text} chevron={false}
                    subtitle={`+${inr(a.inflow)}  −${inr(a.outflow)}  · ${a.kind}`}
                    onPress={() => setEditAcct(acctDraft(a))} />
                ))}
              </IosGroup>
              ) : (
              <Card style={{ marginBottom: 18, paddingVertical: 2, paddingHorizontal: 14 }}>
                {balances.map((a, i) => (
                  <Pressable accessibilityRole="button" key={a.id} onPress={() => setEditAcct(acctDraft(a))}
                    style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: i ? K.hair : 0, borderTopColor: K.sep }}>
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={{ flexShrink: 1, color: K.text, fontWeight: '600', fontSize: t.fs(15) }} numberOfLines={2}>{a.name}</Text>
                      <Small numberOfLines={1}><Text style={{ color: K.green }}>+{inr(a.inflow)}</Text>  <Text style={{ color: K.red }}>−{inr(a.outflow)}</Text>  · {a.kind}</Small>
                    </View>
                    <Text style={{ color: a.balance < 0 ? K.danger : K.text, fontWeight: '800', fontSize: t.fs(15) }}>{inr(a.balance)}</Text>
                  </Pressable>
                ))}
              </Card>

              )}
              <SectionHead title="Break it down" />
              {t.ios ? <FilterTabMulti txns={month} accounts={data.expenses.accounts || []} period={periodLabel(mk)} renderRow={(x, i) => <TxnRow key={x.id} x={x} first={!i} onPress={() => navigation.navigate('AddTransaction', { edit: x })} />} /> : <FilterTab txns={month} navigation={navigation} period={periodLabel(mk)} />}
              </>)}
            </>
          ) : activeTab === 'settings' ? (
            settingsPage
          ) : activeTab === 'manage' ? (
            <><ManageTab data={data} update={update} onOpenDeliveries={() => setMilkOpen(true)} onOpenLoans={() => setLoansOpen(true)} section={t.ios ? 'accounts' : undefined} monthKey={isAll ? monthKey() : mk} onAddFor={(a) => navigation.navigate('AddTransaction', { prefill: { type: 'spend', account: a.id } })} onOpenEntry={(x) => navigation.navigate('AddTransaction', { edit: x })} onEditAccount={(a) => setEditAcct(acctDraft(a))} /></>
          ) : null}
        </View>
        </IosTabFade>
        </SwipeTabs>
      </KeyboardScroll>
      )}
      </BlurTarget>

      {/* One Add button, in the same place on every tab (iOS: the + in the middle of the bar instead). */}
      {!t.ios && !inSettings && <Pressable
        onPress={() => navigation.navigate('AddTransaction', {})}
        style={({ pressed }) => ({
          position: 'absolute', right: 20, bottom: fabBottom, height: 56, paddingLeft: 18, paddingRight: 22, borderRadius: 28, flexDirection: 'row',
          backgroundColor: K.bar, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1,
          shadowColor: K.bar, shadowOpacity: t.ios ? 0.18 : 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: liftOf(6),
        })}
        accessibilityRole="button"
        accessibilityLabel="Add transaction"
      >
        <BentoBack radius={28} />
        <Text style={{ color: BRAND.white, fontSize: t.fs(24), marginRight: 6, marginTop: -2 }}>+</Text>
        <Text style={{ color: BRAND.white, fontSize: t.fs(15), fontWeight: '700' }}>{tr('Add expense')}</Text>
      </Pressable>}
      {t.ios && activeTab === 'insights' && insightTab === 'categories' && catPick.count > 0 && (
        <View style={{ position: 'absolute', left: 14, right: 14, bottom: barSpace + 8, backgroundColor: L.primary, borderRadius: 99, paddingVertical: 12, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: L.onPrimary, fontSize: t.fs(15), fontWeight: '800' }}>{`${trf('{n} selected', { n: catPick.count })} · ${inr(catPick.total)}`}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('Clear')} onPress={() => setCatSel([])} hitSlop={10}><Text style={{ color: L.onPrimary, fontSize: t.fs(15), fontWeight: '700' }}>{tr('Clear')}</Text></Pressable>
        </View>
      )}
      {/* Money Hub: the five main tabs are hidden here. This screen's own bar starts with a small icon that returns to the Dashboard. */}
      {inSettings ? (
        <BottomTabs
          tabs={withDashboardTab([{ key: 'settings', label: 'Settings', icon: 'config' }])}
          look={{ center: L.primary, centerInk: L.onPrimary, active: L.primary }}
          value="settings"
          onChange={(key) => { if (key === '__dashboard') onSection?.('dashboard'); }}
        />
      ) : t.ios ? (
        <BottomTabs
          tabs={withDashboardTab([{ key: 'home', label: 'Home', icon: 'dashboard' }, { key: 'all', label: 'Transactions', icon: 'list' }, { key: '__add', label: 'Add', center: true }, { key: 'manage', label: 'Accounts', icon: 'book' }, { key: 'insights', label: 'Insights', icon: 'chart' }])}
          look={{ center: L.primary, centerInk: L.onPrimary, active: L.primary }}
          value={barTabOf(activeTab)}
          onChange={(key) => (key === '__dashboard' ? onSection?.('dashboard') : key === '__add' ? navigation.navigate('AddTransaction', {}) : setActiveTab(key))}
        />
      ) : (
      <BottomTabs
        tabs={withDashboardTab([{ key: 'dashboard', label: 'Overview', icon: 'overview' }, { key: 'all', label: 'Transactions', icon: 'list' }, { key: 'insights', label: 'Insights', icon: 'chart' }, { key: 'manage', label: 'Manage', icon: 'config' }])}
        value={activeTab}
        onChange={(key) => (key === '__dashboard' ? onSection?.('dashboard') : setActiveTab(key))}
      />
      )}

      <UndoBar key={undo?.id} message={undo?.message} onAction={() => undo && runPendingUndo('Expenses', undo.id)} onDone={() => setUndo(null)} above={BOTTOM_BAR_SPACE} />

      {t.ios && <Sheet visible={multiOpen} onClose={() => setMultiOpen(false)} title="Filters" full>
        <FilterTabMulti all={multiF} setAll={setMultiF} txns={month.filter((x) => !x.needsReview)} accounts={data.expenses.accounts || []} period={periodLabel(mk)} renderRow={(x, i) => <TxnRow key={x.id} x={x} first={!i} onPress={() => { setMultiOpen(false); navigation.navigate('AddTransaction', { edit: x }); }} />} />
      </Sheet>}
      <Sheet visible={filterOpen} onClose={() => setFilterOpen(false)} title="Filter and sort" full>
        <Field label="Search" value={query} onChangeText={setQuery} placeholder="Search payee, category, tag or amount" autoCorrect={false} />
        <Small style={{ marginBottom: 6 }}>Sort</Small>
        <ChipRow options={TXN_SORTS.map(([k, l]) => [k, tr(l)])} value={listFilter.sort} onChange={(v) => setLF({ sort: v })} />
        <Small style={{ marginBottom: 6 }}>Type</Small>
        <ChipRow options={TXN_TYPES.map(([k, l]) => [k, tr(l)])} value={listFilter.type} onChange={(v) => setLF({ type: v })} />
        {choices.modes.length > 0 && <Small style={{ marginBottom: 6 }}>Payment mode</Small>}
        {choices.modes.length > 0 && <ChipRow options={[['', tr('Any')], ...choices.modes.map((m) => [m, m])]} value={listFilter.mode || ''} onChange={(v) => setLF({ mode: v || null })} />}
        {choices.accounts.length > 0 && <Small style={{ marginBottom: 6 }}>Account</Small>}
        {choices.accounts.length > 0 && <ChipRow options={[['', tr('Any')], ...choices.accounts.map((a) => [a.id, a.name])]} value={listFilter.account || ''} onChange={(v) => setLF({ account: v || null })} />}
        {choices.categories.length > 0 && <Small style={{ marginBottom: 6 }}>Category</Small>}
        {choices.categories.length > 0 && <ChipRow options={[['', tr('Any')], ...choices.categories.map((c) => [c, `${getIcon(c)} ${c}`])]} value={listFilter.category || ''} onChange={(v) => setLF({ category: v || null })} />}
        <Row style={{ gap: 10, marginTop: 4 }}>
          <Btn kind="soft" style={{ flex: 1 }} title="Clear filters" onPress={() => setListFilter(EMPTY_LIST_FILTER)} />
          <Btn style={{ flex: 1 }} title="Done" onPress={() => setFilterOpen(false)} />
        </Row>
      </Sheet>

      {/* Utilities Sheets */}
      {t.ios && (() => {
        const fx = flagId ? (data.expenses.txns || []).find((y) => y.id === flagId) || null : null;
        const word = fx ? flagWord(fx).toLowerCase() : '';
        const rule = fx ? (data.expenses.categoryRules || []).find((r) => r && String(r.word).toLowerCase() === word && (r.type || 'spend') === (fx.type === 'income' ? 'income' : 'spend')) : null;
        const remembered = !!rule && (rule.isExpense === !(fx && fx.isExpense === false) || (!!rule.account && rule.account === (fx && fx.account)));
        const change = (patch, remember) => {
          update((db) => {
            let txns = db.expenses.txns || [];
            if (typeof patch.isExpense === 'boolean') txns = setExpenseFlag(txns, flagId, patch.isExpense);
            if (patch.account) txns = setEntryAccount(txns, flagId, patch.account);
            const cur = txns.find((y) => y.id === flagId);
            let categoryRules = db.expenses.categoryRules || [];
            if (cur && (remember === true || (remember === undefined && remembered))) {
              categoryRules = withMerchantFlag(categoryRules, cur, { isExpense: cur.type === 'spend' ? cur.isExpense !== false : undefined, account: cur.account }, makeRule);
            } else if (cur && remember === false && rule) {
              categoryRules = categoryRules.map((r) => (r === rule || r.id === rule.id ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'isExpense' && k !== 'account')) : r));
            }
            return { ...db, expenses: { ...db.expenses, txns, categoryRules } };
          });
        };
        return <TxnFlagSheet entry={fx} remembered={remembered} onClose={() => setFlagId(null)} onChange={change} />;
      })()}
      <RingSettingsSheet visible={ringOpen} onClose={() => setRingOpen(false)} saved={data.settings?.ringCfg} txns={txns} mainNames={data.expenses.mainCategories || []} categoryNames={data.expenses.spendCategories || []} onSave={(c) => update({ settings: { ringCfg: c } })} />
      <Sheet visible={budgetOpen} onClose={() => setBudgetOpen(false)} title={t.ios ? `${tr('Salary and budget')} · ${monthLabel(mk)}` : `Budget for ${monthLabel(mk)}`} full>
        {(() => {
          // "Same as last month": the last month with a budget fills this one (the total and every category limit).
          const from = !isAll && lastBudgetMonth(data.expenses, mk);
          if (!from) return null;
          const b = budgetsOf(data.expenses, from);
          return (
            <Btn title={trf('Same as {month}', { month: monthLabel(from) })} kind="ghost" style={{ marginBottom: 12 }} onPress={() => {
              setBudgetDraft(b.budget > 0 ? String(b.budget) : '');
              setCatBudgets(Object.fromEntries(Object.entries(b.cats).map(([k, v]) => [k, String(v)])));
            }} />
          );
        })()}
        <Field label="Monthly salary" keyboardType="numeric" value={budgetDraft} onChangeText={setBudgetDraft} placeholder="41500" />

        <H2 style={{ marginTop: 6 }}>Split by main category</H2>
        <P dim>Each share is worked out from the budget. Change a % to change the split - it is kept for every month. A main category you add gets its own share here.</P>
        {mainCats.map((c) => (
          <Row key={c} style={{ alignItems: 'center', gap: 10 }}>
            <Text style={{ flex: 1.4, color: K.text, fontWeight: '600', fontSize: t.fs(15) }} numberOfLines={2}>{isSavingsMain(c) ? '💰 ' : ''}{c}</Text>
            <View style={{ width: 84 }}>
              <Field keyboardType="decimal-pad" value={pctDraft[c] ?? ''} onChangeText={(v) => setPctDraft((d) => ({ ...d, [c]: v }))} placeholder="0" />
            </View>
            <Text style={{ color: K.dim, marginTop: -10 }}>%</Text>
            <Text style={{ flex: 1, textAlign: 'right', color: K.text, fontWeight: '700', marginTop: -10 }}>{inr(draftSplit[c] || 0)}</Text>
          </Row>
        ))}
        <Row style={{ justifyContent: 'space-between', paddingTop: 6, borderTopWidth: K.hair, borderTopColor: K.sep, marginBottom: 6 }}>
          <Text style={{ color: Math.round(draftPctTotal) === 100 ? K.ok : K.warn, fontWeight: '800' }}>{tr('Total')} {Math.round(draftPctTotal * 10) / 10}%{Math.round(draftPctTotal) === 100 ? ' ✓' : ` - ${tr('should be 100%')}`}</Text>
          <Text style={{ color: K.text, fontWeight: '800' }}>{inr(Object.values(draftSplit).reduce((x, y) => x + y, 0))}</Text>
        </Row>
        {t.ios && (
          <Row style={{ justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 }}>
            <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(15) }}>{tr('Budget = Needs + Wants')}</Text>
            <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(16) }}>{inr(needsWantsShare(draftSplit, parseAmountInput(budgetDraft) || 0, 0))}</Text>
          </Row>
        )}
        <Small style={{ marginBottom: 6 }}>Spending over a category's share comes off this month's savings. Spending over the whole budget comes out of earlier months' savings.</Small>

        <H2 style={{ marginTop: 10 }}>Per-category limits</H2>
        <P dim>Leave blank for anything you do not want capped.</P>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {data.expenses.spendCategories.map((c) => (
            <View key={c} style={{ width: '48%', marginBottom: 12 }}>
              <Field label={c} keyboardType="numeric" value={catBudgets[c] ?? ''}
                onChangeText={(v) => setCatBudgets((s) => ({ ...s, [c]: v }))} placeholder="0" />
            </View>
          ))}
        </View>
        {t.ios ? (
        <View style={{ marginTop: 8 }}>
          <IosGroup>
            <IosRow title="Carry unspent category money over" subtitle="In a new month, what was not spent of each category limit is added to it."
              switchValue={!!data.expenses.budgetRollover} onSwitch={(v) => update((db) => ({ ...db, expenses: { ...db.expenses, budgetRollover: v } }))} />
          </IosGroup>
        </View>
        ) : (
        <Row style={{ alignItems: 'center', marginTop: 4 }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={{ color: K.text, fontWeight: '700', fontSize: t.fs(14) }}>{tr('Carry unspent category money over')}</Text>
            <Small>{tr('In a new month, what was not spent of each category limit is added to it.')}</Small>
          </View>
          <Switch accessibilityLabel={tr('Carry unspent category money over')} value={!!data.expenses.budgetRollover} onValueChange={(v) => update((db) => ({ ...db, expenses: { ...db.expenses, budgetRollover: v } }))} />
        </Row>

        )}        <Btn title="Save budget" onPress={saveBudget} style={{ marginTop: 12 }} />
      </Sheet>

      <Sheet visible={!!editAcct} onClose={() => setEditAcct(null)} title="Account">
        {!!editAcct && (
          <View>
            <Field label="Name" value={editAcct.name} onChangeText={(v) => setEditAcct({ ...editAcct, name: v })} />
            <Small style={{ marginBottom: 6 }}>Kind</Small>
            {t.ios ? (
            <IosSegmented accessibilityLabel="Kind" style={{ marginBottom: 12 }} value={editAcct.kind} onChange={(k) => setEditAcct({ ...editAcct, kind: k })}
              options={[['bank', 'Bank'], ['credit card', 'Credit card'], ['cash', 'Cash'], ['wallet', 'Wallet']]} />
            ) : (
            <Row style={{ flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              {['bank', 'credit card', 'cash', 'wallet'].map((k) => {
                const on = editAcct.kind === k;
                return (
                  <Pressable accessibilityRole="button" key={k} onPress={() => setEditAcct({ ...editAcct, kind: k })} style={{
                    paddingHorizontal: 14, paddingVertical: 8, ...chipGlass(t, on),
                  }}>
                    <Text style={{ color: on ? BRAND.white : K.text, textTransform: 'capitalize', fontWeight: '600' }}>{k}</Text>
                  </Pressable>
                );
              })}
            </Row>

            )}            {editAcct.kind !== 'cash' && <Field label="Last digits (optional)" keyboardType="number-pad" maxLength={4} value={editAcct.last4 || ''} onChangeText={(v) => setEditAcct({ ...editAcct, last4: cleanLast4(v) })} placeholder="0985" />}
            {editAcct.kind !== 'cash' && <Small style={{ marginTop: -6, marginBottom: 12 }}>The last 4 digits of the account or card number. A bank message that shows them is filed under this account.</Small>}
            {editAcct.kind === 'credit card' && (() => {
              const draft = { id: editAcct.id, kind: 'credit card', creditLimit: editAcct.creditLimit, availableCredit: editAcct.availableCredit, availableAsOf: editAcct.availableAsOf, outstandingAsOf: editAcct.outstandingAsOf, owedMode: editAcct.owedMode, opening: Number(editAcct.opening) || 0 };
              const setup = creditSetup(draft);
              const owedNow = setup ? Math.max(0, -accountSummaries([draft], data.expenses?.txns || [], ALL_MONTHS)[0].balance) : 0;
              return (
                <View>
                  {/* How the amount to pay is entered: the available credit (limit minus it), or the OUTSTANDING on the statement's closing date. */}
                  <Small style={{ marginBottom: 6 }}>{tr('Enter')}</Small>
                  <KitChipRow wrap style={{ marginBottom: 8 }}>
                    <KitChip label="Available credit" selected={editAcct.owedMode !== 'outstanding'} onPress={() => setEditAcct({ ...editAcct, owedMode: 'available' })} />
                    <KitChip label="Outstanding on closing date" selected={editAcct.owedMode === 'outstanding'} onPress={() => {
                      const sd = cleanDay(editAcct.statementDay);
                      setEditAcct({ ...editAcct, owedMode: 'outstanding', ...(sd ? { availableAsOf: localDayKey(lastStatementFor(editAcct, new Date())) } : null) });   // the closing date: the last statement day
                    }} />
                  </KitChipRow>
                  {editAcct.owedMode === 'outstanding' ? (
                    <>
                      <Field label="Outstanding on the closing date (₹)" keyboardType="decimal-pad" value={editAcct.outstandingAsOf} onChangeText={(v) => setEditAcct({ ...editAcct, outstandingAsOf: v.replace(/[^0-9.]/g, '') })} placeholder="0" />
                      <DateTimeField label="Closing date" mode="date" maximumDate={new Date()} value={new Date(`${editAcct.availableAsOf || localDayKey()}T12:00:00`).toISOString()} onChange={(v) => setEditAcct({ ...editAcct, availableAsOf: v ? localDayKey(new Date(v)) : localDayKey() })} />
                      <Field label="Total credit limit (₹, optional)" keyboardType="decimal-pad" value={editAcct.creditLimit} onChangeText={(v) => setEditAcct({ ...editAcct, creditLimit: v.replace(/[^0-9.]/g, '') })} />
                    </>
                  ) : (
                    <>
                      <Field label="Total credit limit (₹)" keyboardType="decimal-pad" value={editAcct.creditLimit} onChangeText={(v) => setEditAcct({ ...editAcct, creditLimit: v.replace(/[^0-9.]/g, '') })} />
                      <Field label="Available credit (₹)" keyboardType="decimal-pad" value={editAcct.availableCredit} onChangeText={(v) => setEditAcct({ ...editAcct, availableCredit: v.replace(/[^0-9.]/g, '') })} />
                      <DateTimeField label="Available credit as on" mode="date" maximumDate={new Date()} value={new Date(`${editAcct.availableAsOf || localDayKey()}T12:00:00`).toISOString()} onChange={(v) => setEditAcct({ ...editAcct, availableAsOf: v ? localDayKey(new Date(v)) : localDayKey() })} />
                    </>
                  )}
                  <View style={{ borderRadius: 14, padding: 12, marginBottom: 12, backgroundColor: blend(t.ios ? t.iosTok.blue : K.bar, 0.1, t.ios ? t.iosTok.group : t.surface) }}>
                    <Small>{tr('To pay now')}</Small>
                    <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(22) }}>{setup ? inr(owedNow) : '—'}</Text>
                    <Small style={{ marginTop: 2 }}>{tr(setup ? (editAcct.owedMode === 'outstanding' ? 'The outstanding on the closing date. After it, what you spend on this card is added and what you pay into it is taken off.' : 'The limit minus the available credit on that date. After it, what you spend on this card is added and what you pay into it is taken off.') : (editAcct.owedMode === 'outstanding' ? 'Enter the outstanding amount on the statement\'s closing date to see what you have to pay.' : 'Enter the limit and the available credit to see what you have to pay.'))}</Small>
                  </View>
                  <Field label="Statement day (1-31)" keyboardType="number-pad" maxLength={2} value={editAcct.statementDay} onChangeText={(v) => setEditAcct({ ...editAcct, statementDay: v.replace(/[^0-9]/g, '') })} />
                  <KitChipRow style={{ marginBottom: 8 }}><KitChip label="Last day of month" selected={editAcct.statementDay === '31'} onPress={() => setEditAcct({ ...editAcct, statementDay: '31' })} /></KitChipRow>
                  {/* From which month this statement day applies; the months before it keep the earlier day, so past bills are not rewritten. */}
                  <Small style={{ marginBottom: 6 }}>{tr('This statement day applies from')}</Small>
                  <KitChipRow wrap style={{ marginBottom: 8 }}>
                    <KitChip label="Always" selected={!editAcct.statementFrom} onPress={() => setEditAcct({ ...editAcct, statementFrom: '', statementDayBefore: '' })} />
                    {[0, 1, 2, 3, 4, 5].map((back) => { const d = new Date(new Date().getFullYear(), new Date().getMonth() - back, 1); const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; return <KitChip key={mk} label={monthLabel(mk)} selected={editAcct.statementFrom === mk} onPress={() => setEditAcct({ ...editAcct, statementFrom: mk })} />; })}
                  </KitChipRow>
                  {editAcct.statementFrom ? <Field label={trf('Statement day before {month} (1-31)', { month: monthLabel(editAcct.statementFrom) })} keyboardType="number-pad" maxLength={2} value={editAcct.statementDayBefore} onChangeText={(v) => setEditAcct({ ...editAcct, statementDayBefore: v.replace(/[^0-9]/g, '') })} /> : null}
                  <Field label="Due day (1-31)" keyboardType="number-pad" maxLength={2} value={editAcct.dueDay} onChangeText={(v) => setEditAcct({ ...editAcct, dueDay: v.replace(/[^0-9]/g, '') })} />
                  <KitChipRow style={{ marginBottom: 8 }}><KitChip label="Last day of month" selected={editAcct.dueDay === '31'} onPress={() => setEditAcct({ ...editAcct, dueDay: '31' })} /></KitChipRow>
                  {(editAcct.statementDay === '31' || editAcct.dueDay === '31') ? <Small style={{ marginBottom: 8 }}>{tr('31 means the last day of every month: the 30th in April, the 28th or 29th in February.')}</Small> : null}
                  {(() => {
                    // The next due date at once, so a wrong day is seen while it is being entered; and the one question the app cannot answer itself:
                    // is the bill of the last statement already paid? (src/cardAccountCore.js dueChoice / nextUnpaidDue)
                    const probe = { kind: 'credit card', statementDay: editAcct.statementDay, statementFrom: editAcct.statementFrom, statementDayBefore: editAcct.statementDayBefore, dueDay: editAcct.dueDay, paidDue: editAcct.paidDue };
                    const info = cardAccountInfo(probe, 0, new Date());
                    const choice = dueChoice(probe, new Date());
                    if (!info || !info.due) return null;
                    const dm = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
                    return (
                      <View style={{ marginBottom: 12 }}>
                        <Small>{trf('Next statement {statement} · next due date {due}', { statement: dm(info.statement), due: dm(info.due) })}</Small>
                        {!!choice && (
                          <View style={{ marginTop: 8 }}>
                            <Small style={{ marginBottom: 6 }}>{trf('The bill due on {date} is', { date: dm(choice.due) })}</Small>
                            <KitChipRow>
                              <KitChip label="Still to pay" selected={!choice.paid} onPress={() => setEditAcct({ ...editAcct, paidDue: '' })} />
                              <KitChip label="Already paid" selected={choice.paid} onPress={() => setEditAcct({ ...editAcct, paidDue: localDayKey(choice.due) })} />
                            </KitChipRow>
                          </View>
                        )}
                      </View>
                    );
                  })()}
                  <Small style={{ marginTop: -6, marginBottom: 12 }}>{tr('You are reminded 3, 2 and 1 days before the due day, and on it, while something is left to pay.')}</Small>
                </View>
              );
            })()}
            <Field label="Opening balance" keyboardType="numeric" value={editAcct.opening} onChangeText={(v) => setEditAcct({ ...editAcct, opening: v })} />
            <Small style={{ marginTop: -6, marginBottom: 14 }}>The balance this account had before your first recorded transaction.</Small>
            <Btn title="Save account" onPress={saveAcct} />
            <Pressable accessibilityRole="button" onPress={deleteAcct} style={{ paddingVertical: 14, alignItems: 'center' }}>
              <Text style={{ color: K.red, fontWeight: '600' }}>{tr('Delete this account')}</Text>
            </Pressable>
          </View>
        )}
      </Sheet>

      {/* Tapping a category card lists every transaction behind that number. */}
      <Sheet visible={!!catDrill} onClose={() => setCatDrill(null)} title={catDrill ? `${catDrill} — ${periodLabel(mk)}` : ''} full>
        {!!catDrill && (
          <View>
            <KitChipRow style={{ marginBottom: 6 }}>{catDrill !== 'Uncategorised' && <KitChip tone="blue" label="Open in Transactions" onPress={() => { const c = catDrill; setCatDrill(null); openCategoryList(c); }} />}</KitChipRow>
            <CategoryDetailBody key={catDrill} txns={txns} category={catDrill} mk={mk} accounts={data.expenses.accounts} onOpen={(x) => { setCatDrill(null); navigation.navigate('AddTransaction', { edit: x }); }} />
          </View>
        )}
      </Sheet>
      <MonthDetailSheet visible={monthDetailOpen} onClose={() => setMonthDetailOpen(false)} txns={txns} mk={mk} title={`${periodLabel(mk)} in detail`}
        onOpenCategory={(c) => { setMonthDetailOpen(false); setTimeout(() => setCatDrill(c), 250); }} onOpenEntry={(x) => { setMonthDetailOpen(false); navigation.navigate('AddTransaction', { edit: x }); }} />
      <PayDetailSheet visible={payDetailOpen} onClose={() => setPayDetailOpen(false)} data={data} onOpenLoans={() => { setPayDetailOpen(false); setTimeout(() => setLoansOpen(true), 250); }} />

      {/* Trend-by-month drill-down: month -> main category -> category -> sub-category -> tag. */}
      <Sheet visible={!!drill} onClose={() => setDrill(null)} title={drillView ? drillView.crumbs.join(' › ') : ''} full>
        {!!drillView && (
          <View>
            {drill && (drill.main || drill.category || drill.sub) && (
              <Pressable accessibilityRole="button" onPress={drillBack} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ fontSize: t.fs(16), marginRight: 4 }}>←</Text>
                <Small>Back</Small>
              </Pressable>
            )}
            <Card style={{ marginBottom: 12 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View>
                  <Small>{drillView.title}</Small>
                  <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(24) }}>{inr(drillView.total)}</Text>
                </View>
                <Pill label={`${drillView.data.length} group${drillView.data.length === 1 ? '' : 's'}`} tone={K.bar} />
              </Row>
            </Card>
            {!drillView.data.length ? (
              <P dim>Nothing recorded here.</P>
            ) : (
              <>
                <BarChart data={drillView.data} width={width - 66} height={200} onBarPress={(gi) => drillPress(drillView.data[gi].label)} />
                {t.ios ? (
                <View style={{ marginTop: 16 }}>
                  <IosGroup>
                    {drillView.data.map((row, i) => (
                      <IosRow key={row.label + i} title={<View style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: row.color, marginRight: 10 }} /><Text style={{ flex: 1, color: K.text, fontSize: t.fs(t.iosTok.rowText) }} numberOfLines={2}>{row.label}</Text></View>}
                        value={inr(row.value)} chevron={drillView.level !== 'tags'} onPress={drillView.level === 'tags' ? undefined : () => drillPress(row.label)} a11y={{ label: `${row.label}, ${inr(row.value)}` }} />
                    ))}
                  </IosGroup>
                </View>
                ) : (
                <View style={{ marginTop: 16 }}>
                  {drillView.data.map((row, i) => (
                    <Pressable accessibilityRole="button"
                      key={row.label + i}
                      onPress={() => drillPress(row.label)}
                      disabled={drillView.level === 'tags'}
                      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: K.hair, borderBottomColor: K.sep }}
                    >
                      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: row.color, marginRight: 10 }} />
                      <Text style={{ flex: 1, color: K.text, fontWeight: '600' }} numberOfLines={2}>{row.label}</Text>
                      <Text style={{ color: K.text, fontWeight: '700' }}>{inr(row.value)}</Text>
                      {drillView.level !== 'tags' && <Text style={{ color: K.dim, marginLeft: 8 }}>›</Text>}
                    </Pressable>
                  ))}
                </View>

                )}              </>
            )}
          </View>
        )}
      </Sheet>

      <Sheet visible={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete transactions">
        <IosSegmented
          style={{ marginBottom: 12 }}
          options={[
            { key: 'day', label: 'A day' },
            ...(isAll ? [] : [{ key: 'month', label: monthLabel(mk).split(' ')[0] }]),
            { key: 'all', label: 'Everything' },
          ]}
          value={deleteScope}
          onChange={setDeleteScope}
        />
        {deleteScope === 'day' && (
          <DateTimeField label="Day" mode="date" value={deleteDay} maximumDate={new Date()} onChange={setDeleteDay} />
        )}
        <Card style={{ marginBottom: 12, ...(t.ios ? null : { backgroundColor: t.surfaceAlt }) }}>
          <Small>{tr('Will delete')}</Small>
          <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(20), marginTop: 2 }}>
            {deletePlan.remove.length} {deletePlan.remove.length === 1 ? tr('transaction') : tr('transactions')}
          </Text>
          <Small style={{ marginTop: 2 }}>{deleteWhat[0].toUpperCase() + deleteWhat.slice(1)}. {tr('Accounts, categories and budgets stay.')}</Small>
        </Card>
        <Btn
          kind="danger"
          title={deletePlan.remove.length ? `Delete ${deletePlan.remove.length}` : 'Nothing to delete'}
          disabled={!deletePlan.remove.length}
          onPress={runDelete}
        />
      </Sheet>

      <SavingsGoalsSheet visible={goalsOpen} onClose={() => setGoalsOpen(false)} data={data} update={update} />
      <SubscriptionsSheet visible={subsOpen} onClose={() => setSubsOpen(false)} data={data} update={update} />
      <BackupSheet visible={backupOpen} onClose={() => setBackupOpen(false)} data={data} onRestore={() => { setBackupOpen(false); setTimeout(() => restoreBackupFile(), 300); }} />
      <DuplicatesSheet visible={dupOpen} onClose={() => setDupOpen(false)} data={data} update={update} />
      <StatementReconcileSheet visible={reconcileOpen} onClose={() => setReconcileOpen(false)} data={data} update={update}
        onOpenEntry={(x) => { setReconcileOpen(false); setTimeout(() => navigation.navigate('AddTransaction', { edit: x }), 0); }}
        onAddOne={(e) => { backToReconcile.current = true; setReconcileOpen(false); setTimeout(() => navigation.navigate('AddTransaction', { prefill: applyRules([e], data.expenses.categoryRules || [])[0] }), 0); }}
        onReview={() => { setReconcileOpen(false); setTimeout(() => setSmsReviewOpen(true), 300); }} />
      <LoansSheet visible={loansOpen} onClose={() => setLoansOpen(false)} data={data} update={update} />
      <DeliveriesSheet visible={milkOpen} onClose={() => setMilkOpen(false)} data={data} update={update} />

      {/* Transactions > ⋯: what used to be two more buttons. */}
      <Sheet visible={txnMoreOpen} onClose={() => setTxnMoreOpen(false)} title="More">
        <IosGroup>
          {unreviewed.length > 0 && <IosRow icon="mail" tint="orange" title="Bank messages to review" value={String(unreviewed.length)} onPress={() => { setTxnMoreOpen(false); setSmsReviewOpen(true); }} />}
          <IosRow icon="mail" tint="indigo" title="Paste a message" onPress={() => { setTxnMoreOpen(false); setSmsOpen(true); }} />
          <IosRow icon="🧾" tint="green" title="Reconcile a statement" subtitle="PhonePe statement PDF" onPress={() => { setTxnMoreOpen(false); setReconcileOpen(true); }} />
          <IosRow icon="download" tint="green" title="Export CSV" onPress={() => { setTxnMoreOpen(false); exportCsv(); }} />
        </IosGroup>
      </Sheet>

      <Sheet visible={monthPickerOpen} onClose={() => setMonthPickerOpen(false)} title="Show month">
        <P dim>Everything on Daily Expenses - dashboard, filters, transactions, categories and accounts - follows this choice.</P>
        {t.ios ? (
        <IosGroup>
          {[ALL_MONTHS, ...months].map((k) => {
            const n = k === ALL_MONTHS ? txns.filter((x) => !x.needsReview).length : scopeToMonth(txns, k).filter((x) => !x.needsReview).length;
            return <IosRow key={k} icon="📅" title={periodLabel(k)} value={`${n} entr${n === 1 ? 'y' : 'ies'}`} tick={k === mk} onPress={() => { setMk(k); setMonthPickerOpen(false); }} />;
          })}
        </IosGroup>
        ) : (
          <>        {[ALL_MONTHS, ...months].map((k) => {
          const on = k === mk;
          const n = k === ALL_MONTHS ? txns.filter((x) => !x.needsReview).length : scopeToMonth(txns, k).filter((x) => !x.needsReview).length;
          return (
            <Pressable accessibilityRole="button"
              key={k}
              onPress={() => { setMk(k); setMonthPickerOpen(false); }}
              style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 12, borderRadius: t.radius - 8, marginTop: 4, backgroundColor: on ? K.bar + '18' : 'transparent' }}
            >
              <Text style={{ flex: 1, color: on ? K.bar : K.text, fontWeight: on ? '800' : '600' }}>{periodLabel(k)}</Text>
              <Small>{n} entr{n === 1 ? 'y' : 'ies'}</Small>
              {on && <Text style={{ color: K.blue, marginLeft: 8, fontWeight: '800' }}>✓</Text>}
            </Pressable>
          );
        })}</>
        )}
      </Sheet>

      {t.ios && (
        <Sheet visible={!!moreSheet} onClose={() => setMoreSheet(null)} title={moreSheet === 'lists' ? 'Categories & tags' : moreSheet === 'rules' ? 'Merchant rules' : 'Repeating expenses'} full>
          {moreSheet === 'lists' && <ManageTab data={data} update={update} section="lists" onEditAccount={() => {}} />}
          {moreSheet === 'rules' && <RulesCard />}
          {moreSheet === 'repeat' && <RecurringCard recurring={data.expenses.recurring || NO_LIST} categories={data.expenses.spendCategories || NO_LIST}
            onSave={(list) => update((db) => ({ ...db, expenses: { ...db.expenses, recurring: list } }))} />}
        </Sheet>
      )}


      <Sheet visible={checkOpen} onClose={() => setCheckOpen(false)} title={`Check ${periodLabel(mk)}'s total`} full>
        {checkOpen && (() => {
          const chk = spentCheck(month);
          const mine = parseAmountInput(myTotal);
          const gap = mine ? Math.round((spent - mine) * 100) / 100 : 0;
          const makers = gap > 0 ? entriesMakingUp(chk.counted.rows, gap) : [];
          const open = (x) => { setCheckOpen(false); navigation.navigate('AddTransaction', { edit: x }); };
          return (
            <View>
              <Card>
                <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(16) }}>{tr('Spent')} = {inr(chk.counted.total)}</Text>
                <Small>The sum of {chk.counted.rows.length} saved spends in {periodLabel(mk)} that count as expenses. Tap any entry to open it.</Small>
                <Field label="Your own total (to find the difference)" keyboardType="decimal-pad" value={myTotal} onChangeText={setMyTotal} placeholder="e.g. 20267" style={{ marginTop: 10 }} />
                {!!mine && (
                  <View style={{ padding: 10, ...(t.ios ? { backgroundColor: K.fill, borderRadius: 10 } : { ...glassBox(t, { radius: 12, flat: true }), backgroundColor: tintGlass(t, blend(gap ? K.warn : K.ok, 0.12, t.surface)) }) }}>
                    <Text style={{ color: K.text, fontWeight: '700' }}>{gap === 0 ? '✓ Same as your total' : gap > 0 ? `The app has ${inr(gap)} more than your total` : `The app has ${inr(-gap)} less than your total`}</Text>
                    {gap > 0 && makers.length > 0 && (
                      <View style={{ marginTop: 6 }}>
                        <Small style={{ fontWeight: '700' }}>Entries that add up to exactly {inr(gap)} - check whether you counted them:</Small>
                        {makers.map((set, i) => (
                          <View key={i} style={{ marginTop: 4 }}>{set.map((x) => <CheckLine key={x.id} x={x} onOpen={open} />)}</View>
                        ))}
                      </View>
                    )}
                    {gap > 0 && !makers.length && <Small style={{ marginTop: 4 }}>No single entry or pair makes up exactly {inr(gap)} - see the possible double entries and month-edge entries below.</Small>}
                    {gap < 0 && <Small style={{ marginTop: 4 }}>Something you counted is missing here, or is below: not counted, still to review, or a transfer.</Small>}
                  </View>
                )}
              </Card>

              <Card style={{ marginTop: 12 }}>
                <Text style={{ color: chk.doubles.length ? K.danger : K.ok, fontWeight: '800' }}>{chk.doubles.length ? `⚠ ${chk.doubles.length} possible double entr${chk.doubles.length === 1 ? 'y' : 'ies'}` : '✓ No double entries found'}</Text>
                <Small>Same amount within 3 days. Most often a payment typed in and then saved again from its bank SMS.</Small>
                {chk.doubles.map((d, i) => (
                  <View key={i} style={{ marginTop: 8, padding: 8, borderRadius: 10, backgroundColor: t.ios ? K.fill : d.likely ? blend(K.danger, 0.08, t.surface) : t.surfaceAlt }}>
                    <Small style={{ fontWeight: '700', color: d.likely ? K.danger : K.dim }}>{inr(d.amount)}{d.likely ? ' · likely the same payment' : ' · maybe two payments'}</Small>
                    <CheckLine x={d.a} onOpen={open} /><CheckLine x={d.b} onOpen={open} />
                  </View>
                ))}
              </Card>

              <Card style={{ marginTop: 12, marginBottom: 24 }}>
                <Text style={{ color: K.text, fontWeight: '800', marginBottom: 4 }}>{tr('Not in the total')}</Text>
                {[
                  ['Spends marked "not counted"', chk.notCounted],
                  ['Bank messages still to review', chk.unreviewed],
                  ['Transfers between your accounts', chk.transfers],
                ].map(([label, g]) => (
                  <Row key={label} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                    <Small style={{ flex: 1 }}>{label} ({g.rows.length})</Small>
                    <Text style={{ color: K.text, fontWeight: '700' }}>{inr(g.total)}</Text>
                  </Row>
                ))}
                <Text style={{ color: K.text, fontWeight: '800', marginTop: 10, marginBottom: 4 }}>{tr('In the total, often missed by hand')}</Text>
                <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                  <Small style={{ flex: 1 }}>Paise in the amounts</Small>
                  <Text style={{ color: K.text, fontWeight: '700' }}>{inr(chk.paise)}</Text>
                </Row>
                <Small>On the 1st or last day of the month ({chk.edges.rows.length}) - check they belong to {periodLabel(mk)}:</Small>
                {chk.edges.rows.map((x) => <CheckLine key={x.id} x={x} onOpen={open} />)}
              </Card>
            </View>
          );
        })()}
      </Sheet>

      <Sheet visible={smsFromOpen} onClose={() => setSmsFromOpen(false)} title="Read messages from">
        <SmsFromPicker value={smsFrom} onChange={setSmsFrom} />
        {smsCfg.capture && <Btn title="Read messages now" onPress={() => { setSmsFromOpen(false); readMessagesNow(); }} />}
        <Btn title="Done" kind="plain" onPress={() => setSmsFromOpen(false)} />
      </Sheet>
      {!!merchantOpen && <MerchantPage name={merchantOpen} onClose={() => setMerchantOpen(null)}
        renderRow={(x, i) => <TxnRow key={x.id} x={x} first={!i} onPress={() => { setMerchantOpen(null); navigation.navigate('AddTransaction', { edit: x }); }} />} />}
      <SplitPeople visible={splitOpen} onClose={() => setSplitOpen(false)}
        renderRow={(x, i) => <TxnRow key={x.id} x={x} first={!i} onPress={() => { setSplitOpen(false); navigation.navigate('AddTransaction', { edit: x }); }} />} />
      <RemindersPage visible={remindOpen} onClose={() => setRemindOpen(false)} review={review} onReview={setReview} unreviewed={unreviewed.length} repeatCount={(data.expenses.recurring || []).length}
        onRepeating={() => { setRemindOpen(false); setMoreSheet('repeat'); }} onMessages={() => { setRemindOpen(false); setSmsReviewOpen(true); }} />
      <ResetExpensesSheet visible={resetOpen} onClose={() => setResetOpen(false)} smsOn={smsCfg.capture && canReadSms} smsFromText={smsFromText(smsFrom)} onReadAgain={readMessagesNow} />

      <Sheet visible={smsDisclose} onClose={() => setSmsDisclose(false)} title="Add expenses from bank SMS">
        <P style={{ marginBottom: 10 }}>The app reads only the bank and card messages that say money was debited or credited. It works out the amount, the payee and the account, and adds an entry for you to check.</P>
        <P dim style={{ marginBottom: 6 }}>• It reads them on this phone; the message text never leaves it.</P>
        <P dim style={{ marginBottom: 6 }}>• One-time codes, promotions, bills and dues are ignored.</P>
        <P dim style={{ marginBottom: 6 }}>• You can switch it off here at any time.</P>
        <P dim style={{ marginBottom: 14 }}>• It is available in the downloaded app only, not in the Google Play version.</P>
        <Small style={{ marginBottom: 6, fontWeight: '700' }}>{tr('Read messages from')}</Small>
        <SmsFromPicker value={smsFrom} onChange={setSmsFrom} />
        <Btn title="Allow" onPress={allowSmsCapture} />
        <Btn title="Not now" kind="plain" onPress={() => setSmsDisclose(false)} />
      </Sheet>

      <Sheet visible={!!nameFor} onClose={() => setNameFor(null)} title={nameFor && nameFor.row.type === 'income' ? 'Who sent it?' : 'Who did you pay?'}>
        {!!nameFor && (
          <View>
            <P dim style={{ marginBottom: 8 }}>{`${nameFor.row.party} · ${plusSign(nameFor.row)}${inr(Math.abs(Number(nameFor.row.amount) || 0))}. ${tr('The message has no name. Type it once and every waiting message from this UPI id gets it.')}`}</P>
            <Field label="Name" value={nameFor.text} onChangeText={(v) => setNameFor((n) => ({ ...n, text: v }))} placeholder="Name" autoCapitalize="words" />
            <Btn title="Save name" disabled={!nameFor.text.trim()} onPress={() => { const id = waitingVpa(nameFor.row); update((db) => ({ ...db, expenses: { ...db.expenses, txns: nameWaitingRows(db.expenses.txns, id, nameFor.text) } })); setNameFor(null); }} />
            <Btn kind="plain" title="Open the entry" onPress={() => { const r = nameFor.row; setNameFor(null); setSmsReviewOpen(false); setTimeout(() => navigation.navigate('AddTransaction', { edit: r }), 0); }} />
          </View>
        )}
      </Sheet>

      <Sheet visible={smsReviewOpen && unreviewed.length > 0} onClose={() => setSmsReviewOpen(false)} title="Bank messages to review" full>
        <P dim style={{ marginBottom: 10 }}>{t.ios ? tr('Tap a suggested category to save it, or swipe left to save the best guess. Other… opens the full entry.') : tr('Read from your bank messages. Tap one to check its amount and category, then save it.')}</P>
        {/* No "save everything as it is" any more: that left entries with no category. Only entries with a filled-in or sure category are saved. */}
        {!!bulkUndo && (
          <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: K.text, borderRadius: 14, paddingLeft: 14, marginBottom: 10, minHeight: 46 }}>
            <Text style={{ flex: 1, color: t.surface, fontSize: t.fs(14) }}>{bulkUndo.message}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={tr('Undo')} hitSlop={6} onPress={() => { bulkUndo.undo(); clearTimeout(bulkUndoTimer.current); setBulkUndo(null); }}
              style={{ minHeight: 46, paddingHorizontal: 16, justifyContent: 'center' }}>
              <Text style={{ color: K.blue, fontSize: t.fs(14), fontWeight: '700' }}>{tr('Undo')}</Text>
            </Pressable>
          </View>
        )}
        {confidentCount > 0 && (
          <Btn kind="ok" style={{ marginBottom: 6 }}
            title={confidentCount === unreviewed.length ? trf(confidentCount === 1 ? 'Save {n} with its suggestion' : 'Save all {n} with their suggestions', { n: confidentCount }) : trf('Save {n} with a suggestion', { n: confidentCount })}
            onPress={saveAllConfident} />
        )}
        {confidentCount > 0 && confidentCount < unreviewed.length && (
          <Small style={{ marginBottom: 10 }}>{trf(unreviewed.length - confidentCount === 1 ? '{n} without a sure category stays here for you to check.' : '{n} without a sure category stay here for you to check.', { n: unreviewed.length - confidentCount })}</Small>
        )}
        {loanHits.length > 0 && (
          <IosGroup title="Loan payments found">
            {loanHits.map((h) => (
              <IosRow key={h.txn.id} compact icon="🤝" title={`${h.txn.party} · ${inr(Math.abs(Number(h.txn.amount) || 0))}`}
                subtitle={`${tr(h.reason === 'name' ? 'Looks like' : 'Same amount as')} ${h.target.person} · ${tr(h.txn.type === 'income' ? 'owes you' : 'you owe')} ${inr(h.target.owed)}`}
                right={<KitChip tone="blue" label="Match" accessibilityLabel={`${tr('Match')} ${h.txn.party} ${tr('to')} ${h.target.person}`} onPress={() => matchLoan(h)} />} />
            ))}
            {loanHits.length > 1 && <IosRow compact title={`${tr('Match all')} ${loanHits.length}`} right={<KitChip tone="blue" label="Match all" onPress={() => update((db) => loanHits.reduce((d, h) => adoptEntry(d, h.txn.id, h.target).db, db))} />} />}
          </IosGroup>
        )}
        {t.ios ? (
        <View>
          {/* One card per message: tap a suggested category to save it, swipe left (or Save) for the best guess, Other… opens the full entry (src/QuickReviewCard.js). */}
          {reviewPage.shown.map((x) => {
            const choices = reviewChoiceMap[x.id] || [];
            const open = () => { if (isVpaParty(x.party)) { setNameFor({ row: x, text: '' }); return; } setSmsReviewOpen(false); setTimeout(() => navigation.navigate('AddTransaction', { edit: x }), 0); };
            const hit = loanHits.find((h) => h.txn.id === x.id);
            return <QuickReviewCard key={x.id} row={x} choices={choices} loan={hit ? { label: `${hit.target.person}${hit.target.kind === 'multi' ? ` · ${hit.target.parts.length} ${tr('loans')}` : ''}`, onPress: () => matchLoan(hit) } : null} savable={!isVpaParty(x.party) && canQuickSave(x, choices)} onOpen={open} onSave={(c) => update((db) => saveWithChoice(db, x.id, c))} />;
          })}
          {reviewPage.more && <IosGroup><IosRow title={`${tr('Show more')} (${reviewPage.left} ${tr('left')})`} chevron={false} onPress={() => setReviewLimit((n) => nextLimit(n, unreviewed.length, 40))} /></IosGroup>}
        </View>
        ) : (
        <Card style={{ paddingVertical: 2, paddingHorizontal: 12 }}>
          {reviewPage.shown.map((x, i) => {
            const incoming = x.type === 'income';
            return (
              <Pressable accessibilityRole="button" key={x.id} onPress={() => { setSmsReviewOpen(false); setTimeout(() => navigation.navigate('AddTransaction', { edit: x }), 0); /* the hide is drawn first: the screen is frozen once another opens over it */ }}
                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: i ? K.hair : 0, borderTopColor: K.sep }}>
                <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginRight: 12, backgroundColor: blend(incoming ? K.ok : K.danger, 0.12, t.surface) }}>
                  <Text style={{ color: incoming ? K.ok : K.danger, fontWeight: '900', fontSize: t.fs(15) }}>{incoming ? '↓' : '↑'}</Text>
                </View>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text numberOfLines={2} style={{ flexShrink: 1, color: K.text, fontWeight: '600', fontSize: t.fs(14) }}>{x.party}</Text>
                  <Small numberOfLines={1}>{new Date(x.at).toLocaleDateString([], { day: 'numeric', month: 'short' })} · {x.mode}{x.accountLast4 ? ` · ••${x.accountLast4}` : ''}{isVpaParty(x.party) ? ` · ${tr('no name in the message: tap to add it')}` : ''}</Small>
                  {x.suggested && <Small numberOfLines={1} style={{ color: K.blue }}>{x.type === 'transfer' ? (x.cardPay || (x.tags || []).includes('card payment') ? '💳 Card payment' : '💵 To Cash wallet') : x.refundOf ? (x.category ? `↩️ Refund of a ${x.category} payment` : '↩️ Refund of a payment') : `🧠 ${x.category}${x.main ? ` · ${x.main}` : ''}`}</Small>}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text numberOfLines={1} style={{ color: incoming || x.amount < 0 ? K.ok : K.danger, fontWeight: '800', fontSize: t.fs(14) }}>{incoming || x.amount < 0 ? '+' : '−'}{inr(Math.abs(Number(x.amount) || 0))}</Text>
                  <Small style={{ color: K.blue }}>Review ›</Small>
                </View>
              </Pressable>
            );
          })}
          {reviewPage.more && (
            <Pressable accessibilityRole="button" onPress={() => setReviewLimit((n) => nextLimit(n, unreviewed.length, 40))} style={{ paddingVertical: 14, alignItems: 'center', borderTopWidth: K.hair, borderTopColor: K.sep }}>
              <Text style={{ color: K.blue, fontWeight: '700' }}>{tr('Show more')} ({reviewPage.left} {tr('left')})</Text>
            </Pressable>
          )}
        </Card>

        )}      </Sheet>

      <Sheet visible={smsOpen} onClose={() => setSmsOpen(false)} title="Read a bank message">
        <P dim>Paste a bank or UPI alert. Amount, payee and mode come out automatically.</P>
        <Field label="Message text" multiline value={smsText} onChangeText={setSmsText}
          placeholder="Rs.450.00 debited from a/c XX1234 to SWIGGY via UPI" />
        <Btn title="Read it" onPress={importSms} disabled={!smsText.trim()} />
      </Sheet>
    </SafeAreaView>
  );
}