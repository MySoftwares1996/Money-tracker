/**
 * Two small motions, played from src/barMotionCore.js with React Native's own Animated (no extra module, so it goes out as an update).
 * Every piece first asks the iOS motion plan (src/iosMotion.js useMotionPlan): reduce motion is on -> nothing moves and values are final
 * at once; Smooth and soft mode -> short plain changes, no pulse; the screen is not in front -> nothing runs.
 *
 *   PulseDot   a dot sending out a soft pulse again and again
 *   GrowBar    a bar that grows from the left (or a column from the bottom) in its turn once it is in view; a live one pulses
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useMotionPlan } from './iosMotion';
import { timesFor, barDelay } from './barMotionCore';

const DOT_REACH = 2.8;                        // the pulse ends this many times the dot's size

/** The motion times for this render (all 0 with reduce motion or when this screen is not in front). */
function useBarTimes() {
  return timesFor(useMotionPlan());
}

export function PulseDot({ on, color, size = 8 }) {
  const times = useBarTimes();
  const p = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on || !times.dotMs) { p.setValue(0); return undefined; }
    const loop = Animated.loop(Animated.timing(p, { toValue: 1, duration: times.dotMs, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => { loop.stop(); p.setValue(0); };
  }, [on, times.dotMs]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {on && times.dotMs > 0 && (
        // Drawn DOT_REACH times the dot and scaled in from 0.36 (1 / 2.8), so nothing is ever scaled above 1.
        <Animated.View pointerEvents="none" style={{ position: 'absolute', width: size * DOT_REACH, height: size * DOT_REACH, borderRadius: (size * DOT_REACH) / 2, backgroundColor: color,
          opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }), transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.36, 1] }) }] }} />
      )}
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

/** A bar that fills from the left, or with `vertical` a column that fills from the bottom. */
export function GrowBar({ share, color, track, index = 0, live = false, height = 6, play = true, vertical = false, radius }) {
  const times = useBarTimes();
  const made = useRef(null);
  if (made.current === null) made.current = { delay: barDelay(index, times), ms: times.barMs };
  const s = Math.max(0, Math.min(1, Number(share) || 0));
  const grow = useRef(new Animated.Value(made.current.delay < 0 ? s : 0)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const started = useRef(made.current.delay < 0);      // no motion: it is already where it belongs
  useEffect(() => {
    if (!started.current) {
      if (!play) return undefined;                       // still below the fold: wait, empty
      started.current = true;
      const { delay, ms } = made.current;
      const a = Animated.timing(grow, { toValue: s, duration: ms, delay, easing: Easing.out(Easing.cubic), useNativeDriver: false });
      a.start();
      return () => a.stop();
    }
    if (!times.barMs) { grow.setValue(s); return undefined; }
    const a = Animated.timing(grow, { toValue: s, duration: times.barMs, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [s, play]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!live || !times.lively) { pulse.setValue(1); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.55, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
    ]));
    loop.start();
    return () => { loop.stop(); pulse.setValue(1); };
  }, [live, times.lively]); // eslint-disable-line react-hooks/exhaustive-deps
  // `vertical`: a column `height` tall that fills from the bottom ; otherwise a bar that fills from the left.
  if (vertical) {
    const r = radius == null ? 6 : radius;
    return (
      <View style={{ height, borderRadius: r, backgroundColor: track, overflow: 'hidden', justifyContent: 'flex-end' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Animated.View style={{ width: '100%', borderRadius: r, backgroundColor: color, opacity: pulse, height: grow.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
      </View>
    );
  }
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={{ height, borderRadius: height / 2, backgroundColor: color, opacity: pulse, width: grow.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}
