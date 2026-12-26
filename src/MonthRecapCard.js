/**
 * Last month in one card, on the Dashboard for the first week of the month: what was spent against the month before, small bars per week,
 * then four tiles (top category, biggest spend, no-spend days, saved). "Share" sends it as text; "Hide" puts it away for that month.
 * Figures: src/monthRecapCore.js.
 */
import React from 'react';
import { Share, Text, View } from 'react-native';
import { useTheme, blend } from './theme';
import { useExpensesLook, cardBox } from './expensesLook';
import { Chip, ChipRow } from './kit/Chip';
import { inr, monthLabel } from './store';
import { tr, trf } from './i18n';
import { recapText, vsLine } from './monthRecapCore';

export default function MonthRecapCard({ recap, onHide, onMore }) {
  const t = useTheme();
  const k = t.iosTok;
  const L = useExpensesLook();
  const H = L.hero;
  if (!recap) return null;
  const label = monthLabel(recap.mk);
  const max = Math.max(1, ...recap.bars);
  const tile = (title, value, colour) => (
    <View style={{ flexBasis: '48%', flexGrow: 1, ...cardBox(L), paddingHorizontal: 14, paddingVertical: 12 }}>
      <Text style={{ color: L.secondary, fontSize: t.fs(12) }}>{tr(title)}</Text>
      <Text numberOfLines={2} style={{ color: colour || L.ink, fontSize: t.fs(16), fontWeight: '700', marginTop: 3 }}>{value}</Text>
    </View>
  );
  const better = recap.vsLast && recap.vsLast.diff < 0;
  return (
    <View style={{ marginBottom: 14 }}>
      <Text accessibilityRole="header" style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700', marginBottom: 8 }}>{trf('{month} recap', { month: label })}</Text>
      <View accessible accessibilityLabel={`${trf('{month} recap', { month: label })}. ${tr('You spent')} ${inr(recap.spent)}. ${tr(vsLine(recap))}`}
        style={{ backgroundColor: H.bg || blend(k.blue, 0.85, '#000'), borderRadius: 24, paddingHorizontal: 18, paddingVertical: 16, marginBottom: 10 }}>
        <Text style={{ color: H.dim || 'rgba(255,255,255,0.7)', fontSize: t.fs(11), fontWeight: '700', letterSpacing: 0.6 }}>{tr('YOU SPENT')}</Text>
        <Text style={{ color: H.ink || '#fff', fontSize: t.fs(34), fontWeight: '800', letterSpacing: -0.8, marginTop: 2, fontVariant: ['tabular-nums'] }}>{inr(recap.spent)}</Text>
        {!!recap.vsLast && <Text style={{ color: better ? (H.live || k.green) : (H.dim || 'rgba(255,255,255,0.8)'), fontSize: t.fs(13.5), marginTop: 2 }}>{tr(vsLine(recap))}{better ? ` · ${tr('well done')}` : ''}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 40, marginTop: 12 }}>
          {recap.bars.map((b, i) => <View key={i} style={{ flex: 1, height: Math.max(4, (b / max) * 40), borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.35)' }} />)}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
        {tile('Top category', recap.top ? `${recap.top.label} · ${inr(recap.top.amount)}` : '—')}
        {tile('Biggest spend', recap.biggest ? `${inr(recap.biggest.amount)} ${recap.biggest.party}` : '—')}
        {tile('No-spend days', trf(recap.noSpend === 1 ? '{n} day' : '{n} days', { n: recap.noSpend }))}
        {tile('Saved', recap.saved == null ? '—' : recap.saved >= 0 ? inr(recap.saved) : `−${inr(-recap.saved)}`, recap.saved != null ? (recap.saved >= 0 ? k.green : k.red) : undefined)}
      </View>
      <ChipRow wrap>
        <Chip selected label="Share" onPress={() => Share.share({ message: recapText(recap, label) }).catch(() => {})} />
        {!!onMore && <Chip label="See all categories" onPress={onMore} />}
        <Chip label="Hide" onPress={onHide} />
      </ChipRow>
    </View>
  );
}
