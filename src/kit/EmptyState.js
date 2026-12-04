/**
 * An empty list: a floating icon (still with reduce motion), one sentence, one action.
 *
 *   <EmptyState icon="🗒️" title="No tasks yet" body="Add your first task and it appears here" actionLabel="Add task" onAction={...} />
 * `icon` is an emoji or any node. The action button fades up after the icon has settled.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { tr } from '../i18n';
import { useKitPlan } from './useKitPlan';
import { FLOAT_MS, DUR } from './tokens';

export default function EmptyState({ icon = '🗒️', title, body, actionLabel, onAction, style }) {
  const t = useTheme();
  const k = t.iosTok;
  const plan = useKitPlan();
  const drift = useRef(new Animated.Value(0)).current;
  const cta = useRef(new Animated.Value(plan.animate ? 0 : 1)).current;
  useEffect(() => {
    if (!plan.animate) { drift.setValue(0); cta.setValue(1); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(drift, { toValue: 1, duration: FLOAT_MS / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(drift, { toValue: 0, duration: FLOAT_MS / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    const a = Animated.timing(cta, { toValue: 1, duration: DUR.slow, delay: DUR.slow, useNativeDriver: true });
    a.start();
    return () => { loop.stop(); a.stop(); };
  }, [plan.animate]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View accessible accessibilityRole="summary" style={[{ alignItems: 'center', paddingVertical: 48, paddingHorizontal: 32 }, style]}>
      <Animated.View importantForAccessibility="no-hide-descendants" style={{ transform: [{ translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }, { rotate: drift.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '4deg'] }) }] }}>
        {typeof icon === 'string' ? <Text style={{ fontSize: t.fs(64) }}>{icon}</Text> : icon}
      </Animated.View>
      {!!title && <Text style={{ color: k.label, fontSize: t.fs(20), fontWeight: '700', marginTop: 14, textAlign: 'center' }}>{tr(title)}</Text>}
      {!!body && <Text style={{ color: k.secondary, fontSize: t.fs(14), marginTop: 6, textAlign: 'center' }}>{tr(body)}</Text>}
      {!!actionLabel && !!onAction && (
        <Animated.View style={{ opacity: cta, transform: [{ translateY: cta.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }], marginTop: 18 }}>
          <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8} style={({ pressed }) => ({ backgroundColor: k.blue, borderRadius: 99, paddingVertical: 10, paddingHorizontal: 22, opacity: pressed ? 0.8 : 1 })}>
            <Text style={{ color: k.onBlue, fontSize: t.fs(15), fontWeight: '600' }}>{tr(actionLabel)}</Text>
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}
