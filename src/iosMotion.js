/**
 * Motion for the iOS-style screens, made with React Native's own Animated and LayoutAnimation (no extra module). The numbers are in
 * src/iosMotionCore.js (tested); this file only plays them. EVERY piece asks the same three questions first:
 *   - the phone's "reduce motion" switch is on        -> nothing moves, values jump to their end (useReduceMotion)
 *   - Smooth and soft mode is on (src/smoothMode.js)  -> only short plain fades, no spring, a cascade of 90 ms at most (motionPlan)
 *   - this screen is not the one in front             -> nothing runs (useIsFocused), and everything stops on unmount
 * No timer runs per tick: a one-off Animated animation each (the cool-down ring counts in whole seconds elsewhere).
 *
 *   useMotionPlan()            { animate, spring, stagger, ringMs, countMs, expandMs, fadeMs } for this render
 *   usePressScale() / PressScale   a spring dip to 0.96 under the finger (0.98 plain dip in smooth mode, none with reduce motion)
 *   useCountUp(value)          a whole number that counts up to `value` (changes only when the shown number changes)
 *   useRingProgress(share)     an Animated.Value 0..share, filled over about 800 ms
 *   ProgressRing / CountdownRing  an svg ring (strokeDashoffset); the first fills up, the second shows a plain share
 *   StaggerIn / staggerIn      rows rising in 30 ms apart, the first twelve only
 *   springExpand()             call just before a state change that opens or closes something in place
 *   SegmentBar                 four segments that fill in turn
 *   UnlockGlyph                the lock that scales and turns into a tick
 */
import { softSpring } from './kit/softMotionCore';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, AccessibilityInfo, Easing, LayoutAnimation, Pressable, View, Text } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useIsFocused } from '@react-navigation/native';
import { quiet } from './errorLog';
import { isSmooth, onSmoothChange } from './smoothMode';
import { effectiveReduce, onMotionModeChange, motionStatus } from './motionMode';
import { UiGlyph } from './uiIcons';
import { motionPlan, staggerDelay, pressTarget, ringCircumference, PRESS_SCALE } from './iosMotionCore';
import { settle } from './kit/settle';

export { staggerDelay as staggerIn };

/* ---------- the phone's reduce-motion switch, followed while the app is open ---------- */
let phoneReduceNow = false;                          // what the phone says
let reduceNow = false;                               // what the animations use: the phone's answer unless "Always show animations"
const reduceSubs = new Set();
const refreshReduce = () => { const next = effectiveReduce(phoneReduceNow); if (next === reduceNow) return; reduceNow = next; reduceSubs.forEach((fn) => fn(reduceNow)); };
const setReduce = (v) => { phoneReduceNow = !!v; refreshReduce(); };
try { onMotionModeChange(refreshReduce); } catch (e) { quiet('iosMotion')(e); }
try { AccessibilityInfo.isReduceMotionEnabled?.().then(setReduce).catch(quiet('iosMotion')); } catch (e) { quiet('iosMotion')(e); }
try { AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduce); } catch (e) { quiet('iosMotion')(e); }

/** What the phone says about reduce motion / Remove animations (not changed by the Animations setting). */
export const phoneReduceMotion = () => phoneReduceNow;

/** { on, reason, soft, phoneReduce, mode } for the line under Settings > Animations; follows the phone's switch, the setting and Smooth mode. */
export function useMotionStatus() {
  const [phone, setPhone] = useState(phoneReduceNow);
  const [smooth, setSmooth] = useState(isSmooth());
  const [, bump] = useState(0);
  useEffect(() => {
    const fn = () => setPhone(phoneReduceNow);
    reduceSubs.add(fn);
    setPhone(phoneReduceNow);
    const off1 = onSmoothChange(setSmooth);
    const off2 = onMotionModeChange(() => bump((n) => n + 1));
    return () => { reduceSubs.delete(fn); off1(); off2(); };
  }, []);
  return motionStatus({ phoneReduce: phone, smooth });
}

/** True while the phone asks for reduced motion (and "Always show animations" is not chosen). */
export function useReduceMotion() {
  const [on, setOn] = useState(reduceNow);
  useEffect(() => {
    reduceSubs.add(setOn);
    setOn(reduceNow);
    return () => { reduceSubs.delete(setOn); };
  }, []);
  return on;
}

/** What may move in this render (see motionPlan). Follows reduce motion, Smooth and soft mode and whether the screen is in front. */
export function useMotionPlan() {
  const reduce = useReduceMotion();
  const focused = useIsFocused();
  const [smooth, setSmooth] = useState(isSmooth());
  useEffect(() => { setSmooth(isSmooth()); return onSmoothChange(setSmooth); }, []);
  return motionPlan({ reduce, smooth, focused });
}

/** The same answer for a place with no hook (a press handler): the screen is in front there by definition. */
export const motionNow = () => motionPlan({ reduce: reduceNow, smooth: isSmooth(), focused: true });

/* ---------- press ---------- */

/** { scale, onPressIn, onPressOut }: a spring dip under the finger. */
export function usePressScale(to = PRESS_SCALE) {
  const plan = useMotionPlan();
  const scale = useRef(new Animated.Value(1)).current;
  const planRef = useRef(plan);
  planRef.current = plan;
  const run = (toValue) => {
    const p = planRef.current;
    if (!p.animate) return;
    if (p.spring) Animated.spring(scale, { toValue, ...(toValue < 1 ? { speed: 40, bounciness: 0 } : softSpring(40, 8)), useNativeDriver: true }).start();
    else Animated.timing(scale, { toValue, duration: toValue < 1 ? 80 : 140, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  };
  useEffect(() => () => scale.stopAnimation(), [scale]);
  // Soft pass: the dim follows the dip (eased), so a press never flashes; with no motion the old plain dim is kept.
  return { scale, animates: !!plan.animate, onPressIn: () => run(pressTarget(!plan.spring, to)), onPressOut: () => run(1) };
}

/** A Pressable whose content dips under the finger. `style` is the touchable's own (layout); `innerStyle` the dipping view's. */
export function PressScale({ children, style, innerStyle, scaleTo, onPressIn, onPressOut, ...rest }) {
  const p = usePressScale(scaleTo);
  return (
    <Pressable {...rest} accessibilityRole={rest.accessibilityRole || 'button'} style={style}
      onPressIn={(e) => { p.onPressIn(); if (onPressIn) onPressIn(e); }} onPressOut={(e) => { p.onPressOut(); if (onPressOut) onPressOut(e); }}>
      {(state) => (
        <Animated.View style={[innerStyle, { transform: [{ scale: p.scale }], opacity: p.animates ? p.scale.interpolate({ inputRange: [Math.min(0.99, scaleTo || PRESS_SCALE), 1], outputRange: [0.82, 1], extrapolate: 'clamp' }) : (state.pressed ? 0.7 : 1) }]}>
          {typeof children === 'function' ? children(state) : children}
        </Animated.View>
      )}
    </Pressable>
  );
}

/* ---------- numbers and rings ---------- */

/** A value animated from where it is to `to` over `ms` (the plan's time by default); the end value at once when nothing may move. */
function useAnimatedTo(to, ms, native = false) {
  const plan = useMotionPlan();
  const v = useRef(new Animated.Value(plan.animate ? 0 : to)).current;
  useEffect(() => {
    const dur = ms == null ? plan.ringMs : ms;
    if (!plan.animate || !dur) { v.setValue(to); return undefined; }
    const a = Animated.timing(v, { toValue: to, duration: dur, easing: Easing.out(Easing.cubic), useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [to, plan.animate, plan.ringMs, ms]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

/** The whole number `value` counts up to (0 at first). The component re-renders only when the shown number changes. */
export function useCountUp(value, ms) {
  const plan = useMotionPlan();
  const v = useAnimatedTo(value, ms == null ? plan.countMs : ms);
  const [shown, setShown] = useState(plan.animate ? 0 : Math.round(value));
  useEffect(() => {
    const id = v.addListener(({ value: x }) => setShown((prev) => { const r = Math.round(x); return r === prev ? prev : r; }));
    return () => v.removeListener(id);
  }, [v]);
  useEffect(() => { if (!plan.animate) setShown(Math.round(value)); }, [plan.animate, value]);
  return shown;
}

/** An Animated.Value that fills to `share` (0..1) over about 800 ms (a short fade in smooth mode, at once with reduce motion). */
export const useRingProgress = (share, ms) => useAnimatedTo(Math.max(0, Math.min(1, Number(share) || 0)), ms);

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** A ring that fills up when it appears and follows `share` afterwards. `children` sit in the middle. */
export function ProgressRing({ size = 148, stroke = 12, share, color, track, children, ms }) {
  const r = (size - stroke) / 2;
  const circ = ringCircumference(r);
  const p = useRingProgress(share, ms);
  const offset = p.interpolate({ inputRange: [0, 1], outputRange: [circ, 0] });
  const c = size / 2;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }} importantForAccessibility="no-hide-descendants">
        <Circle cx={c} cy={c} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle cx={c} cy={c} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={offset} rotation={-90} origin={`${c}, ${c}`} />
      </Svg>
      {children}
    </View>
  );
}

/** A plain ring at `share` of the way round (no animation: the caller changes it once a second). */
export function CountdownRing({ size = 26, stroke = 3, share, color, track }) {
  const r = (size - stroke) / 2;
  const circ = ringCircumference(r);
  const c = size / 2;
  const s = Math.max(0, Math.min(1, Number(share) || 0));
  return (
    <Svg width={size} height={size} importantForAccessibility="no-hide-descendants">
      <Circle cx={c} cy={c} r={r} stroke={track} strokeWidth={stroke} fill="none" />
      <Circle cx={c} cy={c} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${circ} ${circ}`}
        strokeDashoffset={circ * (1 - s)} rotation={-90} origin={`${c}, ${c}`} />
    </Svg>
  );
}

/* ---------- list rows ---------- */

/**
 * A row that rises and fades in `index` x 30 ms after the list appears. Only the first twelve rows move, only when `play` is true at
 * the moment the row is made, never with reduce motion, and in smooth mode with a wait of 90 ms at most; every other row is just there.
 */
export function StaggerIn({ index, play = true, style, children }) {
  const plan = useMotionPlan();
  const first = useRef(null);
  if (first.current === null) first.current = { delay: play && plan.stagger ? Math.min(staggerDelay(index), plan.staggerCapMs) : -1, plan };
  const { delay, plan: made } = first.current;
  const v = useRef(new Animated.Value(delay < 0 ? 1 : 0)).current;
  useEffect(() => {
    if (delay < 0) return undefined;
    const a = Animated.timing(v, { toValue: 1, duration: made.riseMs, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    return settle(a, v);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (delay < 0) return <View style={style}>{children}</View>;
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [made.riseDistance, 0] }) }] }]}>{children}</Animated.View>;
}

/** Call right before the state change that opens or closes something in place: the rest of the list glides to its new place. */
export function springExpand() {
  const p = motionNow();
  if (!p.animate) return;
  try {
    if (p.spring) LayoutAnimation.configureNext(LayoutAnimation.Presets.spring);
    else LayoutAnimation.configureNext(LayoutAnimation.create(p.expandMs, 'easeInEaseOut', 'opacity'));
  } catch (e) { quiet('iosMotion')(e); }
}

/* ---------- strength segments, unlock glyph ---------- */

/** Four segments (`filled`: four booleans) that fill in turn when the strength changes. */
export function SegmentBar({ filled, color, track, height = 6 }) {
  const plan = useMotionPlan();
  const vals = useRef([0, 1, 2, 3].map((i) => new Animated.Value(filled[i] ? 1 : 0))).current;
  const key = filled.map((x) => (x ? 1 : 0)).join('');
  useEffect(() => {
    const anims = vals.map((v, i) => {
      const to = filled[i] ? 1 : 0;
      if (!plan.animate) { v.setValue(to); return null; }
      return plan.spring ? Animated.spring(v, { toValue: to, ...softSpring(18, 6), delay: i * 40, useNativeDriver: true }) : Animated.timing(v, { toValue: to, duration: plan.fadeMs, useNativeDriver: true });
    }).filter(Boolean);
    if (!anims.length) return undefined;
    const a = Animated.parallel(anims);
    a.start();
    return () => a.stop();
  }, [key, plan.animate, plan.spring]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {vals.map((v, i) => (
        <View key={i} style={{ flex: 1, height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }}>
          <Animated.View style={{ flex: 1, backgroundColor: color, opacity: v, transform: [{ scaleX: v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }] }} />
        </View>
      ))}
    </View>
  );
}

/** The big lock; when `done` it scales up and turns into a tick. */
export function UnlockGlyph({ done, size = 112, lockColor, tickColor, bg }) {
  const plan = useMotionPlan();
  const pop = useRef(new Animated.Value(1)).current;
  const swap = useRef(new Animated.Value(done ? 1 : 0)).current;
  useEffect(() => {
    if (!done) { swap.setValue(0); pop.setValue(1); return undefined; }
    if (!plan.animate) { swap.setValue(1); return undefined; }
    const a = Animated.parallel([
      Animated.timing(swap, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.sequence([
        Animated.timing(pop, { toValue: 1.08, duration: 160, useNativeDriver: true }),
        plan.spring ? Animated.spring(pop, { toValue: 1, ...softSpring(14, 8), useNativeDriver: true }) : Animated.timing(pop, { toValue: 1, duration: 120, useNativeDriver: true }),
      ]),
    ]);
    a.start();
    return () => a.stop();
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, transform: [{ scale: pop }] }}>
      <Animated.View style={{ position: 'absolute', opacity: swap.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}><UiGlyph name="lock" size={size * 0.5} color={lockColor} /></Animated.View>
      <Animated.View style={{ position: 'absolute', opacity: swap }}><Text style={{ color: tickColor, fontSize: size * 0.5, fontWeight: '700' }}>✓</Text></Animated.View>
    </Animated.View>
  );
}
