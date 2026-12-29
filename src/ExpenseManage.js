/**
 * Daily Expenses > Manage tab: banks, credit cards, cash and wallets, and every category list, in one place.
 * Add, rename (everywhere it is used), reorder and delete; the logic lives in src/expenseManage.js.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { alertTr } from './alertTr';
import { Small, Row, Field, Sheet, chipGlass } from './ui';
import { AdaptCard as Card, Head as IosHead } from './iosDaily';
import { Btn } from './iosMoney';
import { IosGroup, IosRow } from './iosKit';
import { useTheme, BRAND } from './theme';
import { inr } from './store';
import { tr, trf } from './i18n';
import { SOURCES, startNewCategories } from './optionSources';
import ParentAsk from './ParentAsk';
import { setMainParent, setSubParents, setSuperParents } from './categoryTree';
import { accountEmoji } from './bankMarks';
import { ALL_MONTHS, accountSummaries } from './expenseFilter';
import BalanceSheet from './BalanceSheet';
import AccountsSetupSheet from './AccountsSetupSheet';
import { Chip as KitChip, ChipRow as KitChipRow } from './kit/Chip';
import { withGuessedKinds } from './accountSetupCore';
import AccountTxnSheet from './AccountTxnSheet';
import { updatedWords } from './balanceCore';
import { AccountCard, AddAccountCard, AccountsGroupCard, AccountsSummary } from './ExpensesAccountsTab';
import { cardAccountInfo } from './cardAccountCore';
import { accountCardFigures } from './expensesHomeCore';
import { cleanLast4, accountSubtitle } from './expensesStageBCore';
import { ACCOUNT_GROUPS, MANAGE_LISTS, accountRows, listRows, renameItem, moveItem } from './expenseManage';

const stale = (a) => {
  const u = updatedWords(a);
  return u.never ? tr('Never updated') : u.days === 0 ? tr('Updated today') : trf(u.stale ? 'Not updated for {n} days' : 'Updated {n} days ago', { n: u.days });
};
const usedText = (n) => (n ? trf(n === 1 ? '{n} entry' : '{n} entries', { n }) : tr('Not used yet'));

function Head({ title, add, onAdd }) {
  const t = useTheme();
  if (t.ios) {
    return (
      <IosHead right={!!add && (
        <Pressable accessibilityRole="button" accessibilityLabel={tr(add)} onPress={onAdd} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: t.iosTok.blue, fontSize: t.fs(t.iosTok.rowText) }}>+ {tr(add)}</Text>
        </Pressable>
      )}>{tr(title)}</IosHead>
    );
  }
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 8, paddingHorizontal: 2 }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: t.fs(17), fontWeight: '800', flexShrink: 1 }}>{tr(title)}</Text>
      {!!add && (
        <Pressable accessibilityRole="button" accessibilityLabel={tr(add)} onPress={onAdd} hitSlop={10} style={{ minHeight: 32, justifyContent: 'center' }}>
          <Text style={{ color: t.accentText, fontWeight: '700', fontSize: t.fs(14) }}>+ {tr(add)}</Text>
        </Pressable>
      )}
    </Row>
  );
}

function ItemRow({ first, title, sub, right, onPress, hint }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${sub}. ${tr(hint)}`} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingVertical: 9, borderTopWidth: first ? 0 : 1, borderTopColor: t.border, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
        <Text style={{ color: t.text, fontWeight: '600', fontSize: t.fs(15) }} numberOfLines={2}>{title}</Text>
        <Small numberOfLines={1}>{sub}</Small>
      </View>
      {!!right && <Text style={{ color: t.text, fontWeight: '800', fontSize: t.fs(15), marginRight: 6 }}>{right}</Text>}
      <Text style={{ color: t.textDim, fontSize: t.fs(20) }}>›</Text>
    </Pressable>
  );
}

/** `onEditAccount(account)` opens the Expenses screen's own account sheet (name, kind, opening balance, delete). */
export default function ManageTab({ data, update, onEditAccount, onOpenEntry, onAddFor, onOpenDeliveries, onOpenLoans, section, monthKey: figureMonth }) {
  const t = useTheme();
  const [addAcct, setAddAcct] = useState(null);   // { kind, name, opening }
  const [addItem, setAddItem] = useState(null);   // { key, title, name }
  const [item, setItem] = useState(null);         // { key, title, value, name, used }
  const [txFor, setTxFor] = useState(null);       // the account whose transactions are shown
  const [setupOpen, setSetupOpen] = useState(false);   // "Set up accounts": types and balances after a CSV import
  const [balFor, setBalFor] = useState(null);     // the bank or credit card account whose balance is being updated
  const ex = data.expenses || {};
  const accounts = useMemo(() => accountRows(data), [data]);
  const balance = useMemo(() => {
    const m = {};
    for (const a of accountSummaries(ex.accounts, ex.txns || [], ALL_MONTHS)) m[a.id] = a.balance;
    return m;
  }, [ex.accounts, ex.txns]);
  const card = { marginBottom: 18, paddingVertical: 2, paddingHorizontal: 14 };
  // `section`: 'accounts' (only the account cards), 'lists' (only the category lists); nothing = both, as before.
  const showAccounts = section !== 'lists';
  const showLists = section !== 'accounts';
  const cards = t.ios && section === 'accounts';
  const kindWords = (a) => tr(a.kind === 'credit card' ? 'Credit card' : a.kind === 'payable' ? 'To pay' : a.kind === 'wallet' ? 'Wallet' : a.kind === 'cash' ? 'Cash' : 'Bank');

  const saveAccount = () => {
    const a = addAcct;
    const probe = SOURCES.account.add(data, a.name, { kind: a.kind, opening: Number(a.opening) || 0, last4: a.last4 });
    if (probe.error) return alertTr('Cannot add', probe.error);
    if (probe.existed) return alertTr('Already there', trf('An account called "{name}" already exists.', { name: a.name.trim() }));
    update((db) => SOURCES.account.add(db, a.name, { kind: a.kind, opening: Number(a.opening) || 0, last4: a.last4, id: probe.value }).db);
    setAddAcct(null);
  };
  const [askParents, setAskParents] = useState(false);    // a new main category or sub-category: which category / main category it belongs to
  const saveNewItem = (given) => {
    const src = SOURCES[addItem.key];
    const probe = src.add(data, addItem.name);
    if (probe.error) return alertTr('Cannot add', probe.error);
    if (probe.existed) return alertTr('Already there', trf('"{name}" is already in this list.', { name: probe.value }));
    const kind = addItem.key === 'mainCategory' ? 'main' : addItem.key === 'subCategoryList' ? 'sub' : addItem.key === 'superSubList' ? 'super' : null;
    const answered = !!given && typeof given === 'object' && (given.skip === true || typeof given.category === 'string');
    if (kind && !answered) { setAskParents(true); return; }
    update((db) => {
      const added = src.add(db, addItem.name).db;
      if (!kind || !answered || given.skip) return added;
      return kind === 'main' ? setMainParent(added, addItem.name.trim(), given.category) : kind === 'super' ? setSuperParents(added, addItem.name.trim(), given.sub, given.main, given.category) : setSubParents(added, addItem.name.trim(), given.main, given.category);
    });
    setAskParents(false);
    setAddItem(null);
  };
  // Clears the lists you pick from (main categories, categories, sub-categories); entries keep theirs and filters still find them.
  const startNewStructure = () => alertTr('Start a new category structure?',
    'All main categories, categories and sub-categories are cleared from the lists you pick from, so you can add your new ones. Every entry you have saved keeps its own, exactly as it is, and filters and reports still find them. Rename would change old entries too, so add new names with Add.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear the lists', style: 'destructive', onPress: () => update((db) => startNewCategories(db).db) },
    ]);
  const saveRename = () => {
    const probe = renameItem(data, item.key, item.value, item.name);
    if (probe.error) return alertTr('Cannot rename', probe.error);
    update((db) => renameItem(db, item.key, item.value, item.name).db);
    setItem(null);
  };
  const move = (dir) => {
    update((db) => moveItem(db, item.key, item.value, dir));
  };
  const removeItem = () => {
    const it = item;
    alertTr(trf('Delete "{name}"?', { name: it.value }),
      it.used
        ? trf(it.used > 1 ? '{n} existing records use it. They keep "{name}" - it just stops being offered here.' : '{n} existing record uses it. It keeps "{name}" - it just stops being offered here.', { n: it.used, name: it.value })
        : 'It will be removed from this list everywhere in the app.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => { update((db) => SOURCES[it.key].remove(db, it.value).db); setItem(null); } },
      ]);
  };
  const pos = item ? listRows(data, item.key).findIndex((o) => o.value === item.value) : -1;
  const count = item ? listRows(data, item.key).length : 0;

  // The summary card (Accounts tab): money in the accounts, what is owed on cards and credit, and this month's spend.
  const summary = useMemo(() => {
    let balanceSum = 0; let toPay = 0; let spent = 0;
    for (const a of accounts) {
      const bal = balance[a.id] ?? a.opening ?? 0;
      const f = accountCardFigures(a, ex.txns || [], figureMonth);
      const c = cardAccountInfo(a, bal, new Date(), ex.txns || []);
      spent += f.spent || 0;
      if (a.kind === 'credit card' || a.kind === 'payable') toPay += c && c.setup ? c.owed : Math.max(0, -bal);
      else balanceSum += bal;
    }
    return { balance: balanceSum, toPay, spent };
  }, [accounts, balance, ex.txns, figureMonth]);

  return (
    <View>
      {cards && !!accounts.length && <AccountsSummary balance={summary.balance} toPay={summary.toPay} spent={summary.spent} count={accounts.length} />}
      {cards && (
        <KitChipRow wrap style={{ marginBottom: 2 }}>
          <KitChip tone="blue" label="Set up accounts" onPress={() => { update((db) => withGuessedKinds(db).db); setSetupOpen(true); }} />
          {!!onOpenLoans && <KitChip tone="blue" label="Loans" onPress={onOpenLoans} />}
          {!!onOpenDeliveries && <KitChip tone="blue" label="Milk & Water" onPress={onOpenDeliveries} />}
        </KitChipRow>
      )}
      {!cards && <Small style={{ marginBottom: 14, ...(t.ios ? { marginHorizontal: t.iosTok.inset } : null) }}>Your banks, cards and categories in one place. What you change here shows in every list when you add an entry.</Small>}

      {showAccounts && ACCOUNT_GROUPS.map((g) => {
        const rows = accounts.filter((a) => a.group === g.key);
        if (!g.add && !rows.length) return null;
        return (
          <View key={g.key}>
            <Head title={g.title} add={cards ? null : g.add || null} onAdd={() => setAddAcct({ kind: g.kinds[0], name: '', opening: '' })} />
            {cards ? (
              <View>
                {!!rows.length && <AccountsGroupCard>
                {rows.map((a, accIndex) => {
                  const f = accountCardFigures(a, ex.txns || [], figureMonth);
                  const card = cardAccountInfo(a, balance[a.id] ?? a.opening ?? 0, new Date(), ex.txns || []);
                  const bankish = /bank|credit/i.test(a.kind || 'bank') && !(card && card.setup);   // a card with a limit gets its balance from the limit, not from "update balance"
                  return (
                    <AccountCard key={a.id} index={accIndex} name={a.name} kindLabel={accountSubtitle(kindWords(a), a)} spent={f.spent} balance={balance[a.id] ?? a.opening ?? 0} tint={f.tint} isCash={a.kind === 'cash'} card={card}
                      updated={bankish ? stale(a) : ''} canRefresh={bankish}
                      onPress={() => (onOpenEntry ? setTxFor(a) : bankish ? setBalFor(a) : onEditAccount(a))}
                      onRefresh={() => setBalFor(a)} onAdd={() => onAddFor && onAddFor(a)} />
                  );
                })}
                </AccountsGroupCard>}
                {!!g.add && <AddAccountCard label={tr(g.add)} onPress={() => setAddAcct({ kind: g.kinds[0], name: '', opening: '' })} />}
              </View>
            ) : t.ios ? (
            <IosGroup>
              {!rows.length && <IosRow title="None yet." />}
              {rows.map((a) => (
                <IosRow key={a.id} icon={accountEmoji(a.name, a.kind)} title={a.name} onPress={() => (onOpenEntry ? setTxFor(a) : /bank|credit/i.test(a.kind || 'bank') ? setBalFor(a) : onEditAccount(a))} value={inr(balance[a.id] ?? a.opening ?? 0)}
                  subtitle={`${tr(a.kind === 'credit card' ? 'Credit card' : a.kind === 'payable' ? 'To pay' : a.kind === 'wallet' ? 'Wallet' : a.kind === 'cash' ? 'Cash' : 'Bank')} · ${usedText(a.used)}${a.card ? ` · ${tr('Linked to Cards')}` : ''}${/bank|credit/i.test(a.kind || 'bank') ? ` · ${stale(a)}` : ''}`}
                  a11y={{ label: `${a.name}. ${tr(a.kind === 'credit card' ? 'Credit card' : a.kind === 'payable' ? 'To pay' : a.kind === 'wallet' ? 'Wallet' : a.kind === 'cash' ? 'Cash' : 'Bank')} · ${usedText(a.used)}. ${tr('Edit')}` }} />
              ))}
            </IosGroup>
            ) : (
            <Card style={card}>
              {!rows.length && <Small style={{ paddingVertical: 12 }}>{tr('None yet.')}</Small>}
              {rows.map((a, i) => (
                <ItemRow key={a.id} first={!i} title={a.name} hint="Edit"
                  sub={`${tr(a.kind === 'credit card' ? 'Credit card' : a.kind === 'payable' ? 'To pay' : a.kind === 'wallet' ? 'Wallet' : a.kind === 'cash' ? 'Cash' : 'Bank')} · ${usedText(a.used)}${a.card ? ` · ${tr('Linked to Cards')}` : ''}`}
                  right={inr(balance[a.id] ?? a.opening ?? 0)}
                  onPress={() => (onOpenEntry ? setTxFor(a) : /bank|credit/i.test(a.kind || 'bank') ? setBalFor(a) : onEditAccount(a))} />
              ))}
            </Card>

            )}          </View>
        );
      })}

      {showLists && MANAGE_LISTS.map((l) => {
        const rows = listRows(data, l.key);
        return (
          <View key={l.key}>
            <Head title={l.title} add="Add" onAdd={() => setAddItem({ key: l.key, title: l.title, name: '' })} />
            {t.ios ? (
            <IosGroup>
              {!rows.length && <IosRow title="None yet." />}
              {rows.map((o) => (
                <IosRow key={o.value} title={o.label} subtitle={usedText(o.used)} a11y={{ label: `${o.label}. ${usedText(o.used)}. ${tr('Rename or delete')}` }}
                  onPress={() => setItem({ key: l.key, title: l.title, value: o.value, name: o.value, used: o.used })} />
              ))}
            </IosGroup>
            ) : (
            <Card style={card}>
              {!rows.length && <Small style={{ paddingVertical: 12 }}>{tr('None yet.')}</Small>}
              {rows.map((o, i) => (
                <ItemRow key={o.value} first={!i} title={o.label} sub={usedText(o.used)} hint="Rename or delete"
                  onPress={() => setItem({ key: l.key, title: l.title, value: o.value, name: o.value, used: o.used })} />
              ))}
            </Card>

            )}          </View>
        );
      })}

      {/* The one action that clears the lists sits at the very bottom, after them (it was above the first list, the first thing seen). */}
      {showLists && (
        <KitChipRow style={{ marginTop: 16, marginBottom: 8 }}>
          <KitChip tone="bad" label="Start a new category structure" onPress={startNewStructure} />
        </KitChipRow>
      )}

      <AccountsSetupSheet visible={setupOpen} onClose={() => setSetupOpen(false)} data={data} update={update} />

      <Sheet visible={!!addAcct} onClose={() => setAddAcct(null)} title={addAcct?.kind === 'credit card' ? 'Add credit card' : addAcct?.kind === 'bank' ? 'Add bank' : 'Add cash or wallet'}>
        {!!addAcct && (
          <View>
            <Field label={addAcct.kind === 'credit card' ? 'Card name' : 'Name'} value={addAcct.name} onChangeText={(v) => setAddAcct({ ...addAcct, name: v })}
              placeholder={addAcct.kind === 'credit card' ? 'HDFC Millennia' : addAcct.kind === 'bank' ? 'SBI Savings' : 'Paytm'} />
            {(addAcct.kind === 'cash' || addAcct.kind === 'wallet') && (t.ios ? (
              <KitChipRow wrap style={{ marginBottom: 12 }}>{[['cash', 'Cash'], ['wallet', 'Wallet']].map(([k, label]) => <KitChip key={k} label={label} selected={addAcct.kind === k} onPress={() => setAddAcct({ ...addAcct, kind: k })} />)}</KitChipRow>
              ) : (
              <Row style={{ flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                {['cash', 'wallet'].map((k) => {
                  const on = addAcct.kind === k;
                  return (
                    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={k} onPress={() => setAddAcct({ ...addAcct, kind: k })}
                      style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, ...chipGlass(t, on) }}>
                      <Text style={{ color: on ? BRAND.white : t.text, fontWeight: '600' }}>{tr(k === 'cash' ? 'Cash' : 'Wallet')}</Text>
                    </Pressable>
                  );
                })}
              </Row>
            ))}
            {addAcct.kind !== 'cash' && <Field label="Last digits (optional)" keyboardType="number-pad" maxLength={4} value={addAcct.last4 || ''} onChangeText={(v) => setAddAcct({ ...addAcct, last4: cleanLast4(v) })} placeholder="0985" />}
            <Field label={addAcct.kind === 'credit card' ? 'Card bill amount today (optional, as a minus number)' : 'Opening balance (optional)'} keyboardType="numbers-and-punctuation"
              value={addAcct.opening} onChangeText={(v) => setAddAcct({ ...addAcct, opening: v.replace(/[^0-9.-]/g, '') })} placeholder="0" />
            <Btn title="Save" onPress={saveAccount} />
          </View>
        )}
      </Sheet>

      {!!addItem && (addItem.key === 'mainCategory' || addItem.key === 'subCategoryList' || addItem.key === 'superSubList') && (
        <ParentAsk visible={askParents} kind={addItem.key === 'mainCategory' ? 'main' : addItem.key === 'superSubList' ? 'super' : 'sub'} name={addItem.name.trim()} ex={data.expenses} categories={data.expenses?.spendCategories || []} mains={data.expenses?.mainCategories || []} subs={data.expenses?.subCategoryList || []} initial={null}
          onSave={(p) => saveNewItem(p)} onSkip={() => saveNewItem({ skip: true })} onClose={() => setAskParents(false)} />
      )}
      <Sheet visible={!!addItem} onClose={() => setAddItem(null)} title={addItem ? trf('Add to {list}', { list: tr(addItem.title) }) : ''}>
        {!!addItem && (
          <View>
            <Field label="Name" value={addItem.name} onChangeText={(v) => setAddItem({ ...addItem, name: v })} onSubmitEditing={saveNewItem} />
            <Btn title="Add" onPress={saveNewItem} />
          </View>
        )}
      </Sheet>

      <Sheet visible={!!item} onClose={() => setItem(null)} title={item ? tr(item.title) : ''}>
        {!!item && (
          <View>
            <Field label="Name" value={item.name} onChangeText={(v) => setItem({ ...item, name: v })} />
            <Small style={{ marginTop: -6, marginBottom: 12 }}>{item.used ? trf(item.used === 1 ? 'Renaming also changes the {n} entry that uses it.' : 'Renaming also changes the {n} entries that use it.', { n: item.used }) : tr('Not used by any entry yet.')}</Small>
            <Btn title="Save" onPress={saveRename} />
            <Row style={{ gap: 10, marginTop: 10 }}>
              <Btn kind="soft" icon="up" title="Move up" disabled={pos <= 0} onPress={() => move(-1)} style={{ flex: 1 }} />
              <Btn kind="soft" icon="down" title="Move down" disabled={pos < 0 || pos >= count - 1} onPress={() => move(1)} style={{ flex: 1 }} />
            </Row>
            <Btn kind="danger" title="Delete" onPress={removeItem} style={{ marginTop: 10 }} />
          </View>
        )}
      </Sheet>
      {!!txFor && !balFor && (
        <AccountTxnSheet account={txFor} balance={balance[txFor.id] ?? txFor.opening ?? 0} txns={ex.txns || []} onClose={() => setTxFor(null)}
          onOpenEntry={(x) => { setTxFor(null); onOpenEntry(x); }}
          onUpdateBalance={() => setBalFor(txFor)}
          onEdit={() => { const a = txFor; setTxFor(null); onEditAccount(a); }} />
      )}
      {!!balFor && <BalanceSheet account={balFor} current={balance[balFor.id] ?? balFor.opening ?? 0} update={update} onClose={() => setBalFor(null)} onEdit={(a) => { setBalFor(null); setTxFor(null); onEditAccount(a); }} />}
    </View>
  );
}
