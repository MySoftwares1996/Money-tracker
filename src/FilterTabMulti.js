/**
 * The Filters tab (iOS look): a Spend | Income switch, each side with its own drop-downs, every drop-down with many choices.
 * Tap a row -> a list with search, check boxes, Select all, Clear and "Done · N chosen". The choices show as chips; the match
 * count and the side's own total update as you tick. The numbers come from multiFilterCore.js (tested).
 */
import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { useTheme, blend } from './theme';
import { tr, trf } from './i18n';
import { inr } from './store';
import { Sheet } from './ui';
import { IosSegmented, IosSearchBar, IosGroup, IosRow } from './iosKit';
import { panel } from './panelStyle';
import {
  filterSide, optionsFor, pruneNarrowed, toggleChoice, summarise, emptyFilters, emptySide, activeCountOf, SIDE_FIELDS,
  COUNTING_CHOICES, DATE_CHOICES, SORT_CHOICES, AMOUNT_CHOICES,
} from './multiFilterCore';

const TITLES = {
  main: 'Main category', category: 'Category', sub: 'Sub-category', account: 'Account / card', counting: 'Counting', tags: 'Tags',
  date: 'Date', amount: 'Amount', sort: 'Sort by', party: 'Received from',
};
const FIXED = { counting: COUNTING_CHOICES, date: DATE_CHOICES, sort: SORT_CHOICES, amount: AMOUNT_CHOICES.map(([k, l]) => [k, l]) };

export default function FilterTabMulti({ txns, accounts = [], renderRow, period, all: allProp, setAll: setAllProp }) {
  const t = useTheme();
  const k = t.iosTok;
  const [side, setSide] = useState('spend');
  // The choices live in the screen when it passes them in (so closing the sheet or changing tab keeps them), else here.
  const [ownAll, setOwnAll] = useState(emptyFilters);
  const all = allProp || ownAll; const setAll = setAllProp || setOwnAll;
  const [picking, setPicking] = useState(null);       // the drop-down that is open
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(20);
  const f = all[side];
  const setF = (patch) => setAll((cur) => ({ ...cur, [side]: pruneNarrowed(txns, side, { ...cur[side], ...patch }) }));
  const result = useMemo(() => filterSide(txns, side, f), [txns, side, f]);
  useEffect(() => setLimit(20), [side, f]);

  const acctName = (id) => (accounts.find((a) => a.id === id) || {}).name || id;
  const labelFor = (field, v) => {
    if (field === 'account') return acctName(v);
    const fixed = FIXED[field];
    if (fixed) { const hit = fixed.find((o) => o[0] === v); return hit ? tr(hit[1]) : v; }
    return v;
  };
  const choicesOf = (field) => (FIXED[field] ? FIXED[field].map(([v, l]) => [v, tr(l), null]) : optionsFor(txns, side, f, field).map(([v, n]) => [v, labelFor(field, v), n]));
  const valueText = (field) => {
    if (field === 'date' || field === 'sort') return labelFor(field, f[field]);
    const vals = f[field] || [];
    return vals.length ? summarise(vals, (v) => labelFor(field, v)) : tr('Any');
  };
  const single = (field) => field === 'date' || field === 'sort';
  const active = activeCountOf(f) > 0;
  const clearField = (field) => setF({ [field]: emptySide()[field] });
  const clearAll = () => setAll((cur) => ({ ...cur, [side]: emptySide() }));
  const isSpend = side === 'spend';

  const open = picking;
  const list = open ? choicesOf(open) : [];
  const q = query.trim().toLowerCase();
  const shown = list.filter((o) => !q || String(o[1]).toLowerCase().includes(q));
  const chosen = open ? (single(open) ? [f[open]] : f[open] || []) : [];
  const isOn = (v) => chosen.some((c) => String(c).toLowerCase() === String(v).toLowerCase());
  const pick = (v) => {
    if (single(open)) { setF({ [open]: v }); setPicking(null); return; }
    setF({ [open]: toggleChoice(f[open], v) });
  };
  const close = () => { setPicking(null); setQuery(''); };

  return (
    <View>
      <IosSegmented style={{ marginBottom: 6 }} options={[{ key: 'spend', label: 'Spend' }, { key: 'income', label: 'Income' }]} value={side} onChange={setSide} />
      {/* Every filter as one small chip, "Category: Food ▾" (blue once set), wrapping over a few lines. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 2 }}>
        {SIDE_FIELDS[side].map((field) => {
          const set = single(field) ? f[field] !== (field === 'date' ? 'any' : 'new') : (f[field] || []).length > 0;
          const val = valueText(field);
          return (
            <Pressable key={`${side}-${field}`} accessibilityRole="button" accessibilityLabel={`${tr(TITLES[field])}: ${val}`} onPress={() => { setQuery(''); setPicking(field); }} hitSlop={{ top: 7, bottom: 7 }}
              style={{ height: 30, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, borderRadius: 15, backgroundColor: set ? blend(k.blue, 0.14, k.group) : k.fill }}>
              <Text numberOfLines={1} style={{ flexShrink: 1, color: set ? k.blue : k.label, fontSize: t.fs(13), fontWeight: set ? '600' : '500' }}>
                {single(field) ? (set ? val : tr(TITLES[field])) : tr(TITLES[field])}
                {!single(field) && set ? <Text style={{ fontWeight: '400' }}>{`: ${val}`}</Text> : null}
              </Text>
              {set ? (
                // A set filter clears with its own ✕ (the chip itself still opens the list).
                <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Clear')} ${tr(TITLES[field])}`} onPress={() => clearField(field)} hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
                  style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: k.blue, alignItems: 'center', justifyContent: 'center', marginLeft: 1 }}>
                  <Text style={{ color: k.onBlue, fontSize: t.fs(10.5), fontWeight: '800', lineHeight: t.fs(12) }}>✕</Text>
                </Pressable>
              ) : <Text style={{ color: k.secondary, fontSize: t.fs(11) }}>▾</Text>}
            </Pressable>
          );
        })}
        {active && (
          // Every filter of this side off at once, right with the filters (not only under the totals).
          <Pressable accessibilityRole="button" accessibilityLabel={trf('Clear all {n} filters', { n: activeCountOf(f) })} onPress={clearAll} hitSlop={{ top: 7, bottom: 7 }}
            style={{ height: 30, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, borderRadius: 15, backgroundColor: blend(k.red, 0.12, k.group) }}>
            <Text style={{ color: k.red, fontSize: t.fs(13), fontWeight: '600' }}>{`✕ ${tr('Clear filters')}`}</Text>
            <View style={{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: k.red, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: k.onBlue, fontSize: t.fs(11), fontWeight: '800' }}>{String(activeCountOf(f))}</Text>
            </View>
          </Pressable>
        )}
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', ...panel(t), paddingHorizontal: 12, paddingVertical: 7, marginTop: 6 }}>
        <View>
          <Text style={{ color: k.secondary, fontSize: t.fs(12) }}>{tr('Matches')}</Text>
          <Text style={{ color: k.label, fontSize: t.fs(15), fontWeight: '800' }}>{trf('{n} entries', { n: result.count })}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ color: k.secondary, fontSize: t.fs(12) }}>{tr(isSpend ? 'Spent' : 'Received')}</Text>
          <Text style={{ color: isSpend ? k.red : k.green, fontSize: t.fs(15), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{inr(result.total)}</Text>
        </View>
      </View>
      {isSpend && result.notCounted > 0 && (
        <Text style={{ color: k.secondary, fontSize: t.fs(12), textAlign: 'center', marginTop: 6 }}>{tr('Spent leaves out')} {inr(result.notCounted)} {tr('marked')} {tr('Not counted')}.</Text>
      )}
      {active && (
        <Pressable accessibilityRole="button" onPress={clearAll} style={{ alignItems: 'center', paddingVertical: 12 }}>
          <Text style={{ color: k.blue, fontWeight: '600', fontSize: t.fs(15) }}>{tr('Clear all')}</Text>
        </Pressable>
      )}

      <View style={{ ...panel(t), paddingHorizontal: 12, paddingVertical: 2, marginTop: 6 }}>
        {!result.rows.length && (
          <Text style={{ color: k.secondary, padding: 16, textAlign: 'center', fontSize: t.fs(14) }}>
            {active ? trf('Nothing in {period} matches these filters.', { period }) : trf('No transactions in {period}.', { period })}
          </Text>
        )}
        {result.rows.slice(0, limit).map((x, i) => renderRow(x, i))}
        {result.rows.length > limit && (
          <Pressable accessibilityRole="button" onPress={() => setLimit((n) => n + 20)} style={{ paddingVertical: 14, alignItems: 'center' }}>
            <Text style={{ color: k.blue, fontWeight: '700' }}>{trf('Show {n} more', { n: Math.min(20, result.rows.length - limit) })}</Text>
          </Pressable>
        )}
      </View>

      <Sheet visible={!!open} onClose={close} title={open ? TITLES[open] : ''} full>
        {open && (
          <View>
            {!FIXED[open] && <View style={{ marginBottom: 10 }}><IosSearchBar value={query} onChange={setQuery} placeholder="Search" /></View>}
            {!single(open) && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                <Pressable accessibilityRole="button" onPress={() => setF({ [open]: shown.map((o) => o[0]) })}><Text style={{ color: k.blue, fontSize: t.fs(15) }}>{tr('Select all')}</Text></Pressable>
                <Pressable accessibilityRole="button" onPress={() => setF({ [open]: [] })}><Text style={{ color: k.blue, fontSize: t.fs(15) }}>{tr('Clear')}</Text></Pressable>
              </View>
            )}
            <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
              <IosGroup>
                {shown.map(([v, label, n]) => (
                  <IosRow compact key={String(v)} title={label} value={n ? String(n) : undefined} tick={isOn(v)} onPress={() => pick(v)} />
                ))}
              </IosGroup>
              {!shown.length && <Text style={{ color: k.secondary, textAlign: 'center', padding: 16 }}>{tr('Nothing to choose here yet.')}</Text>}
            </ScrollView>
            {!single(open) && (
              <Pressable accessibilityRole="button" onPress={close} style={{ backgroundColor: k.blue, borderRadius: 99, alignItems: 'center', paddingVertical: 13, marginTop: 12 }}>
                <Text style={{ color: k.onBlue, fontWeight: '700', fontSize: t.fs(16) }}>{trf('Done · {n} chosen', { n: (f[open] || []).length })}</Text>
              </Pressable>
            )}
          </View>
        )}
      </Sheet>
    </View>
  );
}
