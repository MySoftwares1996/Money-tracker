/**
 * One account's transactions (Daily Expenses > Manage > tap a bank, credit card, cash or wallet): the balance, this month's money in and
 * out, a filter row, a search box, and every entry grouped by month. Tap an entry to edit it. "Update balance" and "Edit" stay one tap away.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Sheet, Field, Small } from './ui';
import { Btn } from './iosMoney';
import { IosGroup, IosRow } from './iosKit';
import { useTheme } from './theme';
import { tr } from './i18n';
import { inr } from './store';
import { accountTransactions, groupByMonth, monthFlow } from './accountTxnCore';
import { panel } from './panelStyle';
import { entrySymbol } from './categoryIcons';

const FILTERS = [['all', 'All'], ['in', 'Money in'], ['out', 'Money out'], ['month', 'This month']];

export default function AccountTxnSheet({ account, balance = 0, txns = [], onClose, onOpenEntry, onUpdateBalance, onEdit }) {
  const t = useTheme();
  const k = t.iosTok;
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const credit = /credit/i.test(account?.kind || '');
  const now = new Date();
  const rows = useMemo(() => {
    const f = { kind: kind === 'month' ? 'all' : kind, query };
    if (kind === 'month') { f.from = new Date(now.getFullYear(), now.getMonth(), 1); f.to = now; }
    return accountTransactions(txns, account?.id, f);
  }, [txns, account?.id, kind, query]);   // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => groupByMonth(rows), [rows]);
  const flow = useMemo(() => monthFlow(txns, account?.id, null, now), [txns, account?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!account) return null;
  const figure = credit ? Math.abs(Math.min(0, balance)) : balance;

  return (
    <Sheet visible onClose={onClose} title={account.name} full>
      <Text accessibilityLabel={`${tr(credit ? 'Owed now' : 'Balance now')} ${inr(figure)}`} style={{ color: credit && figure > 0 ? t.dangerText : k.label, fontSize: t.fs(32), fontWeight: '700' }}>{inr(figure)}</Text>
      <Small style={{ marginBottom: 8 }}>{tr(credit ? 'Owed now' : 'Balance now')}</Small>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
        <View style={{ flex: 1, ...panel(t), padding: 10 }}><Text style={{ color: k.green, fontWeight: '700', fontSize: t.fs(16) }}>{`+${inr(flow.inflow)}`}</Text><Small>{tr('In this month')}</Small></View>
        <View style={{ flex: 1, ...panel(t), padding: 10 }}><Text style={{ color: t.dangerText, fontWeight: '700', fontSize: t.fs(16) }}>{`−${inr(flow.outflow)}`}</Text><Small>{tr('Out this month')}</Small></View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        {FILTERS.map(([key, label]) => (
          <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: kind === key }} onPress={() => setKind(key)}
            style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: kind === key ? k.blue : k.fill }}>
            <Text style={{ color: kind === key ? k.onBlue : k.label, fontWeight: '600', fontSize: t.fs(14) }}>{tr(label)}</Text>
          </Pressable>
        ))}
      </View>
      <Field label="" value={query} onChangeText={setQuery} placeholder={`🔍  ${tr('Search these entries')}`} autoCapitalize="none" />
      {!groups.length && <Small style={{ textAlign: 'center', marginVertical: 18 }}>{tr(txns.length ? 'No entries match.' : 'No entries in this account yet.')}</Small>}
      {groups.map((g) => (
        <IosGroup key={g.key} title={g.title}>
          {g.rows.map((x) => (
            <IosRow key={x.id} icon={entrySymbol(x) || undefined} title={x.party || tr('Unknown')} subtitle={`${new Date(x.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${x.type === 'transfer' ? tr('Transfer') : (x.category || x.main || tr(x.type === 'income' ? 'Income' : 'Spend'))}`}
              value={`${x.effect > 0 ? '+' : '−'}${inr(Math.abs(x.effect))}`} valueColor={x.effect > 0 ? k.green : undefined} onPress={() => onOpenEntry(x)} />
          ))}
        </IosGroup>
      ))}
      <View style={{ height: 8 }} />
      <Btn title="Update balance (SMS, missed call, type)" kind="soft" onPress={onUpdateBalance} />
      <Btn title="Edit account" kind="plain" onPress={onEdit} />
    </Sheet>
  );
}
