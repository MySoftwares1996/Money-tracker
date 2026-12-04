/**
 * Daily Expenses > a merchant: what was paid there this year, how often, the usual amount and the main category, a button that files the
 * merchant under a category for good (a merchant rule), and the entries (Entries | By month). The figures come from src/expensesStageBCore.js.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Sheet } from './ui';
import { useTheme } from './theme';
import { useStore, inr, monthLabel } from './store';
import { tr, trf } from './i18n';
import { alertTr } from './alertTr';
import { useExpensesLook, LookCard, DarkButton } from './expensesLook';
import { LookTabStrip } from './ExpensesTxnHeader';
import { merchantStats, merchantRule, fileMerchantUnder, entriesToRefile, refileEntries } from './expensesStageBCore';

const TABS = [['entries', 'Entries'], ['months', 'By month']];

export default function MerchantPage({ name, onClose, renderRow }) {
  const t = useTheme();
  const L = useExpensesLook();
  const { data, update } = useStore();
  const ex = data.expenses || {};
  const [tab, setTab] = useState('entries');
  const [pick, setPick] = useState(false);
  const stats = useMemo(() => (name ? merchantStats(ex.txns || [], name) : null), [ex.txns, name]);
  const rule = name ? merchantRule(ex.categoryRules, name) : null;
  const cats = ex.spendCategories || [];
  if (!name || !stats) return null;
  const target = rule ? rule.category : stats.category;

  const file = (category) => {
    const res = fileMerchantUnder(ex.categoryRules || [], name, category, stats.main);
    if (res.changed) update((db) => ({ ...db, expenses: { ...db.expenses, categoryRules: fileMerchantUnder(db.expenses.categoryRules || [], name, category, stats.main).rules } }));
    const older = entriesToRefile(ex.txns || [], name, category);
    if (!older.length) { alertTr('Saved', trf('From now on {merchant} goes under {category}.', { merchant: name, category })); return; }
    alertTr(trf('Move {n} earlier entries too?', { n: older.length }), trf('{merchant} will be filed under {category} in the entries already saved as well.', { merchant: name, category }), [
      { text: 'Only new ones', style: 'cancel' },
      { text: 'Move them too', onPress: () => update((db) => ({ ...db, expenses: { ...db.expenses, txns: refileEntries(db.expenses.txns || [], older.map((x) => x.id), category, stats.main) } })) },
    ]);
  };

  const stat = (label, value) => (
    <LookCard style={{ flex: 1, marginBottom: 0, paddingVertical: 12 }}>
      <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(12) }}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: L.ink, fontSize: t.fs(17), fontWeight: '800' }}>{value}</Text>
    </LookCard>
  );
  return (
    <Sheet visible onClose={onClose} title={name} full>
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
        {stat(tr('This year'), inr(stats.yearTotal))}
        {stat(tr('Payments'), String(stats.count))}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
        {stat(tr('Usual amount'), inr(stats.usual))}
        {stat(tr('Main category'), stats.category || tr('None yet'))}
      </View>
      <DarkButton label={target ? trf('Always file {merchant} under {category} ›', { merchant: name, category: target }) : trf('Always file {merchant} under… ›', { merchant: name })}
        onPress={() => (target && !rule ? file(target) : setPick(true))} style={{ marginBottom: 6 }} />
      <Pressable accessibilityRole="button" accessibilityLabel={tr('Choose another category')} onPress={() => setPick(true)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
        <Text style={{ color: L.blue, fontSize: t.fs(14), fontWeight: '700' }}>{tr('Choose another category')}</Text>
      </Pressable>
      <LookTabStrip tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'entries' ? (
        <LookCard padded={false} style={{ overflow: 'hidden' }}>{stats.rows.slice(0, 100).map((x, i) => renderRow(x, i))}</LookCard>
      ) : (
        <LookCard>
          {stats.months.map((m, i) => (
            <View key={m.mk} accessible accessibilityLabel={`${monthLabel(m.mk)}, ${inr(m.total)}, ${m.count}`} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, borderTopWidth: i ? 1 : 0, borderTopColor: L.hair }}>
              <Text style={{ flex: 1, color: L.ink, fontSize: t.fs(15), fontWeight: '600' }}>{monthLabel(m.mk)}</Text>
              <Text style={{ color: L.secondary, fontSize: t.fs(12), marginRight: 10 }}>{m.count === 1 ? tr('1 payment') : trf('{n} payments', { n: m.count })}</Text>
              <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '800' }}>{inr(m.total)}</Text>
            </View>
          ))}
        </LookCard>
      )}
      <Sheet visible={pick} onClose={() => setPick(false)} title={trf('File {merchant} under', { merchant: name })}>
        {cats.map((c) => (
          <Pressable key={c} accessibilityRole="button" accessibilityState={{ selected: c === target }} accessibilityLabel={c} onPress={() => { setPick(false); file(c); }}
            style={{ minHeight: 48, justifyContent: 'center' }}>
            <Text style={{ color: c === target ? L.blue : L.ink, fontSize: t.fs(16), fontWeight: c === target ? '800' : '500' }}>{c}</Text>
          </Pressable>
        ))}
      </Sheet>
    </Sheet>
  );
}
