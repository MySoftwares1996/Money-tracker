import { Pressable, ScrollView, Text } from 'react-native';
import { useTheme } from '../theme';
import { TABS } from './BottomTabBar';

/** The five parts of the Investment Tracker (Home, Stocks, Funds, Gold, More) as a row of small chips at the top of the page. */
export default function TabChips({ tab, onChange }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 16, paddingVertical: 6 }} keyboardShouldPersistTaps="handled">
      {TABS.map((x) => {
        const on = x.id === tab;
        return (
          <Pressable key={x.id} onPress={() => onChange(x.id)} accessibilityRole="tab" accessibilityLabel={x.label} accessibilityState={{ selected: on }} hitSlop={{ top: 7, bottom: 7 }}
            style={{ height: 30, paddingHorizontal: 12, borderRadius: 99, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.accentSoft : t.surface }}>
            <Text style={{ color: on ? t.accent : t.muted, fontSize: 13, fontWeight: on ? '700' : '600' }}>{x.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
