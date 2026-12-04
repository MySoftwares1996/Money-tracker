/**
 * Daily Expenses > Reminders: the daily review (switch and time), repeating expenses, and a nudge when bank messages wait. The facts come from reminderFacts in src/expensesStageBCore.js.
 */
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { GlassSwitch as Switch } from './glass';
import { Sheet } from './ui';
import { useTheme } from './theme';
import { inr } from './store';
import { tr, trf } from './i18n';
import { useExpensesLook, LookCard } from './expensesLook';
import { reminderFacts, timeWords } from './expensesStageBCore';

const TIMES = ['19:00', '20:00', '21:00', '22:00', '23:00'];

export default function RemindersPage({ visible, onClose, review, onReview, unreviewed = 0, repeatCount = 0, onRepeating, onMessages }) {
  const t = useTheme();
  const L = useExpensesLook();
  const f = reminderFacts({ review, unreviewed, repeatCount });
  const link = (label, sub, onPress) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}. ${sub}`} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700' }}>{label}</Text>
        <Text style={{ color: L.secondary, fontSize: t.fs(12.5) }}>{sub}</Text>
      </View>
      <Text style={{ color: L.secondary, fontSize: t.fs(20) }}>›</Text>
    </Pressable>
  );
  return (
    <Sheet visible={visible} onClose={onClose} title="Reminders" full>
      <LookCard>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 58 }}>
          <View style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
            <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700' }}>{tr('Remind me to review the day')}</Text>
            <Text style={{ color: L.secondary, fontSize: t.fs(12.5) }}>{f.reviewOn ? trf('Every day at {time}', { time: timeWords(f.reviewTime) }) : tr('Off')}</Text>
          </View>
          <Switch accessibilityLabel={tr('Remind me to review the day')} value={f.reviewOn} onValueChange={(v) => onReview({ enabled: v })} />
        </View>
        {f.reviewOn && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 }}>
            {TIMES.map((tm) => {
              const on = f.reviewTime === tm;
              return (
                <Pressable key={tm} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={timeWords(tm)} onPress={() => onReview({ time: tm })}
                  style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 99, justifyContent: 'center', backgroundColor: on ? L.primary : L.chip }}>
                  <Text style={{ color: on ? L.onPrimary : L.ink, fontSize: t.fs(13.5), fontWeight: '700' }}>{timeWords(tm)}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </LookCard>
      <LookCard>{link(tr('Repeating expenses'), f.repeatCount ? trf('{n} set up', { n: f.repeatCount }) : tr('Rent, EMIs and subscriptions added by themselves'), onRepeating)}</LookCard>
      {f.smsWaiting > 0 && <LookCard>{link(tr('Bank messages to review'), trf('{n} waiting for a check', { n: f.smsWaiting }), onMessages)}</LookCard>}
    </Sheet>
  );
}
