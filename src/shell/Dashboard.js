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
import { expenseFigures, loanFigures, dueSoonCards } from './dashboardCore';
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

        <Card label="Open Expenses" onPress={() => onGo('expenses')}>
          <Hero label="Spent this month" value={inr(ex.spent)} colour={ex.over > 0 ? H.over : undefined} sub={spendSub}
            bar={ex.hasBudget ? { pct: ex.spent / ex.budget, colour: ex.over > 0 ? H.over : (ex.spent / ex.budget >= 0.8 ? k.icons.orange : undefined) } : undefined}
            cells={[{ label: tr('Today'), value: inr(ex.today) }, { label: tr('Budget'), value: ex.hasBudget ? inr(ex.budget) : '—' }]} />
        </Card>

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
