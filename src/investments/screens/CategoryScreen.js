import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Calc from '../calc';
import { metalHeld } from '../metalHeld';
import { toneColor, useTheme } from '../theme';
import { rowsFor, useStore } from '../store';
import { fmtDate, fmtTime, money, moneyShort, number, pct, signed, today } from '../format';
import { refreshWithAlert } from '../components/refreshAlert';
import { FloatingAdd, Group, LargeTitle, ListRow, Muted, NavBar, Pill, SectionLabel } from '../components/ui';

/** One-line description of a holding, from the fields flagged for the list. */
export function subtitle(cat, item) {
  return cat.fields
    .filter((f) => f.card && f.key !== cat.titleKey && !f.money && !f.inline)
    .map((f) => {
      const v = item[f.key];
      if (!Calc.has(v) && (v === undefined || v === '')) return null;
      if (f.type === 'date') return `${f.short || f.label} ${fmtDate(v)}`;
      if (f.type === 'number') return `${number(Calc.num(v))}${f.key === 'rate' ? '%' : ''} ${f.key === 'rate' ? '' : (f.short || f.label).toLowerCase()}`.trim();
      return String(v);
    })
    .filter(Boolean)
    .concat(Array.isArray(item.lots) && item.lots.length ? [`${item.lots.length} purchase${item.lots.length === 1 ? '' : 's'}`] : [])
    .join(' · ');
}

function RateInput({ k, label, ph }) {
  const t = useTheme();
  const { state, setRate } = useStore();
  const saved = state.settings[k];
  const [text, setText] = useState(Calc.has(saved) ? String(saved) : '');
  useEffect(() => { setText(Calc.has(saved) ? String(saved) : ''); }, [saved]);
  return (
    <View style={{ flex: 1, marginHorizontal: 4 }}>
      <Muted style={{ marginBottom: 4 }}>{label}</Muted>
      <TextInput
        value={text}
        onChangeText={setText}
        onEndEditing={() => {
          const v = text.trim();
          if (v === (Calc.has(saved) ? String(saved) : '')) return;
          if (v !== '' && !Calc.has(v)) { setText(Calc.has(saved) ? String(saved) : ''); return; }
          setRate(k, v === '' ? '' : Calc.num(v));
        }}
        keyboardType="decimal-pad"
        placeholder={ph || '₹ / gram'}
        placeholderTextColor={t.muted}
        accessibilityLabel={ph ? `${label} India premium` : `${label} rate per gram`}
        style={[styles.rateInput, { color: t.text, backgroundColor: t.bg }]}
      />
    </View>
  );
}

/** Grams held of each metal, and by whom (from each holding's "Whose" note). */
function HeldPanel({ items }) {
  const t = useTheme();
  const h = useMemo(() => metalHeld(items), [items]);
  if (!h.byMetal.length) return null;
  const g = (x) => `${x} g`;
  return (
    <>
      <SectionLabel>Held</SectionLabel>
      <Group>
        <View style={{ padding: 14 }}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: '700' }}>{h.byMetal.map((x) => `${x.metal} ${g(x.grams)}`).join('  ·  ')}</Text>
          {h.byOwner.length > 1 || (h.byOwner[0] && h.byOwner[0].owner !== 'Not set') ? (
            <Text style={{ color: t.muted, fontSize: 13, marginTop: 4 }}>{`By owner: ${h.byOwner.map((x) => `${x.owner} ${g(x.grams)}`).join(' · ')}`}</Text>
          ) : null}
        </View>
      </Group>
    </>
  );
}

/** Gold, silver and platinum are valued from today's rates; collapsed to one line until tapped. */
function RatesPanel() {
  const t = useTheme();
  const { state, refresh } = useStore();
  const [busy, setBusy] = useState(null);
  const s = state.settings;
  const [open, setOpen] = useState(!(Calc.num(s.goldRate) > 0 || Calc.num(s.silverRate) > 0));
  const summary = [['Gold', s.goldRate], ['Silver', s.silverRate], ['Platinum', s.platinumRate]]
    .filter(([, v]) => Calc.num(v) > 0).map(([n, v]) => `${n} ₹${number(Calc.num(v))}`).join(' · ');
  return (
    <Group>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel="Today's rates" style={styles.ratesHead}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>Today's rates (per gram)</Text>
          <Muted>{summary || 'Not set. Values show at cost until you add rates'}</Muted>
          {s.ratesSource ? <Muted style={{ fontSize: 12 }}>Live from {s.ratesSource}{s.pricesUpdated ? `, ${fmtTime(s.pricesUpdated)}` : ''}</Muted> : null}
        </View>
        <Text style={{ color: t.accent, fontSize: 16 }}>{open ? 'Done' : 'Edit'}</Text>
      </Pressable>
      {open ? (
        <View style={{ padding: 12 }}>
          <View style={{ flexDirection: 'row', marginHorizontal: -4 }}>
            <RateInput k="goldRate" label="Gold 24K" />
            <RateInput k="silverRate" label="Silver 999" />
            <RateInput k="platinumRate" label="Platinum" />
          </View>
          <Pressable onPress={() => refreshWithAlert(refresh, ['metals'], setBusy)} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Get live rates"
            style={{ marginTop: 10, paddingVertical: 10, borderRadius: 12, backgroundColor: t.accentSoft, alignItems: 'center' }}>
            <Text style={{ color: t.accent, fontSize: 15, fontWeight: '700' }}>{busy || 'Get live rates now'}</Text>
          </Pressable>
          <Muted style={{ marginTop: 10, marginBottom: 2, fontSize: 12 }}>India premium over the world price (duty, GST). Change it if live rates differ from your jeweller</Muted>
          <View style={{ flexDirection: 'row', marginHorizontal: -4 }}>
            <RateInput k="goldAdjust" label="Gold %" ph="6" />
            <RateInput k="silverAdjust" label="Silver %" ph="6" />
            <RateInput k="platinumAdjust" label="Platinum %" ph="0" />
          </View>
          <Muted style={{ marginTop: 8, fontSize: 12 }}>Value = net weight × rate × purity (22K = 91.6%, 18K = 75%).</Muted>
        </View>
      ) : null}
    </Group>
  );
}

/** Where a stock price or fund NAV came from: live (a quote within the last few days), manual, or old. */
export function priceStatus(cat, item) {
  if (cat.id !== 'stocks' && cat.id !== 'mf') return null;
  if (item.priceMode === 'Manual only') return 'manual';
  const day = cat.id === 'stocks' ? item.priceDate : item.navDate;
  if (!day) return 'manual';
  return Calc.recent(day, today()) ? 'live' : 'old';
}

const STATUS_TEXT = { live: 'Live price', manual: 'Price entered by you', old: 'Old quote: tap Get latest to update' };

/** "Updated 9:20 am" under the summary; tap it to refresh now. */
function UpdatedLine({ cat, busy, onRefresh }) {
  const t = useTheme();
  const { state } = useStore();
  const at = fmtTime(state.settings.pricesUpdated);
  return (
    <Pressable onPress={onRefresh} accessibilityRole="button" accessibilityLabel="Refresh prices" style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingLeft: 4 }}>
      <Text style={{ color: t.accent, fontSize: 14, fontWeight: '600' }}>↻ </Text>
      <Text style={{ color: t.muted, fontSize: 13 }}>
        {busy ? 'Getting latest…' : at ? `Updated ${at}. Pull down or tap to refresh` : `Tap to get latest ${cat.id === 'mf' ? 'NAV' : cat.id === 'stocks' ? 'prices' : 'rates'}`}
      </Text>
    </Pressable>
  );
}

/** One column of the figures under a holding's name. */
function Metric({ label, value, color, align }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: align || 'flex-start' }}>
      <Text style={{ color: t.muted, fontSize: 11, letterSpacing: 0.3 }}>{label.toUpperCase()}</Text>
      <Text style={{ color: color || t.text, fontSize: 14, fontWeight: '700', marginTop: 1 }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

/** A holding with what it cost, what it has returned and its XIRR, all visible without opening it. */
function HoldingRow({ cat, row, precise, compact, onPress }) {
  const t = useTheme();
  const { item, v } = row;
  const sub = subtitle(cat, item);
  const status = priceStatus(cat, item);
  const hasCost = v.invested > 0 && v.costKnown !== false;
  const rate = row.xirr !== null && row.xirr !== undefined ? { label: 'XIRR', v: row.xirr }
    : row.cagr !== null && row.cagr !== undefined ? { label: 'CAGR', v: row.cagr } : null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item[cat.titleKey]}, ${money(v.current)}`}
      style={({ pressed }) => ({ backgroundColor: pressed ? t.surface2 : 'transparent' })}>
      <View style={styles.hold}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }} numberOfLines={compact ? 1 : 3}>
              {status ? <Text style={{ color: status === 'live' ? t.pos : status === 'old' ? t.warn : t.muted }} accessibilityLabel={STATUS_TEXT[status]}>● </Text> : null}{item[cat.titleKey]}
            </Text>
            {sub && !compact ? <Text style={{ color: t.muted, fontSize: 12.5, marginTop: 2 }} numberOfLines={1}>{sub}</Text> : null}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>{money(v.current, precise)}</Text>
            {hasCost && Math.abs(v.gain) > 0.5 ? <View style={{ marginTop: 3 }}><Pill value={v.gain}>{pct(row.gainPct, 1)}</Pill></View> : null}
          </View>
        </View>
        {compact ? null : <View style={[styles.metrics, { borderColor: t.line }]}>
          <Metric label="Invested" value={hasCost ? money(v.invested, precise) : '—'} />
          <Metric label="Returns" value={hasCost ? signed(v.gain, false, precise) : '—'} color={hasCost ? toneColor(t, v.gain) : t.muted} />
          <Metric label={rate ? (rate.label === 'XIRR' ? 'Yearly return' : rate.label) : 'Return'} value={rate ? pct(rate.v, 2) : hasCost ? pct(row.gainPct, 2) : '—'}
            color={rate ? toneColor(t, rate.v) : hasCost ? toneColor(t, v.gain) : t.muted} align="flex-end" />
        </View>}
      </View>
    </Pressable>
  );
}

export default function CategoryScreen({ cat, back, onBack, onOpen, onAdd, onImport }) {
  const t = useTheme();
  const { state, refresh } = useStore();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('value');
  const [compact, setCompact] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const precise = cat.id === 'stocks' || cat.id === 'mf';
  const live = ['stocks', 'mf', 'metals'].includes(cat.id);

  const all = useMemo(() => rowsFor(state, cat).sort((a, b) => {
    if (sort === 'name') return String(a.item[cat.titleKey] || '').localeCompare(String(b.item[cat.titleKey] || ''));
    if (sort === 'gain') return (b.gainPct === null ? -Infinity : b.gainPct) - (a.gainPct === null ? -Infinity : a.gainPct);
    return b.v.current - a.v.current;
  }), [state, cat, sort]);
  const pull = async () => {
    setRefreshing(true);
    await refreshWithAlert(refresh, [cat.id], null, true);
    setRefreshing(false);
  };
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter((r) => cat.fields.some((f) => f.type !== 'lots' && String(r.item[f.key] ?? '').toLowerCase().includes(q))) : all;
  }, [all, query, cat]);
  const s = Calc.summarize(all.map((r) => r.v));
  const amount = (x) => (precise ? money(x, true) : moneyShort(x));

  return (
    <View style={{ flex: 1 }}>
      {back ? <NavBar back={back} onBack={onBack} /> : null}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: back ? 0 : 12, paddingBottom: 100 }} keyboardShouldPersistTaps="handled"
        refreshControl={live && all.length ? <RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={t.accent} colors={[t.accent]} /> : undefined}>
        <LargeTitle>{cat.label}</LargeTitle>

        {all.length > 0 ? (
          <Group>
            <View style={{ padding: 14 }}>
              <Muted>Current value</Muted>
              <Text style={{ color: t.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.6 }}>{amount(s.current)}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                <Muted>Invested {amount(s.invested)}</Muted>
                {s.invested > 0 ? <Pill value={s.gain}>{signed(Math.abs(s.gain), !precise, precise).replace(/^[+−]/, '')} · {pct(s.gainPct, 1)}</Pill> : null}
              </View>
              {s.profit > 0 || s.loss > 0 ? (
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
                  <Text style={{ color: t.pos, fontSize: 14, fontWeight: '600' }}>Gains +{amount(s.profit)}</Text>
                  <Text style={{ color: t.neg, fontSize: 14, fontWeight: '600' }}>Losses −{amount(s.loss)}</Text>
                </View>
              ) : null}
              {cat.id === 'property' ? <Muted style={{ marginTop: 4 }}>Net equity {moneyShort(s.net)} after {moneyShort(s.liability)} of loans</Muted> : null}
            </View>
          </Group>
        ) : null}

        {live && all.length ? <UpdatedLine cat={cat} busy={refreshing} onRefresh={pull} /> : null}

        {cat.id === 'metals' ? <><SectionLabel>Rates</SectionLabel><RatesPanel /></> : null}
        {cat.id === 'metals' && all.length ? <HeldPanel items={all.map((r) => r.item)} /> : null}

        {all.length >= 8 ? (
          <TextInput value={query} onChangeText={setQuery} placeholder="Search" placeholderTextColor={t.muted}
            style={[styles.search, { color: t.text, backgroundColor: t.surface2 }]} accessibilityLabel="Search" />
        ) : null}

        {rows.length ? (
          <>
            <SectionLabel>Holdings</SectionLabel>
            {all.length >= 3 ? (
              <View style={styles.chips} accessibilityRole="toolbar">
                {[['value', 'Value'], ['gain', 'Gain'], ['name', 'Name']].map(([k, label]) => (
                  <Pressable key={k} onPress={() => setSort(k)} accessibilityRole="button" accessibilityState={{ selected: sort === k }}
                    style={[styles.chip, { backgroundColor: sort === k ? t.accent : t.surface, borderColor: sort === k ? t.accent : t.line }]}>
                    <Text style={{ color: sort === k ? t.accentInk : t.text, fontSize: 13, fontWeight: '600' }}>{label}</Text>
                  </Pressable>
                ))}
                <View style={{ flex: 1 }} />
                <Pressable onPress={() => setCompact((c) => !c)} accessibilityRole="button" accessibilityState={{ selected: compact }}
                  style={[styles.chip, { backgroundColor: compact ? t.accent : t.surface, borderColor: compact ? t.accent : t.line }]}>
                  <Text style={{ color: compact ? t.accentInk : t.text, fontSize: 13, fontWeight: '600' }}>Compact</Text>
                </Pressable>
              </View>
            ) : null}
            {rows.map((r) => (
              <Group key={r.item.id} style={{ marginBottom: 12 }}>
                <HoldingRow cat={cat} row={r} precise={precise} compact={compact} onPress={() => onOpen(r.item.id)} />
              </Group>
            ))}
          </>
        ) : all.length ? (
          <Muted style={{ fontSize: 15, textAlign: 'center', paddingVertical: 40 }}>No matches for “{query}”.</Muted>
        ) : (
          <>
            <SectionLabel>Get started</SectionLabel>
            <Group inset={56}>
              <ListRow icon="plus" color={t[cat.colorKey]} title={`Add ${cat.singular}`} subtitle={`No ${cat.label.toLowerCase()} yet`} chevron onPress={onAdd} />
              {(cat.id === 'stocks' || cat.id === 'mf' || cat.id === 'metals') && onImport ? <ListRow icon="camera" color={t.accent} title={cat.id === 'metals' ? 'Import from a screenshot' : 'Import from a broker screenshot'} subtitle={cat.id === 'metals' ? 'Read a gold or silver holding\'s page on this phone' : cat.id === 'mf' ? 'Read a fund\'s Holding details page on this phone' : 'Read a Holding details page on this phone'} chevron onPress={onImport} /> : null}
            </Group>
          </>
        )}

        {(cat.id === 'stocks' || cat.id === 'mf' || cat.id === 'metals') && onImport && all.length ? (
          <Pressable onPress={onImport} accessibilityRole="button" style={{ paddingVertical: 18 }}>
            <Text style={{ color: t.accent, fontWeight: '600', textAlign: 'center', fontSize: 16 }}>{cat.id === 'metals' ? 'Import from a screenshot' : 'Import from a broker screenshot'}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <FloatingAdd label={`Add ${cat.singular}`} onPress={onAdd} />
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  chip: { borderRadius: 99, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 6 },
  hold: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12 },
  metrics: { flexDirection: 'row', marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  search: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 16, marginTop: 14 },
  ratesHead: { flexDirection: 'row', alignItems: 'center', padding: 14 },
  rateInput: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9, fontSize: 15 },
});
