/**
 * Investments → Home: "Allocation vs target". Each class's share now against the share you aim for (a bar with a tick at the target),
 * and for a class under its target the new money that would bring it up. A guide for adding new money, not advice to sell.
 * The targets are kept in the investments settings (`settings.targets`, { classId: percent }) and edited in a small sheet with −/+ chips.
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { useStore } from '../store';
import { money, moneyShort } from '../format';
import { allocationVsTarget, stepTarget } from '../allocation';
import { Button, Group, SectionLabel } from './ui';
import { Chip, ChipRow } from '../../kit/Chip';

export default function TargetCard({ perCat }) {
  const t = useTheme();
  const { state, setSetting } = useStore();
  const [editing, setEditing] = useState(null);   // a working copy of the targets while the sheet is open
  const targets = state.settings.targets || {};
  const cats = perCat.map((x) => ({ id: x.cat.id, label: x.cat.label, current: x.s.current, color: t[x.cat.colorKey] }));
  const colorOf = Object.fromEntries(cats.map((c) => [c.id, c.color]));
  const a = allocationVsTarget(cats, targets);
  if (!a.total) return null;

  const open = () => setEditing(Object.fromEntries(cats.map((c) => [c.id, Number(targets[c.id]) || 0])));
  const sum = editing ? Object.values(editing).reduce((s, v) => s + (Number(v) || 0), 0) : 0;
  const save = () => {
    const next = Object.fromEntries(Object.entries(editing).filter(([, v]) => Number(v) > 0));
    setSetting('targets', next);
    setEditing(null);
  };

  return (
    <>
      <SectionLabel>Allocation vs target</SectionLabel>
      <Group>
        {!a.set ? (
          <Pressable accessibilityRole="button" onPress={open} style={{ padding: 14 }}>
            <Text style={{ color: t.text, fontSize: 15, fontWeight: '600' }}>Set a target share for each kind</Text>
            <Text style={{ color: t.muted, fontSize: 13, marginTop: 3 }}>See how far each one is from it, and where new money would bring things closer.</Text>
            <Text style={{ color: t.accent, fontSize: 14, fontWeight: '700', marginTop: 8 }}>Set targets ›</Text>
          </Pressable>
        ) : (
          <>
            {a.rows.map((r, i) => (
              <View key={r.id} accessible accessibilityLabel={`${r.label}: ${r.pct} percent now${r.target != null ? `, target ${r.target} percent` : ''}${r.add > 0 ? `. Add ${money(r.add)} to reach it` : ''}`}
                style={{ paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: t.line }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
                  <Text style={{ color: t.text, fontSize: 15, fontWeight: '600' }}><Text style={{ color: colorOf[r.id] }}>● </Text>{r.label}</Text>
                  <Text style={{ color: t.muted, fontSize: 13, fontVariant: ['tabular-nums'] }}>
                    <Text style={{ color: t.text, fontWeight: '700' }}>{`${Math.round(r.pct)}%`}</Text>{r.target != null ? `  ·  target ${r.target}%` : '  ·  no target'}
                  </Text>
                </View>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: t.surface2, marginTop: 7, overflow: 'visible' }}>
                  <View style={{ width: `${Math.max(1, Math.min(100, r.pct))}%`, height: 8, borderRadius: 4, backgroundColor: colorOf[r.id] || t.accent }} />
                  {r.target != null ? <View style={{ position: 'absolute', left: `${Math.min(99, r.target)}%`, top: -3, width: 2, height: 14, borderRadius: 1, backgroundColor: t.text }} /> : null}
                </View>
                {r.add > 0 ? (
                  <Text style={{ color: t.accent, fontSize: 13, fontWeight: '600', marginTop: 6 }}>{`Add ${moneyShort(r.add)} here to get close to target`}</Text>
                ) : r.gap != null && r.gap < -2 ? (
                  <Text style={{ color: t.muted, fontSize: 13, marginTop: 6 }}>{`Above target by ${Math.abs(Math.round(r.gap))} points: put new money elsewhere`}</Text>
                ) : r.target != null ? (
                  <Text style={{ color: t.pos, fontSize: 13, marginTop: 6 }}>On target</Text>
                ) : null}
              </View>
            ))}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }}>
              <Text style={{ color: t.muted, fontSize: 12, flex: 1, marginRight: 10 }}>A guide for adding new money, not advice to sell.</Text>
              <Pressable accessibilityRole="button" onPress={open} hitSlop={10} style={{ flexShrink: 0 }}>
                <Text numberOfLines={1} style={{ color: t.accent, fontSize: 15, fontWeight: '700' }}>Edit targets</Text>
              </Pressable>
            </View>
          </>
        )}
      </Group>

      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: t.overlay }}>
          <View style={{ backgroundColor: t.surface, borderRadius: 22, padding: 18, maxHeight: '85%' }}>
            <Text style={{ color: t.text, fontSize: 20, fontWeight: '800' }}>Target shares</Text>
            <Text style={{ color: sum === 100 ? t.muted : t.neg, fontSize: 13, marginTop: 4, marginBottom: 8 }}>{sum === 100 ? 'Adds up to 100%.' : `Adds up to ${sum}%: aim for 100%.`}</Text>
            <ScrollView>
              {editing ? cats.filter((c) => c.current > 0 || editing[c.id] > 0).map((c) => (
                <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }}>
                  <Text numberOfLines={1} style={{ flex: 1, color: t.text, fontSize: 15 }}><Text style={{ color: c.color }}>● </Text>{c.label}</Text>
                  <ChipRow>
                    <Chip label="−5" accessibilityLabel={`Lower ${c.label} target`} onPress={() => setEditing((e) => ({ ...e, [c.id]: stepTarget(e[c.id], -1) }))} />
                    <Text style={{ color: t.text, fontSize: 15, fontWeight: '700', width: 46, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{`${editing[c.id] || 0}%`}</Text>
                    <Chip label="+5" accessibilityLabel={`Raise ${c.label} target`} onPress={() => setEditing((e) => ({ ...e, [c.id]: stepTarget(e[c.id], 1) }))} />
                  </ChipRow>
                </View>
              )) : null}
            </ScrollView>
            <ChipRow style={{ marginTop: 8 }}>
              <Chip label="Clear all" onPress={() => setEditing((e) => Object.fromEntries(Object.keys(e).map((k) => [k, 0])))} />
            </ChipRow>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <Button title="Cancel" onPress={() => setEditing(null)} style={{ flex: 1, backgroundColor: t.surface2 }} />
              <Button title="Save" variant="primary" onPress={save} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}
