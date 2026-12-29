/**
 * Daily Expenses > Transactions (iOS look): the page title with the month dropdown, three round buttons (bank messages,
 * filter, export) and the Transactions | Categories | Merchants strip. The search lives inside the filter sheet.
 */
import { Chip, ChipRow } from './kit/Chip';
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTheme } from './theme';
import { tr } from './i18n';
import { useExpensesLook, RoundIconButton } from './expensesLook';

export const TXN_TABS = [['txns', 'Transactions'], ['cats', 'Categories'], ['merchants', 'Merchants']];

/** Tabs inside a page (People / Groups, a merchant's tabs...) as small chips (the owner's rule; it was a wide grey segmented bar). */
export function LookTabStrip({ tabs = TXN_TABS, value, onChange }) {
  return (
    <View accessibilityRole="tablist" style={{ marginBottom: 14 }}>
      <ChipRow wrap>
        {tabs.map(([key, label]) => <Chip key={key} label={label} selected={value === key} onPress={() => onChange(key)} />)}
      </ChipRow>
    </View>
  );
}

/** Title + month dropdown on the left, the round buttons on the right. */
export default function TxnTopHeader({ monthText, onMonth, messages = 0, onMessages, filters = 0, onFilter, onExport }) {
  const t = useTheme();
  const L = useExpensesLook();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
      <View style={{ flexShrink: 1, minWidth: 0, marginRight: 8 }}>
        <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: L.ink, fontSize: t.fs(22), fontWeight: '800' }}>{tr('All transactions')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Choose month')}: ${monthText}`} onPress={onMonth} hitSlop={6} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text numberOfLines={1} style={{ color: L.blue, fontSize: t.fs(15), fontWeight: '700' }}>{`${monthText} ▾`}</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View>
          <RoundIconButton glyph="✉" label={messages ? `${tr('Bank messages to review')}: ${messages}` : tr('Paste a message')} onPress={onMessages} active={messages > 0} />
        </View>
        <RoundIconButton glyph="⛛" label={filters ? `${tr('Filter and sort')}: ${filters}` : tr('Filter and sort')} onPress={onFilter} active={filters > 0} />
        <RoundIconButton glyph="⬇" label={tr('Export CSV')} onPress={onExport} />
      </View>
    </View>
  );
}
