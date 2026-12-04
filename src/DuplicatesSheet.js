/**
 * Settings > Data > Duplicate entries: payments that were saved twice (same day, amount, account and payee). For each pair: remove the extra, or keep
 * both when they really were two payments. The rules are src/dupEntries.js.
 */
import React, { useMemo } from 'react';
import { View, Text } from 'react-native';
import { Sheet } from './ui';
import { Chip, ChipRow } from './kit/Chip';
import { useUndo, UndoRow } from './kit/Undo';
import { useTheme } from './theme';
import { alertTr } from './alertTr';
import { tr, trf } from './i18n';
import { inr } from './store';
import { findDuplicateGroups, removeEntries } from './dupEntries';
import { parseKey } from './screenTimeCore';
import { entrySymbol } from './categoryIcons';

export default function DuplicatesSheet({ visible, onClose, data, update }) {
  const t = useTheme();
  const k = t.iosTok;
  const groups = useMemo(() => findDuplicateGroups(data), [data.expenses?.txns, data.loans, data.settings?.dupKept]); // eslint-disable-line react-hooks/exhaustive-deps
  const accountName = (id) => (data.expenses?.accounts || []).find((a) => a.id === id)?.name || '';
  const undo = useUndo();
  const total = Math.round(groups.reduce((s, g) => s + g.amount * g.extras.length, 0) * 100) / 100;
  // Removing is done at once and can be undone for a few seconds: the balances and entries come back as they were.
  const removeWithUndo = (extras, message) => {
    const prev = { txns: data.expenses?.txns, accounts: data.expenses?.accounts, loans: data.loans };
    update((db) => removeEntries(db, extras));
    undo.show(message, { undo: () => update((db) => ({ ...db, loans: prev.loans, expenses: { ...db.expenses, txns: prev.txns, accounts: prev.accounts } })) });
  };
  const removeGroup = (g) => removeWithUndo(g.extras, trf('Removed {n} extra', { n: g.extras.length }));
  const keepBoth = (g) => update((db) => ({ ...db, settings: { ...db.settings, dupKept: [...(db.settings?.dupKept || []), g.key] } }));
  const removeAll = () => removeWithUndo(groups.flatMap((g) => g.extras), trf('Removed {n} extra entries', { n: groups.reduce((s, g) => s + g.extras.length, 0) }));
  return (
    <Sheet visible={visible} onClose={onClose} title="Duplicate entries" full>
      <View>
        <UndoRow undo={undo} />
        {!groups.length ? (
          <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 24, fontSize: t.fs(14) }}>{tr('No duplicates found. Same day, amount, account and payee would show here.')}</Text>
        ) : (
          <>
            <Text style={{ color: k.label, fontSize: t.fs(14), marginBottom: 6 }}>{trf('{n} possible duplicates, {amt} in all.', { n: groups.length, amt: inr(total) })}</Text>
            <ChipRow wrap style={{ marginBottom: 8 }}><Chip tone="bad" label="Remove all extras" onPress={removeAll} /></ChipRow>
            {groups.map((g) => (
              <View key={g.key} style={{ backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep, padding: 12, marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text numberOfLines={1} style={{ flex: 1, color: k.label, fontSize: t.fs(14), fontWeight: '700' }}>{`${entrySymbol(g.keep) ? `${entrySymbol(g.keep)} ` : ''}${g.party || tr('Entry')}`}</Text>
                  <Text style={{ color: k.label, fontSize: t.fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{inr(g.amount)}</Text>
                </View>
                <Text style={{ color: k.secondary, fontSize: t.fs(12), marginTop: 2 }}>
                  {`${parseKey(g.day) ? parseKey(g.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''} · ${accountName(g.keep.account || g.keep.toAccount)} · ${trf('saved {n} times', { n: g.extras.length + 1 })}`}
                </Text>
                {g.extras.some((x) => x.link) && <Text style={{ color: k.secondary, fontSize: t.fs(11.5), marginTop: 2 }}>{tr('One is a loan or shared-bill payment: removing it takes it off that loan.')}</Text>}
                <ChipRow wrap style={{ marginTop: 8 }}>
                  <Chip tone="bad" label="Remove the extra" onPress={() => removeGroup(g)} />
                  <Chip tone="blue" label="Keep both" onPress={() => keepBoth(g)} />
                </ChipRow>
              </View>
            ))}
          </>
        )}
      </View>
    </Sheet>
  );
}
