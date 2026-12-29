/**
 * "Free until salary" on the Dashboard: the figure, a status pill (On track / Tight around <date> / Short by <amount>), a small chart of the
 * balance day by day with the bills marked, and a line on what to do when it is tight. Tapping it opens how it is worked out, with the
 * Salary day and Count from chips. Figures: src/paydayCore.js (worked out on the phone; nothing leaves it).
 */
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path, Circle, Line } from 'react-native-svg';
import { useTheme, blend } from './theme';
import { useExpensesLook, cardBox } from './expensesLook';
import { Chip, ChipRow } from './kit/Chip';
import SoftPress from './kit/SoftPress';
import { CountText } from './kit/CountUp';
import { Sheet } from './ui';
import { inr } from './store';
import { tr, trf } from './i18n';
import { shortDate, ordinal, PAY_SCOPES, chartRange } from './paydayCore';

const W = 300;
const HGT = 64;

function Chart({ plan, colour, mark, salary, grid }) {
  const pts = [{ balance: plan.start }, ...plan.series];
  const { lo: min, hi: max } = chartRange(pts.map((p) => p.balance));   // not from ₹0 when the money stays above it (src/paydayCore.js)
  const n = Math.max(1, pts.length - 1);
  const xy = (p, i) => [(i / n) * (W - 8), HGT - ((p.balance - min) / (max - min || 1)) * HGT];
  const d = pts.map((p, i) => { const [x, y] = xy(p, i); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join(' ');
  const zeroY = HGT - ((0 - min) / (max - min || 1)) * HGT;
  return (
    <Svg width="100%" height={HGT + 4} viewBox={`0 0 ${W} ${HGT + 4}`} preserveAspectRatio="none" style={{ marginTop: 12 }}>
      {min < 0 && <Line x1="0" y1={zeroY} x2={W} y2={zeroY} stroke={grid} strokeDasharray="3 3" />}
      <Path d={`${d} L${((pts.length - 1) / n) * (W - 8)} ${HGT} L0 ${HGT} Z`} fill={colour} fillOpacity={0.16} />
      <Path d={d} fill="none" stroke={colour} strokeWidth={2.5} strokeLinejoin="round" />
      {plan.events.map((e) => { const i = e.days + 1; const [x, y] = xy(pts[i] || pts[pts.length - 1], Math.min(i, pts.length - 1)); return <Circle key={e.key} cx={x} cy={y} r={3.5} fill={mark} />; })}
      <Line x1={W - 1} y1="0" x2={W - 1} y2={HGT} stroke={salary} strokeDasharray="3 3" />
    </Svg>
  );
}

export default function PaydayCard({ plan, onSettings, onSetBalances }) {
  const t = useTheme();
  const k = t.iosTok;
  const L = useExpensesLook();
  const H = L.hero;
  const [open, setOpen] = useState(false);
  if (!plan) return null;

  // Not enough to work it out yet: one small card saying what is missing.
  if (plan.state === 'noSalary' || plan.state === 'noBalance') {
    const salary = plan.state === 'noSalary';
    return (
      <View style={{ ...cardBox(L), paddingHorizontal: 16, paddingVertical: 14, marginBottom: 14 }}>
        <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700' }}>{tr('Money until payday')}</Text>
        <Text style={{ color: L.secondary, fontSize: t.fs(13), marginTop: 4, marginBottom: 10 }}>
          {salary ? tr('Pick the day your salary comes, and the app shows what is free until then.') : tr('Set the balance of your bank accounts once, and the app shows what is free until salary.')}
        </Text>
        <ChipRow wrap>
          {salary
            ? [1, 5, 7, 10, 25, 28, 30].map((d) => <Chip key={d} small label={ordinal(d)} accessibilityLabel={trf('Salary on the {day}', { day: ordinal(d) })} onPress={() => onSettings({ day: d })} />)
            : <Chip selected label="Set balances" onPress={onSetBalances} />}
        </ChipRow>
      </View>
    );
  }

  const short = plan.state === 'short';
  const tight = plan.state === 'tight';
  const figure = short ? H.over : tight ? H.ahead : H.ink;
  const pill = short ? H.overPill : tight ? H.aheadPill : H.okPill;
  const pillText = short ? trf('Short by {amt}', { amt: inr(-plan.free) }) : tight ? trf('Tight around {date}', { date: shortDate((plan.tightFrom || plan.low).date) }) : tr('On track');
  const when = plan.days === 0 ? tr('Salary today') : plan.days === 1 ? tr('Salary tomorrow') : trf('Salary in {n} days', { n: plan.days });
  const sub = tight || short
    ? [when, ...plan.events.slice(0, 2).map((e) => `${tr(e.title)} ${inr(e.amount)} ${trf('on {date}', { date: shortDate(new Date(Date.now() + e.days * 86400000)) })}`)].join(' · ')
    : `${when} · ${trf('about {date}', { date: shortDate(plan.next) })} · ${trf('usual spend {amt} a day', { amt: inr(plan.daily) })}`;
  const advice = (tight || short) && plan.days > 0
    ? (plan.keepUnder > 0
      ? trf('At your usual {usual} a day you would have {left} on {date}. Keeping to {keep} a day leaves a {cushion} cushion.', { usual: inr(plan.daily), left: inr(plan.free), date: shortDate(plan.series[plan.series.length - 1].date), keep: inr(plan.keepUnder), cushion: inr(plan.cushion) })
      : trf('The bills before salary are more than you have now: {amt} short even without other spending.', { amt: inr(Math.max(0, plan.dues - plan.start)) }))
    : null;
  const row = (icon, tint, title, subText, amount, colour) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: 8, borderTopWidth: 1, borderTopColor: L.hair }}>
      <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: blend(tint, k.dark ? 0.24 : 0.14, L.card), alignItems: 'center', justifyContent: 'center', marginRight: 12 }}><Text style={{ fontSize: t.fs(16) }}>{icon}</Text></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '600' }}>{title}</Text>
        {!!subText && <Text numberOfLines={2} style={{ color: L.secondary, fontSize: t.fs(12.5), marginTop: 2 }}>{subText}</Text>}
      </View>
      <Text style={{ color: colour || L.ink, fontSize: t.fs(15), fontWeight: '700', marginLeft: 8, fontVariant: ['tabular-nums'] }}>{amount}</Text>
    </View>
  );
  return (
    <>
      <SoftPress accessibilityRole="button" accessibilityLabel={`${tr('Free until salary')} ${inr(plan.free)}. ${pillText}. ${when}. ${tr('Open')}`} onPress={() => setOpen(true)}
        style={{ backgroundColor: H.bg, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 16, marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: H.dim, fontSize: t.fs(11), fontWeight: '700', letterSpacing: 0.6 }}>{tr('FREE UNTIL SALARY')}</Text>
          <View style={{ height: 24, borderRadius: 12, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: pill[0] }}><Text style={{ color: pill[1], fontSize: t.fs(12), fontWeight: '600' }}>{pillText}</Text></View>
        </View>
        <CountText style={{ color: figure, fontSize: t.fs(34), fontWeight: '800', letterSpacing: -0.8, marginTop: 2, fontVariant: ['tabular-nums'] }} text={plan.free < 0 ? `−${inr(-plan.free)}` : inr(plan.free)} />
        <Text style={{ color: H.dim, fontSize: t.fs(13), marginTop: 2 }}>{sub}</Text>
        {plan.days > 0 && <Chart plan={plan} colour={H.bar} mark={H.ahead} salary={H.live} grid={H.track} />}
        {!!advice && <Text style={{ color: H.ink, fontSize: t.fs(13), lineHeight: t.fs(18), marginTop: 10, opacity: 0.9 }}>{advice}</Text>}
      </SoftPress>

      <Sheet visible={open} onClose={() => setOpen(false)} title="Until salary" full>
        <View style={{ ...cardBox(L), paddingHorizontal: 16, paddingBottom: 4, marginBottom: 16 }}>
          <View style={{ marginTop: -1 }}>{row('🏦', k.blue, tr('In your accounts now'), plan.accounts.map((a) => a.name).join(', '), inr(plan.start))}</View>
          {plan.events.map((e) => row(e.kind === 'card' ? '💳' : e.kind === 'loan' ? '🤝' : '🔁', k.icons.orange, tr(e.title), trf('Due {date}', { date: shortDate(new Date(Date.now() + e.days * 86400000)) }), `−${inr(e.amount)}`))}
          {row('🛒', k.icons.purple, tr('Usual daily spending'), trf('{amt} a day × {n} days (your last 60 days)', { amt: inr(plan.daily), n: plan.days }), `−${inr(plan.daily * plan.days)}`)}
          {row('', L.card, tr('Free until salary'), trf('Salary about {date}', { date: shortDate(plan.next) }), plan.free < 0 ? `−${inr(-plan.free)}` : inr(plan.free), plan.free < 0 ? k.red : k.green)}
        </View>
        <Text accessibilityRole="header" style={{ color: L.secondary, fontSize: t.fs(13), fontWeight: '600', marginLeft: 4, marginBottom: 8 }}>{tr('Salary day')}</Text>
        <ChipRow wrap style={{ marginBottom: 6 }}>
          <Chip selected={!plan.pick} label={plan.auto ? trf('Auto · around the {day}', { day: ordinal(plan.auto.day) }) : tr('Auto')} onPress={() => onSettings({ day: null })} />
          {[1, 5, 7, 10, 15, 25, 28, 30].map((d) => <Chip key={d} small selected={plan.pick === d} label={ordinal(d)} accessibilityLabel={trf('Salary on the {day}', { day: ordinal(d) })} onPress={() => onSettings({ day: d })} />)}
        </ChipRow>
        <Text accessibilityRole="header" style={{ color: L.secondary, fontSize: t.fs(13), fontWeight: '600', marginLeft: 4, marginTop: 10, marginBottom: 8 }}>{tr('Count from')}</Text>
        <ChipRow wrap style={{ marginBottom: 10 }}>
          {PAY_SCOPES.map(([key, label]) => <Chip key={key} label={label} selected={plan.scope === key} onPress={() => onSettings({ scope: key })} />)}
        </ChipRow>
        <Text style={{ color: L.secondary, fontSize: t.fs(12.5), marginHorizontal: 4, marginBottom: 10 }}>
          {tr('Worked out on your phone from your own entries and the balances you set. Nothing leaves the phone.')}
        </Text>
        <ChipRow><Chip label="Set balances" onPress={() => { setOpen(false); onSetBalances(); }} /></ChipRow>
      </Sheet>
    </>
  );
}
