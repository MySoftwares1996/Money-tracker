/**
 * Expenses > Accounts > "Set up accounts": after a CSV import every account is a plain bank with a balance made only of the imported
 * entries. This sheet lists the accounts: pick each one's type (small chips) and type the balance the old app shows (for a credit card,
 * the amount owed). Blank leaves a balance alone. "＋ Add account" adds one the file never had. The logic is src/accountSetupCore.js.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { Sheet } from './ui';
import { IosButton } from './iosKit';
import { Chip, ChipRow } from './kit/Chip';
import { useTheme, keyboardLook } from './theme';
import { inr } from './store';
import { tr } from './i18n';
import { accountSummaries, ALL_MONTHS } from './expenseFilter';
import { ACCOUNT_KINDS, applyAccountSetup } from './accountSetupCore';
import { typedAmount } from './balanceCore';

export default function AccountsSetupSheet({ visible, onClose, data, update }) {
  const t = useTheme();
  const k = t.iosTok;
  const ex = data.expenses || {};
  const now = useMemo(() => {
    const m = {};
    for (const s of accountSummaries(ex.accounts || [], ex.txns || [], ALL_MONTHS)) m[s.id] = s.balance;
    return m;
  }, [ex.accounts, ex.txns]);
  const fresh = () => (ex.accounts || []).map((a) => ({ id: a.id, name: a.name, kind: a.kind || 'bank', balance: '' }));
  const [rows, setRows] = useState(null);
  const list = rows || fresh();
  const set = (i, patch) => setRows(list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const bad = list.some((r) => String(r.balance).trim() !== '' && typedAmount(r.balance) == null);
  const close = () => { setRows(null); onClose(); };
  const save = () => {
    if (bad) return;
    update((db) => applyAccountSetup(db, list.map((r) => ({ id: r.id, name: r.name, kind: r.kind, balance: r.balance }))));
    close();
  };
  return (
    <Sheet visible={visible} onClose={close} title="Set up accounts" full dirty={!!rows}
      footer={<IosButton title="Save" onPress={save} disabled={bad} />}>
      <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 8 }}>{tr('Pick each account\'s type and type the balance your old app shows. For a credit card, type the amount you owe. Leave a balance blank to keep it as it is.')}</Text>
      {list.map((r, i) => {
        const isNew = !r.id;
        const invalid = String(r.balance).trim() !== '' && typedAmount(r.balance) == null;
        return (
          <View key={r.id || `new-${i}`} style={{ backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep, padding: 10, marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                {isNew
                  ? <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={tr('Account name')} value={r.name} onChangeText={(v) => set(i, { name: v })} placeholder={tr('Account name')} placeholderTextColor={k.secondary} style={{ color: k.label, fontSize: t.fs(14), fontWeight: '700', paddingVertical: 2 }} />
                  : <Text numberOfLines={1} style={{ color: k.label, fontSize: t.fs(14), fontWeight: '700' }}>{r.name}</Text>}
                {!isNew && <Text style={{ color: k.secondary, fontSize: t.fs(11.5) }}>{`${tr('Now')} ${inr(r.kind === 'credit card' ? Math.abs(now[r.id] || 0) : now[r.id] || 0)}${r.kind === 'credit card' ? ` ${tr('owed')}` : ''}`}</Text>}
              </View>
              <View style={{ width: 118, flexDirection: 'row', alignItems: 'center', height: 36, borderRadius: 10, backgroundColor: k.fill, paddingHorizontal: 10, borderWidth: invalid ? 1 : 0, borderColor: k.red }}>
                <Text style={{ color: k.secondary, fontSize: t.fs(14) }}>₹</Text>
                <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={`${r.name || tr('New account')}, ${tr(r.kind === 'credit card' ? 'Amount owed' : 'Balance')}`} value={r.balance} onChangeText={(v) => set(i, { balance: v.replace(/[^0-9.,-]/g, '') })}
                  keyboardType="numbers-and-punctuation" placeholder={r.kind === 'credit card' ? tr('Owed') : tr('Balance')} placeholderTextColor={k.secondary} style={{ flex: 1, color: k.label, fontSize: t.fs(15), textAlign: 'right', paddingVertical: 0, paddingHorizontal: 0, fontVariant: ['tabular-nums'] }} />
              </View>
            </View>
            <ChipRow wrap style={{ marginTop: 6 }}>
              {ACCOUNT_KINDS.map(([key, label]) => <Chip key={key} small label={label} selected={r.kind === key} onPress={() => set(i, { kind: key })} />)}
            </ChipRow>
          </View>
        );
      })}
      <ChipRow wrap style={{ marginBottom: 8 }}>
        <Chip tone="blue" label="＋ Add account" accessibilityLabel={tr('Add account')} onPress={() => setRows([...list, { id: null, name: '', kind: 'bank', balance: '' }])} />
      </ChipRow>
    </Sheet>
  );
}
