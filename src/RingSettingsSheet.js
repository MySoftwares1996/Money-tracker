/**
 * "Ring settings" of the Daily Expenses Home: what the ring counts (every main category and category is ticked; tap one to leave it out; a category added later
 * counts by itself; by default only Savings is left out), what it must not exceed (the Savings-less share, a typed amount or the whole salary), and what happens
 * when it goes over (red ring, a "₹X over" line, notices at 80% and 100%). Saved in settings.ringCfg (src/ringCore.js).
 */
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTheme } from './theme';
import { Sheet, Field, Btn } from './ui';
import { GlassSwitch as Switch } from './glass';
import { useExpensesLook } from './expensesLook';
import { tr } from './i18n';
import { RING_LIMITS, ringCfg, ringChoices, ringExcluded } from './ringCore';
import { toggleLabel } from './expensesHomeCore';

const Chip = ({ label, on, onPress }) => {
  const t = useTheme();
  const L = useExpensesLook();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={{ minHeight: 32, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 99, marginRight: 6, marginBottom: 6, backgroundColor: on ? L.primary : L.track }}>
      <Text style={{ color: on ? L.onPrimary : L.ink, fontSize: t.fs(14), fontWeight: on ? '700' : '500' }}>{on ? `✓ ${label}` : label}</Text>
    </Pressable>
  );
};

const Head = ({ children }) => {
  const t = useTheme();
  const L = useExpensesLook();
  return <Text accessibilityRole="header" style={{ color: L.secondary, fontSize: t.fs(12), textTransform: 'uppercase', marginTop: 10, marginBottom: 4 }}>{tr(children)}</Text>;
};

const SwitchRow = ({ label, value, onChange }) => {
  const t = useTheme();
  const L = useExpensesLook();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40 }}>
      <Text style={{ flex: 1, color: L.ink, fontSize: t.fs(15) }}>{tr(label)}</Text>
      <Switch accessibilityLabel={tr(label)} value={value} onValueChange={onChange} />
    </View>
  );
};

export default function RingSettingsSheet({ visible, onClose, saved, txns, mainNames, categoryNames, onSave }) {
  const t = useTheme();
  const L = useExpensesLook();
  const cfg = ringCfg(saved);
  const { mains, categories } = ringChoices(txns, mainNames, categoryNames);
  const known = [...mains, ...categories];
  const excluded = ringExcluded(cfg, known);
  const toggle = (name) => set({ include: [], exclude: excluded.includes(name) ? excluded.filter((n) => n !== name) : [...excluded, name] });
  const set = (patch) => onSave({ ...cfg, ...patch });
  return (
    <Sheet visible={visible} onClose={onClose} title={tr('Ring settings')} full>
      <Head>What the ring counts</Head>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {mains.map((m) => <Chip key={`m:${m}`} label={m} on={!excluded.includes(m)} onPress={() => toggle(m)} />)}
        {categories.map((c) => <Chip key={`c:${c}`} label={c} on={!excluded.includes(c)} onPress={() => toggle(c)} />)}
      </View>
      <Text style={{ color: L.secondary, fontSize: t.fs(12.5) }}>{tr('Ticked ones are added into the ring. A new category counts by itself.')}</Text>
      <View style={{ flexDirection: 'row', marginTop: 8 }}>
        <Btn title="Select all" kind="ghost" style={{ marginRight: 8 }} onPress={() => set({ include: [], exclude: [] })} />
        <Btn title="Clear all (none)" kind="ghost" onPress={() => set({ include: [], exclude: known })} />
      </View>

      <Head>What it must not exceed</Head>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {RING_LIMITS.map(([k, label]) => <Chip key={k} label={tr(label)} on={cfg.limit === k} onPress={() => set({ limit: k })} />)}
      </View>
      {cfg.limit === 'own' && <Field label="My own amount (₹)" keyboardType="numeric" value={cfg.own ? String(cfg.own) : ''} onChangeText={(v) => set({ own: Number(String(v).replace(/[^0-9.]/g, '')) || 0 })} placeholder="28000" />}

      <Head>When it goes over</Head>
      <SwitchRow label="Ring turns red" value={cfg.red} onChange={(v) => set({ red: v })} />
      <SwitchRow label="Show what went over" value={cfg.showOver} onChange={(v) => set({ showOver: v })} />
      <SwitchRow label="Warn me at 80% and 100%" value={cfg.warn} onChange={(v) => set({ warn: v })} />
    </Sheet>
  );
}
