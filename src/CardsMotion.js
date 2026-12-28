/**
 * The live motion of the Cards and Password Manager lock page and the card page (React Native's own Animated, no extra module).
 * The numbers are in src/cardsMotionCore.js (tested). Every piece first asks the iOS motion plan (src/iosMotion.js useMotionPlan):
 * the phone's reduce-motion switch turns all of it off (values jump to their end), Smooth and soft mode halves the times, and a
 * screen that is not in front plays nothing.
 *
 *   useCardsTimes()   the times for this render
 *   LockCircle        the lock: a breathing ring while locked, a shake after a wrong try, lock turns away + green circle + tick drawn
 *                     in + a green pulse on success, a bounce back in after an auto-lock
 *   FlipText          the number turns edge-on and back when Show / Hide changes it
 *   CopyBtn           the round Copy button; after a copy it turns green with a ring that counts down the clear delay
 *   CopyToast         the bottom note that slides up, stays, and slides away
 *   SlideRow          a list row that slides in from the right (staggered after an unlock or when new) and out when deleted
 */
import { softSpring } from './kit/softMotionCore';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useMotionPlan } from './iosMotion';
import { useTheme } from './theme';
import { usePal } from './iosMoney';
import { UiGlyph } from './uiIcons';
import { timesFor, shakeSteps, rowDelay, ROW_FROM_X } from './cardsMotionCore';
import { settle } from './kit/settle';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const PULSE_BREATH = 1.45;                    // the locked ring is drawn this many times the circle and scaled in from 0.69 (1 / 1.45), so no scale is above 1
const PULSE_OUT = 1.6;                        // the green pulse after a success: drawn 1.6 times the circle and scaled in from 0.625 (1 / 1.6)
const TICK_LENGTH = 60;                       // the tick path is about 55 long; the dash is a little longer so it fully hides at 0

/** The motion times for this render (all 0 with reduce motion or when this screen is not in front). */
export function useCardsTimes() {
  const plan = useMotionPlan();
  return timesFor(plan);
}

/* ---------- the lock ---------- */

/**
 * phase: 'locked' | 'checking' | 'success' | 'relocked'. `shakeKey` changes after a wrong try (a gentle shake); `size` is the circle.
 * Passing `onPress` makes the circle a button.
 */
export function LockCircle({ phase, shakeKey = 0, size = 112, bg, lockColor, okColor, ringColor, onPress, disabled, label }) {
  const times = useCardsTimes();
  const timesRef = useRef(times);
  timesRef.current = times;
  const pulse = useRef(new Animated.Value(0)).current;      // the breathing ring
  const lockV = useRef(new Animated.Value(1)).current;      // 1 = the lock is there, 0 = it has turned away
  const green = useRef(new Animated.Value(0)).current;      // the green circle over the white one
  const draw = useRef(new Animated.Value(0)).current;       // the tick, 0..1 (JS driver: it moves an svg prop)
  const out = useRef(new Animated.Value(0)).current;        // the pulse leaving the circle after success
  const shake = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const firstShake = useRef(true);

  // While locked the ring breathes out, again and again.
  useEffect(() => {
    if (phase !== 'locked' || !times.pulseMs) { pulse.setValue(0); return undefined; }
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: times.pulseMs, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => { loop.stop(); pulse.setValue(0); };
  }, [phase, times.pulseMs]); // eslint-disable-line react-hooks/exhaustive-deps

  // On success: the lock shrinks and turns away, the circle turns green, the tick is drawn in, one green pulse leaves.
  useEffect(() => {
    if (phase !== 'success') { lockV.setValue(1); green.setValue(0); draw.setValue(0); out.setValue(0); return undefined; }
    const t = timesRef.current;
    if (!t.animate) { lockV.setValue(0); green.setValue(1); draw.setValue(1); return undefined; }
    const a = Animated.sequence([
      Animated.parallel([
        Animated.timing(lockV, { toValue: 0, duration: t.shrinkMs, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.timing(green, { toValue: 1, duration: t.greenMs, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(draw, { toValue: 1, duration: t.drawMs, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
        Animated.timing(out, { toValue: 1, duration: t.successPulseMs, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
    ]);
    a.start();
    return () => a.stop();
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // After an auto-lock the lock bounces back in.
  useEffect(() => {
    if (phase !== 'relocked') { pop.setValue(1); return undefined; }
    const t = timesRef.current;
    if (!t.animate) return undefined;
    pop.setValue(0.4);
    const a = t.spring ? Animated.spring(pop, { toValue: 1, ...softSpring(12, 14), useNativeDriver: true }) : Animated.timing(pop, { toValue: 1, duration: t.relockMs, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // After a wrong try: a gentle shake to the side and back.
  useEffect(() => {
    if (firstShake.current) { firstShake.current = false; return undefined; }
    const steps = shakeSteps(timesRef.current);
    if (!steps.length) return undefined;
    const a = Animated.sequence(steps.map((s) => Animated.timing(shake, { toValue: s.x, duration: s.ms, useNativeDriver: true })));
    a.start();
    return () => a.stop();
  }, [shakeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const r = size / 2;
  const tickSize = size * 0.58;
  const body = (
    <Animated.View importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: shake }, { scale: pop }] }}>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -(size * PULSE_BREATH - size) / 2, top: -(size * PULSE_BREATH - size) / 2, width: size * PULSE_BREATH, height: size * PULSE_BREATH, borderRadius: (size * PULSE_BREATH) / 2, borderWidth: 3, borderColor: ringColor || lockColor,
        opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.69, 1] }) }] }} />
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -(size * PULSE_OUT - size) / 2, top: -(size * PULSE_OUT - size) / 2, width: size * PULSE_OUT, height: size * PULSE_OUT, borderRadius: (size * PULSE_OUT) / 2, borderWidth: 3, borderColor: okColor,
        opacity: out.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }), transform: [{ scale: out.interpolate({ inputRange: [0, 1], outputRange: [0.625, 1] }) }] }} />
      <View style={{ width: size, height: size, borderRadius: r, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <Animated.View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, borderRadius: r, backgroundColor: okColor, opacity: green }} />
        <Animated.View style={{ opacity: lockV, transform: [{ scale: lockV.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }, { rotate: lockV.interpolate({ inputRange: [0, 1], outputRange: ['-20deg', '0deg'] }) }] }}>
          <UiGlyph name="lock" size={size * 0.46} color={lockColor} />
        </Animated.View>
        <Svg width={tickSize} height={tickSize} viewBox="0 0 64 64" style={{ position: 'absolute' }}>
          <AnimatedPath d="M14 34 L27 47 L50 18" stroke={bg} strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={`${TICK_LENGTH}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [TICK_LENGTH, 0] })} />
        </Svg>
      </View>
    </Animated.View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>{body}</Pressable>
  );
}

/* ---------- Show / Hide ---------- */

/** A text that turns edge-on and back (rotateX) when `revealed` changes; any other change of `text` is shown at once. */
export function FlipText({ text, revealed, style, ...rest }) {
  const times = useCardsTimes();
  const timesRef = useRef(times);
  timesRef.current = times;
  const [shown, setShown] = useState(text);
  const v = useRef(new Animated.Value(0)).current;
  const prev = useRef(!!revealed);
  const textRef = useRef(text);
  textRef.current = text;
  useEffect(() => {
    const changed = prev.current !== !!revealed;
    prev.current = !!revealed;
    const t = timesRef.current;
    if (!changed || !t.animate || !t.flipHalfMs) { setShown(text); return undefined; }
    const a = Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: t.flipHalfMs, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: t.flipHalfMs, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]);
    // the number changes while it is edge-on
    const mid = setTimeout(() => setShown(textRef.current), t.flipHalfMs);
    a.start();
    return () => { clearTimeout(mid); a.stop(); v.setValue(0); setShown(textRef.current); };
  }, [text, revealed]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={{ transform: [{ perspective: 600 }, { rotateX: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }], opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.2] }) }}>
      <Text style={style} {...rest}>{shown}</Text>
    </Animated.View>
  );
}

/* ---------- Copy ---------- */

/**
 * The round Copy button. While `active` it is green with a ring that counts down `countMs` (the time the phone keeps the copied text
 * before it clears it); `at` changes with every copy so the ring starts again.
 */
export function CopyBtn({ glyph = '⧉', label, onPress, active, countMs, at }) {
  const t = useTheme();
  const K = usePal();
  const times = useCardsTimes();
  const onBar = t.ios ? t.iosTok.onBlue : t.onAccent || K.fill;
  const size = 44;
  const stroke = 3;
  const rad = (size - stroke) / 2;
  const circ = 2 * Math.PI * rad;
  const ring = useRef(new Animated.Value(0)).current;       // 0 = full ring, 1 = empty
  const fill = useRef(new Animated.Value(active ? 1 : 0)).current;
  useEffect(() => {
    if (!active) { fill.setValue(0); ring.setValue(0); return undefined; }
    if (!times.animate || !countMs) { fill.setValue(1); ring.setValue(0); return undefined; }
    ring.setValue(0);
    const a = Animated.parallel([
      Animated.timing(fill, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.timing(ring, { toValue: 1, duration: countMs, easing: Easing.linear, useNativeDriver: false }),
    ]);
    a.start();
    return () => a.stop();
  }, [active, at, countMs, times.animate]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: K.bar, opacity: pressed ? 0.6 : 1 })}>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: K.green, opacity: fill }} />
      <Text style={{ color: onBar, fontSize: t.fs(active ? 18 : 20), fontWeight: '700' }}>{active ? '✓' : glyph}</Text>
      {!!active && !!times.animate && (
        <Svg width={size} height={size} style={{ position: 'absolute' }} pointerEvents="none">
          <AnimatedCircle cx={size / 2} cy={size / 2} r={rad} stroke={onBar} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${circ} ${circ}`}
            strokeDashoffset={ring.interpolate({ inputRange: [0, 1], outputRange: [0, circ] })} rotation={-90} origin={`${size / 2}, ${size / 2}`} />
        </Svg>
      )}
    </Pressable>
  );
}

/** A note that slides up from the bottom, stays a moment and slides away (`onGone` then). Used as the card page's footer. */
export function CopyToast({ text, onGone }) {
  const t = useTheme();
  const K = usePal();
  const times = useCardsTimes();
  const timesRef = useRef(times);
  timesRef.current = times;
  const v = useRef(new Animated.Value(timesRef.current.animate ? 0 : 1)).current;
  useEffect(() => {
    const tm = timesRef.current;
    if (!tm.animate) {
      const id = setTimeout(() => onGone && onGone(), tm.toastHoldMs);
      return () => clearTimeout(id);
    }
    const a = Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: tm.toastInMs, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.delay(tm.toastHoldMs),
      Animated.timing(v, { toValue: 0, duration: tm.toastOutMs, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]);
    a.start(({ finished }) => { if (finished && onGone) onGone(); });
    return () => a.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View accessibilityLiveRegion="polite" style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }] }}>
      <View style={{ borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: K.text }}>
        <Text style={{ color: t.ios ? t.iosTok.bg : K.fill, fontSize: t.fs(14), textAlign: 'center' }}>{text}</Text>
      </View>
    </Animated.View>
  );
}

/* ---------- rows ---------- */

/**
 * A list row. `enter`: the wait in ms before it slides in from the right (>= 0), or -1 when it simply appears. `leaving` true: it slides
 * out to the right and fades, then `onGone` is called (at once when nothing may move). Decided when the row is made, not on every render.
 */
export function SlideRow({ enter = -1, leaving = false, onGone, style, children }) {
  const times = useCardsTimes();
  const timesRef = useRef(times);
  timesRef.current = times;
  const first = useRef(enter);
  const v = useRef(new Animated.Value(first.current >= 0 && times.animate ? 0 : 1)).current;
  useEffect(() => {
    if (first.current < 0 || !timesRef.current.animate) return undefined;
    const a = Animated.timing(v, { toValue: 1, duration: timesRef.current.slideMs, delay: first.current, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    return settle(a, v);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!leaving) return undefined;
    const tm = timesRef.current;
    if (!tm.animate || !tm.outMs) { const id = setTimeout(() => onGone && onGone(), 0); return () => clearTimeout(id); }
    const a = Animated.timing(v, { toValue: 0, duration: tm.outMs, easing: Easing.in(Easing.quad), useNativeDriver: true });
    a.start(({ finished }) => { if (finished && onGone) onGone(); });
    return () => a.stop();
  }, [leaving]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [ROW_FROM_X, 0] }) }] }]}>{children}</Animated.View>
  );
}

export { rowDelay };
