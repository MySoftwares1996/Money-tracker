/**
 * Daily Expenses > Insights sub-tabs (iOS look): the tab bar, the category cards, the merchants list and the trends bars.
 * The figures come from src/expensesHomeCore.js (merchantsRanking, monthSeries, barHeights); this file only draws them.
 */
import React from 'react';
import { View, Text, Pressable, Animated } from 'react-native';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { inr, monthLabel } from './store';
import { iconFor } from './categoryIcons';
import { useExpensesLook, LookCard, DarkButton } from './expensesLook';
import { useCountUp } from './iosMotion';
import { INSIGHT_TABS, barHeights, paceTag, monthEndGuess, deltaTag } from './expensesHomeCore';
import { StaggerItem } from './kit';
import { blend } from './theme';
import { GrowBar, GrowColumn } from './ExpensesMotion';
import { cellAmount } from './spendCalendar';

/**
 * The Insights tabs as one grey rounded bar with a white pill that slides to the chosen tab; every tab fits on the screen at once
 * (no sideways scrolling). Tap a tab to move the pill (about 0.25 s).
 */
export function InsightTabBar({ value, onChange }) {
  const t = useTheme();
  const L = useExpensesLook();
  const [w, setW] = React.useState(0);
  const idx = Math.max(0, INSIGHT_TABS.findIndex(([k]) => k === value));
  const pos = React.useRef(new Animated.Value(idx)).current;
  React.useEffect(() => { Animated.timing(pos, { toValue: idx, duration: 250, useNativeDriver: true }).start(); }, [idx, pos]);
  const seg = w > 0 ? (w - 8) / INSIGHT_TABS.length : 0;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist"
      style={{ flexDirection: 'row', padding: 4, borderRadius: 99, marginBottom: 8, backgroundColor: blend(L.ink, 0.08, L.card) }}>
      {seg > 0 && (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 4, bottom: 4, left: 4, width: seg, borderRadius: 99, backgroundColor: L.card,
          shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2,
          transform: [{ translateX: pos.interpolate({ inputRange: [0, INSIGHT_TABS.length - 1], outputRange: [0, seg * (INSIGHT_TABS.length - 1)] }) }] }} />
      )}
      {INSIGHT_TABS.map(([key, label]) => (
        <Pressable key={key} onPress={() => onChange(key)} accessibilityRole="tab" accessibilityState={{ selected: value === key }} accessibilityLabel={tr(label)}
          style={{ flex: 1, height: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
            style={{ color: value === key ? L.ink : L.secondary, fontSize: t.fs(12), fontWeight: value === key ? '700' : '600' }}>{tr(label)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** One small round-cornered square holding an icon or an initial (28 dp), the row marker of every Ledger list. */
function Mark({ children, L, t }) {
  return <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: L.chip, alignItems: 'center', justifyContent: 'center', marginRight: 12, flexShrink: 0 }}>{typeof children === 'string' ? <Text style={{ color: L.ink, fontWeight: '800', fontSize: t.fs(13) }}>{children}</Text> : children}</View>;
}

/** The categories as one list card: icon, name, share, a thin bar, the amount; "Categorise ›" (no category yet) or "Set budget ›" (no budget yet) under it. */
export function CategoryCards({ rows = [], total = 0, budgets = {}, onPick, onBudget, onCategorise, selected = [], onToggle, now = null, vs = null, vsLabel = '' }) {
  const t = useTheme();
  const L = useExpensesLook();
  if (!rows.length) return null;
  const up = (n) => (n > 0 ? L.danger || L.blue : L.moneyIn || L.blue);
  return (
    <LookCard style={{ paddingHorizontal: 12 }}>
      {/* Against last month: the total's change in rupees (and %), then the category that rose the most. */}
      {!!vs && vs.last > 0 && (
        <View style={{ paddingTop: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: L.hair }}>
          <Text style={{ color: L.secondary, fontSize: t.fs(12) }}>
            {trf('vs {month}', { month: vsLabel })}{': '}
            <Text style={{ color: vs.diff ? up(vs.diff) : L.secondary, fontWeight: '700' }}>{vs.diff ? `${vs.diff > 0 ? '▲' : '▼'} ${inr(Math.round(Math.abs(vs.diff)))}${vs.pct != null ? ` (${vs.pct > 0 ? '+' : ''}${vs.pct}%)` : ''}` : tr('the same')}</Text>
            {`  ·  ${trf('{month} was {amt}', { month: vsLabel, amt: inr(Math.round(vs.last)) })}`}
          </Text>
          {!!vs.jump && <Text style={{ color: L.ink, fontSize: t.fs(12), marginTop: 3 }}>{trf('Biggest jump: {cat} ▲ {amt}', { cat: vs.jump.label, amt: inr(Math.round(vs.jump.diff)) })}</Text>}
        </View>
      )}
      {rows.map((r, rowIndex) => {
        const pct = total > 0 ? Math.round((Number(r.value) / total) * 100) : 0;
        const none = r.label === 'Uncategorised';
        const cap = Number(budgets[r.label] || 0);
        const action = none ? tr('Categorise') : !cap ? tr('Set budget') : '';
        const on = selected.includes(r.label);
        return (
          <StaggerItem key={r.label} index={rowIndex}>
            <View style={{ borderTopWidth: rowIndex ? 1 : 0, borderTopColor: L.hair, backgroundColor: on ? L.chip : 'transparent', marginHorizontal: on ? -12 : 0, paddingHorizontal: on ? 12 : 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52 }}>
                {!!onToggle && (
                  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${tr('Select')} ${r.label}`} onPress={() => onToggle(r.label)} hitSlop={12}
                    style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: on ? L.primary : L.secondary, backgroundColor: on ? L.primary : 'transparent', alignItems: 'center', justifyContent: 'center', marginRight: 9, flexShrink: 0 }}>
                    {on && <Text style={{ color: L.onPrimary, fontSize: t.fs(12), fontWeight: '800' }}>✓</Text>}
                  </Pressable>
                )}
                <Pressable accessibilityRole="button" accessibilityLabel={`${r.label}, ${inr(r.value)}, ${pct}%`} onPress={() => onPick && onPick(r.label)}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 58, paddingVertical: 8 }}>
                  <Mark L={L} t={t}><Text style={{ fontSize: t.fs(17) }}>{none ? '❔' : iconFor(r.label)}</Text></Mark>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                      <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '600', flexShrink: 1 }}>{r.label}</Text>
                      <Text style={{ color: L.secondary, fontSize: t.fs(12), marginLeft: 6, flexShrink: 0 }}>{`${pct}%`}</Text>
                      {(() => {
                        const dt = vs ? deltaTag(vs.by[r.label], (n) => inr(Math.round(n))) : null;
                        return dt ? <Text numberOfLines={1} style={{ color: dt.tone === 'bad' ? L.danger || L.blue : L.moneyIn || L.blue, fontSize: t.fs(10.5), fontWeight: '700', marginLeft: 6, flexShrink: 0 }}>{dt.text === 'new' ? tr('new') : dt.text}</Text> : null;
                      })()}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
                      <View style={{ flex: 1 }}>
                        <GrowBar index={rowIndex} height={4} track={L.track} color={cap && Number(r.value) > cap ? L.danger || L.blue : L.blue} share={Math.max(2, Math.min(100, cap ? Math.round((Number(r.value) / cap) * 100) : pct)) / 100} />
                        {(() => {
                          // Last month's amount as a small tick on the same scale as the bar.
                          const lm = vs && vs.by[r.label] ? vs.by[r.label].last : 0;
                          const scale = cap || total;
                          if (!lm || !(scale > 0)) return null;
                          const at = Math.max(1, Math.min(99, Math.round((lm / scale) * 100)));
                          return <View accessible={false} style={{ position: 'absolute', left: `${at}%`, top: -3, width: 2, height: 10, borderRadius: 1, backgroundColor: L.ink, opacity: 0.55 }} />;
                        })()}
                      </View>
                      {!!cap && <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(10.5), marginLeft: 6 }}>{trf('budget {amt}', { amt: inr(cap) })}</Text>}
                    </View>
                    {(() => {
                      const pc = now && cap ? paceTag(r.value, cap, now) : null;
                      return pc ? <Text numberOfLines={1} style={{ color: pc.tone === 'good' ? L.moneyIn || L.blue : L.danger || L.blue, fontSize: t.fs(10.5), fontWeight: '700', marginTop: 3 }}>{pc.text}</Text> : null;
                    })()}
                  </View>
                  <View style={{ alignItems: 'flex-end', marginLeft: 8, flexShrink: 0 }}>
                    <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{inr(r.value)}</Text>
                    {!!action && (
                      <Pressable accessibilityRole="button" accessibilityLabel={`${action}: ${r.label}`} onPress={() => (none ? onCategorise : onBudget)?.(r.label)} hitSlop={{ top: 12, bottom: 12, left: 10 }}>
                        <Text style={{ color: L.blue, fontSize: t.fs(11), fontWeight: '700' }}>{`${action} ›`}</Text>
                      </Pressable>
                    )}
                  </View>
                </Pressable>
              </View>
            </View>
          </StaggerItem>
        );
      })}
      {(() => {
        const g = now ? monthEndGuess(total, now) : null;
        return g ? <Text style={{ color: L.secondary, fontSize: t.fs(12), paddingTop: 8, paddingBottom: 6, borderTopWidth: 1, borderTopColor: L.hair }}>{trf('At this rate the month ends at {amt}.', { amt: inr(g) })}</Text> : null;
      })()}
    </LookCard>
  );
}

/** Merchants ranked by what was spent in the month. */
export function MerchantsList({ rows = [], onPick }) {
  const t = useTheme();
  const L = useExpensesLook();
  if (!rows.length) return <Text style={{ color: L.secondary, fontSize: t.fs(14), textAlign: 'center', marginVertical: 24 }}>{tr('No spending this month yet.')}</Text>;
  const maxTotal = Math.max(1, ...rows.map((m) => Number(m.total) || 0));
  return (
    <LookCard>
      {rows.map((m, i) => (
        <Pressable key={m.name} accessibilityRole="button" accessibilityLabel={`${m.name}, ${inr(m.total)}, ${m.count}`} onPress={() => onPick && onPick(m.name)} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: L.hair }}>
          <Mark L={L} t={t}>{(m.name.trim()[0] || '?').toUpperCase()}</Mark>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
              <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '700', flexShrink: 1 }}>{m.name}</Text>
              <Text style={{ color: L.secondary, fontSize: t.fs(11), marginLeft: 6, flexShrink: 0 }}>{m.count === 1 ? tr('1 payment') : trf('{n} payments', { n: m.count })}</Text>
            </View>
            <View style={{ marginTop: 3 }}>
              <GrowBar index={i} height={4} track={L.track} color={L.blue} share={Math.max(2, Math.round((Number(m.total) / maxTotal) * 100)) / 100} />
            </View>
          </View>
          <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '800', marginLeft: 8, fontVariant: ['tabular-nums'] }}>{inr(m.total)}</Text>
          {!!onPick && <Text style={{ color: L.secondary, fontSize: t.fs(20), marginLeft: 4 }}>›</Text>}
        </Pressable>
      ))}
    </LookCard>
  );
}

/** The months as bars on one ink card (the chosen month in the accent), Spent | Income | Saved under it, and a small "Review {month}" button. */
export function TrendsView({ series = [], selected, onSelect, onReview }) {
  const t = useTheme();
  const L = useExpensesLook();
  const H0 = L.hero;
  const spendH = barHeights(series, 'spend');
  const cur = series.find((x) => x.mk === selected) || series[series.length - 1];
  const H = 96;
  const spent = inr(useCountUp(Math.round(cur?.spend || 0)));
  const income = inr(useCountUp(Math.round(cur?.income || 0)));
  const saved = (cur?.income || 0) - (cur?.spend || 0);
  const savedShown = inr(useCountUp(Math.round(Math.abs(saved))));
  const cell = (cap, val, first, colour) => (
    <View style={{ flex: 1, paddingLeft: first ? 0 : 10, borderLeftWidth: first ? 0 : 1, borderLeftColor: H0.hair }}>
      <Text numberOfLines={1} style={{ color: H0.dim, fontSize: t.fs(10.5) }}>{cap}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: colour || H0.ink, fontSize: t.fs(16), fontWeight: '800', marginTop: 1, fontVariant: ['tabular-nums'] }}>{val}</Text>
    </View>
  );
  return (
    <View>
      <View style={{ backgroundColor: H0.bg, borderRadius: 22, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 10, marginBottom: 10 }}>
        <Text numberOfLines={1} style={{ color: H0.dim, fontSize: t.fs(10.5), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase' }}>{cur ? monthLabel(cur.mk) : tr('Trends')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: H + 8, marginTop: 8 }}>
          {series.map((x, i) => (
            <Pressable key={x.mk} accessibilityRole="button" accessibilityLabel={`${monthLabel(x.mk)}, ${tr('Spent')} ${inr(x.spend)}, ${tr('Income')} ${inr(x.income)}`} onPress={() => onSelect && onSelect(x.mk)}
              style={{ flex: 1, minHeight: 44, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'flex-end' }}>
              <GrowColumn index={i} height={Math.max(4, Math.round(spendH[i] * H))} width="100%" radius={4} color={x.mk === cur?.mk ? H0.bar : H0.week} />
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row' }}>
          {series.map((x) => <Text key={x.mk} numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: x.mk === cur?.mk ? H0.ink : H0.dim, fontWeight: x.mk === cur?.mk ? '800' : '400', fontSize: t.fs(10), marginTop: 5 }}>{monthLabel(x.mk).slice(0, 3)}</Text>)}
        </View>
        {!!cur && (
          <View style={{ flexDirection: 'row', marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: H0.hair }}>
            {cell(tr('Spent'), spent, true)}
            {cell(tr('Income'), income, false, H0.live)}
            {cell(tr(saved >= 0 ? 'Saved' : 'Over'), savedShown, false, saved >= 0 ? undefined : H0.over)}
          </View>
        )}
      </View>
      {!!cur && <DarkButton small label={trf('Review {month}', { month: monthLabel(cur.mk) })} onPress={() => onReview && onReview(cur.mk)} style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}

/** The month as a calendar: each day shaded by what was spent (light to dark green), the busiest day and the days with no spending. */
export function CalendarView({ cal, title, rowsFor, renderRow }) {
  const t = useTheme();
  const L = useExpensesLook();
  const k = t.iosTok;
  const [picked, setPicked] = React.useState(null);   // the day tapped: its entries show under the calendar
  React.useEffect(() => setPicked(null), [cal.mk]);
  const shade = (level) => (level ? blend(k.blue, [0.16, 0.34, 0.6, 0.92][level - 1], L.card) : L.card);
  const cells = [...Array(cal.lead).fill(null), ...cal.days];
  while (cells.length % 7) cells.push(null);
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  const dayName = (d) => new Date(Number(cal.mk.slice(0, 4)), Number(cal.mk.slice(5, 7)) - 1, d).toLocaleDateString([], { day: 'numeric', month: 'short' });
  const list = picked && rowsFor ? rowsFor(picked) : [];
  const pickedDay = picked ? cal.days[picked - 1] : null;
  return (
    <View>
      <LookCard>
        <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700' }}>{title}</Text>
        <Text style={{ color: L.secondary, fontSize: t.fs(12.5), marginTop: 2, marginBottom: 10 }}>
          {`${trf('Spent {amt}', { amt: inr(cal.total) })}${cal.noSpend ? ` · ${trf(cal.noSpend === 1 ? '{n} no-spend day' : '{n} no-spend days', { n: cal.noSpend })} 🎉` : ''}`}
        </Text>
        <View style={{ flexDirection: 'row', marginBottom: 4 }}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <Text key={i} style={{ flex: 1, textAlign: 'center', color: L.secondary, fontSize: t.fs(11), fontWeight: '600' }}>{d}</Text>)}
        </View>
        {rows.map((r, ri) => (
          <View key={ri} style={{ flexDirection: 'row' }}>
            {r.map((c, ci) => (
              <View key={ci} style={{ flex: 1, aspectRatio: 1, padding: 2.5 }}>
                {c ? (
                  <Pressable accessibilityRole="button" disabled={c.future} accessibilityState={{ selected: picked === c.day }}
                    accessibilityLabel={`${dayName(c.day)}: ${c.future ? tr('not yet') : c.amount > 0 ? inr(c.amount) : tr('nothing spent')}`}
                    onPress={() => setPicked((p) => (p === c.day ? null : c.day))}
                    style={{ flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
                      backgroundColor: c.future ? blend(L.secondary, 0.06, L.card) : shade(c.level),
                      borderWidth: picked === c.day ? 2 : !c.future && c.level === 0 ? 1 : 0,
                      borderStyle: picked === c.day ? 'solid' : 'dashed', borderColor: picked === c.day ? L.ink : blend(L.secondary, 0.4, L.card) }}>
                    <Text style={{ color: c.level >= 3 ? '#fff' : c.future ? blend(L.secondary, 0.5, L.card) : L.ink, fontSize: t.fs(12), fontWeight: '700' }}>{c.day}</Text>
                    {!c.future && c.amount > 0 && <Text numberOfLines={1} style={{ color: c.level >= 3 ? '#fff' : L.secondary, fontSize: t.fs(8.5), fontVariant: ['tabular-nums'] }}>{cellAmount(c.amount)}</Text>}
                  </Pressable>
                ) : null}
              </View>
            ))}
          </View>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
          <Text style={{ color: L.secondary, fontSize: t.fs(11) }}>{tr('Less')}</Text>
          <View style={{ flexDirection: 'row', gap: 3 }}>{[0, 1, 2, 3, 4].map((l) => <View key={l} style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: shade(l), borderWidth: l ? 0 : 1, borderStyle: 'dashed', borderColor: blend(L.secondary, 0.4, L.card) }} />)}</View>
          <Text style={{ color: L.secondary, fontSize: t.fs(11) }}>{tr('More')}</Text>
        </View>
        {!picked && rowsFor && <Text style={{ color: L.secondary, fontSize: t.fs(12), marginTop: 8, textAlign: 'center' }}>{tr('Tap a day to see what you spent')}</Text>}
      </LookCard>
      {!!picked && (
        <LookCard>
          <Text accessibilityLiveRegion="polite" style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700', marginBottom: 4 }}>{`${dayName(picked)} · ${inr(pickedDay ? pickedDay.amount : 0)}`}</Text>
          {list.length ? list.map((x, i) => renderRow(x, i)) : <Text style={{ color: L.secondary, fontSize: t.fs(13), paddingVertical: 8 }}>{tr('Nothing spent this day. 🎉')}</Text>}
        </LookCard>
      )}
      <LookCard>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4 }}>
          <View style={{ flex: 1 }}><Text style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '700' }}>{tr('Busiest day')}</Text><Text style={{ color: L.secondary, fontSize: t.fs(11.5) }}>{cal.busiest ? new Date(Number(cal.mk.slice(0, 4)), Number(cal.mk.slice(5)) - 1, cal.busiest.day).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '—'}</Text></View>
          <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '800' }}>{cal.busiest ? inr(cal.busiest.amount) : '—'}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4, borderTopWidth: 1, borderTopColor: L.hair }}>
          <View style={{ flex: 1 }}><Text style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '700' }}>{tr('No-spend days')}</Text><Text style={{ color: L.secondary, fontSize: t.fs(11.5) }}>{tr('So far this month')}</Text></View>
          <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '800' }}>{String(cal.noSpend)}</Text>
        </View>
      </LookCard>
    </View>
  );
}
