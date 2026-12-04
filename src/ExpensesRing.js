/**
 * The category ring at the top of Daily Expenses > Insights: this month's spending by category as coloured arcs round a total, with
 * no legend under it (the category cards below are the list). With categories ticked, only those are drawn and summed. Pure parts: src/expensesHomeCore.js.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Animated, Easing } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { inr } from './store';
import { ringSegments, arcPath } from './expensesHomeCore';
import { useMotionPlan } from './iosMotion';
import { useIntroOnce, CountText } from './HomeMotion';
import { drawnArcs, ARC_MS, ARC_SOFT_MS } from './expensesMotionCore';
import { panel } from './panelStyle';

const SLOT_TINTS = ['orange', 'green', 'indigo', 'pink', 'gray'];

const STEPS = 40;      // the drawing re-draws at most this many times while it runs

/** How far round the circle the arcs are drawn (0-1): runs 0 -> 1 once when this ring first opens after the app starts; later it is just 1. */
function useDrawProgress(play, key) {
  const plan = useMotionPlan();
  const first = useRef(play && plan.animate).current;
  const [p, setP] = useState(first ? 0 : 1);
  useEffect(() => {
    if (!first) return undefined;
    const v = new Animated.Value(0);
    const id = v.addListener(({ value }) => { const n = Math.round(value * STEPS) / STEPS; setP((prev) => (prev === n ? prev : n)); });
    const a = Animated.timing(v, { toValue: 1, duration: plan.spring ? ARC_MS : ARC_SOFT_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver: false });
    a.start(() => setP(1));
    return () => { a.stop(); v.removeListener(id); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return p;
}

export default function ExpensesRing({ rows, total, label, onPick }) {
  const t = useTheme();
  const k = t.iosTok;
  const segs = ringSegments(rows);
  const intro = useIntroOnce('expenses-ring');
  const progress = useDrawProgress(intro, 'ring');
  if (!segs.length) return null;
  const size = 128; const c = size / 2; const r = 52; const w = 16;
  const tint = (slot) => k.icons[SLOT_TINTS[slot % SLOT_TINTS.length]];
  return (
    <View style={{ ...panel(t), padding: 10, marginBottom: 10 }}>
      <View accessible accessibilityLabel={`${tr('Spent')} ${inr(total)}. ${segs.map((s) => `${s.label} ${inr(s.value)}`).join(', ')}`} style={{ alignItems: 'center', justifyContent: 'center', height: size }}>
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle cx={c} cy={c} r={r} stroke={k.fill} strokeWidth={w} fill="none" />
          {drawnArcs(segs, progress).map((s) => <Path key={s.label} d={arcPath(c, c, r, s.start, Math.max(s.start, s.end - (progress < 1 ? 0 : 0.004)))} stroke={tint(s.slot)} strokeWidth={w} fill="none" />)}
        </Svg>
        <CountText play={intro} text={inr(total)} style={{ color: k.label, fontSize: t.fs(18), fontWeight: '800' }} />
        <Text style={{ color: k.secondary, fontSize: t.fs(12) }}>{label}</Text>
      </View>
    </View>
  );
}
