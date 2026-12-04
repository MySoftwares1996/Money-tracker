import React, { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useTheme, blend } from './theme';
import { tr, trf } from './i18n';
import { usePal } from './iosMoney';
import { Sheet, Small, Field, DateTimeField } from './ui';
import { toneOfCard } from './cardParts';
import { rankCards, bestStartAfter, topCards, bankNames } from './cardPlanCore';
import { inr } from './storeCore';
import { fmtDay } from './CardBillDates';

/**
 * "Which card to use": your credit cards ranked by the days between a purchase and the day its money is due, for today and for a day you
 * plan a purchase. Only each card's statement day and due day are used. Nothing is read from Daily Expenses and nothing is saved.
 */
export default function Which({ visible, onClose, cards, onOpenCard }) {
  const t = useTheme();
  const K = usePal();
  const group = t.ios ? t.iosTok.group : t.surface;
  const today = useMemo(() => new Date(), [visible]); // eslint-disable-line react-hooks/exhaustive-deps -- fresh each time it opens
  const [planAt, setPlanAt] = useState(null);
  const [amount, setAmount] = useState('');
  const now = useMemo(() => rankCards(cards, today), [cards, today]);
  const later = useMemo(() => bestStartAfter(cards, today), [cards, today]);
  const planned = useMemo(() => (planAt ? rankCards(cards, new Date(planAt)).ranked[0] || null : null), [cards, planAt]);
  const money = Number(String(amount).replace(/[^0-9.]/g, '')) || 0;
  const top = now.ranked.length ? Math.max(...now.ranked.map((x) => x.days), 1) : 1;
  const best = now.ranked[0];
  const tops = topCards(now.ranked);                                  // every card tied for the most days is highlighted
  const isTop = (x) => tops.some((y) => y.card === x.card);
  const blue = t.ios ? t.iosTok.blue : K.bar;
  const tip = (bg, fg, children) => <View style={{ backgroundColor: bg, borderRadius: 14, padding: 12, marginTop: 4, marginBottom: 6 }}><Text style={{ color: fg, fontSize: t.fs(13.5) }}>{children}</Text></View>;

  return (
    <Sheet visible={visible} onClose={onClose} title="Which card to use" full>
      {now.ranked.length === 0 ? (
        <Small style={{ marginBottom: 12 }}>{tr('Add the statement day and the due day to a credit card to compare your cards.')}</Small>
      ) : (
        <View>
          <Text accessibilityRole="header" style={{ color: K.dim, fontSize: t.fs(12), textTransform: 'uppercase', marginBottom: 6 }}>{trf('If you spend today ({date})', { date: fmtDay(today, today) })}</Text>
          {now.ranked.map((x, i) => (
            <View key={x.card.id || x.card.number} accessible accessibilityLabel={trf('{n}: {card}, pay by {due}, {days} days', { n: i + 1, card: x.card.bank, due: fmtDay(x.due, today), days: x.days })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: group, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 9, borderWidth: isTop(x) ? 2 : 0, borderColor: K.green }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: isTop(x) ? K.green : K.fill }}>
                <Text style={{ color: isTop(x) ? (t.ios ? t.iosTok.onBlue : K.text) : K.text, fontSize: t.fs(14), fontWeight: '700' }}>{i + 1}</Text>
              </View>
              <View style={{ width: 50, height: 32, borderRadius: 6, backgroundColor: toneOfCard(x.card) }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: K.text, fontSize: t.fs(16), fontWeight: '600' }}>{x.card.bank}</Text>
                <Text numberOfLines={1} style={{ color: K.dim, fontSize: t.fs(12.5) }}>{trf('Pay by {due} · statement {statement}', { due: fmtDay(x.due, today), statement: fmtDay(x.statement, today) })}</Text>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: K.fill, marginTop: 6, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.round((x.days / top) * 100)}%`, height: 8, backgroundColor: K.green }} />
                </View>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: K.green, fontSize: t.fs(22), fontWeight: '700' }}>{x.days}</Text>
                <Text style={{ color: K.dim, fontSize: t.fs(12) }}>{tr('days')}</Text>
              </View>
            </View>
          ))}
          {best && (tops.length > 1
            ? tip(blend(K.green, 0.14, group), K.text, trf('Today, use {card}: each gives you {n} days before the money is due.', { card: bankNames(tops), n: best.days }))
            : tip(blend(K.green, 0.14, group), K.text, trf('Today, use {card}: this spend is billed on {statement} and due on {due}.', { card: best.card.bank, statement: fmtDay(best.statement, today), due: fmtDay(best.due, today) })))}
          {later && tip(blend(K.green, 0.14, group), K.text, trf('From {date}, {card} gives you the most days ({n}).', { date: fmtDay(later.date, today), card: bankNames(later.tops), n: later.item.days }))}
        </View>
      )}

      {now.ranked.length > 0 && (
        <View>
          <Text accessibilityRole="header" style={{ color: K.dim, fontSize: t.fs(12), textTransform: 'uppercase', marginTop: 10, marginBottom: 6 }}>{tr('Plan a purchase')}</Text>
          <Field label="Amount (optional)" value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" />
          <DateTimeField label={tr('On date')} mode="date" value={planAt} onChange={(v) => setPlanAt(v ? new Date(v).toISOString() : null)} placeholder="Pick a date" clearable />
          {planned && tip(blend(blue, 0.12, group), K.text, trf('On {date} the best card is {card}: billed {statement}, due {due} ({n} days).', { date: fmtDay(new Date(planAt), today), card: planned.card.bank, statement: fmtDay(planned.statement, today), due: fmtDay(planned.due, today), n: planned.days }))}
          {planned && money > 0 && <Small style={{ marginBottom: 6 }}>{trf('Pay {amount} by {due}.', { amount: inr(money), due: fmtDay(planned.due, today) })}</Small>}
        </View>
      )}

      {now.missing.length > 0 && (
        <View>
          <Text accessibilityRole="header" style={{ color: K.dim, fontSize: t.fs(12), textTransform: 'uppercase', marginTop: 10, marginBottom: 6 }}>{tr('Add its dates')}</Text>
          {now.missing.map((c) => (
            <Text key={c.id || c.number} accessibilityRole="button" onPress={() => onOpenCard && onOpenCard(c.id)} style={{ color: blue, fontSize: t.fs(15), paddingVertical: 10 }}>{`${c.bank}  ›`}</Text>
          ))}
          <Small>{tr('Open the card and set its statement day and due day to compare it.')}</Small>
        </View>
      )}
    </Sheet>
  );
}
