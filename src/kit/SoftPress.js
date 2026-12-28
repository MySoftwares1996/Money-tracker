/**
 * The soft touch used on cards and rows across the app (Soft pass). Under the finger the content eases down a little (SOFT_PRESS in
 * tokens.js: to 98% and 90% brightness over 140 ms) and springs back when it is let go; a row can instead show its grey highlight,
 * which fades in and out rather than flashing. With reduce motion nothing moves and the highlight simply shows while pressed.
 *
 *   <SoftPress onPress style={layout}>...</SoftPress>                          a card: dips and dims
 *   <SoftPress onPress highlight={k.pressed} scale={1}>...</SoftPress>         a row in a group: the highlight fades in
 * `style` may be a function of { pressed } like Pressable's. Every other prop goes to the Pressable.
 */
import { softSpring } from './softMotionCore';
import React, { useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet } from 'react-native';
import { useReduceMotion } from '../iosMotion';
import { SOFT_PRESS } from './tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export default function SoftPress({ children, style, scale = SOFT_PRESS.scale, dim = SOFT_PRESS.dim, highlight, onPressIn, onPressOut, disabled, ...rest }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;      // 0 at rest .. 1 fully pressed
  const [pressed, setPressed] = useState(false);
  const moves = !reduce && !disabled;
  const go = (to) => {
    if (!moves) { v.setValue(0); return; }
    if (to) Animated.timing(v, { toValue: 1, duration: SOFT_PRESS.inMs, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    else Animated.spring(v, { toValue: 0, ...softSpring(16, 6), useNativeDriver: true }).start();
  };
  const base = typeof style === 'function' ? style({ pressed }) : style;
  const baseOpacity = (StyleSheet.flatten(base) || {}).opacity;
  const op = baseOpacity == null ? 1 : baseOpacity;      // a row drawn faded (opacity 0.8) stays faded, and dims from there
  const anim = moves ? {
    opacity: highlight ? op : v.interpolate({ inputRange: [0, 1], outputRange: [op, op * dim], extrapolate: 'clamp' }),
    transform: scale < 1 ? [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }) }] : [],
  } : null;
  return (
    <AnimatedPressable {...rest} disabled={disabled} style={[base, anim]}
      onPressIn={(e) => { setPressed(true); go(1); if (onPressIn) onPressIn(e); }}
      onPressOut={(e) => { setPressed(false); go(0); if (onPressOut) onPressOut(e); }}>
      {(state) => (
        <>
          {!!highlight && (
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: highlight, opacity: moves ? v : (state.pressed ? 1 : 0) }]} />
          )}
          {typeof children === 'function' ? children(state) : children}
        </>
      )}
    </AnimatedPressable>
  );
}
