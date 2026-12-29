/**
 * Settings > Money > Subscriptions: the payments that repeat in your history (src/subscriptions.js), with what they cost in a year.
 * "Make repeating" turns one into a repeating expense (it is then entered on its day); "Not one" hides it.
 */
import React, { useMemo } from 'react';
import { View, Text } from 'react-native';
import { Sheet } from './ui';
import { IosGroup, IosRow, NoLine } from './iosKit';
import { Chip, ChipRow } from './kit/Chip';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { inr } from './store';
import { Hero } from './detailKit';
import { iconFor } from './categoryIcons';
import { makeRecurring } from './moneyBudget';
import { findSubscriptions, subscriptionTotals, isBill } from './subscriptions';

const EVERY = { weekly: 'every week', monthly: 'every month', yearly: 'every year' };

export default function SubscriptionsSheet({ visible, onClose, data, update, onRepeating }) {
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
  const subs = list.filter((s) => !isBill(s));
  const bills = list.filter(isBill);
  const row = (s, i, all) => (
    <View key={s.key}>
      <NoLine><IosRow icon={s.category ? iconFor(s.category) : '🔁'} title={s.name} subtitle={`${inr(s.amount)} · ${tr(EVERY[s.frequency])} · ${trf('seen {n} times', { n: s.count })}`}
        value={`${inr(s.yearly)}`} chevron={false}
        a11y={{ label: `${s.name}, ${inr(s.amount)} ${tr(EVERY[s.frequency])}, ${inr(s.yearly)} ${tr('a year')}` }} /></NoLine>
      <View style={{ paddingLeft: 58, paddingRight: 16, paddingBottom: 10, marginTop: -4, borderBottomWidth: i < all.length - 1 ? 0.5 : 0, borderBottomColor: k.sep }}>
        <ChipRow wrap>
          {s.known ? <Chip label="Done ✓" /> : s.frequency === 'yearly' ? <Chip label="Yearly: note it" /> : <Chip tone="blue" label="Make repeating" accessibilityLabel={`${tr('Make repeating')} ${s.name}`} onPress={() => makeRepeating(s)} />}
          {!s.known && <Chip label="Not one" accessibilityLabel={`${tr('Not a subscription')}: ${s.name}`} onPress={() => hide(s)} />}
        </ChipRow>
      </View>
    </View>
  );
  const hide = (s) => update((db) => ({ ...db, settings: { ...db.settings, subsHidden: [...(db.settings?.subsHidden || []), s.key] } }));
  return (
    <Sheet visible={visible} onClose={onClose} title="Subscriptions" full>
      <View>
        {!list.length ? (
          <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 24, fontSize: t.fs(14) }}>{tr('No subscriptions found yet. A payment to the same place, for about the same amount, three months running, would show here.')}</Text>
        ) : (
          <>
            {totals.count > 0 && <Hero label="You pay quietly" value={`${inr(totals.yearly)} ${tr('a year')}`} sub={trf(totals.count === 1 ? '{n} subscription found' : '{n} subscriptions found', { n: totals.count })} />}
            {/* Each payment is one row with its two actions inside it (they used to sit in a second list under all the rows). */}
            {subs.length > 0 && <IosGroup title={tr('Subscriptions')} footer={tr('Found from your saved entries. "Make repeating" enters it by itself on its day.')}>{subs.map(row)}</IosGroup>}
            {bills.length > 0 && <IosGroup title={tr('Rent, EMIs and other repeats')} footer={tr('These repeat too, but are not counted in "You pay quietly".')}>{bills.map(row)}</IosGroup>}
          </>
        )}
        {!!onRepeating && <IosGroup><IosRow icon="🔁" title="Repeating expenses" subtitle={recurring.length ? trf('{n} set up', { n: recurring.length }) : tr('None set up yet')} onPress={onRepeating} /></IosGroup>}
      </View>
    </Sheet>
  );
}
