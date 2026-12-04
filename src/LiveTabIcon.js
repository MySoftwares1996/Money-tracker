/**
 * A bottom-bar icon that lives: when its tab is the chosen one it plays its own motion (src/tabMotionCore.js: Home hops, Work's
 * clipboard tilts, Money's line climbs, Health's heart beats, the Tools grid turns, Settings' gear spins) and keeps repeating a
 * small version of it while it stays chosen. Only native-driven transforms, so it costs nothing on the JS thread. With reduce motion,
 * Smooth and soft mode (src/iosMotion.js useMotionPlan) or a tab that is not chosen, it stands still.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import TabIcon from './tabIcons';
import { useMotionPlan } from './iosMotion';
import { motionOf, frameInput } from './tabMotionCore';

export default function LiveTabIcon({ name, color, size, on }) {
  const plan = useMotionPlan();
  const spec = motionOf(name);
  const v = useRef(new Animated.Value(0)).current;
  const animate = !!on && !!plan.animate;
  useEffect(() => {
    if (!animate) { v.setValue(0); return undefined; }
    const once = () => Animated.timing(v, { toValue: 1, duration: spec.ms, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    v.setValue(0);
    const run = Animated.sequence([
      once(),
      spec.every > 0 ? Animated.loop(Animated.sequence([Animated.delay(spec.every), Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }), once()])) : Animated.delay(0),
    ]);
    run.start();
    return () => { run.stop(); v.setValue(0); };
  }, [animate, name]); // eslint-disable-line react-hooks/exhaustive-deps
  const transform = useMemo(() => {
    const at = (prop, out) => v.interpolate({ inputRange: frameInput(out.length), outputRange: out });
    const list = [];
    if (spec.ty) list.push({ translateY: at('ty', spec.ty) });
    if (spec.tx) list.push({ translateX: at('tx', spec.tx) });
    if (spec.rot) list.push({ rotate: at('rot', spec.rot.map((d) => `${d}deg`)) });
    if (spec.sc) list.push({ scale: at('sc', spec.sc) });
    return list;
  }, [v, name]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={{ transform }}>
      <TabIcon name={name} color={color} size={size} active={!!on} />
    </Animated.View>
  );
}
