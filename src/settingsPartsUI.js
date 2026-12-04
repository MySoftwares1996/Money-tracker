/**
 * The livelier pieces of the Settings home (the clean look): a profile card with initials on a violet circle, a search
 * box, uppercase section labels over grouped white lists of plain rows (label left, value and chevron right), and a
 * health-check card with one-tap fixes. Colours come from the theme.
 */
import React from 'react';
import { View, Text, Pressable, TextInput, Image } from 'react-native';
import { tintGlass, glassBox, glassField, Sheen, ColourGlass, Row } from './ui';
import { UiIcon, UiGlyph } from './uiIcons';
import { useTheme, blend, BRAND, keyboardLook } from './theme';
import { tr } from './i18n';
import { highlightParts } from './settingsHealthUI';

/** Text with the searched words picked out in the accent colour. */
function Highlight({ text, query, style, numberOfLines = 2 }) {
  const t = useTheme();
  const parts = highlightParts(text, query);
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {parts.map((p, i) => (p.hit
        ? <Text key={i} style={{ color: t.accentText, fontWeight: '800', backgroundColor: blend(t.accent, 0.14, t.surface) }}>{p.s}</Text>
        : p.s))}
    </Text>
  );
}


/** The search box: a white pill with a magnifier, the text, and ✕ to clear it. */
export function SearchBox({ value, onChange, count }) {
  const t = useTheme();
  const on = !!value.trim();
  // The iOS style: a rounded grey field (the system search bar) with a magnifier and a round clear button.
  if (t.ios) {
    const k = t.iosTok;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, backgroundColor: k.fill, borderRadius: k.searchRadius, paddingHorizontal: 8 }}>
        <UiGlyph name="search" size={18} color={k.secondary} />
        <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={tr('Search')} value={value} onChangeText={onChange} placeholder={tr('Search')} placeholderTextColor={k.secondary}
          selectionColor={k.blue} cursorColor={k.blue} returnKeyType="search" style={{ flex: 1, color: k.label, fontSize: t.fs(k.rowText), paddingVertical: 8, marginLeft: 6 }} />
        {on && <Text style={{ color: k.secondary, fontSize: t.fs(13), marginRight: 6 }}>{count} {tr(count === 1 ? 'result' : 'results')}</Text>}
        {on && (
          <Pressable accessibilityRole="button" accessibilityLabel={tr('Clear search')} onPress={() => onChange('')} hitSlop={13}
            style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: k.secondary, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: k.group, fontSize: t.fs(11), fontWeight: '800' }}>✕</Text>
          </Pressable>
        )}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', ...glassField(t, { radius: 26, focused: on }), paddingHorizontal: 16 }}>
      <View style={{ marginRight: 8 }}><UiGlyph name="search" size={18} color={t.textDim} /></View>
      <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={tr('Search')}
        value={value}
        onChangeText={onChange}
        placeholder={tr('Search')}
        placeholderTextColor={t.textDim}
        returnKeyType="search"
        style={{ flex: 1, color: t.text, fontSize: t.fs(16), paddingVertical: 12 }}
      />
      {on && <Text style={{ color: t.textDim, fontSize: t.fs(12.5), marginRight: 8 }}>{count} {tr(count === 1 ? 'result' : 'results')}</Text>}
      {on && (
        <Pressable accessibilityRole="button" onPress={() => onChange('')} hitSlop={11} accessibilityLabel={tr('Clear search')} style={({ pressed }) => ({ width: 22, height: 22, borderRadius: 11, backgroundColor: t.textDim, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: t.surface, fontSize: t.fs(12), fontWeight: '800' }}>✕</Text>
        </Pressable>
      )}
    </View>
  );
}

/** A small uppercase grey label over a grouped list (APP, SAFETY, HELP ...). */
export function SectionLabel({ title }) {
  const t = useTheme();
  if (t.ios) return <Text accessibilityRole="header" style={{ color: t.iosTok.secondary, fontSize: t.fs(t.iosTok.headerText), textTransform: 'uppercase', marginLeft: 16, marginBottom: 6 }}>{tr(title)}</Text>;
  return <Text accessibilityRole="header" style={{ color: t.textDim, fontSize: t.fs(12.5), fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', marginLeft: 12, marginBottom: 6 }}>{tr(title)}</Text>;
}

/** One white rounded card holding the rows of a section. */
export function ListCard({ children, style }) {
  const t = useTheme();
  return (
    <View style={[{ marginHorizontal: 0, marginBottom: 18, ...glassBox(t, { radius: 22, flat: true }), overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}

/** One row: a bold label on the left, a grey value (or `valueColor`) and a chevron on the right; a hairline under it unless `last`. */
export function SetRow({ label, value, valueColor, onPress, last, sub, subColor, right, chevron = true, query, a11y }) {
  const t = useTheme();
  const text = typeof label === 'string' ? tr(label) : label;
  // The iOS style: 46 high, a regular 17 sp title, the value grey at the right, a light chevron, a 0.5 pt separator that starts 16 in.
  if (t.ios) {
    const k = t.iosTok;
    const title = { color: k.label, fontSize: t.fs(k.rowText) };
    const subStyle = { color: subColor || k.secondary, fontSize: t.fs(k.subText), marginTop: 2 };
    return (
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={a11y || (typeof text === 'string' ? `${text}${value != null && value !== '' ? `, ${value}` : ''}` : undefined)}
        style={({ pressed }) => ({ paddingLeft: k.sepInset, minHeight: k.rowMin, justifyContent: 'center', backgroundColor: pressed && onPress ? k.pressed : 'transparent' })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: k.rowMin, paddingVertical: 8, paddingRight: 16, borderBottomWidth: last ? 0 : k.sepWidth, borderBottomColor: k.sep }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            {query ? <Highlight text={text} query={query} style={title} /> : <Text style={title}>{text}</Text>}
            {!!sub && (query ? <Highlight text={sub} query={query} numberOfLines={3} style={subStyle} /> : <Text numberOfLines={3} style={subStyle}>{sub}</Text>)}
          </View>
          {value != null && value !== '' && <Text numberOfLines={1} style={{ color: valueColor || k.secondary, fontSize: t.fs(k.valueText), flexShrink: 1, maxWidth: '55%', textAlign: 'right' }}>{value}</Text>}
          {right}
          {!!onPress && chevron && !right && <Text style={{ color: k.chevron, fontSize: t.fs(26), marginLeft: 8, marginTop: -2 }}>›</Text>}
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={a11y || (typeof text === 'string' ? `${text}${value != null && value !== '' ? `, ${value}` : ''}` : undefined)}
      style={({ pressed }) => ({ paddingLeft: 16, minHeight: 52, justifyContent: 'center', backgroundColor: pressed && onPress ? t.glass.press : 'transparent' })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 8, paddingRight: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: t.glass.line }}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          {query ? <Highlight text={text} query={query} style={{ color: t.text, fontSize: t.fs(16), fontWeight: '700' }} /> : <Text style={{ color: t.text, fontSize: t.fs(16), fontWeight: '700' }}>{text}</Text>}
          {!!sub && (query ? <Highlight text={sub} query={query} numberOfLines={3} style={{ color: subColor || t.textDim, fontSize: t.fs(13), marginTop: 2 }} /> : <Text numberOfLines={3} style={{ color: subColor || t.textDim, fontSize: t.fs(13), marginTop: 2 }}>{sub}</Text>)}
        </View>
        {value != null && value !== '' && <Text numberOfLines={1} style={{ color: valueColor || t.textDim, fontSize: t.fs(14.5), flexShrink: 1, maxWidth: '55%', textAlign: 'right' }}>{value}</Text>}
        {right}
        {!!onPress && chevron && !right && <Text style={{ color: t.textDim, fontSize: t.fs(22), marginLeft: 8, marginTop: -2 }}>›</Text>}
      </View>
    </Pressable>
  );
}

/** One topic (a Settings page) as a plain row; `badge` is its status label, shown as the value. */
export function TopicRow({ topic, tones, badge, query, sub, onPress, last }) {
  const t = useTheme();
  const c = badge ? (tones[badge.tone] || t.textDim) : null;
  const text = badge ? (badge.raw ? badge.word : `${badge.n != null ? `${badge.n} ` : ''}${tr(badge.word)}`) : null;
  return <SetRow label={topic.title} sub={sub} query={query} value={text} valueColor={c === t.warn ? t.warnText : c === t.danger ? t.dangerText : c === t.ok ? t.okText : c} onPress={onPress} last={last} />;
}

/** The profile card: initials on a solid violet circle, the name, one grey line and a chevron. */
export function ProfileCard({ name, initials, line, onPress, photo }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name || tr('Your name')}. ${line || ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 0, marginBottom: 20, ...glassBox(t, { radius: 22, flat: true }), padding: 16 }}>
      <View style={{ width: 58, height: 58, borderRadius: 29, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: t.ios ? t.iosTok.blue : t.accent, marginRight: 14 }}>
        {photo ? <Image accessibilityIgnoresInvertColors source={{ uri: photo }} style={{ width: 58, height: 58 }} /> : (
          <>
            <ColourGlass tone="accent" radius={29} />
            <Text style={{ color: BRAND.white, fontSize: t.fs(21), fontWeight: '800' }}>{initials}</Text>
          </>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ flexShrink: 1, color: t.text, fontSize: t.fs(19), fontWeight: '800', letterSpacing: -0.3 }} numberOfLines={2}>{name || tr('Your name')}</Text>
        <Text style={{ color: t.textDim, fontSize: t.fs(13.5), marginTop: 2 }} numberOfLines={2}>{line}</Text>
      </View>
      <Text style={{ color: t.textDim, fontSize: t.fs(22), marginLeft: 8 }}>›</Text>
    </Pressable>
  );
}

/**
 * What needs doing, in plain words, each with its own button - shown only when something is off (an old backup, a
 * permission switched off). When everything works it is a single quiet "everything is working" line.
 */
export function NeedsAttention({ rows }) {
  const t = useTheme();
  if (!rows.length) {
    return <Text style={{ color: t.okText, fontWeight: '600', fontSize: t.fs(13.5), marginHorizontal: 4, marginBottom: 14 }}>✓ {tr('Everything is working')}</Text>;
  }
  return (
    <View style={{ marginHorizontal: 0, marginBottom: 14, ...glassBox(t, { radius: 26 }), backgroundColor: tintGlass(t, blend(t.warn, 0.1, t.surface)), padding: 16 }}>
      <Sheen radius={26} />
      <Row gap={8} style={{ alignItems: 'center', marginBottom: 6 }}><UiGlyph name="warning" size={18} color={t.warnText || t.warn} /><Text style={{ color: t.text, fontSize: t.fs(16), fontWeight: '800', flexShrink: 1 }}>{tr('Needs your attention')}</Text></Row>
      {rows.map((r, i) => (
        <View key={r.key} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: t.glass.line }}>
          <View style={{ marginRight: 10 }}><UiIcon name={r.icon} size={32} tone={r.ok ? t.ok : t.warn} /></View>
          <View style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
            <Text style={{ color: t.text, fontSize: t.fs(14.5), fontWeight: '700' }}>{tr(r.title)}</Text>
            {!!r.sub && <Text style={{ color: t.textDim, fontSize: t.fs(12.5) }}>{tr(r.sub)}</Text>}
          </View>
          <Pressable accessibilityRole="button" onPress={r.onAction} style={({ pressed }) => ({ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: t.ios ? t.iosTok.blue : t.accent, opacity: pressed ? 0.7 : 1 })}>
            <Text style={{ color: BRAND.white, fontWeight: '700', fontSize: t.fs(13) }}>{tr(r.action)}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
