import { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Calc from '../calc';
import { ASSET_CLASSES, TYPES } from '../entry';
import { useTheme } from '../theme';
import { useStore } from '../store';
import { money, number, today } from '../format';
import { DateValue, formStyles as styles, SelectPicker } from './HoldingForm';
import { Group, ListRow } from './ui';

const CLASS_ID = { Stock: 'stocks', 'Mutual fund': 'mf' };
const CLASS_LABEL = { stocks: 'Stock', mf: 'Mutual fund' };
const NEW = '＋ New';
const NEW_ACCOUNT = '＋ New account…';

/** One label-and-value row backed by a dropdown. */
function SelectRow({ label, value, placeholder, onPress }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.fieldRow}>
      <View style={styles.fieldLine}>
        <Text style={[styles.fieldLabel, { color: t.text }]}>{label}</Text>
        <View style={styles.selectValue}>
          <Text style={{ color: value ? t.text : t.muted, fontSize: 16, textAlign: 'right', flexShrink: 1 }} numberOfLines={1}>{value || placeholder}</Text>
          <Text style={{ color: t.muted, opacity: 0.6, fontSize: 20, marginLeft: 6 }}>›</Text>
        </View>
      </View>
    </Pressable>
  );
}

function InputRow({ label, value, onChange, placeholder, number: isNumber, hint }) {
  const t = useTheme();
  return (
    <View style={styles.fieldRow}>
      <View style={styles.fieldLine}>
        <Text style={[styles.fieldLabel, { color: t.text }]}>{label}</Text>
        <TextInput
          style={[styles.valueInput, { color: t.text }]}
          value={value}
          onChangeText={onChange}
          keyboardType={isNumber ? 'decimal-pad' : 'default'}
          placeholder={placeholder || 'Required'}
          placeholderTextColor={t.muted}
          accessibilityLabel={label}
        />
      </View>
      {hint ? <Text style={[styles.hint, { color: t.muted }]}>{hint}</Text> : null}
    </View>
  );
}

/**
 * New entry: record a buy, SIP or sell of a stock or mutual fund.
 * target: { assetClass?: 'stocks' | 'mf', holdingId? } or null when closed.
 */
export default function EntryForm({ target, onClose, onSaved, onImport }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { state, addEntry } = useStore();
  const accounts = state.settings.accounts || [];

  const [type, setType] = useState('Buy');
  const [assetClass, setAssetClass] = useState('stocks');
  const [holdingId, setHoldingId] = useState('');
  const [newName, setNewName] = useState('');
  const [account, setAccount] = useState('');
  const [newAccount, setNewAccount] = useState(false);
  const [amount, setAmount] = useState('');
  const [units, setUnits] = useState('');
  const [price, setPrice] = useState('');
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [picker, setPicker] = useState(null);

  useEffect(() => {
    if (!target) return;
    const cls = target.assetClass || 'stocks';
    setType('Buy'); setAssetClass(cls); setHoldingId(target.holdingId || ''); setNewName('');
    setAccount(accounts[0] || ''); setNewAccount(false);
    setAmount(''); setUnits(''); setPrice(''); setDate(today()); setNotes('');
    // Only reset when a new target opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const holdings = state.holdings[assetClass] || [];
  const titleKey = assetClass === 'stocks' ? 'name' : 'scheme';
  const held = holdings.find((h) => h.id === holdingId);
  const noun = assetClass === 'stocks' ? 'Stock' : 'Fund';
  const isSell = type === 'Sell';

  // What the entry works out to, shown before saving.
  const derived = useMemo(() => {
    const a = Calc.num(amount);
    const u = Calc.has(units) && Calc.num(units) > 0 ? Calc.num(units) : null;
    const p = Calc.has(price) && Calc.num(price) > 0 ? Calc.num(price) : null;
    if (!(a > 0)) return '';
    if (!u && p) return `${number(Math.round((a / p) * 10000) / 10000)} units at ${money(p, true)}`;
    if (u && !p) return `${number(u)} units at ${money(a / u, true)} each`;
    if (u && p) return `${number(u)} units at ${money(p, true)}`;
    return assetClass === 'stocks' ? 'Enter the units or the share price' : '';
  }, [amount, units, price, assetClass]);

  if (!target) return null;

  const pickHolding = () => setPicker({
    title: noun,
    options: holdings.map((h) => h[titleKey]).concat([`${NEW} ${noun.toLowerCase()}`]),
    value: held ? held[titleKey] : '',
    onPick: (o) => {
      const h = holdings.find((x) => x[titleKey] === o);
      setHoldingId(h ? h.id : '');
      if (h) setNewName('');
      setPicker(null);
    },
  });
  const pickAccount = () => setPicker({
    title: isSell ? 'Credited to' : 'Paid from',
    options: accounts.concat([NEW_ACCOUNT]),
    value: newAccount ? NEW_ACCOUNT : account,
    onPick: (o) => {
      if (o === NEW_ACCOUNT) { setNewAccount(true); setAccount(''); } else { setNewAccount(false); setAccount(o); }
      setPicker(null);
    },
  });

  const save = () => {
    const r = addEntry({
      type: type.toLowerCase(), assetClass, holdingId: holdingId || undefined, name: newName,
      account, amount, units, price, date, notes,
    });
    if (r.error) { Alert.alert('Check the entry', r.error); return; }
    onSaved(r.transaction);
    onClose();
  };

  const showNewName = !held;
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.head, { paddingTop: insets.top + 8 }]}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}><Text style={{ color: t.accent, fontSize: 17 }}>Cancel</Text></Pressable>
          <Text style={[styles.title, { color: t.text, textTransform: 'none' }]}>New entry</Text>
          <Pressable onPress={save} accessibilityRole="button" accessibilityLabel="Save" hitSlop={10}><Text style={{ color: t.accent, fontSize: 17, fontWeight: '700' }}>Save</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
          {onImport ? (
            <View style={{ marginBottom: 16 }}>
              <Group inset={56}>
                <ListRow icon="camera" color={t.accent} title="Import from a broker screenshot"
                  subtitle={assetClass === 'stocks' ? 'Fills the stock and every purchase for you' : 'Fills the fund, units, NAV and invested amount'}
                  chevron onPress={() => { const kind = assetClass; onClose(); setTimeout(() => onImport(kind), 250); }} />
              </Group>
            </View>
          ) : null}

          <Group>
            <SelectRow label="Type" value={type} onPress={() => setPicker({ title: 'Type', options: TYPES, value: type, onPick: (o) => { setType(o); setPicker(null); } })} />
            <SelectRow label="Asset class" value={CLASS_LABEL[assetClass]} onPress={() => setPicker({
              title: 'Asset class', options: ASSET_CLASSES, value: CLASS_LABEL[assetClass],
              onPick: (o) => { setAssetClass(CLASS_ID[o]); setHoldingId(''); setNewName(''); setPicker(null); },
            })} />
            <SelectRow label={noun} value={held ? held[titleKey] : ''} placeholder={holdings.length ? 'Choose' : `New ${noun.toLowerCase()}`} onPress={pickHolding} />
            {showNewName ? <InputRow label={`${noun} name`} value={newName} onChange={setNewName} placeholder={assetClass === 'stocks' ? 'e.g. ITC' : 'e.g. Flexi Cap Fund'} /> : null}
            <SelectRow label={isSell ? 'Credited to' : 'Paid from'} value={newAccount ? '' : account} placeholder={newAccount ? 'New account' : 'Choose'} onPress={pickAccount} />
            {newAccount ? <InputRow label="Account name" value={account} onChange={setAccount} placeholder="e.g. HDFC Salary" /> : null}
          </Group>

          <View style={{ marginTop: 16 }}>
            <Group>
              <InputRow label="Total amount (₹)" value={amount} onChange={setAmount} number />
              <InputRow label="Units" value={units} onChange={setUnits} number placeholder="Optional" />
              <InputRow label={assetClass === 'stocks' ? 'Share price (₹)' : 'Current NAV (₹)'} value={price} onChange={setPrice} number placeholder="Optional"
                hint="Also becomes the current price of the holding" />
              <View style={styles.fieldRow}>
                <View style={styles.fieldLine}>
                  <Text style={[styles.fieldLabel, { color: t.text }]}>Date</Text>
                  <DateValue value={date} onChange={setDate} label="Transaction date" />
                </View>
              </View>
            </Group>
          </View>

          <View style={{ marginTop: 16 }}>
            <Group>
              <View style={styles.fieldRow}>
                <TextInput style={[styles.notes, { color: t.text }]} value={notes} onChangeText={setNotes} multiline placeholder="Notes" placeholderTextColor={t.muted} accessibilityLabel="Notes" />
              </View>
            </Group>
          </View>
        </ScrollView>
        {derived ? (
          <View style={[styles.preview, { backgroundColor: t.bar, borderColor: t.line, paddingBottom: insets.bottom + 10 }]}>
            <Text style={{ color: t.text, fontSize: 13 }}>{isSell ? 'Selling' : 'Adding'} <Text style={{ fontWeight: '700' }}>{derived}</Text></Text>
          </View>
        ) : <View style={{ height: insets.bottom }} />}
      </KeyboardAvoidingView>
      <SelectPicker
        visible={!!picker}
        title={picker ? picker.title : ''}
        options={picker ? picker.options : []}
        value={picker ? picker.value : ''}
        onClose={() => setPicker(null)}
        onPick={(o) => picker && picker.onPick(o)}
      />
    </Modal>
  );
}
