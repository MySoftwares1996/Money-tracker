/**
 * Daily Expenses > Split with people: who owes you and whom you owe (from the bills shared on the Add screen), a person's page with the
 * shared entries and Settle up, and Groups (a name and its members, assignable from the Split-with part of Add transaction).
 * The figures are in src/billSplit.js and src/expensesStageBCore.js; a settlement is saved in expenses.settlements, so it clears the balance
 * and changes no spending.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Sheet, Field, Small, P } from './ui';
import { Btn } from './iosMoney';
import { useTheme } from './theme';
import { useStore, inr } from './store';
import { uid } from './storeCore';
import { tr, trf } from './i18n';
import { alertTr } from './alertTr';
import { useExpensesLook, LookCard, DarkButton } from './expensesLook';
import { LookTabStrip } from './ExpensesTxnHeader';
import { splitOverview, personEntries, entryEffect, settleFor, personSettlements, makeGroup, groupRows, groupEntries, withoutGroupLabel, cleanGroups } from './expensesStageBCore';

const TABS = [['people', 'People'], ['groups', 'Groups']];
const NONE = [];

export default function SplitPeople({ visible, onClose, renderRow }) {
  const t = useTheme();
  const L = useExpensesLook();
  const { data, update } = useStore();
  const ex = data.expenses || {};
  const txns = ex.txns || NONE;
  const settlements = ex.settlements || NONE;
  const [tab, setTab] = useState('people');
  const [person, setPerson] = useState(null);
  const [group, setGroup] = useState(null);        // a group being made or changed: { id?, name, members: text }
  const [openGroup, setOpenGroup] = useState(null);
  const view = useMemo(() => splitOverview(txns, settlements), [txns, settlements]);
  const groups = useMemo(() => groupRows(ex.splitGroups, txns), [ex.splitGroups, txns]);
  const row = person ? view.rows.find((r) => r.person.toLowerCase() === person.toLowerCase()) : null;

  const settle = (name) => {
    const e = settleFor(view.rows, name, uid());
    if (!e) return;
    alertTr(e.dir === 'in' ? trf('{name} paid you {amt}?', { name, amt: inr(e.amount) }) : trf('You paid {name} {amt}?', { name, amt: inr(e.amount) }), 'This clears the balance with them. Your expenses do not change.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Settle up', onPress: () => update((db) => {
        const acct = (db.expenses.accounts || []).find((x) => /bank/i.test(x.kind || ''))?.id;   // the money shows in the first bank account
        return { ...db, expenses: { ...db.expenses, settlements: [...(db.expenses.settlements || []), { ...e, ...(acct ? { account: acct } : {}) }] } };
      }) },
    ]);
  };
  const saveGroup = () => {
    const g = makeGroup({ name: group.name, members: group.members }, group.id);
    if (!g) return alertTr('Group', 'Give the group a name and at least one other person.');
    update((db) => {
      const list = cleanGroups(db.expenses.splitGroups);
      return { ...db, expenses: { ...db.expenses, splitGroups: group.id ? list.map((x) => (x.id === g.id ? g : x)) : [...list, g] } };
    });
    setGroup(null);
  };
  const removeGroup = () => {
    const id = group.id;
    alertTr(trf('Delete "{name}"?', { name: group.name }), 'The entries and the money owed stay. Only the group name goes.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { update((db) => ({ ...db, expenses: { ...db.expenses, splitGroups: cleanGroups(db.expenses.splitGroups).filter((x) => x.id !== id), txns: withoutGroupLabel(db.expenses.txns, id) } })); setGroup(null); setOpenGroup(null); } },
    ]);
  };

  const big = (label, value, color) => (
    <LookCard style={{ flex: 1, marginBottom: 0, paddingVertical: 12 }}>
      <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(12) }}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color, fontSize: t.fs(17), fontWeight: '800' }}>{value}</Text>
    </LookCard>
  );
  const open = groups.find((g) => g.id === openGroup);

  return (
    <>
      <Sheet visible={visible} onClose={onClose} title="Split with people" full>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
          {big(tr('You are owed'), inr(view.owedToYou), L.moneyIn)}
          {big(tr('You owe'), inr(view.youOwe), L.danger)}
        </View>
        <Text accessibilityLabel={`${tr('Net')} ${inr(Math.abs(view.net))}`} style={{ color: L.secondary, fontSize: t.fs(13), marginBottom: 12, textAlign: 'center' }}>
          {view.net >= 0 ? trf('Net: you are owed {amt}', { amt: inr(view.net) }) : trf('Net: you owe {amt}', { amt: inr(-view.net) })}
        </Text>
        <LookTabStrip tabs={TABS} value={tab} onChange={setTab} />
        {tab === 'people' ? (
          view.rows.length ? (
            <LookCard>
              {view.rows.map((r, i) => (
                <Pressable key={r.person} accessibilityRole="button" accessibilityLabel={`${r.person}. ${r.net > 0 ? trf('owes you {amt}', { amt: inr(r.net) }) : trf('you owe {amt}', { amt: inr(-r.net) })}`} onPress={() => setPerson(r.person)}
                  style={{ flexDirection: 'row', alignItems: 'center', minHeight: 58, borderTopWidth: i ? 1 : 0, borderTopColor: L.hair }}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: L.chip, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                    <Text style={{ color: L.ink, fontWeight: '800', fontSize: t.fs(15) }}>{(r.person.trim()[0] || '?').toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700' }}>{r.person}</Text>
                    <Text numberOfLines={1} style={{ color: r.net > 0 ? L.moneyIn : L.danger, fontSize: t.fs(12.5) }}>{r.net > 0 ? trf('owes you {amt}', { amt: inr(r.net) }) : trf('you owe {amt}', { amt: inr(-r.net) })}</Text>
                  </View>
                  <Text style={{ color: L.secondary, fontSize: t.fs(20) }}>›</Text>
                </Pressable>
              ))}
            </LookCard>
          ) : (
            <LookCard style={{ alignItems: 'center', paddingVertical: 22 }}>
              <Text style={{ fontSize: t.fs(26) }}>🤝</Text>
              <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700', marginTop: 4 }}>{tr('Nobody owes anything')}</Text>
              <Text style={{ color: L.secondary, fontSize: t.fs(12.5), textAlign: 'center', marginTop: 2 }}>{tr('Share a bill with someone on the Add screen (Split with) and it shows here.')}</Text>
            </LookCard>
          )
        ) : (
          <View>
            {groups.length ? (
              <LookCard>
                {groups.map((g, i) => (
                  <Pressable key={g.id} accessibilityRole="button" accessibilityLabel={`${g.name}. ${trf('{n} members', { n: g.members.length })}. ${inr(g.total)}`} onPress={() => setOpenGroup(g.id)}
                    style={{ flexDirection: 'row', alignItems: 'center', minHeight: 58, borderTopWidth: i ? 1 : 0, borderTopColor: L.hair }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700' }}>{g.name}</Text>
                      <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(12.5) }}>{trf('{n} members', { n: g.members.length })}</Text>
                    </View>
                    <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '800', marginRight: 6 }}>{inr(g.total)}</Text>
                    <Text style={{ color: L.secondary, fontSize: t.fs(20) }}>›</Text>
                  </Pressable>
                ))}
              </LookCard>
            ) : <P dim style={{ textAlign: 'center', marginVertical: 18 }}>No groups yet. A group is a name and the people in it, like "Goa trip".</P>}
            <DarkButton label={tr('＋ New group')} onPress={() => setGroup({ name: '', members: '' })} style={{ alignSelf: 'center' }} />
          </View>
        )}
      </Sheet>

      {!!person && (
        <Sheet visible onClose={() => setPerson(null)} title={person} full>
          <LookCard style={{ alignItems: 'center', paddingVertical: 16 }}>
            <Text style={{ color: !row ? L.secondary : row.net > 0 ? L.moneyIn : L.danger, fontSize: t.fs(26), fontWeight: '800' }}>{row ? inr(Math.abs(row.net)) : inr(0)}</Text>
            <Text style={{ color: L.secondary, fontSize: t.fs(13) }}>{!row ? tr('All settled') : row.net > 0 ? tr('owes you') : tr('you owe')}</Text>
          </LookCard>
          {!!row && <DarkButton label={tr('Settle up')} onPress={() => settle(person)} style={{ marginBottom: 14 }} />}
          <Text accessibilityRole="header" style={{ color: L.ink, fontSize: t.fs(16), fontWeight: '800', marginBottom: 8 }}>{tr('Shared entries')}</Text>
          <LookCard padded={false} style={{ overflow: 'hidden' }}>
            {personEntries(txns, person).map((x, i) => (
              <View key={x.id}>
                {renderRow(x, i)}
                <Text style={{ color: entryEffect(x, person) >= 0 ? L.moneyIn : L.danger, fontSize: t.fs(12), marginLeft: 16, marginBottom: 6 }}>
                  {entryEffect(x, person) >= 0 ? trf('owes you {amt}', { amt: inr(entryEffect(x, person)) }) : trf('you owe {amt}', { amt: inr(-entryEffect(x, person)) })}
                </Text>
              </View>
            ))}
          </LookCard>
          {personSettlements(settlements, person).length > 0 && <Text accessibilityRole="header" style={{ color: L.ink, fontSize: t.fs(16), fontWeight: '800', marginVertical: 8 }}>{tr('Settled')}</Text>}
          {personSettlements(settlements, person).map((s) => (
            <Small key={s.id} style={{ marginBottom: 4 }}>{`${new Date(s.at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })} · ${s.dir === 'in' ? tr('they paid you') : tr('you paid them')} ${inr(s.amount)}`}</Small>
          ))}
        </Sheet>
      )}

      {!!open && (
        <Sheet visible onClose={() => setOpenGroup(null)} title={open.name} full>
          <Small style={{ marginBottom: 8 }}>{open.members.join(', ')}</Small>
          <Btn kind="soft" title="Edit group" onPress={() => setGroup({ id: open.id, name: open.name, members: open.members.join(', ') })} style={{ marginBottom: 12 }} />
          <LookCard padded={false} style={{ overflow: 'hidden' }}>
            {groupEntries(txns, open.id).map((x, i) => renderRow(x, i))}
            {!groupEntries(txns, open.id).length && <P dim style={{ padding: 16 }}>No entries in this group yet. Choose it under Split with when you add one.</P>}
          </LookCard>
        </Sheet>
      )}

      <Sheet visible={!!group} onClose={() => setGroup(null)} title={group && group.id ? 'Edit group' : 'New group'}>
        {!!group && (
          <View>
            <Field label="Group name" value={group.name} onChangeText={(v) => setGroup({ ...group, name: v })} placeholder="Goa trip" />
            <Field label="Members (names, separated by commas)" value={group.members} onChangeText={(v) => setGroup({ ...group, members: v })} placeholder="Ravi, Asha" autoCapitalize="words" />
            <Btn title="Save group" onPress={saveGroup} />
            {!!group.id && <Btn kind="danger" title="Delete group" onPress={removeGroup} style={{ marginTop: 10 }} />}
          </View>
        )}
      </Sheet>
    </>
  );
}
