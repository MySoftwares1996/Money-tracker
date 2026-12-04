/**
 * "It worked": a green circle springs in, a white check mark is drawn in, one ring leaves the circle, and an optional line says what
 * happened. With reduce motion the finished mark is simply there.
 *
 *   <SuccessCheck size={96} caption="Saved" />                        the mark on its own (play it when it mounts)
 *   <SuccessOverlay visible caption="Task saved" onDone={() => ...} />  a dimmed overlay over the screen; closes itself after 1.2 s and calls onDone
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, Text, View, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../theme';
import { tr } from '../i18n';
import { useKitPlan } from './useKitPlan';
import { SPRING, SUCCESS_CHECK_MS, SUCCESS_RING_MS, SUCCESS_MS } from './tokens';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK_LEN = 60;

export function SuccessCheck({ size = 96, caption, subcaption, color }) {
  const t = useTheme();
  const k = t.iosTok;
  const plan = useKitPlan();
  const fill = color || k.green;
  const pop = useRef(new Animated.Value(plan.animate ? 0.3 : 1)).current;
  const draw = useRef(new Animated.Value(plan.animate ? 0 : 1)).current;
  const ring = useRef(new Animated.Value(plan.animate ? 0 : 1)).current;
  useEffect(() => {
    if (!plan.animate) return undefined;
    const a = Animated.sequence([
      plan.spring ? Animated.spring(pop, { toValue: 1, ...SPRING.soft, useNativeDriver: true }) : Animated.timing(pop, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(draw, { toValue: 1, duration: SUCCESS_CHECK_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
        Animated.timing(ring, { toValue: 1, duration: SUCCESS_RING_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
    ]);
    a.start();
    return () => a.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tick = size * 0.58;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={caption ? tr(caption) : tr('Done')} style={{ alignItems: 'center' }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View pointerEvents="none" style={{ position: 'absolute', width: size * 1.6, height: size * 1.6, borderRadius: size * 0.8, borderWidth: 3, borderColor: fill,
          opacity: ring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.6, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.625, 1] }) }] }} />
        <Animated.View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fill, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pop }] }}>
          <Svg width={tick} height={tick} viewBox="0 0 64 64">
            <AnimatedPath d="M14 34 L27 47 L50 18" stroke={k.onBlue} strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round"
              strokeDasharray={`${CHECK_LEN}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [CHECK_LEN, 0] })} />
          </Svg>
        </Animated.View>
      </View>
      {!!caption && <Text style={{ color: k.label, fontSize: t.fs(20), fontWeight: '700', marginTop: 16, textAlign: 'center' }}>{tr(caption)}</Text>}
      {!!subcaption && <Text style={{ color: k.secondary, fontSize: t.fs(14), marginTop: 4, textAlign: 'center' }}>{tr(subcaption)}</Text>}
    </View>
  );
}

export function SuccessOverlay({ visible, caption, subcaption, onDone, ms = SUCCESS_MS }) {
  const t = useTheme();
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!visible) return undefined;
    const id = setTimeout(() => { done.current && done.current(); }, ms);
    return () => clearTimeout(id);
  }, [visible, ms]);
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => done.current && done.current()}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: t.glass ? t.glass.scrim : 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' }]}>
        <View style={{ backgroundColor: t.iosTok.group, borderRadius: 22, paddingVertical: 28, paddingHorizontal: 36, alignItems: 'center', minWidth: 220 }}>
          <SuccessCheck caption={caption} subcaption={subcaption} />
        </View>
      </View>
    </Modal>
  );
}
