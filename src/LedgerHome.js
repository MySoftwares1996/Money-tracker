/**
 * The Daily Expenses Home in the Ledger look (the default style, src/ledgerCore.js). Numbers first, no wasted space:
 *   - one ink summary card: the month's spend, a slim budget bar with today's pace mark and the pace word, Income | Left | Safe to spend,
 *     and the last seven days as small bars (it replaces the big ring, its settings link, the stats row and the 7-day card);
 *   - a row of small quick-action chips (Trends, Categories, Month, Budget, Ring settings) instead of the two big pills;
 *   - a slim bank-message bar when messages wait;
 *   - Today and Yesterday as two grouped lists with their totals in the heading (Add lives in the bottom bar).
 *
 * The same live motion as the other Home (src/ExpensesMotion.js, src/expensesMotionCore.js): sections rise in, the bar fills and the
 * figures count up, the 7-day bars grow, rows slide in, a new entry's amount flies up into the card, the bank bar slides in and its
 * envelope wiggles, the card shakes once when spending goes over the budget. Reduce motion: everything at its end at once.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Animated, Easing } from 'react-native';
import { useTheme } from './theme';
import { UiGlyph } from './uiIcons';
import { tr, trf } from './i18n';
import { inr } from './store';
import { todayTotal, wholeRupees, gaugeModel, daysInMonthOf } from './expensesHomeCore';
import { useExpensesLook } from './expensesLook';
import { HomeRise } from './HomeMotion';
import { useCountUp, useMotionPlan } from './iosMotion';
import { PulseDot } from './barMotion';
import { Chip, ChipRow } from './kit/Chip';
import { DueMark } from './detailKit';
import { PulseOnChange, SlideInRight, FreshHighlight, useFreshIds, GrowColumn, RowIn, FlyChip, WiggleOnce } from './ExpensesMotion';
import { weekHeights, flyingEntry, ringPace, wentOver, SHAKE_PX } from './expensesMotionCore';
import { heroTone, LEDGER_SIZES } from './ledgerCore';

const WEEK_MAX = 30;   // the tallest 7-day bar, in dp

/** The budget bar: fills from empty to `share` (0-1) when Home opens and follows the total after; today's pace is a short white mark. */
function BudgetBar({ share, marker, color, H }) {
  const plan = useMotionPlan();
  const to = Math.max(0, Math.min(1, Number(share) || 0));
  const v = useRef(new Animated.Value(plan.animate ? 0 : to)).current;
  useEffect(() => {
    if (!plan.animate) { v.setValue(to); return undefined; }
    const a = Animated.timing(v, { toValue: to, duration: plan.ringMs || 600, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [to, plan.animate, plan.ringMs]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ height: 16, justifyContent: 'center', marginTop: 4 }} importantForAccessibility="no-hide-descendants">
      <View style={{ height: 8, borderRadius: 4, backgroundColor: H.track, overflow: 'hidden' }}>
        <Animated.View style={{ height: 8, borderRadius: 4, backgroundColor: color, width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
      </View>
      {marker != null && <View style={{ position: 'absolute', left: `${Math.max(0, Math.min(1, marker)) * 100}%`, marginLeft: -1, width: 2, height: 16, borderRadius: 1, backgroundColor: H.ink, opacity: 0.9 }} />}
    </View>
  );
}

/** One of the three figures under the bar. */
function HeroStat({ label, value, unit, live, first, H }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ''}`} style={{ flex: 1, paddingLeft: first ? 0 : 10, borderLeftWidth: first ? 0 : 1, borderLeftColor: H.hair }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        {live && <PulseDot on color={H.live} size={6} />}
        <Text numberOfLines={1} style={{ color: H.dim, fontSize: t.fs(10.5) }}>{label}</Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: H.ink, fontSize: t.fs(16), fontWeight: '800', marginTop: 1, fontVariant: ['tabular-nums'] }}>
        {value}{!!unit && <Text style={{ color: H.dim, fontSize: t.fs(10.5), fontWeight: '600' }}>{` ${unit}`}</Text>}
      </Text>
    </View>
  );
}

/** The summary card. */
export function HeroCard({ label, isCurrent, spent, budget, income, perDay, showSafe, ring, week, onBudget }) {
  const t = useTheme();
  const L = useExpensesLook();
  const H = L.hero;
  const plan = useMotionPlan();
  const now = new Date();
  const day = now.getDate();
  const dim = daysInMonthOf(now);
  const g = gaugeModel({ spent, budget });
  const pace = ringPace({ spent, budget, day, daysInMonth: dim, isCurrent });
  const over = ring && ring.red != null ? !!ring.red : g.over;
  const tone = heroTone(pace, over && g.hasBudget);
  const barColour = tone === 'over' ? H.over : tone === 'ahead' ? H.ahead : H.bar;
  const pill = tone === 'over' ? H.overPill : tone === 'ahead' ? H.aheadPill : H.okPill;
  const word = tone === 'over' ? 'Over budget' : tone === 'ahead' ? 'Ahead of pace' : tone === 'ok' && isCurrent ? 'On track' : '';
  const spentShown = inr(useCountUp(wholeRupees(spent)));
  const pctShown = useCountUp(g.pct);
  const incomeShown = inr(useCountUp(wholeRupees(income)));
  const left = Math.max(0, (Number(budget) || 0) - (Number(spent) || 0));
  const leftShown = inr(useCountUp(g.hasBudget ? wholeRupees(left) : 0));
  const safeShown = inr(useCountUp(showSafe ? wholeRupees(perDay) : 0));
  const overBy = ring && ring.showOver ? ring.overBy : 0;

  // One shake when spending goes over the budget while you look.
  const shake = useRef(new Animated.Value(0)).current;
  const wasOver = useRef(null);
  useEffect(() => {
    const go = wentOver(wasOver.current, over);
    wasOver.current = !!over;
    if (!go || !plan.spring) return undefined;
    const a = Animated.sequence(SHAKE_PX.map((x) => Animated.timing(shake, { toValue: x, duration: 70, useNativeDriver: true })));
    a.start();
    return () => a.stop();
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps

  const heights = Array.isArray(week) ? weekHeights(week.map((d) => d.total), WEEK_MAX).map((h) => Math.max(3, h)) : [];   // a day with nothing spent is a short stub, so the strip never leaves a gap
  const speech = g.hasBudget
    ? `${trf('{amt} spent, {pct} percent of the budget', { amt: inr(wholeRupees(spent)), pct: g.pct })}${word ? `. ${tr(word)}` : ''}`
    : trf('{amt} spent, no budget set', { amt: inr(wholeRupees(spent)) });
  return (
    <Animated.View style={{ backgroundColor: H.bg, borderRadius: LEDGER_SIZES.hero, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, transform: [{ translateX: shake }] }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${speech}. ${g.hasBudget ? tr('Change the budget') : tr('Set a budget')}`} onPress={onBudget}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 22 }}>
          <Text numberOfLines={1} style={{ flex: 1, color: H.dim, fontSize: t.fs(10.5), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase' }}>{trf('Spent in {month}', { month: label })}</Text>
          {!!word && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 22, paddingHorizontal: 9, borderRadius: 11, backgroundColor: pill[0] }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: pill[1] }} />
              <Text style={{ color: pill[1], fontSize: t.fs(11), fontWeight: '700' }}>{tr(word)}</Text>
            </View>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 2, gap: 8 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ flexShrink: 1, color: H.ink, fontSize: t.fs(32), fontWeight: '800', letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}>{spentShown}</Text>
          <Text numberOfLines={1} style={{ color: H.dim, fontSize: t.fs(13), marginBottom: 6, flexShrink: 0 }}>
            {g.hasBudget ? <>{`${tr('of')} `}<Text style={{ color: H.ink, fontWeight: '700' }}>{inr(wholeRupees(budget))}</Text>{` · ${pctShown}%`}</> : <Text style={{ color: H.bar, fontWeight: '700' }}>{tr('Set a budget ›')}</Text>}
          </Text>
        </View>
        {g.hasBudget && <BudgetBar share={g.fraction} marker={isCurrent ? pace.marker : null} color={barColour} H={H} />}
        {g.hasBudget && (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
            <Text style={{ color: H.dim, fontSize: t.fs(10.5) }}>{isCurrent ? trf('Day {d} of {n}', { d: day, n: dim }) : tr('Whole month')}</Text>
            {overBy > 0
              ? <Text accessibilityLiveRegion="polite" style={{ color: H.over, fontSize: t.fs(10.5), fontWeight: '700' }}>{trf('{amt} over', { amt: inr(wholeRupees(overBy)) })}</Text>
              : isCurrent && pace.marker != null && <Text style={{ color: H.dim, fontSize: t.fs(10.5) }}>{trf('Pace {amt}', { amt: inr(wholeRupees(budget * pace.marker)) })}</Text>}
          </View>
        )}
      </Pressable>
      <View style={{ flexDirection: 'row', marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: H.hair }}>
        <HeroStat first H={H} label={tr('Income')} value={incomeShown} />
        <HeroStat H={H} label={tr('Left')} value={g.hasBudget ? leftShown : '—'} />
        <PulseOnChange value={safeShown} style={{ flex: 1 }}>
          <HeroStat H={H} live={showSafe} label={tr('Safe to spend')} value={showSafe ? safeShown : '—'} unit={showSafe ? tr('/day') : ''} />
        </PulseOnChange>
      </View>
      {heights.length === 7 && (
        <View accessible accessibilityLabel={`${tr('Last 7 days')}. ${tr('Today')} ${inr(wholeRupees(week[6].total))}`} style={{ marginTop: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: WEEK_MAX, gap: 6 }} importantForAccessibility="no-hide-descendants">
            {week.map((d, i) => (
              <View key={d.key} style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
                <GrowColumn height={heights[i]} index={i} width="100%" radius={4} color={d.today ? H.bar : H.week} />
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 3 }} importantForAccessibility="no-hide-descendants">
            {week.map((d) => <Text key={d.key} numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: d.today ? H.ink : H.dim, fontWeight: d.today ? '800' : '400', fontSize: t.fs(9.5) }}>{d.today ? tr('Today') : tr(d.label).slice(0, 1)}</Text>)}
          </View>
        </View>
      )}
    </Animated.View>
  );
}

/** A small upper-case heading over a list ("TODAY · ₹700") with a link on the right. */
function ListHead({ title, total, link, onLink }) {
  const t = useTheme();
  const L = useExpensesLook();
  const shown = useCountUp(wholeRupees(total || 0));   // counts on to each new total, like the figures on the card
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 4, marginTop: 6 }}>
      <Text accessibilityRole="header" style={{ color: L.secondary, fontSize: t.fs(10.5), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase' }}>
        {tr(title)}{total != null && <Text style={{ color: L.ink, fontVariant: ['tabular-nums'] }}>{` · ${inr(shown)}`}</Text>}
      </Text>
      {!!link && <Pressable accessibilityRole="button" accessibilityLabel={tr(link)} onPress={onLink} hitSlop={8} style={{ minHeight: 36, justifyContent: 'center' }}><Text style={{ color: L.blue, fontSize: t.fs(13), fontWeight: '600' }}>{`${tr(link)} ›`}</Text></Pressable>}
    </View>
  );
}

/** A grouped list card: the rows with hairlines between them. */
function ListCard({ children }) {
  const L = useExpensesLook();
  return <View style={{ backgroundColor: L.card, borderRadius: L.radius, borderWidth: L.border ? 1 : 0, borderColor: L.border, paddingHorizontal: 12 }}>{children}</View>;
}

/** Everything still to pay: cards, bills payable and loans, each with a subtotal, and a Hide / Show chip for the figures (kept in settings). */
function DuesCard({ dues, hidden, onToggle, onOpen }) {
  const t = useTheme();
  const L = useExpensesLook();
  const [expanded, setExpanded] = useState(false);       // calm by default: one line; the full list opens on a tap
  const money = (n) => (hidden ? '₹ ••••' : inr(n));
  const items = dues.cards.length + dues.bills.length + dues.loans.length;
  const groups = [['Credit cards', dues.cards, dues.totals.cards], ['Bills payable', dues.bills, dues.totals.bills], ['Loans payable', dues.loans, dues.totals.loans]].filter((g) => g[1].length);
  if (!expanded) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`${tr('To pay')}, ${trf('{n} items', { n: items })}, ${hidden ? tr('hidden') : inr(dues.totals.all)}. ${tr('Opens the list')}`} onPress={() => setExpanded(true)}
        style={{ marginTop: 10, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: L.card, borderRadius: L.radius, borderWidth: L.border ? 1 : 0, borderColor: L.border, paddingHorizontal: 12 }}>
        <View>
          <Text style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '700' }}>{tr('To pay')}</Text>
          <Text style={{ color: L.secondary, fontSize: t.fs(11.5) }}>{trf('{n} items', { n: items })}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ color: L.danger, fontSize: t.fs(16), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(dues.totals.all)}</Text>
          <Text style={{ color: L.secondary, fontSize: t.fs(20), marginLeft: 6 }}>›</Text>
        </View>
      </Pressable>
    );
  }
  return (
    <View style={{ marginTop: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, marginBottom: 6, minHeight: 30 }}>
        <Text accessibilityRole="header" style={{ color: L.secondary, fontSize: t.fs(11), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', marginLeft: 4 }}>{tr('Outstanding dues')}</Text>
        <ChipRow>
          <Chip tone="blue" label="Close" onPress={() => setExpanded(false)} />
          <Chip tone="blue" label={hidden ? 'Show' : 'Hide'} accessibilityLabel={tr(hidden ? 'Show the dues' : 'Hide the dues')} onPress={onToggle} />
          {!!onOpen && <Chip tone="blue" label="Loans" onPress={onOpen} />}
        </ChipRow>
      </View>
      <ListCard>
        <View accessible accessibilityLabel={`${tr('Total to pay')} ${hidden ? tr('hidden') : inr(dues.totals.all)}`} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '700' }}>{tr('Total to pay')}</Text>
          <Text style={{ color: L.danger, fontSize: t.fs(18), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(dues.totals.all)}</Text>
        </View>
        {groups.map(([title, list, sub]) => (
          <View key={title} style={{ borderTopWidth: 1, borderTopColor: L.hair, paddingBottom: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 32 }}>
              <Text style={{ color: L.secondary, fontSize: t.fs(11.5), fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }}>{tr(title)}</Text>
              <Text style={{ color: L.ink, fontSize: t.fs(13), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(sub)}</Text>
            </View>
            {list.map((x) => (
              <View key={x.id} style={{ flexDirection: 'row', justifyContent: 'space-between', minHeight: 30, alignItems: 'center' }}>
                <DueMark name={x.name} kind={title === 'Credit cards' ? 'card' : title === 'Bills payable' ? 'bill' : 'loan'} size={20} />
                <Text numberOfLines={1} style={{ flex: 1, color: L.ink, fontSize: t.fs(13.5) }}>{x.name}</Text>
                <Text style={{ color: L.secondary, fontSize: t.fs(13.5), fontVariant: ['tabular-nums'] }}>{money(x.amount)}</Text>
              </View>
            ))}
          </View>
        ))}
        {!groups.length && <Text style={{ color: L.secondary, fontSize: t.fs(13.5), paddingVertical: 12 }}>{tr('Nothing to pay. Cards, bills and loans you owe show here.')}</Text>}
      </ListCard>
    </View>
  );
}

/** The first-run checklist: a few steps, each opens the place it needs; "Close" hides it for good. */
function FirstRunCard({ view, onStep, onClose }) {
  const t = useTheme();
  const k = t.iosTok;
  return (
    <HomeRise index={1}>
      <View style={{ backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep, padding: 12, marginTop: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
          <Text style={{ flex: 1, color: k.label, fontSize: t.fs(15), fontWeight: '700' }}>{trf('Get started · {done} of {n}', { done: view.done, n: view.steps.length })}</Text>
          <ChipRow><Chip label="Close" onPress={onClose} /></ChipRow>
        </View>
        {view.steps.map((s) => (
          <Pressable key={s.key} accessibilityRole="button" accessibilityLabel={`${tr(s.label)}${s.done ? `, ${tr('done')}` : ''}`} disabled={s.done} onPress={() => onStep(s.key)}
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, gap: 10 }}>
            <Text style={{ color: s.done ? k.green : k.blue, fontSize: t.fs(16) }}>{s.done ? '✓' : '○'}</Text>
            <Text style={{ flex: 1, color: s.done ? k.secondary : k.label, fontSize: t.fs(14), textDecorationLine: s.done ? 'line-through' : 'none' }}>{tr(s.label)}</Text>
            {!s.done && <Text style={{ color: k.blue, fontSize: t.fs(14) }}>›</Text>}
          </Pressable>
        ))}
      </View>
    </HomeRise>
  );
}

/** One sentence about the week; tap it for Trends. */
function WeekLine({ line, onPress }) {
  const t = useTheme();
  const k = t.iosTok;
  if (!line || line.kind === 'none') return null;
  const text = line.kind === 'first' ? trf('You spent {a} in the last 7 days', { a: inr(line.thisWeek) })
    : line.kind === 'less' ? trf('You spent {a} in the last 7 days, {d} less than the week before', { a: inr(line.thisWeek), d: inr(line.diff) })
    : line.kind === 'more' ? trf('You spent {a} in the last 7 days, {d} more than the week before', { a: inr(line.thisWeek), d: inr(line.diff) })
    : trf('You spent {a} in the last 7 days, the same as the week before', { a: inr(line.thisWeek) });
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${text}. ${tr('See trends')}`} onPress={onPress} style={{ backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep, padding: 12, marginTop: 8 }}>
      <Text style={{ color: k.label, fontSize: t.fs(14.5) }}>{text}</Text>
      <Text style={{ color: k.blue, fontSize: t.fs(13), marginTop: 3 }}>{`${tr('See trends')} ›`}</Text>
    </Pressable>
  );
}

export default function LedgerHome({ weekLineData, firstRun, onFirstStep, onFirstClose, dues, duesHidden, onToggleDues, onOpenLoans, label, isCurrent, spent, budget, income, daysLeft, perDay, rows, yesterday = [], renderRow, reviewCount, onReview, onSeeAll, onOverview, onBudget, onTrends, onCategories, onAdd, ring, onRing, week }) {
  const t = useTheme();
  const L = useExpensesLook();
  const showSafe = Number(budget) > 0 && isCurrent && daysLeft > 0;
  const fresh = useFreshIds(rows);
  // Where the new entry's amount flies from and to, in this view's own space: the Today list's top, and the card's amount.
  const [pos, setPos] = useState({ hero: null, section: 0, list: 0 });
  const flying = flyingEntry(rows, fresh);
  const shownToday = rows.slice(0, 6);
  const shownYesterday = yesterday.slice(0, 4);
  return (
    <View>
      <View onLayout={(e) => { const { y } = e.nativeEvent.layout; setPos((p) => ({ ...p, hero: y + 40 })); }}>
        <HomeRise index={0}>
          <HeroCard label={label} isCurrent={isCurrent} spent={spent} budget={budget} income={income} perDay={perDay} showSafe={showSafe} ring={ring} week={isCurrent ? week : null} onBudget={onBudget} />
        </HomeRise>
      </View>
      <HomeRise index={1}>
        <ChipRow style={{ marginTop: 6 }}>
          <Chip tone="blue" label="Trends" onPress={onTrends} />
          <Chip tone="blue" label="Categories" onPress={onCategories} />
          <Chip tone="blue" label="Month" accessibilityLabel={tr('Month overview')} onPress={onOverview} />
        </ChipRow>
      </HomeRise>

      {reviewCount > 0 && (
        <SlideInRight>
          <Pressable accessibilityRole="button" accessibilityLabel={`${trf('{n} new from bank SMS', { n: reviewCount })}. ${tr('Tap to check and save')}`} onPress={onReview}
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, borderRadius: 12, backgroundColor: L.warnBg, paddingHorizontal: 12, gap: 10, marginTop: 6 }}>
            <WiggleOnce delay={520}><UiGlyph name="mail" size={20} color={L.warnInk} /></WiggleOnce>
            <Text numberOfLines={1} style={{ flex: 1, color: L.ink, fontWeight: '700', fontSize: t.fs(13.5) }}>
              {trf('{n} new from bank SMS', { n: reviewCount })}<Text style={{ color: L.secondary, fontWeight: '500' }}>{` · ${tr('check & save')}`}</Text>
            </Text>
            <Text style={{ color: L.blue, fontSize: t.fs(13.5), fontWeight: '700' }}>{tr('Review ›')}</Text>
          </Pressable>
        </SlideInRight>
      )}

      {isCurrent && <WeekLine line={weekLineData} onPress={onTrends} />}

      {!!firstRun && firstRun.show && <FirstRunCard view={firstRun} onStep={onFirstStep} onClose={onFirstClose} />}

      {!!dues && <DuesCard dues={dues} hidden={!!duesHidden} onToggle={onToggleDues} onOpen={onOpenLoans} />}

      <View onLayout={(e) => { const { y } = e.nativeEvent.layout; setPos((p) => ({ ...p, section: y })); }}>
      <HomeRise index={2}>
        <ListHead title="Today" total={rows.length ? todayTotal(rows) : null} link="See all" onLink={onSeeAll} />
        <View onLayout={(e) => { const { y } = e.nativeEvent.layout; setPos((p) => ({ ...p, list: y })); }}>
          <ListCard>
            {shownToday.length ? shownToday.map((x, i, a) => (
              <RowIn key={x.id} index={i}><FreshHighlight active={fresh.includes(x.id)} radius={0}>{renderRow(x, i, i === a.length - 1)}</FreshHighlight></RowIn>
            )) : (
              <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Nothing today yet')}. ${tr('Add entry')}`} onPress={onAdd} style={{ minHeight: LEDGER_SIZES.row, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: L.secondary, fontSize: t.fs(13.5) }}>{tr('Nothing today yet')}</Text>
                <Text style={{ color: L.blue, fontSize: t.fs(13.5), fontWeight: '700' }}>{`＋ ${tr('Add')}`}</Text>
              </Pressable>
            )}
          </ListCard>
        </View>
      </HomeRise>
      </View>
      {flying && <FlyChip stamp={flying.id} text={`−${inr(wholeRupees(flying.amount))}`} fromY={pos.section + pos.list} toY={pos.hero} color={L.blue} ink={L.onPrimary} />}

      {shownYesterday.length > 0 && (
        <HomeRise index={3}>
          <ListHead title="Yesterday" total={todayTotal(yesterday)} link="Month" onLink={onOverview} />
          <ListCard>{shownYesterday.map((x, i, a) => <View key={x.id}>{renderRow(x, i, i === a.length - 1)}</View>)}</ListCard>
        </HomeRise>
      )}
    </View>
  );
}
