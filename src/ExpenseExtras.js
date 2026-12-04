/**
 * Daily Expenses additions, on the Overview tab: Today (against the daily limit) and Cash in hand, the spending
 * calendar, money lent and borrowed, and the monthly PDF report. The figures come from expenseSmart.js /
 * expenseReport.js (tested); this file is only their screens.
 */
import React, { useMemo, useState } from 'react';
import { quiet } from './errorLog';
import { View, Text, Pressable } from 'react-native';
import { alertTr } from './alertTr';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { P, Small, Row, Field, Sheet } from './ui';
import { AdaptCard as Card, Tile } from './iosDaily';
import { Btn, usePal } from './iosMoney';
import { IosGroup, IosRow } from './iosKit';
import { useTheme, blend, BRAND } from './theme';
import { useStore, inr } from './store';
import { tr, trf } from './i18n';
import { ProgressBar } from './charts';
import { accountSummaries, ALL_MONTHS } from './expenseFilter';
import { parseAmountInput, budgetAlertsNow, isSavingsMain } from './expenseInsights';
import { dailySpend, monthCalendar, dailyLimitStatus, cashAccountId } from './expenseSmart';
import { totals as loanTotals } from './loanCore';
import { balances as splitBalances, balanceTotals as splitTotals } from './billSplit';
import { monthReport, reportPdfBase64 } from './expenseReport';
import { moneySummaryPdf } from './moneySummary';
import { notifyNow } from './notify';
import { cashFix } from './expenseMore';
import { isFuture } from './expensePlus';
import { GlassSwitch as Switch } from './glass';
import { uid } from './storeCore';
import { scopeToMonth } from './expenseFilter';

/* ---------- daily limit alert ---------- */

/**
 * Gives the "daily limit crossed" notification once a day, the first time today's spending goes over the limit.
 * Called after spends are saved or imported, with the transactions as they now are.
 */
let alertedToday = null;     // the same alert asked for twice before the first one is saved (two screens) goes out once
export async function checkDailyLimit(expenses, update, now = new Date()) {
  const st = dailyLimitStatus(expenses?.txns || [], expenses?.dailyLimit, now, expenses?.dailyLimitAlerted, { countPlanned: expenses?.dailyLimitCountsPlanned === true });
  if (!st.alert || alertedToday === st.today) return;
  alertedToday = st.today;
  update((db) => ({ ...db, expenses: { ...db.expenses, dailyLimitAlerted: st.today } }));
  try {
    await notifyNow({ title: 'Daily spending limit crossed', body: `${inr(st.spent)} spent today - ${inr(st.spent - st.limit)} over your ${inr(st.limit)} limit.`, group: 'tasks' });
  } catch { /* no notification permission: the Today card still shows it */ }
}

/**
 * Budget notices at 80% and 100% of the month's budget and of each category limit. Called with the transactions as they now are,
 * after spends are saved or opened; each notice is given once a month (what was given is kept in expenses.budgetAlerted).
 */
let budgetBusy = false;
// What was given, kept here too: the screen, the Add page and the app each check, and the saved copy can be a moment behind.
let sentMemo = null;
export async function checkBudgets(expenses, update, now = new Date()) {
  if (budgetBusy) return;
  const mk = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const spends = scopeToMonth(expenses?.txns || [], mk).filter((x) => x.type === 'spend' && x.isExpense !== false && !x.needsReview && !isFuture(x, now));   // an entry dated ahead is not spent yet
  const main = Object.fromEntries(Object.entries(expenses?.mainCategoryBudgets?.[mk] || {}).filter(([k]) => !isSavingsMain(k)));
  const sent = sentMemo && sentMemo.mk === mk ? sentMemo : expenses?.budgetAlerted;
  const r = budgetAlertsNow({ spends, mk, budget: expenses?.budgets?.[mk], catBudget: expenses?.categoryBudgets?.[mk], mainBudget: main, sent });
  sentMemo = r.sent;
  if (!r.alerts.length) return;
  budgetBusy = true;
  try {
    update((db) => ({ ...db, expenses: { ...db.expenses, budgetAlerted: r.sent } }));
    for (const a of r.alerts) await notifyNow({ title: a.title, body: a.body, data: { kind: 'budget' }, group: 'tasks' }).catch(quiet('ExpenseExtras'));
  } finally { budgetBusy = false; }
}

/* ---------- Today and Cash in hand ---------- */

export function TodayCard({ navigation }) {
  const t = useTheme();
  const K = usePal();
  const { data, update } = useStore();
  const ex = data.expenses;
  const st = dailyLimitStatus(ex.txns || [], ex.dailyLimit, new Date(), ex.dailyLimitAlerted, { countPlanned: ex.dailyLimitCountsPlanned === true });
  const cashId = cashAccountId(ex.accounts || []);
  const cash = useMemo(() => (cashId ? accountSummaries(ex.accounts, ex.txns, ALL_MONTHS).find((a) => a.id === cashId) : null), [ex.accounts, ex.txns, cashId]);
  const [limitOpen, setLimitOpen] = useState(false);
  const [limitDraft, setLimitDraft] = useState('');
  const [countOpen, setCountOpen] = useState(false);
  const [countDraft, setCountDraft] = useState('');
  const counted = parseAmountInput(countDraft);
  const fix = countDraft.trim() && cash ? cashFix(cash.balance, counted || 0, cashId, { id: 'preview' }) : null;
  const saveCount = () => {
    const f = cash ? cashFix(cash.balance, counted || 0, cashId, { id: uid() }) : null;
    if (f) update((db) => ({ ...db, expenses: { ...db.expenses, txns: [f.entry, ...(db.expenses.txns || [])] } }));
    setCountOpen(false);
  };

  const saveLimit = () => {
    const v = parseAmountInput(limitDraft);
    update((db) => ({ ...db, expenses: { ...db.expenses, dailyLimit: v > 0 ? v : 0 } }));
    setLimitOpen(false);
  };
  const withdraw = () => navigation.navigate('AddTransaction', { prefill: { type: 'transfer', toAccount: cashId, party: 'ATM cash withdrawal → Cash' } });

  return (
    <>
      {t.ios ? (
      <Row gap={10} style={{ marginBottom: 14 }}>
        <Tile label={tr('Today')} figure={inr(st.spent)} figureColor={st.over ? K.red : undefined} style={{ flex: 1.3 }}
          onPress={() => { setLimitDraft(st.limit ? String(st.limit) : ''); setLimitOpen(true); }}
          accessibilityLabel={`${tr('Today')} ${inr(st.spent)}. ${st.limit > 0 ? (st.over ? `${inr(-st.left)} over the ${inr(st.limit)} limit` : `${inr(st.left)} left of ${inr(st.limit)}`) : 'Set a daily limit'}`}
          sub={st.limit > 0 ? (st.over ? `${inr(-st.left)} over the ${inr(st.limit)} limit` : `${inr(st.left)} left of ${inr(st.limit)}`) : `${'Set a daily limit'} ›`}
          subColor={st.limit > 0 ? (st.over ? K.red : undefined) : K.blue}>
          {st.limit > 0 && <View style={{ marginTop: 6 }}><ProgressBar value={st.spent} max={st.limit} color={st.over ? K.danger : st.spent / st.limit >= 0.8 ? K.warn : K.ok} height={6} /></View>}
        </Tile>
        {!!cash && (
          <Tile label={tr('Cash in hand')} figure={inr(cash.balance)} figureColor={cash.balance < 0 ? K.red : undefined} onPress={withdraw} accessibilityLabel={`${tr('Cash in hand')} ${inr(cash.balance)}. ${tr('Withdrew cash')}`}
            sub={`${tr('Withdrew cash')} ›`} subColor={K.blue}>
            <Pressable accessibilityRole="button" accessibilityLabel={tr('Count my cash')} onPress={() => { setCountDraft(''); setCountOpen(true); }} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: K.blue, fontSize: t.fs(13), fontWeight: '600' }}>{tr('Count my cash')} ›</Text>
            </Pressable>
          </Tile>
        )}
      </Row>
      ) : (
      <Row gap={10} style={{ marginBottom: 14 }}>
        <Pressable accessibilityRole="button" onPress={() => { setLimitDraft(st.limit ? String(st.limit) : ''); setLimitOpen(true); }} style={{ flex: 1.3 }}>
          <Card style={{ padding: 12 }}>
            <Small>☀️ Today</Small>
            <Text style={{ color: st.over ? K.danger : K.text, fontWeight: '800', fontSize: t.fs(20), marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{inr(st.spent)}</Text>
            {st.limit > 0 ? (
              <>
                <ProgressBar value={st.spent} max={st.limit} color={st.over ? K.danger : st.spent / st.limit >= 0.8 ? K.warn : K.ok} height={6} />
                <Small style={{ marginTop: 4, color: st.over ? K.danger : K.dim }}>{st.over ? `${inr(-st.left)} over the ${inr(st.limit)} limit` : `${inr(st.left)} left of ${inr(st.limit)}`}</Small>
              </>
            ) : <Small style={{ color: K.blue, marginTop: 2 }}>Set a daily limit ›</Small>}
          </Card>
        </Pressable>
        {!!cash && (
          <Pressable accessibilityRole="button" onPress={withdraw} style={{ flex: 1 }}>
            <Card style={{ padding: 12 }}>
              <Small>💵 Cash in hand</Small>
              <Text style={{ color: cash.balance < 0 ? K.danger : K.text, fontWeight: '800', fontSize: t.fs(20), marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{inr(cash.balance)}</Text>
              <Small style={{ color: K.blue, marginTop: 2 }}>＋ Withdrew cash</Small>
              <Pressable accessibilityRole="button" accessibilityLabel={tr('Count my cash')} onPress={() => { setCountDraft(''); setCountOpen(true); }} hitSlop={8} style={{ minHeight: 32, justifyContent: 'center' }}>
                <Small style={{ color: K.blue, fontWeight: '700' }}>{tr('Count my cash')} ›</Small>
              </Pressable>
            </Card>
          </Pressable>
        )}
      </Row>
      )}
      <Sheet visible={countOpen} onClose={() => setCountOpen(false)} title="Count my cash">
        <P dim>Count the notes and coins in your wallet and type the total. The app compares it with the Cash account and can put the difference right.</P>
        {!!cash && <Small style={{ marginBottom: 8 }}>{trf('The Cash account says {amt}.', { amt: inr(cash.balance) })}</Small>}
        <Field label="Cash in my wallet (₹)" keyboardType="decimal-pad" value={countDraft} onChangeText={setCountDraft} placeholder="e.g. 2350" />
        {!!countDraft.trim() && (
          fix ? (
            <Text style={{ color: fix.diff < 0 ? K.red : K.green, fontWeight: '700', marginBottom: 10, fontSize: t.fs(14) }}>
              {fix.diff < 0 ? trf('{amt} less than recorded: spent and not written down.', { amt: inr(-fix.diff) }) : trf('{amt} more than recorded.', { amt: inr(fix.diff) })}
            </Text>
          ) : <Text style={{ color: K.green, fontWeight: '700', marginBottom: 10, fontSize: t.fs(14) }}>{tr('It matches. Nothing to put right.')}</Text>
        )}
        <Btn title={fix ? (fix.diff < 0 ? 'Add it as a cash spend' : 'Add it as cash found') : 'Done'} onPress={saveCount} disabled={!countDraft.trim()} />
      </Sheet>
      <Sheet visible={limitOpen} onClose={() => setLimitOpen(false)} title="Daily spending limit">
        <P dim>How much you mean to spend in a day. Once today's spending goes over it you get one notification, and the Today card turns red. Leave it empty for no limit.</P>
        <Field label="Limit per day (₹)" keyboardType="decimal-pad" value={limitDraft} onChangeText={setLimitDraft} placeholder="e.g. 800" />
        {t.ios ? (
          <View style={{ marginBottom: 12 }}>
            <IosGroup>
              <IosRow title="Count rent, EMIs and bills" subtitle="Off: planned payments (repeating expenses, paid bills, EMIs) do not use up the daily limit."
                switchValue={ex.dailyLimitCountsPlanned === true} onSwitch={(v) => update((db) => ({ ...db, expenses: { ...db.expenses, dailyLimitCountsPlanned: v } }))} />
            </IosGroup>
          </View>
        ) : (
        <Row style={{ alignItems: 'center', marginBottom: 12 }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={{ color: K.text, fontWeight: '700', fontSize: t.fs(14) }}>{tr('Count rent, EMIs and bills')}</Text>
            <Small>{tr('Off: planned payments (repeating expenses, paid bills, EMIs) do not use up the daily limit.')}</Small>
          </View>
          <Switch accessibilityLabel={tr('Count rent, EMIs and bills')} value={ex.dailyLimitCountsPlanned === true} onValueChange={(v) => update((db) => ({ ...db, expenses: { ...db.expenses, dailyLimitCountsPlanned: v } }))} />
        </Row>
        )}
        <Btn title="Save" onPress={saveLimit} />
        <Small style={{ marginTop: 8 }}>Cash in hand: a pasted ATM withdrawal message moves money into the Cash account; spends paid from Cash take it out.</Small>
      </Sheet>
    </>
  );
}

/* ---------- spending calendar ---------- */

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function SpendCalendar({ mk, renderRow }) {
  const t = useTheme();
  const K = usePal();
  const { data } = useStore();
  const txns = data.expenses.txns || [];
  const per = useMemo(() => dailySpend(txns), [txns]);
  const cal = useMemo(() => monthCalendar(mk, per), [mk, per]);
  const [day, setDay] = useState(null);
  const todayKey = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const dayRows = useMemo(() => (day ? txns.filter((x) => {
    if (x.needsReview) return false;
    const d = new Date(x.at);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === day;
  }).sort((a, b) => new Date(b.at) - new Date(a.at)) : []), [day, txns]);
  const short = (n) => (n >= 100000 ? `${(n / 100000).toFixed(1)}L` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(Math.round(n)));

  return (
    <Card style={{ marginBottom: 18, padding: 12 }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        {WEEKDAYS.map((w, i) => <Text key={i} style={{ flex: 1, textAlign: 'center', color: K.dim, fontSize: t.fs(11), fontWeight: '700' }}>{w}</Text>)}
      </Row>
      {cal.weeks.map((week, wi) => (
        <Row key={wi} style={{ marginBottom: 4 }}>
          {week.map((c, ci) => {
            if (!c) return <View key={ci} style={{ flex: 1, margin: 2 }} />;
            const share = cal.max > 0 ? c.amount / cal.max : 0;
            const bg = c.amount > 0 ? blend(K.danger, 0.12 + share * 0.6, K.fill) : (t.ios ? K.fill : t.surfaceAlt);
            return (
              <Pressable accessibilityRole="button" key={ci} onPress={() => setDay(c.key)} style={{ flex: 1, margin: 2, paddingVertical: 6, borderRadius: 8, alignItems: 'center', backgroundColor: bg, borderWidth: c.key === todayKey ? 1.5 : 0, borderColor: K.bar }}>
                <Text style={{ color: share > 0.55 ? (t.ios ? t.iosTok.onBlue : BRAND.white) : K.text, fontWeight: '700', fontSize: t.fs(12) }}>{c.day}</Text>
                <Text style={{ color: share > 0.55 ? (t.ios ? t.iosTok.onBlue : BRAND.white) : K.dim, fontSize: t.fs(9.5) }} numberOfLines={1}>{c.amount > 0 ? short(c.amount) : ' '}</Text>
              </Pressable>
            );
          })}
        </Row>
      ))}
      <Small style={{ marginTop: 4 }}>Darker = more spent. Tap a day to see its entries.</Small>
      <Sheet visible={!!day} onClose={() => setDay(null)} title={day ? new Date(`${day}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }) : ''} full>
        {!!day && (
          <>
            <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(22), marginBottom: 8 }}>{inr(per[day] || 0)} spent</Text>
            <Card style={{ paddingVertical: 2, paddingHorizontal: 12 }}>
              {!dayRows.length && <P dim style={{ paddingVertical: 12 }}>Nothing recorded on this day.</P>}
              {dayRows.map((x, i) => renderRow(x, i, () => setDay(null)))}
            </Card>
          </>
        )}
      </Sheet>
    </Card>
  );
}

/* ---------- lent and borrowed ---------- */

/**
 * Money lent and borrowed, from the Loans tool: the app keeps ONE list of loans (the ones this card kept before moved there,
 * src/links.js moveOldLoans). A loan saved with an account moves money in or out of it here by itself.
 */
export function LoansCard({ navigation }) {
  const t = useTheme();
  const K = usePal();
  const { data } = useStore();
  const items = data.loans?.items || [];
  // Shared bills (who owes whom) count too: they are money lent and borrowed as well.
  const shared = useMemo(() => splitTotals(splitBalances(data.expenses?.txns || [], data.expenses?.settlements || [])), [data.expenses?.txns, data.expenses?.settlements]);
  const sum0 = useMemo(() => loanTotals(items, new Date()), [items]);
  const sum = { ...sum0, lent: sum0.lent + shared.owedToYou, borrowed: sum0.borrowed + shared.youOwe };
  const open = items.filter((l) => l && !l.closed).length;
  return (
    <Card style={{ marginBottom: 18 }}>
      {!items.length && !(sum.lent + sum.borrowed) && <Small style={{ paddingBottom: 6 }}>Money you lend or borrow, kept in Loans. Pick an account there and the money goes in or out of it here; it is not counted as spending.</Small>}
      {(items.length > 0 || sum.lent + sum.borrowed > 0) && (
        <Row style={{ gap: 18, marginBottom: 10 }}>
          <View><Small>{tr('You will get back')}</Small><Text style={{ color: K.green, fontWeight: '800', fontSize: t.fs(17) }}>{inr(sum.lent)}</Text></View>
          <View><Small>{tr('You have to pay back')}</Small><Text style={{ color: K.red, fontWeight: '800', fontSize: t.fs(17) }}>{inr(sum.borrowed)}</Text></View>
        </Row>
      )}
      {items.length > 0 && <Small style={{ marginBottom: 10 }}>{trf(open === 1 ? '{n} open loan' : '{n} open loans', { n: open })}</Small>}
      <Btn kind="soft" title="Open Loans" onPress={() => navigation.navigate('Loans')} />
    </Card>
  );
}

/* ---------- monthly report ---------- */

/** Makes the month's PDF report and opens the share sheet (WhatsApp, Drive, mail...). */
export async function shareMonthReport(expenses, mk) {
  try {
    const r = monthReport(expenses, mk);
    const b64 = await reportPdfBase64(r);
    const uri = `${FileSystem.cacheDirectory}Expenses-${mk}.pdf`;
    await FileSystem.writeAsStringAsync(uri, b64, { encoding: 'base64' });
    if (!(await Sharing.isAvailableAsync())) return alertTr('Report saved', uri);
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Expenses report ${mk}`, UTI: 'com.adobe.pdf' });
  } catch (e) {
    alertTr('Could not make the report', e?.message || 'Try again.');
  }
}

/** The one-page monthly money summary (spending, income, investments, loans, bills) as a PDF to share. */
export async function shareMoneySummary(db, mk) {
  try {
    const { base64 } = await moneySummaryPdf(db, mk);
    const uri = `${FileSystem.cacheDirectory}Money-summary-${mk}.pdf`;
    await FileSystem.writeAsStringAsync(uri, base64, { encoding: 'base64' });
    if (!(await Sharing.isAvailableAsync())) return alertTr('Summary saved', uri);
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Money summary ${mk}`, UTI: 'com.adobe.pdf' });
  } catch (e) {
    alertTr('Could not make the summary', e?.message || 'Try again.');
  }
}
