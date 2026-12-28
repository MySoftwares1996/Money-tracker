/**
 * The live motion of Daily Expenses (iOS look): the pace card, a figure that pulses when it changes, the bank-message card that slides in,
 * a row that was just added, a chip that pops, the Insights ring drawn in arc by arc, bars that grow, content that slides with the month;
 * and the live Home of every visit: rows that slide in with icons that pop, a new entry's amount flying into the ring, the envelope wiggle,
 * today's 7-day bar that pulses.
 * Timing numbers are in src/expensesMotionCore.js; every piece asks the shared motion plan (src/iosMotion.js) first, so reduce motion,
 * Smooth and soft mode and "Always show animations" all apply, and with nothing allowed to move each one shows its end state at once.
 */
import { softSpring } from './kit/softMotionCore';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, View, Text } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from './theme';
import { tr } from './i18n';
import { useMotionPlan } from './iosMotion';
import { useExpensesLook } from './expensesLook';
import { useIntroOnce, TabFade } from './HomeMotion';
import { paceStatus, PACE_WORDS, newRowIds } from './expensesHomeCore';
import {
  FRESH_MS, PULSE_FROM, PULSE_MS, REVIEW_FROM_X, PACE_BAR_MS, BAR_MS, barDelay, MONTH_SLIDE_PX, MONTH_SLIDE_MS, CHIP_POP, CHIP_POP_MS,
  paceFill, monthDirection, FLY_MS, ROW_IN_MS, ROW_IN_X, ICON_POP_DELAY_MS, rowInDelay, WIGGLE_DEG,
} from './expensesMotionCore';
import { settle } from './kit/settle';

/** The pace card: a bar for how much of the plan is spent, a marker for how much of the month has gone, and one plain word. Hidden with no plan. */
export function PlanPaceCard({ spent, limit, day, daysInMonth, play = true }) {
  const t = useTheme();
  const L = useExpensesLook();
  const plan = useMotionPlan();
  const p = useMemo(() => paceStatus({ spent, limit, day, daysInMonth }), [spent, limit, day, daysInMonth]);
  const first = useRef(play && plan.animate).current;
  const w = useRef(new Animated.Value(first ? 0 : paceFill(p.actual))).current;
  const to = paceFill(p.actual);
  useEffect(() => {
    if (!plan.animate) { w.setValue(to); return undefined; }
    const a = Animated.timing(w, { toValue: to, duration: plan.spring ? PACE_BAR_MS : 240, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [to, plan.animate, plan.spring]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p.hasPlan) return null;
  const ink = p.tone === 'bad' ? L.danger : p.tone === 'warn' ? L.warnInk : L.moneyIn;
  const word = tr(PACE_WORDS[p.status] || 'on track');
  return (
    <View accessible accessibilityLabel={`${tr('Pace')}: ${word}`} style={{ backgroundColor: L.card, borderRadius: 18, padding: 12, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: L.secondary, fontSize: t.fs(13) }}>{tr('Pace')}</Text>
        <Text style={{ color: ink, fontSize: t.fs(13), fontWeight: '700' }}>{word}</Text>
      </View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: L.track, marginTop: 8, overflow: 'visible' }}>
        <Animated.View style={{ height: 10, borderRadius: 5, backgroundColor: ink, width: w.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
        <View style={{ position: 'absolute', top: -2, bottom: -2, width: 2, left: `${Math.round(p.expected * 100)}%`, backgroundColor: L.ink }} />
      </View>
    </View>
  );
}

/** Wraps a figure: when `value` changes (not on the first show) it grows to 1.15 and settles back. */
export function PulseOnChange({ value, children, style }) {
  const plan = useMotionPlan();
  const s = useRef(new Animated.Value(1)).current;
  const was = useRef(value);
  useEffect(() => {
    if (was.current === value) return undefined;
    was.current = value;
    if (!plan.animate) return undefined;
    s.setValue(PULSE_FROM);
    const a = plan.spring ? Animated.spring(s, { toValue: 1, ...softSpring(14, 8), useNativeDriver: true }) : Animated.timing(s, { toValue: 1, duration: PULSE_MS, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={[style, { transform: [{ scale: s }] }]}>{children}</Animated.View>;
}

/** Slides in from the right once (the first time it is shown since the app started, or when `again` changes); at once with reduce motion. */
export function SlideInRight({ children, onceKey = 'expenses-review', again, style }) {
  const plan = useMotionPlan();
  const intro = useIntroOnce(`${onceKey}:${again == null ? '' : again}`);
  const made = useRef(intro && plan.animate).current;
  const v = useRef(new Animated.Value(made ? 0 : 1)).current;
  useEffect(() => {
    if (!made) return undefined;
    // A small bounce as it lands (a spring); in Smooth and soft mode a short plain slide.
    const a = plan.spring ? Animated.spring(v, { toValue: 1, ...softSpring(12, 7), useNativeDriver: true }) : Animated.timing(v, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    return settle(a, v);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!made) return <View style={style}>{children}</View>;
  return <Animated.View style={[style, { opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [REVIEW_FROM_X, 0] }) }] }]}>{children}</Animated.View>;
}

/**
 * The ids that appeared since the last look at `rows` (the first look has none), held until this screen is in front, then reported for
 * FRESH_MS so the tint is seen (an entry saved on the Add screen is tinted when you come back to Home, not behind your back).
 */
export function useFreshIds(rows) {
  const focused = useIsFocused();
  const prev = useRef(null);
  const pending = useRef([]);
  const timer = useRef(null);
  const [fresh, setFresh] = useState([]);
  useEffect(() => {
    const ids = newRowIds(prev.current, rows);
    prev.current = new Set((rows || []).map((x) => x && x.id));
    if (ids.length) pending.current = [...pending.current, ...ids];
    if (!focused || !pending.current.length) return;
    const now = pending.current;
    pending.current = [];
    setFresh(now);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; setFresh([]); }, FRESH_MS + 100);
  }, [rows, focused]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return fresh;
}

/** A row that was just added: a soft green tint behind it that fades away over 1.2 s. With `active` false it is just the row. */
export function FreshHighlight({ active, children, radius = 0 }) {
  const L = useExpensesLook();
  const plan = useMotionPlan();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active || !plan.animate) { v.setValue(0); return undefined; }
    v.setValue(1);
    const a = Animated.timing(v, { toValue: 0, duration: FRESH_MS, easing: Easing.out(Easing.quad), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [active, plan.animate]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius, backgroundColor: L.moneyIn, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0, 0.16] }) }} />
      {children}
    </View>
  );
}

/** A chip that pops (1.08, back to 1 over 120 ms) when it becomes selected; nothing the first time it is drawn. */
export function ChipPop({ on, children, style }) {
  const plan = useMotionPlan();
  const s = useRef(new Animated.Value(1)).current;
  const was = useRef(on);
  useEffect(() => {
    if (on && !was.current && plan.animate) {
      s.setValue(CHIP_POP);
      Animated.timing(s, { toValue: 1, duration: CHIP_POP_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    }
    was.current = on;
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={[style, { transform: [{ scale: s }] }]}>{children}</Animated.View>;
}

/** A bar that grows from 0 to `share` (0-1) over 600 ms, `index` x 40 ms after the page appears (once per mount; at once with reduce motion). */
export function GrowBar({ share, index = 0, height = 5, color, track, radius, play = true, minShare = 0 }) {
  const plan = useMotionPlan();
  const to = Math.max(minShare, Math.min(1, Number(share) || 0));
  const first = useRef(play && plan.animate).current;
  const v = useRef(new Animated.Value(first ? 0 : to)).current;
  useEffect(() => {
    if (!plan.animate) { v.setValue(to); return undefined; }
    const a = Animated.timing(v, { toValue: to, duration: plan.spring ? BAR_MS : 220, delay: first ? barDelay(index) : 0, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [to, plan.animate]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = radius == null ? height / 2 : radius;
  return (
    <View style={{ height, borderRadius: r, backgroundColor: track, overflow: 'hidden' }}>
      <Animated.View style={{ height, borderRadius: r, backgroundColor: color, width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}

/** A vertical bar that grows up from the bottom to `height` points (Trends). */
export function GrowColumn({ height, index = 0, color, width = '56%', radius = 8, play = true }) {
  const plan = useMotionPlan();
  const first = useRef(play && plan.animate).current;
  const v = useRef(new Animated.Value(first ? 0 : height)).current;
  useEffect(() => {
    if (!plan.animate) { v.setValue(height); return undefined; }
    const a = Animated.timing(v, { toValue: height, duration: plan.spring ? BAR_MS : 220, delay: first ? barDelay(index) : 0, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [height, plan.animate]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={{ width, height: v, borderRadius: radius, backgroundColor: color }} />;
}

/** Content that slides in (and fades) when `monthKey` changes: from the right for a later month, the left for an earlier one. Not on the first show. */
export function MonthSlide({ monthKey, children, style }) {
  const plan = useMotionPlan();
  const v = useRef(new Animated.Value(1)).current;
  const dir = useRef(0);
  const prev = useRef(monthKey);
  if (prev.current !== monthKey) { dir.current = monthDirection(prev.current, monthKey); prev.current = monthKey; v.setValue(plan.animate && dir.current ? 0 : 1); }
  useEffect(() => {
    if (!plan.animate || !dir.current) return undefined;
    const a = Animated.timing(v, { toValue: 1, duration: plan.spring ? MONTH_SLIDE_MS : 140, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [monthKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = dir.current * MONTH_SLIDE_PX;
  return <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }), transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] }]}>{children}</Animated.View>;
}

/** Wraps a button: it dips to 0.94 while a finger is on it and springs back (the touch events bubble up from the button inside). */
export function SqueezeBox({ children, style, scaleTo = 0.94 }) {
  const plan = useMotionPlan();
  const s = useRef(new Animated.Value(1)).current;
  const go = (to) => {
    if (!plan.animate) return;
    if (plan.spring) Animated.spring(s, { toValue: to, ...(to < 1 ? { speed: 40, bounciness: 0 } : softSpring(40, 8)), useNativeDriver: true }).start();
    else Animated.timing(s, { toValue: to, duration: 100, useNativeDriver: true }).start();
  };
  return <Animated.View onTouchStart={() => go(scaleTo)} onTouchEnd={() => go(1)} onTouchCancel={() => go(1)} style={[style, { transform: [{ scale: s }] }]}>{children}</Animated.View>;
}

/** Wraps the amount: it nudges up (1.04, back over 90 ms) each time a digit is added; typing and editing are untouched. */
export function AmountTick({ text, children, style }) {
  const plan = useMotionPlan();
  const s = useRef(new Animated.Value(1)).current;
  const len = useRef(String(text || '').length);
  useEffect(() => {
    const n = String(text || '').length;
    const grew = n > len.current;
    len.current = n;
    if (!grew || !plan.animate) return;
    s.setValue(1.04);
    Animated.timing(s, { toValue: 1, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={[style, { transform: [{ scale: s }] }]}>{children}</Animated.View>;
}

/** The page of a tab fades and slides in over 220 ms when the tab changes (iOS look); on the other looks it is just the page. */
export function IosTabFade({ on, tabKey, order, children }) {
  return on ? <TabFade tabKey={tabKey} order={order}>{children}</TabFade> : <>{children}</>;
}

/* ---------- the live Home (every visit) ---------- */

/** A recent transaction that slides in from the right in its turn (`index`, 70 ms apart, the first five) when Home opens. */
export function RowIn({ index = 0, play = true, children }) {
  const plan = useMotionPlan();
  const made = useRef(null);
  if (made.current === null) made.current = { delay: play && plan.animate ? rowInDelay(index) : -1, ms: plan.spring ? ROW_IN_MS : 180 };
  const { delay, ms } = made.current;
  const v = useRef(new Animated.Value(delay < 0 ? 1 : 0)).current;
  useEffect(() => {
    if (delay < 0) return undefined;
    const a = Animated.timing(v, { toValue: 1, duration: ms, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    return settle(a, v);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (delay < 0) return <View>{children}</View>;
  return <Animated.View style={{ opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [ROW_IN_X, 0] }) }] }}>{children}</Animated.View>;
}

/** A row's round icon that pops from small to its size a moment after its row starts sliding in (`enter`: the row's place; null: just there). */
export function IconPop({ enter = null, children, style }) {
  const plan = useMotionPlan();
  const made = useRef(null);
  if (made.current === null) made.current = { delay: enter != null && plan.spring ? rowInDelay(enter) : -1 };
  const { delay } = made.current;
  const v = useRef(new Animated.Value(delay < 0 ? 1 : 0)).current;
  useEffect(() => {
    if (delay < 0) return undefined;
    const a = Animated.sequence([Animated.delay(delay + ICON_POP_DELAY_MS), Animated.spring(v, { toValue: 1, ...softSpring(18, 9), useNativeDriver: true })]);
    return settle(a, v);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (delay < 0) return <View style={style}>{children}</View>;
  return <Animated.View style={[style, { transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>{children}</Animated.View>;
}

/**
 * The amount of a new entry ("−₹450") flying from `fromY` up to `toY` (points, in the parent Home's own space), shrinking and fading as it
 * reaches the ring. `stamp` changes for every new flight; nothing shows with no motion or in Smooth and soft mode.
 */
export function FlyChip({ text, stamp, fromY, toY, color, ink }) {
  const plan = useMotionPlan();
  const v = useRef(new Animated.Value(0)).current;
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!stamp || !plan.spring || fromY == null || toY == null) return undefined;
    setOn(true);
    v.setValue(0);
    const a = Animated.timing(v, { toValue: 1, duration: FLY_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
    a.start(({ finished }) => { if (finished) setOn(false); });
    return () => a.stop();
  }, [stamp]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on) return null;
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', top: fromY, alignSelf: 'center', zIndex: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99, backgroundColor: color,
      opacity: v.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
      transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, toY - fromY] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.7] }) }] }}>
      <Text style={{ color: ink, fontWeight: '800', fontSize: 13 }}>{text}</Text>
    </Animated.View>
  );
}

/** Wiggles its child once (the bank-message envelope), `delay` ms after it appears; still with no motion or in Smooth and soft mode. */
export function WiggleOnce({ delay = 0, children }) {
  const plan = useMotionPlan();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!plan.spring) return undefined;
    const a = Animated.sequence([Animated.delay(delay), ...WIGGLE_DEG.map((d) => Animated.timing(v, { toValue: d, duration: 120, useNativeDriver: true }))]);
    return settle(a, v, 0);   // a wiggle ends level
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={{ transform: [{ rotate: v.interpolate({ inputRange: [-20, 20], outputRange: ['-20deg', '20deg'] }) }] }}>{children}</Animated.View>;
}

/** A bar that pulses softly while `on` (today's bar in the 7-day strip). */
export function PulseWhile({ on, children }) {
  const plan = useMotionPlan();
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!on || !plan.spring) { v.setValue(1); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 0.6, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => { loop.stop(); v.setValue(1); };
  }, [on, plan.spring]); // eslint-disable-line react-hooks/exhaustive-deps
  // alignSelf stretch: the bar's width is a share of this box, and a box as narrow as its content made every bar 0 wide.
  return <Animated.View style={{ opacity: v, alignItems: 'center', justifyContent: 'flex-end', flex: 1, alignSelf: 'stretch' }}>{children}</Animated.View>;
}
