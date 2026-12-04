/**
 * Rows that rise in 45 ms apart, the first ten only, once per mount (a row that is made later, by scrolling or by a new item, is just
 * there; pass `play` to make a new row rise on its own).
 *
 *   <StaggerItem index={i} play style>   one row wrapper
 *   <StaggerList data renderItem keyExtractor style />   maps `data` (not virtualised: use it for up to a few dozen rows)
 *   useStagger(index, { play })          { delay } -1 when the row must not animate, for a row you animate yourself
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useKitPlan } from './useKitPlan';
import { rowDelay } from './kitCore';
import { DUR, RISE_PX } from './tokens';
import { settle } from './settle';

export function useStagger(index, { play = true } = {}) {
  const plan = useKitPlan();
  const first = useRef(null);
  if (first.current === null) first.current = { delay: play ? rowDelay(index, plan) : -1, smooth: plan.smooth };
  return first.current;
}

export function StaggerItem({ index, play = true, style, children }) {
  const { delay, smooth } = useStagger(index, { play });
  const v = useRef(new Animated.Value(delay < 0 ? 1 : 0)).current;
  useEffect(() => {
    if (delay < 0) return undefined;
    const a = Animated.timing(v, { toValue: 1, duration: smooth ? DUR.base - 40 : DUR.base + 40, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    return settle(a, v);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (delay < 0) return <View style={style}>{children}</View>;
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [smooth ? 10 : RISE_PX, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

export function StaggerList({ data = [], renderItem, keyExtractor, style, itemStyle }) {
  return (
    <View style={style}>
      {data.map((item, i) => (
        <StaggerItem key={keyExtractor ? keyExtractor(item, i) : i} index={i} style={itemStyle}>{renderItem(item, i)}</StaggerItem>
      ))}
    </View>
  );
}
