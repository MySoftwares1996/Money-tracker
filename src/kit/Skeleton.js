/**
 * Placeholders while data loads. They appear only if loading takes more than 150 ms (a fast load never flashes grey), and shimmer;
 * with reduce motion they are plain grey blocks.
 *
 *   <Skeleton height={48} width="80%" radius={12} />       one block
 *   <ShimmerRow />                                          a row: icon block + two lines
 *   <SkeletonList rows={4} loading={!ready}>{content}</SkeletonList>   shows `content` once `loading` is false
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useTheme } from '../theme';
import { useKitPlan } from './useKitPlan';
import { SKELETON_DELAY_MS, SHIMMER_MS, DUR } from './tokens';

function useAfterDelay(ms) {
  const [on, setOn] = useState(false);
  useEffect(() => { const id = setTimeout(() => setOn(true), ms); return () => clearTimeout(id); }, [ms]);
  return on;
}

export function Skeleton({ height = 16, width = '100%', radius = 10, style }) {
  const t = useTheme();
  const plan = useKitPlan();
  const shown = useAfterDelay(SKELETON_DELAY_MS);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!shown || !plan.animate) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: SHIMMER_MS / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: SHIMMER_MS / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [shown, plan.animate]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown) return <View style={[{ height, width, borderRadius: radius }, style]} />;
  return (
    <Animated.View importantForAccessibility="no-hide-descendants" style={[{ height, width, borderRadius: radius, backgroundColor: t.iosTok.fill, opacity: plan.animate ? v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.55] }) : 1 }, style]} />
  );
}

export function ShimmerRow({ style }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 }, style]}>
      <Skeleton height={28} width={28} radius={14} />
      <View style={{ flex: 1, gap: 8 }}><Skeleton height={14} width="70%" /><Skeleton height={11} width="40%" /></View>
    </View>
  );
}

export function SkeletonList({ rows = 4, loading, children, style }) {
  const t = useTheme();
  if (!loading) return children || null;
  return (
    <View accessible accessibilityLabel="Loading" style={[{ backgroundColor: t.iosTok.group, borderRadius: 12, overflow: 'hidden' }, style]}>
      {Array.from({ length: rows }).map((_, i) => <ShimmerRow key={i} />)}
    </View>
  );
}
