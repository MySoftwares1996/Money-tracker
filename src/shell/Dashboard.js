/**
 * Dashboard: the three parts of the app at a glance - this month's spending, the loans position and the portfolio - each a card
 * that opens its tab. Everything is read from the data the other tabs already keep; nothing is entered here.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, PermissionsAndroid, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore, inr } from '../store';
import { useTheme } from '../theme';
import { useExpensesLook, cardBox } from '../expensesLook';
import { tr, trf } from '../i18n';
import { Hero } from '../detailKit';
import { expenseFigures, loanFigures, dueSoonCards, monthInsights, attentionItems, shortcutItems } from './dashboardCore';
import { useNavigation } from '@react-navigation/native';
import { arrangeCards, moveCard, toggleCard, setupSteps } from '../dashboardCards';
import { loadPlan, backUpNow } from '../autoBackup';
import { backupNudge } from '../backupNudge';
import { weekAhead, whenText } from './weekAhead';
import { placesOf } from '../backupSchedule';
import { smsInBuild } from '../storeFlavor';
import { Sheet } from '../ui';
import { Chip, ChipRow } from '../kit/Chip';
import { monthSummary, dayKey, money } from '../deliveryCore';
import { dueBadge } from '../cardAccountCore';
import { blend } from '../theme';
import BankLogo from '../BankLogo';
import { useStore as useInvestStore, rowsFor } from '../investments/store';
import { CATEGORIES } from '../investments/categories';
import Calc from '../investments/calc';
import { moneyShort } from '../investments/format';
import { IosGroup, IosRow, IosSwitch } from '../iosKit';
import { searchAll } from './searchAllCore';
import { requestCategory } from './jump';
import MonthRecapCard from '../MonthRecapCard';
import PaydayCard from '../PaydayCard';
import SoftPress from '../kit/SoftPress';
import { StaggerItem } from '../kit/StaggerList';
import { paydayPlan } from '../paydayCore';
import { unusualAlerts, markOk } from '../unusualCore';
import { deleteExpenseTxns, restoreExpenseTxns } from '../sms';
import { useUndo } from '../kit';
import { recapMonth, monthRecap, showRecap } from '../monthRecapCore';

function Card({ onPress, label, children }) {
  return (
    <SoftPress accessibilityRole="button" accessibilityLabel={tr(label)} onPress={onPress}>
      {children}
    </SoftPress>
  );
}

export default function Dashboard({ onGo }) {
  const { data, update } = useStore();
  const { state } = useInvestStore();
  const t = useTheme();
  const L = useExpensesLook();
  const H = L.hero;
  const k = t.iosTok;
  const ex = useMemo(() => expenseFigures(data, new Date()), [data]);
  const ln = useMemo(() => loanFigures(data, new Date()), [data]);
  const nav = useNavigation();
  const ins = useMemo(() => monthInsights(data, new Date()), [data]);
  const att = useMemo(() => attentionItems(data, new Date()), [data]);
  const pay = useMemo(() => paydayPlan(data, new Date()), [data.expenses, data.settings?.payday, data.loans]);   // eslint-disable-line react-hooks/exhaustive-deps
  const alerts = useMemo(() => unusualAlerts(data, new Date()).slice(0, 3), [data.expenses?.txns, data.settings?.unusual, data.settings?.unusualOk]);   // eslint-disable-line react-hooks/exhaustive-deps
  const undo = useUndo();
  const setPayday = (patch) => update((db) => ({ ...db, settings: { ...db.settings, payday: { ...(db.settings?.payday || {}), ...patch } } }));
  const alertOk = (a) => update((db) => ({ ...db, settings: { ...db.settings, unusualOk: markOk(db.settings || {}, a.key) } }));
  // "Delete one" on a double charge: the newer copy goes, with Undo.
  const deleteCopy = (a) => {
    const row = a.txn;
    update((db) => deleteExpenseTxns(db, new Set([row.id])));
    undo.show(trf('{party} deleted', { party: row.party || tr('Entry') }), { undo: () => update((db) => restoreExpenseTxns(db, [row])) });
  };
  const recap = useMemo(() => { const mk = recapMonth(new Date()); return showRecap(data.settings, mk) ? monthRecap(data.expenses?.txns || [], mk, new Date()) : null; }, [data.expenses?.txns, data.settings?.recapHidden]);   // eslint-disable-line react-hooks/exhaustive-deps
  const due = useMemo(() => dueSoonCards(data, new Date()), [data]);
  const pf = useMemo(() => {
    const per = CATEGORIES.map((cat) => Calc.summarize(rowsFor(state, cat).map((r) => r.v)));
    return Calc.summarize(per);
  }, [state]);
  const holdings = CATEGORIES.reduce((n, c) => n + (state.holdings[c.id] || []).length, 0);

  // One search over everything: expenses, loans, accounts & cards and investments. A result opens where it lives.
  const [findOpen, setFindOpen] = useState(false);
  const [findQ, setFindQ] = useState('');
  const found = useMemo(() => (findOpen ? searchAll({ txns: data.expenses?.txns, loans: data.loans?.items, accounts: data.expenses?.accounts, holdings: state.holdings, categories: CATEGORIES }, findQ) : []), [findOpen, findQ, data.expenses, data.loans, state.holdings]);
  const openFound = (r) => {
    setFindOpen(false);
    if (r.kind === 'txn') nav.navigate('AddTransaction', { edit: r.item });
    else if (r.kind === 'loan') onGo('loans');
    else if (r.kind === 'holding') onGo('investments');
    else onGo('expenses');
  };
  const findSheet = (
    <Sheet visible={findOpen} onClose={() => setFindOpen(false)} title="Search everything" full>
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'center', height: 40, borderRadius: k.searchRadius, backgroundColor: k.fill, paddingHorizontal: 12, marginBottom: 10 }}>
          <Text style={{ color: k.secondary, fontSize: t.fs(15), marginRight: 8 }}>⌕</Text>
          <TextInput autoFocus value={findQ} onChangeText={setFindQ} placeholder={tr('Name, category, person, amount…')} placeholderTextColor={k.secondary} autoCorrect={false}
            accessibilityLabel={tr('Search everything')} style={{ flex: 1, color: k.label, fontSize: t.fs(15), paddingVertical: 6 }} />
          {!!findQ && <Pressable accessibilityRole="button" accessibilityLabel={tr('Clear')} hitSlop={8} onPress={() => setFindQ('')}><Text style={{ color: k.secondary, fontSize: t.fs(16) }}>✕</Text></Pressable>}
        </View>
        {findQ.trim().length >= 2 && !found.length && <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 20 }}>{tr('Nothing found.')}</Text>}
        {findQ.trim().length < 2 && <Text style={{ color: k.secondary, fontSize: t.fs(13), marginBottom: 8 }}>{tr('Looks through expenses, loans, accounts & cards and investments.')}</Text>}
        <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled">
          {found.map((g) => (
            <IosGroup key={g.key} title={g.count > g.rows.length ? `${tr(g.title)} · ${trf('{n} found', { n: g.count })}` : tr(g.title)}>
              {g.rows.map((r) => (
                <IosRow key={`${g.key}-${r.id}`} compact title={r.title} subtitle={tr(r.sub)} chevron onPress={() => openFound(r)}
                  icon={g.key === 'expenses' ? '🧾' : g.key === 'loans' ? '🤝' : g.key === 'accounts' ? '💳' : '📈'} tint={g.key === 'expenses' ? 'blue' : g.key === 'loans' ? 'orange' : g.key === 'accounts' ? 'indigo' : 'green'}
                  value={r.amount != null && r.amount !== 0 ? `${r.amount < 0 ? '−' : ''}${inr(Math.abs(r.amount))}` : undefined} />
              ))}
            </IosGroup>
          ))}
        </ScrollView>
      </View>
    </Sheet>
  );

  const spendSub = ex.hasBudget
    ? (ex.over > 0 ? trf('{amt} over the budget of {budget}', { amt: inr(ex.over), budget: inr(ex.budget) }) : trf('{left} left of {budget} · {n} days to go', { left: inr(ex.left), budget: inr(ex.budget), n: ex.daysLeft }))
    : tr('No budget set for this month');
  const loanSub = ln.net < 0 ? trf('You owe {amt} more than you are owed.', { amt: inr(Math.abs(ln.net)) }) : ln.net > 0 ? trf('You are owed {amt} more than you owe.', { amt: inr(ln.net) }) : tr('Even.');
  const gainUp = pf.gain >= 0;

  // The backup plan and the Back up now state come BEFORE the cards that read them (they were declared below the cards, so on the
  // phone the backup reminder card never had a plan and never showed).
  const [plan, setPlan] = useState(null);
  const [backing, setBacking] = useState(false);
  const layout = (data.settings && data.settings.dashCards) || {};
  const cards = arrangeCards(layout);
  const blocks = {
    backup: (
      (() => {
        const nudge = plan ? backupNudge(plan, new Date(), (data.expenses?.txns?.length || 0) > 0) : null;
        if (!nudge) return null;
        const old = nudge.kind === 'old';
        const tone = old ? k.icons.orange : k.green;
        const run = async () => {
          setBacking(true);
          const r = await backUpNow(data, { interactive: false });
          setBacking(false);
          try { setPlan(await loadPlan()); } catch (e) { /* the strip just stays */ }
          if (!r.ok) Alert.alert(tr('Backup did not finish'), r.error || tr('Choose where to back up in Settings first.'));
        };
        return (
          <View style={{ backgroundColor: blend(tone, 0.14, L.card), borderRadius: L.radius || 18, padding: 16, marginBottom: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700' }}>{tr(old ? 'Back up now' : '✓ Backed up today')}</Text>
                <Text style={{ color: L.secondary, fontSize: t.fs(12) }}>{tr(nudge.text)}</Text>
              </View>
              {old ? (
                <Pressable accessibilityRole="button" accessibilityLabel={tr('Back up now')} disabled={backing} onPress={run} hitSlop={6}
                  style={{ height: 34, borderRadius: 17, paddingHorizontal: 18, backgroundColor: k.blue, justifyContent: 'center', opacity: backing ? 0.6 : 1 }}>
                  <Text style={{ color: k.onBlue || '#fff', fontSize: t.fs(14), fontWeight: '700' }}>{tr(backing ? 'Backing up…' : 'Back up')}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })()
    ),
    week: (
      (() => {
        const items = weekAhead(data, new Date());
        if (!items.length) return null;
        const colour = (tn) => (tn === 'red' ? k.red : tn === 'orange' ? k.icons.orange : tn === 'purple' ? k.icons.purple : tn === 'green' ? k.green : k.blue);
        const total = items.reduce((s, x) => s + (x.amount || 0), 0);
        return (
          <View style={{ ...cardBox(L), paddingHorizontal: 16, paddingVertical: 14, marginBottom: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', marginBottom: 4 }}>
              <Text style={{ flex: 1, color: L.ink, fontSize: t.fs(15), fontWeight: '700', letterSpacing: -0.1 }}>{tr('Next 7 days')}</Text>
              <Text style={{ color: L.secondary, fontSize: t.fs(11.5) }}>{`${items.length} · ${inr(total)}`}</Text>
            </View>
            {items.map((x, i) => (
              <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, borderTopWidth: i ? 1 : 0, borderTopColor: L.hair }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colour(x.tone), marginRight: 10 }} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '700' }}>{x.title}</Text>
                  <Text numberOfLines={1} style={{ color: x.days < 0 ? k.red : L.secondary, fontSize: t.fs(11.5) }}>{tr(whenText(x.days, new Date()))}</Text>
                </View>
                <Text style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{inr(x.amount)}</Text>
                {x.pay ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Pay')} ${x.pay.name}`} hitSlop={6}
                    onPress={() => nav.navigate('AddTransaction', { prefill: { type: 'transfer', toAccount: x.pay.id, amount: x.pay.amount, billPay: true, party: `${x.pay.name} bill` } })}
                    style={{ marginLeft: 8, height: 28, borderRadius: 14, paddingHorizontal: 14, backgroundColor: k.blue, justifyContent: 'center' }}>
                    <Text style={{ color: k.onBlue || '#fff', fontSize: t.fs(13), fontWeight: '700' }}>{tr('Pay')}</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </View>
        );
      })()
    ),
    shortcuts: (
      (() => {
        const items = shortcutItems(data, new Date());
        const run = (a) => {
          if (a.kind === 'add') nav.navigate('AddTransaction', {});
          else if (a.kind === 'pay') nav.navigate('AddTransaction', { prefill: { type: 'transfer', toAccount: a.id, amount: a.amount, billPay: true, party: `${a.name} bill` } });
          else if (a.kind === 'milk') nav.navigate('Expenses', { openTool: 'Deliveries', at: Date.now() });
          else onGo(a.to);
        };
        return (
          <View style={{ marginBottom: 10 }}>
            <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700', letterSpacing: -0.1, marginBottom: 6 }}>{tr('Shortcuts')}</Text>
            <ChipRow wrap>{items.map((x) => <Chip key={x.key} label={tr(x.label)} onPress={() => run(x.do)} />)}</ChipRow>
          </View>
        );
      })()
    ),
    attention: (
        att.length || alerts.length ? (
        <View style={{ ...cardBox(L), paddingHorizontal: 16, paddingVertical: 14, marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
            <Text style={{ flex: 1, color: L.ink, fontSize: t.fs(15), fontWeight: '700', letterSpacing: -0.1 }}>{tr('Needs attention')}</Text>
            <View accessible accessibilityLabel={`${att.length + alerts.length} ${tr(att.length + alerts.length === 1 ? 'item' : 'items')}`} style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: k.red, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: t.fs(12), fontWeight: '700' }}>{att.length + alerts.length}</Text></View>
          </View>
          {att.map((a, i) => {
            const tone = a.tone === 'red' ? k.red : a.tone === 'purple' ? k.icons.purple : k.icons.orange;
            return (
              <Pressable key={a.key} accessibilityRole="button" accessibilityLabel={`${tr(a.title)}${a.amount ? ` ${inr(a.amount)}` : ''}`} onPress={() => onGo(a.go)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: L.hair }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone, marginRight: 10 }} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '700' }}>{a.amount ? `${tr(a.title)} · ${inr(a.amount)}` : tr(a.title)}</Text>
                  <Text numberOfLines={1} style={{ color: a.tone === 'red' ? k.red : L.secondary, fontSize: t.fs(11.5) }}>{tr(a.sub)}</Text>
                </View>
                <Text style={{ color: L.secondary, fontSize: t.fs(20) }}>›</Text>
              </Pressable>
            );
          })}
          {/* Unusual charges (src/unusualCore.js): a possible double charge or far above that shop's usual, with the answer right here. */}
          {alerts.map((a, i) => (
            <View key={a.key} style={{ paddingVertical: 8, borderTopWidth: i || att.length ? 1 : 0, borderTopColor: L.hair }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: blend(k.icons.orange, k.dark ? 0.24 : 0.14, L.card), alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                  <Text style={{ fontSize: t.fs(16) }}>{a.kind === 'double' ? '⚠️' : '📈'}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: L.ink, fontSize: t.fs(14.5), fontWeight: '700' }}>{tr(a.kind === 'double' ? 'Possible double charge' : 'Higher than usual')}</Text>
                  <Text numberOfLines={2} style={{ color: L.secondary, fontSize: t.fs(12.5), marginTop: 2 }}>
                    {a.kind === 'double'
                      ? trf('{party} {amt} twice, {n} min apart', { party: a.txn.party, amt: inr(a.txn.amount), n: a.minutes })
                      : trf('{party} {amt} · usually about {usual} ({n} times)', { party: a.txn.party, amt: inr(a.txn.amount), usual: inr(a.usual), n: a.count })}
                  </Text>
                </View>
              </View>
              <ChipRow wrap style={{ marginTop: 8, marginLeft: 46 }}>
                {a.kind === 'double'
                  ? [<Chip key="del" small tone="bad" label="Delete one" onPress={() => deleteCopy(a)} />, <Chip key="keep" small label="Keep both" onPress={() => alertOk(a)} />]
                  : [<Chip key="ok" small tone="good" label="It's fine" onPress={() => alertOk(a)} />, <Chip key="open" small label="Open" onPress={() => nav.navigate('AddTransaction', { edit: a.txn })} />]}
              </ChipRow>
            </View>
          ))}
        </View>
      ) : null
    ),
    search: (
        <Pressable accessibilityRole="search" accessibilityLabel={tr('Search expenses, loans, holdings…')} onPress={() => { setFindQ(''); setFindOpen(true); }} style={{ height: 38, borderRadius: k.searchRadius, backgroundColor: k.fill, paddingHorizontal: 12, marginBottom: 10, justifyContent: 'center' }}>
          <Text style={{ color: k.secondary, fontSize: t.fs(15) }}>{tr('Search expenses, loans, holdings…')}</Text>
        </Pressable>
    ),
    spend: (
        <Card label="Open Expenses" onPress={() => onGo('expenses')}>
          <Hero label="Spent this month" value={inr(ex.spent)} colour={ex.over > 0 ? H.over : undefined} sub={spendSub}
            bar={ex.hasBudget ? { pct: ex.spent / ex.budget, colour: ex.over > 0 ? H.over : (ex.spent / ex.budget >= 0.8 ? k.icons.orange : undefined) } : undefined}
            cells={[{ label: tr('Today'), value: inr(ex.today) }, { label: tr('Budget'), value: ex.hasBudget ? inr(ex.budget) : '—' }]} />
        </Card>
    ),
    insights: (
        ins.any || ins.earned > 0 ? (
          <Card label="Open Expenses" onPress={() => onGo('expenses')}>
            <View style={{ ...cardBox(L), paddingHorizontal: 16, paddingVertical: 14, marginBottom: 14 }}>
              <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700', letterSpacing: -0.1, marginBottom: 6 }}>{tr('This month vs last')}</Text>
              <View style={{ flexDirection: 'row' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: L.ink, fontSize: t.fs(20), fontWeight: '800' }}>{inr(ins.spent)}</Text>
                  <Text style={{ color: L.secondary, fontSize: t.fs(11) }}>{tr('Spent')}</Text>
                  {ins.change != null ? <Text style={{ color: ins.change > 0 ? k.red : k.green, fontSize: t.fs(12), fontWeight: '700' }}>{ins.change > 0 ? `▲ ${ins.change}% ${tr('more')}` : ins.change < 0 ? `▼ ${-ins.change}% ${tr('less')}` : tr('Same as last month')}</Text> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: L.ink, fontSize: t.fs(20), fontWeight: '800' }}>{`${ins.saved < 0 ? '−' : ''}${inr(Math.abs(ins.saved))}`}</Text>
                  <Text style={{ color: L.secondary, fontSize: t.fs(11) }}>{ins.rate != null ? `${tr('Saved')} (${ins.rate}%)` : tr('Saved')}</Text>
                </View>
              </View>
              {ins.top.map((c, i) => (
                <Pressable key={c.name} accessibilityRole="button" accessibilityLabel={`${c.name}, ${inr(c.amount)}`} onPress={() => { requestCategory(c.name); onGo('expenses'); }} style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 8, marginTop: i ? 0 : 8, borderTopWidth: i ? 0 : 1, borderTopColor: L.hair }}>
                  <Text numberOfLines={1} style={{ flex: 1, color: L.ink, fontSize: t.fs(13.5) }}>{c.name}</Text>
                  <Text style={{ color: L.secondary, fontSize: t.fs(12.5), marginRight: 10 }}>{inr(c.amount)}</Text>
                  <Text style={{ color: L.ink, fontSize: t.fs(12.5), fontWeight: '700', width: 36, textAlign: 'right' }}>{`${c.pct}%`}</Text>
                  <Text style={{ color: L.secondary, fontSize: t.fs(16), marginLeft: 6 }}>›</Text>
                </Pressable>
              ))}
            </View>
          </Card>
        ) : null
    ),
    due: (
        due.length ? (
          <Card label="Credit card bills due soon" onPress={() => onGo('expenses')}>
            <View style={{ ...cardBox(L), paddingHorizontal: 16, paddingVertical: 14, marginBottom: 14 }}>
              <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700', letterSpacing: -0.1, marginBottom: 4 }}>{tr('Due soon')}</Text>
              {due.map((c, i) => {
                const b = dueBadge(c.days);
                const tone = b.tone === 'red' ? k.red : b.tone === 'amber' ? k.icons.orange : k.green;
                return (
                  <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderTopWidth: i ? 1 : 0, borderTopColor: L.hair }}>
                    <View style={{ marginRight: 10 }}><BankLogo name={c.name} kind="credit card" card size={28} /></View>
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '700' }}>{c.name}</Text>
                      <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(11.5) }}>{`${tr('Bill')} ${inr(c.amount)}`}</Text>
                    </View>
                    <View style={{ backgroundColor: blend(tone, 0.16, L.card), borderRadius: 12, paddingHorizontal: 10, height: 24, justifyContent: 'center' }}>
                      <Text style={{ color: tone, fontSize: t.fs(12), fontWeight: '700' }}>{tr(c.days === 0 ? 'Today' : c.days === 1 ? 'Tomorrow' : c.days < 0 ? 'Overdue' : `${c.days} days`)}</Text>
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Pay')} ${c.name}`} hitSlop={6}
                      onPress={() => nav.navigate('AddTransaction', { prefill: { type: 'transfer', toAccount: c.id, amount: c.amount, billPay: true, party: `${c.name} bill` } })}
                      style={{ marginLeft: 8, height: 28, borderRadius: 14, paddingHorizontal: 14, backgroundColor: k.blue, justifyContent: 'center' }}>
                      <Text style={{ color: k.onBlue || '#fff', fontSize: t.fs(13), fontWeight: '700' }}>{tr('Pay')}</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </Card>
        ) : null
    ),
    loans: (
        <Card label="Open Loans" onPress={() => onGo('loans')}>
          <Hero label="Loans: net position" value={`${ln.net < 0 ? '−' : ''}${inr(Math.abs(ln.net))}`} colour={ln.net < 0 ? H.over : H.live} sub={loanSub}
            cells={[{ label: tr('I will get'), value: inr(ln.get), colour: H.live }, { label: tr('I have to pay'), value: inr(ln.pay), colour: H.over }]} />
        </Card>
    ),
    milk: (
      (() => {
        const items = (data.deliveries && data.deliveries.items) || [];
        if (!items.length) return null;
        const now = new Date();
        const sum = monthSummary(data.deliveries, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, dayKey(now));
        const first = sum.items[0];
        const tint = (st) => (st === 'skipped' ? blend(k.red, 0.35, L.card) : st === 'extra' ? blend(k.blue, 0.35, L.card) : st === 'delivered' || st === 'auto' ? blend(k.green, 0.35, L.card) : st === 'unmarked' ? blend(k.icons.orange, 0.35, L.card) : blend(L.secondary, 0.12, L.card));
        return (
          <Card label="Open Milk & Water" onPress={() => nav.navigate('Expenses', { openTool: 'Deliveries', at: Date.now() })}>
            <View style={{ ...cardBox(L), paddingHorizontal: 16, paddingVertical: 14, marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700', letterSpacing: -0.1 }}>{tr('Milk & Water this month')}</Text>
                <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '800' }}>{money(sum.totalAmount)}</Text>
              </View>
              <Text style={{ color: L.secondary, fontSize: t.fs(11.5), marginTop: 2, marginBottom: 8 }}>{`${first.item.name} · ${tr('by month end')} ${money(sum.totalProjected)}`}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                {first.days.map((d) => <View key={d.key} style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: tint(d.state) }} />)}
              </View>
            </View>
          </Card>
        );
      })()
    ),
    invest: (
        <Card label="Open Investments" onPress={() => onGo('investments')}>
          <Hero label="Investments: net worth" value={holdings ? moneyShort(pf.net) : '—'}
            sub={holdings ? `${gainUp ? '▲' : '▼'} ${moneyShort(Math.abs(pf.gain))} ${tr('overall')}` : tr('Nothing added yet')}
            cells={[{ label: tr('Invested'), value: holdings ? moneyShort(pf.invested) : '—' }, { label: tr('Holdings'), value: String(holdings) }]} />
        </Card>
    ),
  };
  const [arrange, setArrange] = useState(false);
  const [facts, setFacts] = useState({ backupPlace: false, smsOn: false, smsPossible: false });
  useEffect(() => {
    let live = true;
    (async () => {
      let backupPlace = false; let smsOn = false;
      try { const p = await loadPlan(); if (live) setPlan(p); const pl = placesOf(p); backupPlace = pl.phone || pl.drive; } catch (e) { /* the step just stays open */ }
      const smsPossible = smsInBuild();
      try { if (smsPossible && Platform.OS === 'android') smsOn = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS); } catch (e) { /* the step just stays open */ }
      if (live) setFacts({ backupPlace, smsOn, smsPossible });
    })();
    return () => { live = false; };
  }, [data.expenses?.txns?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const steps = useMemo(() => setupSteps(data, facts, new Date()), [data, facts]);
  const todo = steps.filter((x) => !x.done);
  const showSetup = !(data.settings && data.settings.setupHidden) && todo.length > 0;
  const hideSetup = () => update((db) => ({ ...db, settings: { ...db.settings, setupHidden: true } }));
  const setLayout = (next) => update((db) => ({ ...db, settings: { ...db.settings, dashCards: next } }));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: L.bg }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 6, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <Text accessibilityRole="header" style={{ color: k.label, fontSize: t.fs(24), fontWeight: '700', letterSpacing: 0.3, marginBottom: 10, marginLeft: 4 }}>{tr('Dashboard')}</Text>

        {showSetup ? (
          <View style={{ ...cardBox(L), paddingHorizontal: 16, paddingVertical: 14, marginBottom: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ flex: 1, color: L.ink, fontSize: t.fs(15), fontWeight: '700' }}>{tr('Set up Money Hub')}</Text>
              <Text style={{ color: L.secondary, fontSize: t.fs(12) }}>{trf('{done} of {all}', { done: steps.length - todo.length, all: steps.length })}</Text>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: L.hair, marginVertical: 8, overflow: 'hidden' }}><View style={{ width: `${Math.round(((steps.length - todo.length) / steps.length) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: k.green }} /></View>
            {steps.map((x) => (
              <Pressable key={x.key} accessibilityRole="button" accessibilityLabel={`${tr(x.title)}${x.done ? `, ${tr('done')}` : ''}`} onPress={x.done ? undefined : () => onGo(x.go)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, marginRight: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: x.done ? k.green : 'transparent', borderWidth: x.done ? 0 : 2, borderColor: L.hair }}>{x.done ? <Text style={{ color: '#fff', fontSize: t.fs(13), fontWeight: '800' }}>✓</Text> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: x.done ? L.secondary : L.ink, fontSize: t.fs(14), fontWeight: x.done ? '400' : '700' }}>{tr(x.title)}</Text>
                  {!x.done ? <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(11.5) }}>{tr(x.sub)}</Text> : null}
                </View>
                {!x.done ? <Text style={{ color: k.blue, fontSize: t.fs(13), fontWeight: '700' }}>{tr('Go')}</Text> : null}
              </Pressable>
            ))}
            <ChipRow style={{ marginTop: 6 }}><Chip label="Hide this checklist" onPress={hideSetup} /></ChipRow>
          </View>
        ) : null}

        {/* What is free until the next salary (src/PaydayCard.js): the first card. Not shown before there are any entries. */}
        {(data.expenses?.txns || []).length > 0 && <StaggerItem index={0}><PaydayCard plan={pay} onSettings={setPayday} onSetBalances={() => nav.navigate('Expenses', { tab: 'manage', at: Date.now() })} /></StaggerItem>}
        {/* Last month in one card, for the first week of the month (src/MonthRecapCard.js); Hide puts it away for that month. */}
        {!!recap && <MonthRecapCard recap={recap} onHide={() => update((db) => ({ ...db, settings: { ...db.settings, recapHidden: recap.mk } }))} />}
        {/* Soft pass: the cards fade up once, 45 ms apart, when the Dashboard first shows. */}
        {cards.filter((c) => c.shown).map((c, i) => <StaggerItem key={c.key} index={i + 1}>{blocks[c.key]}</StaggerItem>)}

        <ChipRow style={{ justifyContent: 'center', marginTop: 4 }}><Chip label="Arrange cards" onPress={() => setArrange(true)} /></ChipRow>
      </ScrollView>

      <Sheet visible={arrange} onClose={() => setArrange(false)} title={tr('Arrange Dashboard')}>
        <View>
          <Text style={{ color: L.secondary, fontSize: t.fs(12.5), marginBottom: 8 }}>{tr('Switch a card off to hide it, and use the arrows to move it.')}</Text>
          {cards.map((c, i) => (
            <View key={c.key} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
              <Text numberOfLines={1} style={{ flex: 1, color: L.ink, fontSize: t.fs(14.5) }}>{tr(c.label)}</Text>
              <ChipRow>
                <Chip label="▲" onPress={i === 0 ? undefined : () => setLayout(moveCard(layout, c.key, -1))} accessibilityLabel={`${tr('Move up')} ${tr(c.label)}`} />
                <Chip label="▼" onPress={i === cards.length - 1 ? undefined : () => setLayout(moveCard(layout, c.key, 1))} accessibilityLabel={`${tr('Move down')} ${tr(c.label)}`} />
              </ChipRow>
              <View style={{ marginLeft: 10 }}><IosSwitch value={c.shown} onValueChange={() => setLayout(toggleCard(layout, c.key))} accessibilityLabel={tr(c.label)} /></View>
            </View>
          ))}
          <ChipRow style={{ justifyContent: 'center', marginTop: 10 }}><Chip label="Show all, original order" onPress={() => setLayout({ hidden: [], order: [] })} /></ChipRow>
        </View>
      </Sheet>
      {findSheet}
      {undo.element}
    </SafeAreaView>
  );
}
