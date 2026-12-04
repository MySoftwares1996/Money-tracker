import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Calc from '../calc';
import { useTheme, toneColor } from '../theme';
import { rowsFor, useStore } from '../store';
import { fmtDate, money, number, pct, signed } from '../format';
import { Badge, Button, Group, ListRow, Muted, NavBar, Pill, SectionLabel, TextButton, Toolbar } from '../components/ui';

/** Small prompt for the number that changes most: price, NAV, market value. */
function QuickUpdate({ field, value, onSave, onClose }) {
  const t = useTheme();
  const [text, setText] = useState(Calc.has(value) ? String(value) : '');
  const label = (field.short || field.label.replace(/ \(₹\)$/, '')).toLowerCase();
  const save = () => {
    const s = text.trim();
    if (s !== '' && !Calc.has(s)) { Alert.alert('Check the number', `Enter the new ${label} as a number.`); return; }
    onSave(s === '' ? undefined : Calc.num(s));
    onClose();
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={[styles.backdrop, { backgroundColor: t.overlay }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.sheet, { backgroundColor: t.surface }]}>
          <Text style={{ color: t.text, fontSize: 20, fontWeight: '800', marginBottom: 12 }}>Update {label}</Text>
          <TextInput
            autoFocus
            value={text}
            onChangeText={setText}
            keyboardType="decimal-pad"
            placeholder="₹"
            placeholderTextColor={t.muted}
            onSubmitEditing={save}
            accessibilityLabel={`New ${label}`}
            style={[styles.input, { color: t.text, backgroundColor: t.bg }]}
          />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <Button title="Cancel" onPress={onClose} style={{ flex: 1, backgroundColor: t.surface2 }} />
            <Button title="Save" variant="primary" onPress={save} style={{ flex: 1 }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function formatField(f, v) {
  if (f.type === 'date') return fmtDate(v);
  if (f.type === 'number') return f.money ? money(Calc.num(v), true) : `${number(Calc.num(v))}${f.key === 'rate' ? '%' : ''}`;
  return String(v);
}

/** Everything about one holding on one page. */
export default function DetailScreen({ cat, id, back, onBack, onEdit, onDuplicate, onNewEntry, onClosed }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { state, patchItem, deleteItem } = useStore();
  const [updating, setUpdating] = useState(false);
  const row = rowsFor(state, cat).find((r) => r.item.id === id);

  // The holding was deleted (or never existed): leave the page.
  useEffect(() => { if (!row) onClosed(); }, [row, onClosed]);
  if (!row) return null;

  const { item, v } = row;
  const precise = cat.id === 'stocks' || cat.id === 'mf';
  const inline = cat.fields.find((f) => f.inline);
  const lots = Array.isArray(item.lots) ? item.lots : [];
  const txs = (state.transactions || []).filter((x) => x.holdingId === id);

  // One row per purchase, newest first, with what it is worth at today's price or NAV.
  const fund = cat.id === 'mf';
  const lotQty = lots.reduce((a, l) => a + Calc.num(l.qty), 0);
  const unitNow = fund ? (Calc.has(item.nav) ? Calc.num(item.nav) : null) : (lotQty > 0 ? v.current / lotQty : null);
  const purchaseRows = lots
    .map((l) => {
      const units = fund ? (Calc.has(l.units) ? Calc.num(l.units) : null) : Calc.num(l.qty);
      const cost = fund ? Calc.num(l.amount) : units * Calc.num(l.price);
      const price = Calc.has(l.price) ? Calc.num(l.price) : units ? cost / units : null;
      const detail = units !== null
        ? `${number(units)} ${fund ? 'units' : 'shares'}${price !== null ? ` at ${fund ? 'NAV ' : ''}${money(price, true)}` : ''}`
        : undefined;
      return { date: l.date || null, cost, detail, now: units !== null && unitNow ? units * unitNow : null };
    })
    .filter((r) => r.cost > 0)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const hasValue = (f) => item[f.key] !== undefined && item[f.key] !== null && String(item[f.key]).trim() !== '';
  const liveDay = item.priceDate || item.navDate || null;   // set only when a live quote was fetched
  const details = cat.fields.filter((f) => f.key !== cat.titleKey && f.type !== 'lots' && f.type !== 'textarea' && hasValue(f));

  const confirmDelete = () => Alert.alert('Delete holding', `Delete "${item[cat.titleKey]}"? This cannot be undone.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => deleteItem(cat.id, id) },
  ]);

  return (
    <View style={{ flex: 1 }}>
      <NavBar back={back} onBack={onBack} right={<TextButton onPress={onEdit}>Edit</TextButton>} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}>
        <Muted style={{ marginTop: 6, marginLeft: 2 }}>{item[cat.titleKey]}</Muted>
        <Text style={{ color: t.text, fontSize: 38, fontWeight: '800', letterSpacing: -0.8 }} accessibilityLabel={`Current value ${money(v.current, precise)}`}>{money(v.current, precise)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, marginLeft: 2 }}>
          {v.invested > 0 && Math.abs(v.gain) > 0.5
            ? <Pill value={v.gain}>{v.gain >= 0 ? '▲' : '▼'} {signed(Math.abs(v.gain), false, precise).replace(/^[+−]/, '')} · {pct(row.gainPct, 2).replace(/^\+/, '')}</Pill>
            : <Muted style={{ fontSize: 14 }}>{v.costKnown === false ? 'No purchase cost entered' : 'No change yet'}</Muted>}
          {v.estimated ? <Badge label="estimated" /> : v.fromRate ? <Badge label="at today's rate" /> : null}
        </View>

        <SectionLabel>Summary</SectionLabel>
        <Group>
          <ListRow title="Invested" value={v.costKnown === false ? '—' : money(v.invested, precise)} />
          {row.xirr !== null && row.xirr !== undefined ? <ListRow title="Yearly return (XIRR)" value={<Text style={{ color: toneColor(t, row.xirr) }}>{pct(row.xirr, 2)}</Text>} /> : null}
          {row.cagr !== null && row.cagr !== undefined ? <ListRow title="Yearly return (CAGR)" value={<Text style={{ color: toneColor(t, row.cagr) }}>{pct(row.cagr, 1)}</Text>} /> : null}
          {cat.id === 'property' && v.liability > 0 ? <ListRow title="Loan outstanding" value={<Text style={{ color: t.neg }}>{money(v.liability)}</Text>} /> : null}
          {cat.id === 'property' ? <ListRow title="Net equity" value={money(v.equity)} /> : null}
        </Group>

        {details.length ? (
          <>
            <SectionLabel>Details</SectionLabel>
            <Group>
              {details.map((f) => <ListRow key={f.key} title={f.label.replace(/ \(₹\)$/, '')} value={cat.id === 'mf' && f.key === 'invested' ? money(v.invested, true) : formatField(f, item[f.key])} />)}
              {liveDay ? <ListRow title="Live quote date" value={fmtDate(liveDay)} /> : null}
            </Group>
          </>
        ) : null}

        {purchaseRows.length ? (
          <>
            <SectionLabel>Purchase history</SectionLabel>
            <Group>
              {purchaseRows.map((r, i) => (
                <ListRow key={i}
                  title={r.date ? fmtDate(r.date) : `Purchase ${purchaseRows.length - i}`}
                  subtitle={r.detail}
                  value={money(r.cost, true)}
                  pill={r.now !== null ? <Pill value={r.now - r.cost}>{pct((r.now - r.cost) / r.cost, 1)}</Pill> : null}
                  valueSub={r.now === null ? undefined : undefined} />
              ))}
            </Group>
            <Muted style={{ marginTop: 6, marginLeft: 16, fontSize: 12 }}>Each purchase with what it is worth today.</Muted>
          </>
        ) : null}

        {txs.length ? (
          <>
            <SectionLabel>Transactions</SectionLabel>
            <Group>
              {txs.map((x) => (
                <ListRow key={x.id}
                  title={`${x.type === 'sip' ? 'SIP' : x.type === 'sell' ? 'Sell' : 'Buy'}${x.units ? ` · ${number(x.units)} units` : ''}`}
                  subtitle={[x.date ? fmtDate(x.date) : null, x.account || null].filter(Boolean).join(' · ')}
                  value={`${x.type === 'sell' ? '+' : '−'}${money(x.amount, true)}`} />
              ))}
            </Group>
          </>
        ) : null}

        {item.notes ? (
          <>
            <SectionLabel>Notes</SectionLabel>
            <Group><View style={{ padding: 14 }}><Text style={{ color: t.text, fontSize: 15 }}>{item.notes}</Text></View></Group>
          </>
        ) : null}

        <View style={{ height: 22 }} />
        <Group><ListRow title="Delete holding" destructive onPress={confirmDelete} /></Group>
      </ScrollView>

      <Toolbar bottomInset={insets.bottom}>
        {onNewEntry ? <Button title="New entry" onPress={onNewEntry} style={{ flex: 1 }} /> : <Button title="Duplicate" onPress={onDuplicate} style={{ flex: 1 }} />}
        {inline ? <Button title={`Update ${(inline.short || inline.label.replace(/ \(₹\)$/, '')).toLowerCase()}`} variant="primary" onPress={() => setUpdating(true)} style={{ flex: 1.3 }} /> : null}
      </Toolbar>
      {updating && inline ? (
        <QuickUpdate field={inline} value={item[inline.key]} onClose={() => setUpdating(false)} onSave={(val) => patchItem(cat.id, id, { [inline.key]: val })} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 24 },
  sheet: { borderRadius: 22, padding: 20 },
  input: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 24, fontWeight: '700' },
});
