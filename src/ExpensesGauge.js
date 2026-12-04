/**
 * The big ring of the Daily Expenses Home: how much of the month's budget is used, the spent figure inside. Live on every visit:
 *   - when Home opens the ring sweeps round with a glowing tip and the amount and percent count up (not only on the first visit any more);
 *   - a marker shows where spending should be by today, and the ring says so: blue "On track", amber "Ahead of pace" (15% ahead), red
 *     "Over budget" (src/expensesMotionCore.js ringPace); the red still follows the ring settings when they say otherwise;
 *   - it shakes once when spending goes over the budget while you look; later changes (a new entry) move the ring and count the figure on.
 * Reduce motion: everything is at its end at once, no tip, no shake. Smooth and soft mode: short, plain, no tip or shake.
 */
import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, Easing } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from './theme';
import { useExpensesLook } from './expensesLook';
import { tr, trf } from './i18n';
import { inr } from './store';
import { gaugeModel, wholeRupees } from './expensesHomeCore';
import { ringPace, wentOver, SHAKE_PX } from './expensesMotionCore';
import { useMotionPlan, useCountUp } from './iosMotion';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export default function ExpensesGauge({ spent, budget, size = 172, red = null, day, daysInMonth, isCurrent = true }) {
  const t = useTheme();
  const L = useExpensesLook();
  const plan = useMotionPlan();
  const g = gaugeModel({ spent, budget });
  const pace = ringPace({ spent, budget, day, daysInMonth, isCurrent });
  const danger = red == null ? g.over : !!red;
  const tone = danger ? L.danger : pace.state === 'ahead' ? L.amber : L.blue;
  const w = 14; const r = (size - w) / 2; const c = 2 * Math.PI * r;
  const shown = useCountUp(wholeRupees(spent));               // counts up from 0 when Home opens, then on to each new total
  const pctShown = useCountUp(g.pct);
  const amount = inr(shown);
  const sub = g.hasBudget ? trf('{pct}% of budget', { pct: pctShown }) : tr('No budget set');

  // The ring sweeps from empty every time Home opens (this component is made then), and follows the total afterwards.
  const p = useRef(new Animated.Value(plan.animate ? 0 : g.fraction)).current;
  useEffect(() => {
    if (!plan.animate) { p.setValue(g.fraction); return undefined; }
    const a = Animated.timing(p, { toValue: g.fraction, duration: plan.ringMs || 600, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [g.fraction, plan.animate, plan.ringMs]); // eslint-disable-line react-hooks/exhaustive-deps

  // The glowing tip rides the end of the ring: a layer turned round the centre (the same value, on the native side).
  const tip = useRef(new Animated.Value(plan.animate ? 0 : g.fraction)).current;
  useEffect(() => {
    if (!plan.animate) { tip.setValue(g.fraction); return undefined; }
    const a = Animated.timing(tip, { toValue: g.fraction, duration: plan.ringMs || 600, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [g.fraction, plan.animate, plan.ringMs]); // eslint-disable-line react-hooks/exhaustive-deps

  // One shake when spending goes over the budget while you look.
  const shake = useRef(new Animated.Value(0)).current;
  const wasOver = useRef(null);
  useEffect(() => {
    const go = wentOver(wasOver.current, danger);
    wasOver.current = !!danger;
    if (!go || !plan.spring) return undefined;
    const a = Animated.sequence(SHAKE_PX.map((x) => Animated.timing(shake, { toValue: x, duration: 70, useNativeDriver: true })));
    a.start();
    return () => a.stop();
  }, [danger]); // eslint-disable-line react-hooks/exhaustive-deps

  const showTip = plan.spring && g.fraction > 0.01;
  const word = pace.word && !danger ? pace.word : danger && g.hasBudget ? 'Over budget' : '';
  const wordBg = danger ? L.dangerBg : pace.state === 'ahead' ? L.warnBg : L.okBg;
  const wordInk = danger ? L.danger : pace.state === 'ahead' ? L.warnInk : L.moneyIn;
  return (
    <Animated.View accessible accessibilityRole="image"
      accessibilityLabel={g.hasBudget ? `${trf('{amt} spent, {pct} percent of the budget', { amt: inr(wholeRupees(spent)), pct: g.pct })}${word ? `. ${tr(word)}` : ''}` : trf('{amt} spent, no budget set', { amt: inr(wholeRupees(spent)) })}
      style={{ width: size, height: size, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', transform: [{ translateX: shake }] }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={L.track} strokeWidth={w} fill="none" />
        {g.fraction > 0 && <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={tone} strokeWidth={w} fill="none" strokeLinecap="round" strokeDasharray={`${c} ${c}`}
          strokeDashoffset={p.interpolate({ inputRange: [0, 1], outputRange: [c, 0] })} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </Svg>
      {/* Today's pace: a short mark across the ring where spending should be by today. */}
      {pace.marker != null && g.hasBudget && (
        <View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, alignItems: 'center', transform: [{ rotate: `${Math.round(pace.marker * 360)}deg` }] }}>
          <View style={{ width: 3, height: w + 6, marginTop: -3, borderRadius: 2, backgroundColor: L.ink, opacity: 0.7 }} />
        </View>
      )}
      {showTip && (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, alignItems: 'center', transform: [{ rotate: tip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
          <View style={{ width: w + 6, height: w + 6, marginTop: -3, borderRadius: (w + 6) / 2, backgroundColor: tone, opacity: 0.35, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: L.onPrimary }} />
          </View>
        </Animated.View>
      )}
      <Text style={{ color: L.secondary, fontSize: t.fs(14) }}>↗</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(28), fontWeight: '800', maxWidth: size - 44, fontVariant: ['tabular-nums'] }}>{amount}</Text>
      <Text style={{ color: danger ? L.danger : L.secondary, fontSize: t.fs(12.5), marginTop: 2 }}>{sub}</Text>
      {!!word && (
        <View style={{ marginTop: 4, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 99, backgroundColor: wordBg }}>
          <Text style={{ color: wordInk, fontSize: t.fs(11.5), fontWeight: '700' }}>{tr(word)}</Text>
        </View>
      )}
    </Animated.View>
  );
}
