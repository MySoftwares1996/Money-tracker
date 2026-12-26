/** Small building blocks of the Month detail sheets (src/MonthDetailSheets.js), in Ledger colours: a card, a heading, labelled bars, a dark summary and figure cells. */
import React from 'react';
import { View, Text } from 'react-native';
import { useTheme } from './theme';
import { useExpensesLook } from './expensesLook';
import { tr } from './i18n';
import { bankMark } from './bankMarks';
import BankLogo from './BankLogo';
import { CountText } from './kit/CountUp';

export function Card({ children, style }) {
  const k = useTheme().iosTok;
  return <View style={[{ backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep, paddingHorizontal: 12, marginBottom: 10 }, style]}>{children}</View>;
}
export function Head({ title, right }) {
  const t = useTheme();
  const k = t.iosTok;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginLeft: 4, marginBottom: 5, marginTop: 4 }}>
      <Text accessibilityRole="header" style={{ color: k.secondary, fontSize: t.fs(13), fontWeight: '600' }}>{tr(title)}</Text>
      {!!right && <Text style={{ color: k.secondary, fontSize: t.fs(11) }}>{right}</Text>}
    </View>
  );
}
/** Rows with a label, an amount and a bar: [{ label, amount, note }]; `max` defaults to the largest. */
export function Bars({ list, colour, money, max }) {
  const t = useTheme();
  const k = t.iosTok;
  const top = max || Math.max(1, ...list.map((x) => x.amount));
  return list.map((x, i) => (
    <View key={`${x.label}${i}`} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: k.sep }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text numberOfLines={1} style={{ flex: 1, color: k.label, fontSize: t.fs(13.5), fontWeight: '600' }}>{x.label}{x.note ? <Text style={{ color: k.secondary, fontWeight: '400' }}>{`  ${x.note}`}</Text> : null}</Text>
        <Text style={{ color: k.label, fontSize: t.fs(13.5), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(x.amount)}</Text>
      </View>
      <View style={{ height: 5, borderRadius: 3, backgroundColor: k.fill, marginTop: 5, overflow: 'hidden' }}><View style={{ width: `${Math.max(2, (x.amount / top) * 100)}%`, height: 5, backgroundColor: colour || k.blue }} /></View>
    </View>
  ));
}
/** Columns for a series [{ label, amount }] (days of a month, weeks, weekdays). */
export function Columns({ list, colour, height = 80, every = 1 }) {
  const t = useTheme();
  const k = t.iosTok;
  const max = Math.max(1, ...list.map((x) => x.amount));
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height, gap: 2 }}>
        {list.map((x, i) => <View key={`${x.label}${i}`} style={{ flex: 1, height: Math.max(x.amount ? 3 : 1, (x.amount / max) * height), borderRadius: 2, backgroundColor: x.amount ? (colour || k.blue) : k.fill }} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: 2, marginTop: 3 }}>{list.map((x, i) => <Text key={`${x.label}${i}`} numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: k.secondary, fontSize: t.fs(9) }}>{i % every === 0 ? x.label : ''}</Text>)}</View>
    </View>
  );
}
/** The dark summary: a label, a big figure and up to three cells under it. */
export function Hero({ label, value, colour, sub, cells, bar }) {
  const t = useTheme();
  const H = useExpensesLook().hero;
  return (
    <View style={{ backgroundColor: H.bg, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 16, marginBottom: 16 }}>
      <Text style={{ color: H.dim, fontSize: t.fs(10.5), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase' }}>{tr(label)}</Text>
      {typeof value === 'string'
        ? <CountText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: colour || H.ink, fontSize: t.fs(30), fontWeight: '800', letterSpacing: -0.6, fontVariant: ['tabular-nums'] }} text={value} />
        : <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: colour || H.ink, fontSize: t.fs(30), fontWeight: '800', letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}>{value}</Text>}
      {bar ? <View accessibilityElementsHidden importantForAccessibility="no" style={{ height: 8, borderRadius: 4, backgroundColor: H.hair, marginTop: 6, marginBottom: 2, overflow: 'hidden' }}><View style={{ width: `${Math.round(Math.max(0, Math.min(1, bar.pct)) * 100)}%`, height: 8, borderRadius: 4, backgroundColor: bar.colour || H.live }} /></View> : null}
      {!!sub && <Text style={{ color: H.dim, fontSize: t.fs(12.5), marginTop: 2 }}>{sub}</Text>}
      {!!cells && (
        <View style={{ flexDirection: 'row', marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: H.hair }}>
          {cells.map((c, i) => <View key={c.label} style={{ flex: 1, paddingLeft: i ? 10 : 0, borderLeftWidth: i ? 1 : 0, borderLeftColor: H.hair }}><Text style={{ color: H.dim, fontSize: t.fs(10.5) }}>{c.label}</Text><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: c.colour || H.ink, fontSize: t.fs(15), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{c.value}</Text></View>)}
        </View>
      )}
    </View>
  );
}
/** One line: a label and a value, with an optional note below. */
export function Line({ label, value, note, colour, first, lead }) {
  const t = useTheme();
  const k = t.iosTok;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, borderTopWidth: first ? 0 : 1, borderTopColor: k.sep, paddingVertical: 6 }}>
      {lead}
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text style={{ color: k.label, fontSize: t.fs(13.5), fontWeight: '600' }}>{label}</Text>
        {!!note && <Text style={{ color: k.secondary, fontSize: t.fs(11.5) }}>{note}</Text>}
      </View>
      <Text style={{ color: colour || k.label, fontSize: t.fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

/** The small mark in front of something to pay: a card or bank by its drawn symbol (a card also carries the credit-card badge), 🥛 / 🧾 for a bill, 📥 for a loan you took. */
export function DueMark({ name, kind, size = 22 }) {
  const t = useTheme();
  const k = t.iosTok;
  if (kind === 'card') return <View style={{ marginRight: 8 }}><BankLogo name={name} card size={size} /></View>;
  const m = kind === 'bill' ? bankMark(name, 'payable') : null;
  const emoji = m && m.emoji ? m.emoji : kind === 'bill' ? '🧾' : '📥';
  return (
    <View style={{ width: size, height: size, borderRadius: 6, backgroundColor: k.fill, alignItems: 'center', justifyContent: 'center', marginRight: 8 }}>
      <Text style={{ fontSize: t.fs(size * 0.55) }}>{emoji}</Text>
    </View>
  );
}
