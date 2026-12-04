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
import { expenseFigures, loanFigures } from './dashboardCore';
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
            cells={[{ label: tr('Today'), value: inr(ex.today) }, { label: tr('Budget'), value: ex.hasBudget ? inr(ex.budget) : '—' }]} />
        </Card>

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
