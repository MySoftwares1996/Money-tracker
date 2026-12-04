/** Pieces of Daily Expenses' own top row (iOS look): the ‹ that leaves the tool and the short month label of the switcher. */
import React from 'react';
import { Text, Pressable } from 'react-native';
import { useTheme } from './theme';
import { tr } from './i18n';
import { ALL_MONTHS } from './expenseFilter';

/** "Nov 2026" for a month key ('2026-11'); "All" for every month. */
export function shortPeriod(mk) {
  if (mk === ALL_MONTHS) return tr('All months');
  const m = /^(\d{4})-(\d{2})$/.exec(String(mk || ''));
  if (!m) return String(mk || '');
  return new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleDateString([], { month: 'short', year: 'numeric' });
}

/** The big ‹ at the left of the title; goes back to wherever the tool was opened from. */
export function ExpensesBack({ onPress }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tr('Back')} onPress={onPress} hitSlop={10} style={{ minWidth: 32, minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: t.iosTok.blue, fontSize: t.fs(34), lineHeight: t.fs(38), marginTop: -2 }}>‹</Text>
    </Pressable>
  );
}
