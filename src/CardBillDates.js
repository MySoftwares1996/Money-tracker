import React from 'react';
import { View, Text } from 'react-native';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { usePal } from './iosMoney';
import { IosGroup, IosRow } from './iosKit';
import { cardDates, ordinal, hasDates } from './cardPlanCore';

/** "15 Nov" (with the year when it is not this year). */
export function fmtDay(d, now = new Date()) {
  const same = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString([], same ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "today", "tomorrow", "in 6 days". */
export const whenWords = (n) => (n <= 0 ? tr('today') : n === 1 ? tr('tomorrow') : trf('in {n} days', { n }));

/** A day number as a row value: "15th" or "Not set". */
export const dayWord = (n) => (n ? tr(ordinal(n)) : tr('Not set'));

function DateTile({ label, date, days, K, group, t }) {
  return (
    <View accessible accessibilityLabel={`${tr(label)}, ${fmtDay(date)}, ${whenWords(days)}`} style={{ flex: 1, minWidth: 0, backgroundColor: group, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14 }}>
      <Text numberOfLines={1} style={{ color: K.dim, fontSize: t.fs(12.5) }}>{tr(label)}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: K.text, fontSize: t.fs(24), fontWeight: '700', marginVertical: 2 }}>{fmtDay(date)}</Text>
      <Text numberOfLines={1} style={{ color: K.green, fontSize: t.fs(12.5) }}>{whenWords(days)}</Text>
    </View>
  );
}

/**
 * The bill dates of one credit card on its page: the next statement and the next due date, the two day settings (tap to change) and what a
 * purchase now or after the statement means. Only the two day numbers are used: nothing here is read from, or sent to, any other tool.
 */
export default function BillDates({ card, onStatement, onDue, today = new Date() }) {
  const t = useTheme();
  const K = usePal();
  const group = t.ios ? t.iosTok.group : t.surface;
  if (!card || card.type !== 'credit') return null;
  const d = hasDates(card) ? cardDates(card, today) : null;
  return (
    <View style={{ marginBottom: 10 }}>
      {d && (
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
          <DateTile label="Next statement" date={d.statement} days={d.daysToStatement} K={K} group={group} t={t} />
          <DateTile label="Next due date" date={d.dueNext} days={d.daysToDueNext} K={K} group={group} t={t} />
        </View>
      )}
      <IosGroup>
        <IosRow title="Statement day each month" value={dayWord(card.statementDay)} onPress={onStatement} chevron />
        <IosRow title="Due day each month" value={dayWord(card.dueDay)} onPress={onDue} chevron />
      </IosGroup>
      {d && (
        <View style={{ backgroundColor: group, borderRadius: 16, padding: 14, marginTop: 10 }}>
          <Text style={{ color: K.text, fontSize: t.fs(14), fontWeight: '700', marginBottom: 8 }}>{tr('If you spend…')}</Text>
          <Text style={{ color: K.text, fontSize: t.fs(13.5), marginBottom: 4 }}>
            {trf('Today to {statement}: pay by {due} ({n} days free)', { statement: fmtDay(d.statement, today), due: fmtDay(d.until.due, today), n: d.until.days })}
          </Text>
          <Text style={{ color: K.text, fontSize: t.fs(13.5) }}>
            {trf('After {statement}: pay by {due} (up to {n} days free)', { statement: fmtDay(d.statement, today), due: fmtDay(d.after.due, today), n: d.after.days })}
          </Text>
        </View>
      )}
    </View>
  );
}
