/**
 * Home's opening motion, played from src/homeMotionCore.js with React Native's own Animated (no extra module). Every piece asks the
 * same questions first (src/iosMotion.js useMotionPlan): reduce motion is on -> nothing moves and values are final at once; Smooth and
 * soft mode is on -> short plain fades only, no spring; the screen is not in front -> nothing runs.
 *
 *   HomeRise        a section of Home that rises and fades in, one after another (first start only)
 *   PopIn           a Most used icon that pops with a small overshoot (first start only)
 *   TilePress       a Pressable whose tile dips to 0.94 under the finger and comes back with a spring
 *   CountText       a Text whose first number counts up from 0 (first start only; "6:02 am" and words stay as they are)
 *   TabFade         the page of a tab, fading and sliding in over 220 ms when the tab changes (never on the first show)
 *   BounceOnce      the chosen tab's icon grows and settles once
 *   Shimmer / TileSkeleton   grey placeholders, shown only when the tiles are not ready after 150 ms
 *   useIntroOnce    true on the first show of a key since the app started, false afterwards
 *   useAfterInteractions  false until the first frame has settled (true at once when it is not the first show)
 */
import { softSpring } from './kit/softMotionCore';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { useMotionPlan, usePressScale, motionNow } from './iosMotion';
import {
  riseDelay, popDelay, POP_OVERSHOOT, firstThisStart, countTextSteps, COUNT_STEPS, showSkeleton, SKELETON_AFTER_MS, tabEnter, TAB_FADE_MS, TAB_BOUNCE_SCALE,
} from './homeMotionCore';
import { settle } from './kit/settle';

const INTRO_SEEN = new Set();                 // for the life of the app: what has already played its opening

/** True on the first show of `key` since the app started and false after. Decided once at the first render, remembered after mount. */
export function useIntroOnce(key) {
  const play = useRef(null);
  if (play.current === null) play.current = !INTRO_SEEN.has(key);
  // After the first show has been drawn, later renders answer false (everything that started its opening already holds its own copy of the answer).
  useEffect(() => { firstThisStart(INTRO_SEEN, key); play.current = false; }, [key]);
  return play.current;
}

/** The longest Home waits for an idle moment before it draws the deferred figures. */
const IDLE_LIMIT_MS = 500;

/** The first frame is drawn at once; `ready` turns true once it has settled. With `first` false it is ready from the start. Also: how long it waited, and whether the shimmer shows. */
export function useAfterInteractions(first = true) {
  const wait = useRef(first).current;                 // decided once, at the first render
  const [ready, setReady] = useState(!wait);
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    if (!wait) return undefined;
    const start = Date.now();
    // InteractionManager is gone from React Native (it is undefined in the app and crashed Home at start): wait for an idle
    // moment instead (requestIdleCallback, with a time limit), or a short timer where that is missing.
    const done = () => { setWaited(Date.now() - start); setReady(true); };
    const { requestIdleCallback: onIdle, cancelIdleCallback: cancelIdle } = globalThis;
    const idle = typeof onIdle === 'function' ? onIdle(done, { timeout: IDLE_LIMIT_MS }) : null;
    const fallback = idle == null ? setTimeout(done, 0) : null;
    const timer = setTimeout(() => setWaited(Date.now() - start), SKELETON_AFTER_MS);
    return () => {
      if (idle != null && typeof cancelIdle === 'function') cancelIdle(idle);
      if (fallback != null) clearTimeout(fallback);
      clearTimeout(timer);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { ready, waited, skeleton: showSkeleton({ ready, waitedMs: waited }) };
}

/** A section of Home that rises and fades in `index` x 45 ms after the page appears (first start only; reduce motion: just there). */
export function HomeRise({ index, play = true, style, children }) {
  const plan = useMotionPlan();
  const made = useRef(null);
  if (made.current === null) {
    const d = play && plan.animate ? riseDelay(index) : -1;
    made.current = { delay: d < 0 ? -1 : Math.min(d, plan.staggerCapMs == null ? d : plan.staggerCapMs), plan };
  }
  const { delay, plan: p } = made.current;
  const v = useRef(new Animated.Value(delay < 0 ? 1 : 0)).current;
  // The rise starts when the section is first laid out, not when it is mounted: a section mounted out of sight has no layout yet, and an
  // animation run there can be left at its first frame (invisible) when the screen is shown.
  const [laid, setLaid] = useState(delay < 0);
  useEffect(() => {
    if (delay < 0 || !laid) return undefined;
    const a = Animated.timing(v, { toValue: 1, duration: p.riseMs, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    return settle(a, v);
  }, [laid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (delay < 0) return <View style={style}>{children}</View>;
  return <Animated.View onLayout={laid ? undefined : (e) => { if (e.nativeEvent.layout.height > 0) setLaid(true); }} style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [p.riseDistance + 8, 0] }) }] }]}>{children}</Animated.View>;
}

/** A Most used icon that pops: 0.6 -> 1.08 -> 1 with a fade (spring); in Smooth and soft mode a plain fade. */
export function PopIn({ index, play = true, style, children }) {
  const plan = useMotionPlan();
  const made = useRef(null);
  if (made.current === null) made.current = { delay: play && plan.animate ? popDelay(index) : -1, spring: plan.spring };
  const { delay, spring } = made.current;
  const v = useRef(new Animated.Value(delay < 0 ? 1 : 0)).current;
  useEffect(() => {
    if (delay < 0) return undefined;
    const a = Animated.timing(v, { toValue: 1, duration: spring ? 340 : 180, delay, easing: Easing.out(Easing.quad), useNativeDriver: true });
    return settle(a, v);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (delay < 0) return <View style={style}>{children}</View>;
  const scale = spring ? v.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.6, POP_OVERSHOOT, 1] }) : 1;
  return <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }), transform: [{ scale }] }]}>{children}</Animated.View>;
}

/**
 * A tile that dips under the finger (0.94, back with a spring). `style` is the touchable's own (width, margins); `tileStyle(pressed)` the
 * dipping box's (colour, padding, radius), so the pressed tint stays. `children` may be a function of { pressed }.
 */
export function TilePress({ children, style, tileStyle, scaleTo = 0.94, onPressIn, onPressOut, ...rest }) {
  const p = usePressScale(scaleTo);
  return (
    <Pressable {...rest} accessibilityRole={rest.accessibilityRole || 'button'} style={style}
      onPressIn={(e) => { p.onPressIn(); if (onPressIn) onPressIn(e); }} onPressOut={(e) => { p.onPressOut(); if (onPressOut) onPressOut(e); }}>
      {(state) => (
        <Animated.View style={[typeof tileStyle === 'function' ? tileStyle(state.pressed) : tileStyle, { transform: [{ scale: p.scale }] }]}>
          {typeof children === 'function' ? children(state) : children}
        </Animated.View>
      )}
    </Pressable>
  );
}

/** A Text whose first number counts up from 0 (first start only). Anything else in the text stays; `play` false: the text itself. */
export function CountText({ text, play = true, children, ...textProps }) {
  const plan = useMotionPlan();
  const value = String(text == null ? '' : text);
  const made = useRef(null);
  if (made.current === null) made.current = play && plan.animate && countTextSteps(value, 2).length > 1 && plan.countMs > 0;
  const [idx, setIdx] = useState(made.current ? 0 : COUNT_STEPS);
  const steps = useMemo(() => countTextSteps(value, COUNT_STEPS), [value]);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  useEffect(() => {
    if (!made.current) return undefined;
    const v = new Animated.Value(0);
    const id = v.addListener(({ value: x }) => { const n = Math.min(stepsRef.current.length - 1, Math.round(x * (stepsRef.current.length - 1))); setIdx((prev) => (prev === n ? prev : n)); });
    const a = Animated.timing(v, { toValue: 1, duration: plan.countMs, easing: Easing.linear, useNativeDriver: false });
    a.start(() => setIdx(stepsRef.current.length - 1));
    return () => { a.stop(); v.removeListener(id); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = made.current ? steps[Math.min(idx, steps.length - 1)] : value;
  return <Text {...textProps}>{shown}{children}</Text>;
}

/** The page of a tab: fades and slides in over 220 ms when `tabKey` changes (not on the first show, not with reduce motion). */
export function TabFade({ tabKey, order = [], children }) {
  const plan = useMotionPlan();
  const v = useRef(new Animated.Value(1)).current;
  const last = useRef(tabKey);
  const dir = useRef(1);
  useLayoutEffect(() => {
    if (last.current === tabKey) return undefined;
    const from = order.indexOf(last.current);
    const to = order.indexOf(tabKey);
    dir.current = to >= from ? 1 : -1;
    const e = tabEnter({ from: last.current, to: tabKey, animate: plan.animate });
    last.current = tabKey;
    if (!e.fade) { v.setValue(1); return undefined; }
    v.setValue(0);
    const a = Animated.timing(v, { toValue: 1, duration: plan.spring ? e.fade : Math.min(e.fade, 140), easing: Easing.out(Easing.cubic), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [tabKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={{ opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [dir.current * (plan.spring ? 24 : 8), 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

/** Wraps an icon: when `on` turns true it grows to 1.2 and settles once (a plain dip in Smooth and soft mode); nothing with reduce motion. */
export function BounceOnce({ on, children }) {
  const s = useRef(new Animated.Value(1)).current;
  const was = useRef(on);
  useEffect(() => {
    const plan = motionNow();                  // asked when it happens (no navigation needed: the tab bar also sits inside sheets)
    if (on && !was.current && plan.animate) {
      const up = Animated.timing(s, { toValue: plan.spring ? TAB_BOUNCE_SCALE : 1.08, duration: 110, easing: Easing.out(Easing.quad), useNativeDriver: true });
      const down = plan.spring ? Animated.spring(s, { toValue: 1, ...softSpring(16, 8), useNativeDriver: true }) : Animated.timing(s, { toValue: 1, duration: 120, useNativeDriver: true });
      const a = Animated.sequence([up, down]);
      a.start();
      was.current = on;
      return () => a.stop();
    }
    was.current = on;
    return undefined;
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={{ transform: [{ scale: s }] }}>{children}</Animated.View>;
}

/** A grey block that pulses gently: the stand-in for a tile that is not ready. Still with reduce motion. `color` comes from the caller's tokens. */
export function Shimmer({ style, color }) {
  const plan = useMotionPlan();
  const v = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    if (!plan.animate) { v.setValue(0.8); return undefined; }
    const a = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.55, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [plan.animate]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[style, { backgroundColor: color, opacity: v }]} />;
}

/** `rows` rows of two tile-shaped shimmer blocks (the same size as a Home tile, so nothing jumps when the real tiles arrive). */
export function TileSkeleton({ rows = 2, color, radius = 12 }) {
  return (
    <View style={{ rowGap: 8, marginBottom: 12 }}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Shimmer color={color} style={{ width: '48.5%', height: 68, borderRadius: radius }} />
          <Shimmer color={color} style={{ width: '48.5%', height: 68, borderRadius: radius }} />
        </View>
      ))}
    </View>
  );
}

export { TAB_FADE_MS };
