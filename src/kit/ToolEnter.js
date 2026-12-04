/**
 * A tool's content settles in when the screen opens: a short fade and a grow from 96 %. (The native stack can only fade or slide, so the
 * grow lives here: wrap the root of a tool's screen in <ToolEnter>.) Plays once per mount; never with reduce motion.
 *
 *   <ToolEnter style={{ flex: 1 }}>...the screen...</ToolEnter>
 *   toolTransition(t)   the stack options for tool screens: { animation, animationDuration }
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import { useKitPlan } from './useKitPlan';
import { TOOL_ENTER_MS } from './tokens';
import { settle } from './settle';

export { toolTransition } from './kitCore';

export default function ToolEnter({ children, style }) {
  const plan = useKitPlan();
  const v = useRef(new Animated.Value(plan.animate ? 0 : 1)).current;
  useEffect(() => {
    if (!plan.animate) return undefined;
    const a = Animated.timing(v, { toValue: 1, duration: plan.smooth ? 160 : TOOL_ENTER_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    return settle(a, v);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }]}>
      {children}
    </Animated.View>
  );
}
