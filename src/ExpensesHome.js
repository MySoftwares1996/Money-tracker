/**
 * The Daily Expenses Home (iOS style, the new look): a big gauge (spent against the budget), Income | Budget | Safe to spend, the last
 * seven days, the Trends and Categories pills, the recent entries with a dark green Add pill, and a card for bank messages waiting
 * for a check. The figures come from Expenses.js; the pure parts are in src/expensesHomeCore.js.
 *
 * Live on every visit (src/ExpensesMotion.js, src/expensesMotionCore.js): the sections rise in, the figures count up, the 7-day bars grow
 * (today's pulses), the recent rows slide in with icons that pop, a new entry's amount flies up into the ring, the bank-message card
 * slides in and its envelope wiggles. Reduce motion: all of it at its end at once.
 */
import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTheme } from './theme';
import { UiGlyph } from './uiIcons';
import { tr, trf } from './i18n';
import { inr } from './store';
import { todayTotal, wholeRupees, daysInMonthOf } from './expensesHomeCore';
import ExpensesGauge from './ExpensesGauge';
import { useExpensesLook, LookCard, LookPill, DarkButton } from './expensesLook';
import { HomeRise } from './HomeMotion';
import { useCountUp } from './iosMotion';
import { PulseDot } from './barMotion';
import { EmptyState } from './kit';
import { PulseOnChange, SlideInRight, FreshHighlight, useFreshIds, GrowColumn, RowIn, FlyChip, WiggleOnce, PulseWhile } from './ExpensesMotion';
import { weekHeights, flyingEntry } from './expensesMotionCore';

const Stat = ({ label, value, sub, pulse, live }) => {
  const t = useTheme();
  const L = useExpensesLook();
  const body = (
    <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        {live && <PulseDot on color={L.moneyIn} size={6} />}
        <Text style={{ color: L.secondary, fontSize: t.fs(12) }}>{label}</Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: L.ink, fontSize: t.fs(16), fontWeight: '800', marginTop: 2 }}>{value}</Text>
      {!!sub && <Text style={{ color: L.secondary, fontSize: t.fs(11) }}>{sub}</Text>}
    </View>
  );
  // "Safe to spend" grows a little whenever its figure changes (not on the first show).
  return pulse ? <PulseOnChange value={value} style={{ flex: 1 }}>{body}</PulseOnChange> : body;
};

/** The last seven days as small bars that grow in turn when Home opens; today's is the deep one and pulses. */
function WeekStrip({ week }) {
  const t = useTheme();
  const L = useExpensesLook();
  const heights = weekHeights(week.map((d) => d.total), 52);
  const today = week[week.length - 1];
  return (
    <View accessible accessibilityLabel={`${tr('Last 7 days')}. ${tr('Today')} ${inr(wholeRupees(today?.total || 0))}`}
      style={{ backgroundColor: L.card, borderRadius: L.radius || 22, borderWidth: L.border ? 1 : 0, borderColor: L.border, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, marginBottom: 12, shadowColor: L.shadow, shadowOpacity: L.shadowOpacity ?? 0.07, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: L.elevation ?? 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={{ color: L.secondary, fontSize: t.fs(13) }}>{tr('Last 7 days')}</Text>
        <Text style={{ color: L.secondary, fontSize: t.fs(13) }}>{tr('Today')} <Text style={{ color: L.ink, fontWeight: '800' }}>{inr(wholeRupees(today?.total || 0))}</Text></Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 58, gap: 8 }} importantForAccessibility="no-hide-descendants">
        {week.map((d, i) => (
          <View key={d.key} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
            <PulseWhile on={d.today && heights[i] > 0}>
              <GrowColumn height={heights[i]} index={i} width="70%" radius={6} color={d.today ? L.blue : L.weekBar} />
            </PulseWhile>
            <Text style={{ color: d.today ? L.blue : L.secondary, fontWeight: d.today ? '800' : '400', fontSize: t.fs(10), marginTop: 4 }}>{tr(d.label)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A figure that counts up from 0 when Home opens and on to each new value (whole rupees); a word stays as it is. */
function useCountedInr(value, on = true) {
  const n = useCountUp(on ? wholeRupees(value) : 0);
  return inr(n);
}

export default function ExpensesHome({ label, isCurrent, spent, budget, income, daysLeft, perDay, rows, renderRow, reviewCount, onReview, onSeeAll, onOverview, onBudget, onTrends, onCategories, onAdd, ring, onRing, week }) {
  const t = useTheme();
  const L = useExpensesLook();
  const hasBudget = Number(budget) > 0;
  const showSafe = hasBudget && isCurrent && daysLeft > 0;
  const incomeShown = useCountedInr(income);
  const budgetShown = useCountedInr(budget, hasBudget);
  const safeShown = useCountedInr(perDay, showSafe);
  const safe = showSafe ? safeShown : '—';
  const intro = true;                                          // every visit: the sections rise in (reduce motion: they are just there)
  const fresh = useFreshIds(rows);                             // an entry added a moment ago keeps a green tint for 1.2 s
  const now = new Date();
  // A new entry's amount flies from the recent list up into the ring (positions from layout, in this view's own space).
  const [pos, setPos] = useState({ ring: null, list: null });
  const flying = flyingEntry(rows, fresh);
  return (
    <View>
      <View onLayout={(e) => { const { y, height } = e.nativeEvent.layout; setPos((p) => ({ ...p, ring: y + height / 2 })); }}>
      <HomeRise index={0} play={intro}>
      <Pressable accessibilityRole="button" onPress={onBudget} accessibilityLabel={hasBudget ? tr('Change the budget') : tr('Set a budget')}>
        <Text style={{ color: L.secondary, fontSize: t.fs(13), textAlign: 'center', marginBottom: 4 }}>{trf('Spent in {month}', { month: label })}</Text>
        <ExpensesGauge spent={spent} budget={budget} red={ring ? ring.red : null} day={now.getDate()} daysInMonth={daysInMonthOf(now)} isCurrent={isCurrent} />
      </Pressable>
      </HomeRise>
      </View>
      {ring && ring.showOver && <Text accessibilityLiveRegion="polite" style={{ color: L.danger, fontSize: t.fs(13), fontWeight: '700', textAlign: 'center', marginTop: 4 }}>{trf('{amt} over', { amt: inr(wholeRupees(ring.overBy)) })}</Text>}
      {!!onRing && <Pressable accessibilityRole="button" onPress={onRing} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'center' }}><Text style={{ color: L.blue, fontSize: t.fs(13.5), fontWeight: '600' }}>{`⚙ ${tr('Ring settings')}`}</Text></Pressable>}
      <HomeRise index={1} play={intro}>
      <View style={{ flexDirection: 'row', marginTop: 4, marginBottom: 14 }}>
        <Stat label={tr('Income')} value={incomeShown} />
        <Pressable accessibilityRole="button" accessibilityLabel={hasBudget ? tr('Change the budget') : tr('Set a budget')} onPress={onBudget} style={{ flex: 1 }}><Stat label={tr('Budget')} value={hasBudget ? budgetShown : tr('Set ›')} /></Pressable>
        <Stat pulse live={showSafe} label={tr('Safe to spend')} value={safe} sub={safe === '—' ? '' : tr('a day')} />
      </View>
      </HomeRise>
      {isCurrent && Array.isArray(week) && week.length === 7 && <HomeRise index={2} play={intro}><WeekStrip week={week} /></HomeRise>}
      {/* The pace card is gone: the ring itself says On track / Ahead of pace / Over budget, so the two can never disagree. */}
      <HomeRise index={3} play={intro}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 12, marginBottom: 14 }}>
        <LookPill glyph="📊" label={tr('Trends')} onPress={onTrends} />
        <LookPill glyph="🎨" label={tr('Categories')} onPress={onCategories} />
      </View>
      </HomeRise>

      {reviewCount > 0 && (
        <SlideInRight>
        <Pressable accessibilityRole="button" accessibilityLabel={`${trf('{n} new from bank SMS', { n: reviewCount })}. ${tr('Tap to check and save')}`} onPress={onReview}
          style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, borderRadius: 18, backgroundColor: L.warnBg, paddingHorizontal: 14, marginBottom: 12 }}>
          <WiggleOnce delay={520}><UiGlyph name="mail" size={22} color={L.warnInk} /></WiggleOnce>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text numberOfLines={1} style={{ color: L.ink, fontWeight: '700', fontSize: t.fs(15) }}>{trf('{n} new from bank SMS', { n: reviewCount })}</Text>
            <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(12.5) }}>{tr('Tap to check and save')}</Text>
          </View>
          <Text style={{ color: L.blue, fontSize: t.fs(15), fontWeight: '700' }}>{tr('Review ›')}</Text>
        </Pressable>
        </SlideInRight>
      )}

      <HomeRise index={4} play={intro}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, marginTop: 4 }}>
        <Text accessibilityRole="header" style={{ color: L.ink, fontSize: t.fs(17), fontWeight: '800' }}>{tr('Recent transactions')}</Text>
        <DarkButton small label={`＋ ${tr('Add')}`} onPress={onAdd} />
      </View>
      </HomeRise>
      <View onLayout={(e) => { const y = e.nativeEvent.layout.y; setPos((p) => ({ ...p, list: y })); }}>
      {rows.length ? (
        <LookCard>{rows.slice(0, 5).map((x, i, a) => <RowIn key={x.id} index={i}><FreshHighlight active={fresh.includes(x.id)} radius={i === 0 ? 18 : 0}>{renderRow(x, i, i === a.length - 1)}</FreshHighlight></RowIn>)}</LookCard>
      ) : (
        <LookCard style={{ paddingVertical: 4 }}><EmptyState icon="🧾" title="Nothing today yet" body="Tap Add to enter the first one." actionLabel="＋ Add entry" onAction={onAdd} style={{ paddingVertical: 20 }} /></LookCard>
      )}
      </View>
      {flying && <FlyChip stamp={flying.id} text={`−${inr(wholeRupees(flying.amount))}`} fromY={pos.list} toY={pos.ring} color={L.blue} ink={L.onPrimary} />}
      {rows.length > 0 && <Text style={{ color: L.secondary, fontSize: t.fs(12), marginLeft: 6, marginTop: -4, marginBottom: 6 }}>{`${tr('Today')} · ${inr(todayTotal(rows))}`}</Text>}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 6, marginBottom: 6 }}>
        <Pressable accessibilityRole="button" onPress={onSeeAll} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: L.blue, fontSize: t.fs(15), fontWeight: '600' }}>{tr('See all')}</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={onOverview} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: L.blue, fontSize: t.fs(15), fontWeight: '600' }}>{tr('Month overview ›')}</Text></Pressable>
      </View>
    </View>
  );
}
