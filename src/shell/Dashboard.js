/**
 * Dashboard: the three parts of the app at a glance - this month's spending, the loans position and the portfolio - each a card
 * that opens its tab. Everything is read from the data the other tabs already keep; nothing is entered here.
 */
import React, { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore, inr } from '../store';
import { useTheme } from '../theme';
import { useExpensesLook } from '../expensesLook';
import { tr, trf } from '../i18n';
import { Hero } from '../detailKit';
import { expenseFigures, loanFigures, dueSoonCards, monthInsights, attentionItems } from './dashboardCore';
import { useNavigation } from '@react-navigation/native';
import { dueBadge } from '../cardAccountCore';
import { blend } from '../theme';
import BankLogo from '../BankLogo';
import { useStore as useInvestStore, rowsFor } from '../investments/store';
import { CATEGORIES } from '../investments/categories';
import Calc from '../investments/calc';
import { moneyShort } from '../investments/format';

function Card({ onPress, label, children }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tr(label)} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      {children}
    </Pressable>
  );
}

export default function Dashboard({ onGo }) {
  const { data } = useStore();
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
  const due = useMemo(() => dueSoonCards(data, new Date()), [data]);
  const pf = useMemo(() => {
    const per = CATEGORIES.map((cat) => Calc.summarize(rowsFor(state, cat).map((r) => r.v)));
    return Calc.summarize(per);
  }, [state]);
  const holdings = CATEGORIES.reduce((n, c) => n + (state.holdings[c.id] || []).length, 0);

  const spendSub = ex.hasBudget
    ? (ex.over > 0 ? trf('{amt} over the budget of {budget}', { amt: inr(ex.over), budget: inr(ex.budget) }) : trf('{left} left of {budget} · {n} days to go', { left: inr(ex.left), budget: inr(ex.budget), n: ex.daysLeft }))
    : tr('No budget set for this month');
  const loanSub = ln.net < 0 ? trf('You owe {amt} more than you are owed.', { amt: inr(Math.abs(ln.net)) }) : ln.net > 0 ? trf('You are owed {amt} more than you owe.', { amt: inr(ln.net) }) : tr('Even.');
  const gainUp = pf.gain >= 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: L.bg }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 6, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <Text accessibilityRole="header" style={{ color: k.label, fontSize: t.fs(24), fontWeight: '700', letterSpacing: 0.3, marginBottom: 10, marginLeft: 4 }}>{tr('Dashboard')}</Text>

        {att.length ? (
          <View style={{ backgroundColor: L.card, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
              <Text style={{ flex: 1, color: L.secondary, fontSize: t.fs(10.5), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase' }}>{tr('Needs attention')}</Text>
              <View accessible accessibilityLabel={`${att.length} ${tr('items')}`} style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: k.red, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: t.fs(12), fontWeight: '700' }}>{att.length}</Text></View>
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
          </View>
        ) : null}

        <Pressable accessibilityRole="search" accessibilityLabel={tr('Search expenses')} onPress={() => onGo('expenses')} style={{ height: 38, borderRadius: k.searchRadius, backgroundColor: k.fill, paddingHorizontal: 12, marginBottom: 10, justifyContent: 'center' }}>
          <Text style={{ color: k.secondary, fontSize: t.fs(15) }}>{tr('Search expenses, loans, holdings…')}</Text>
        </Pressable>

        <Card label="Open Expenses" onPress={() => onGo('expenses')}>
          <Hero label="Spent this month" value={inr(ex.spent)} colour={ex.over > 0 ? H.over : undefined} sub={spendSub}
            bar={ex.hasBudget ? { pct: ex.spent / ex.budget, colour: ex.over > 0 ? H.over : (ex.spent / ex.budget >= 0.8 ? k.icons.orange : undefined) } : undefined}
            cells={[{ label: tr('Today'), value: inr(ex.today) }, { label: tr('Budget'), value: ex.hasBudget ? inr(ex.budget) : '—' }]} />
        </Card>

        {ins.any || ins.earned > 0 ? (
          <Card label="Open Expenses" onPress={() => onGo('expenses')}>
            <View style={{ backgroundColor: L.card, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10 }}>
              <Text style={{ color: L.secondary, fontSize: t.fs(10.5), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', marginBottom: 6 }}>{tr('This month vs last')}</Text>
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
                <View key={c.name} style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 8, marginTop: i ? 0 : 8, borderTopWidth: i ? 0 : 1, borderTopColor: L.hair }}>
                  <Text numberOfLines={1} style={{ flex: 1, color: L.ink, fontSize: t.fs(13.5) }}>{c.name}</Text>
                  <Text style={{ color: L.secondary, fontSize: t.fs(12.5), marginRight: 10 }}>{inr(c.amount)}</Text>
                  <Text style={{ color: L.ink, fontSize: t.fs(12.5), fontWeight: '700', width: 36, textAlign: 'right' }}>{`${c.pct}%`}</Text>
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        {due.length ? (
          <Card label="Credit card bills due soon" onPress={() => onGo('expenses')}>
            <View style={{ backgroundColor: L.card, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10 }}>
              <Text style={{ color: L.secondary, fontSize: t.fs(10.5), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', marginBottom: 4 }}>{tr('Due soon')}</Text>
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
        ) : null}

        <Card label="Open Loans" onPress={() => onGo('loans')}>
          <Hero label="Loans: net position" value={`${ln.net < 0 ? '−' : ''}${inr(Math.abs(ln.net))}`} colour={ln.net < 0 ? H.over : H.live} sub={loanSub}
            cells={[{ label: tr('I will get'), value: inr(ln.get), colour: H.live }, { label: tr('I have to pay'), value: inr(ln.pay), colour: H.over }]} />
        </Card>

        <Card label="Open Investments" onPress={() => onGo('investments')}>
          <Hero label="Investments: net worth" value={holdings ? moneyShort(pf.net) : '—'}
            sub={holdings ? `${gainUp ? '▲' : '▼'} ${moneyShort(Math.abs(pf.gain))} ${tr('overall')}` : tr('Nothing added yet')}
            cells={[{ label: tr('Invested'), value: holdings ? moneyShort(pf.invested) : '—' }, { label: tr('Holdings'), value: String(holdings) }]} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
