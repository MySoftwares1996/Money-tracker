import { useEffect, useState } from 'react';
import { openJump } from '../../shell/jump';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import TabIcon from './TabIcon';

/** The five bottom tabs. Property, EPFO and other investments live under More. */
export const TABS = [
  { id: 'home', label: 'Home', icon: 'dashboard' },
  { id: 'stocks', label: 'Stocks', icon: 'stocks' },
  { id: 'funds', label: 'Funds', icon: 'funds' },
  { id: 'gold', label: 'Gold', icon: 'gold' },
  { id: 'more', label: 'More', icon: 'others' },
];

/** True while the on-screen keyboard is open. */
export function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return visible;
}

export default function BottomTabBar({ tab, onChange, onHome }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardVisible();
  if (keyboard) return null;
  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 10) }}>
      <View accessibilityRole="tablist" style={[styles.bar, { backgroundColor: t.surface, shadowColor: '#0f172a' }]}>
        {onHome ? (
          <Pressable onPress={onHome} onLongPress={openJump} accessibilityRole="button" accessibilityLabel="Dashboard" accessibilityHint="Hold to jump to another section" style={({ pressed }) => [styles.item, { opacity: pressed ? 0.6 : 1 }]}>
            <TabIcon name="appHome" color={t.muted} size={23} />
          </Pressable>
        ) : null}
        {TABS.map((x) => {
          const active = x.id === tab;
          const color = active ? t.accent : t.muted;
          return (
            <Pressable
              key={x.id}
              onPress={() => onChange(x.id)}
              accessibilityRole="tab"
              accessibilityLabel={x.label}
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [styles.item, active && { backgroundColor: t.accentSoft, paddingHorizontal: 14 }, { opacity: pressed ? 0.6 : 1 }]}
            >
              <TabIcon name={x.icon} color={color} size={23} />
              {active ? <Text numberOfLines={1} style={{ color, fontSize: 14, fontWeight: '700', marginLeft: 6 }}>{x.label}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 62, borderRadius: 31, paddingHorizontal: 8, elevation: 8, shadowOpacity: 0.14, shadowRadius: 14, shadowOffset: { width: 0, height: 5 } },
  item: { height: 46, minWidth: 46, borderRadius: 23, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
});
