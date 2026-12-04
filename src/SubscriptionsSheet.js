/**
 * Settings > Money > Subscriptions: the payments that repeat in your history (src/subscriptions.js), with what they cost in a year.
 * "Make repeating" turns one into a repeating expense (it is then entered on its day); "Not one" hides it.
 */
import React, { useMemo } from 'react';
import { View, Text } from 'react-native';
import { Sheet } from './ui';
import { IosGroup, IosRow } from './iosKit';
import { Chip, ChipRow } from './kit/Chip';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { inr } from './store';
import { Hero } from './detailKit';
import { iconFor } from './categoryIcons';
import { makeRecurring } from './moneyBudget';
import { findSubscriptions, subscriptionTotals } from './subscriptions';

const EVERY = { weekly: 'every week', monthly: 'every month', yearly: 'every year' };

export default function SubscriptionsSheet({ visible, onClose, data, update }) {
  const t = useTheme();
  const k = t.iosTok;
  const recurring = data.expenses?.recurring || [];
  const hidden = data.settings?.subsHidden || [];
  const list = useMemo(() => findSubscriptions(data.expenses?.txns, { recurring, hidden, now: new Date() }), [data.expenses?.txns, data.expenses?.recurring, data.settings?.subsHidden]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = subscriptionTotals(list);
  const makeRepeating = (s) => {
    const rec = makeRecurring({ title: s.name, amount: s.amount, category: s.category, main: s.main, frequency: s.frequency, next: s.next });
    if (!rec) return;
    update((db) => ({ ...db, expenses: { ...db.expenses, recurring: [...(db.expenses?.recurring || []), rec] } }));
  };
  const hide = (s) => update((db) => ({ ...db, settings: { ...db.settings, subsHidden: [...(db.settings?.subsHidden || []), s.key] } }));
  return (
    <Sheet visible={visible} onClose={onClose} title="Subscriptions" full>
      <View>
        {!list.length ? (
          <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 24, fontSize: t.fs(14) }}>{tr('No subscriptions found yet. A payment to the same place, for about the same amount, three months running, would show here.')}</Text>
        ) : (
          <>
            <Hero label="You pay quietly" value={`${inr(totals.yearly)} ${tr('a year')}`} sub={trf('{n} repeating payments found', { n: totals.count })} />
            <IosGroup footer={tr('Found from your saved entries. "Make repeating" enters it by itself on its day.')}>
              {list.map((s) => (
                <IosRow key={s.key} icon={s.category ? iconFor(s.category) : '🔁'} title={s.name} subtitle={`${inr(s.amount)} · ${tr(EVERY[s.frequency])} · ${trf('seen {n} times', { n: s.count })}`}
                  value={`${inr(s.yearly)}`} chevron={false}
                  a11y={{ label: `${s.name}, ${inr(s.amount)} ${tr(EVERY[s.frequency])}, ${inr(s.yearly)} ${tr('a year')}` }} />
              ))}
            </IosGroup>
            {list.map((s) => (
              <View key={`a-${s.key}`} style={{ marginBottom: 6 }}>
                <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 4 }}>{s.name}</Text>
                <ChipRow wrap>
                  {s.known ? <Chip label="Done ✓" /> : s.frequency === 'yearly' ? <Chip label="Yearly: note it" /> : <Chip tone="blue" label="Make repeating" accessibilityLabel={`${tr('Make repeating')} ${s.name}`} onPress={() => makeRepeating(s)} />}
                  {!s.known && <Chip label="Not one" accessibilityLabel={`${tr('Not a subscription')}: ${s.name}`} onPress={() => hide(s)} />}
                </ChipRow>
              </View>
            ))}
          </>
        )}
      </View>
    </Sheet>
  );
}
