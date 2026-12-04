/**
 * The day bank messages are read from: three quick choices and a date picker, with the note under them.
 * `value` and `onChange` are YYYY-MM-DD (settings.smsFrom).
 */
import React, { useMemo } from 'react';
import { View, Text, Pressable } from 'react-native';
import { DateTimeField, Small } from './ui';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { useExpensesLook } from './expensesLook';
import { smsFromChoices } from './expensesStageBCore';
import { cleanSmsFrom, smsFromMs, ymdOf, SMS_FROM_DEFAULT } from './smsCapture';

const WORDS = { month: 'From this month', months3: 'From 3 months ago' };

export const smsFromText = (ymd) => new Date(smsFromMs(ymd)).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

export default function SmsFromPicker({ value, onChange }) {
  const t = useTheme();
  const L = useExpensesLook();
  const cur = cleanSmsFrom(value);
  const choices = useMemo(() => smsFromChoices(new Date(), SMS_FROM_DEFAULT), []);
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        {choices.map((c) => {
          const on = cur === c.ymd;
          const label = c.key === 'standard' ? trf('From {date}', { date: smsFromText(c.ymd) }) : tr(WORDS[c.key]);
          return (
            <Pressable key={c.key} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => onChange(c.ymd)}
              style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 99, justifyContent: 'center', backgroundColor: on ? L.primary : L.chip }}>
              <Text style={{ color: on ? L.onPrimary : L.ink, fontSize: t.fs(13.5), fontWeight: '700' }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <DateTimeField mode="date" label={tr('Pick a date…')} value={new Date(smsFromMs(cur)).toISOString()} maximumDate={new Date()} onChange={(iso) => iso && onChange(ymdOf(new Date(iso)))} />
      <Small style={{ marginBottom: 6 }}>{trf('Only messages dated on or after {date} are read. Older ones are ignored, and a message is never added twice.', { date: smsFromText(cur) })}</Small>
    </View>
  );
}
