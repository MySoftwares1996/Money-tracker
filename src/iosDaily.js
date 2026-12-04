/**
 * Small pieces the money / daily screens (Expenses, Cards, Loans, Deliveries, Goals) share for the iOS style.
 * Everything takes its colour from the theme (`t.iosTok` when `t.ios`, the existing theme colours otherwise) and draws the app's
 * old component when the iOS style is off, so a screen can use these in both paths.
 *   FlatCard   a flat white (dark: near-black) rounded card, 16 padding; the old Card in the other styles (`classicStyle`).
 *   Caption    a small grey caption (iOS) / Small (classic).
 *   BigFigure  a large number in the label colour (no gradient).
 *   Status     a small status: an icon AND words; tone 'ok' | 'warn' | 'bad' | 'info'.
 *   Tile       a flat widget-like tile: caption, figure, small line; used in pairs (iOS only).
 *   Head       a small grey UPPERCASE header with an optional right node, for a block that is not an IosGroup (iOS only).
 *   MBtn       IosButton in iOS (`kind` filled | plain | destructive), the old Btn in the other styles (`classic` kind).
 *   AdaptCard  a drop-in for ui.js Card: flat group card in iOS (a style's backgroundColor / border are kept), the glass Card otherwise.
 *   InCardCtx  true inside a card already drawn: AdaptCard then draws no second card, Tile uses a grey fill.
 *   Chip       a tappable pill: flat grey / blue in iOS; the old glass chip otherwise.
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme, BRAND } from './theme';
import { tr, trChildren } from './i18n';
import { Card, Small, Btn, chipGlass } from './ui';
import { IosButton } from './iosKit';
import { UiGlyph } from './uiIcons';
import { panel } from './panelStyle';

/** True inside a card that is already drawn (a row of "More this month" opened, a group): AdaptCard then draws no second card and Tile a grey fill. */
export const InCardCtx = React.createContext(false);

export function FlatCard({ children, style, classicStyle, onPress, accessibilityLabel, accessibilityRole }) {
  const t = useTheme();
  if (!t.ios) return onPress ? <Card style={[style, classicStyle]} onPress={onPress}>{children}</Card> : <Card style={[style, classicStyle]}>{children}</Card>;
  const k = t.iosTok;
  const base = { ...panel(t), padding: 12, marginBottom: 10 };
  if (onPress) {
    return (
      <Pressable onPress={onPress} accessibilityRole={accessibilityRole || 'button'} accessibilityLabel={accessibilityLabel} style={({ pressed }) => [base, style, pressed && { backgroundColor: k.pressed }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

export function Caption({ children, style, numberOfLines }) {
  const t = useTheme();
  if (!t.ios) return <Small style={style} numberOfLines={numberOfLines}>{children}</Small>;
  return <Text numberOfLines={numberOfLines} style={[{ color: t.iosTok.secondary, fontSize: t.fs(t.iosTok.subText) }, style]}>{trChildren(children)}</Text>;
}

export function BigFigure({ children, size = 34, style }) {
  const t = useTheme();
  return <Text numberOfLines={1} adjustsFontSizeToFit style={[{ color: t.ios ? t.iosTok.label : t.text, fontSize: t.fs(size), fontWeight: t.ios ? '700' : '800', letterSpacing: -0.6 }, style]}>{children}</Text>;
}

const STATUS_ICON = { ok: 'check', warn: 'warning', bad: 'warning', info: 'info' };
export function Status({ tone = 'info', text, style }) {
  const t = useTheme();
  const k = t.iosTok;
  const col = !t.ios ? { ok: t.okText, warn: t.warn, bad: t.dangerText, info: t.textDim }[tone] : { ok: k.green, warn: k.icons.orange, bad: k.red, info: k.secondary }[tone];
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6 }, style]}>
      <UiGlyph name={STATUS_ICON[tone] || 'info'} size={t.fs(16)} color={col} />
      <Text style={{ color: t.ios ? k.secondary : (tone === 'bad' ? t.dangerText : t.textDim), fontSize: t.fs(t.ios ? k.subText : 13), fontWeight: '600', flexShrink: 1 }}>{text}</Text>
    </View>
  );
}

export function Tile({ label, figure, sub, onPress, accessibilityLabel, style, figureColor, subColor, children }) {
  const t = useTheme();
  const k = t.iosTok;
  const inCard = React.useContext(InCardCtx);
  if (!sub && !children) {
    // Only a label and a figure: the small-chip look, one capsule ("Today  ₹320").
    const pill = { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minHeight: 36, paddingHorizontal: 13, borderRadius: 999, backgroundColor: inCard ? k.fill : k.group, alignSelf: 'flex-start' };
    const inner = (
      <>
        <Text style={{ flexShrink: 1, color: k.secondary, fontSize: t.fs(14) }} numberOfLines={1}>{label}</Text>
        <Text numberOfLines={1} style={{ color: figureColor || k.label, fontSize: t.fs(15), fontWeight: '700' }}>{figure}</Text>
      </>
    );
    if (onPress) return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={({ pressed }) => [pill, style, pressed && { backgroundColor: k.pressed }]}>{inner}</Pressable>;
    return <View accessible accessibilityLabel={accessibilityLabel || `${label} ${figure}`} style={[pill, style]}>{inner}</View>;
  }
  const body = (
    <>
      <Text style={{ color: k.secondary, fontSize: t.fs(13), fontWeight: '500' }} numberOfLines={1}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: figureColor || k.label, fontSize: t.fs(20), fontWeight: '800', marginTop: 2, fontVariant: ['tabular-nums'] }}>{figure}</Text>
      {!!sub && <Text numberOfLines={2} style={{ color: subColor || k.secondary, fontSize: t.fs(13), marginTop: 2 }}>{sub}</Text>}
      {children}
    </>
  );
  const base = { flex: 1, minWidth: 0, minHeight: t.fs(64), ...(inCard ? { backgroundColor: k.fill, borderRadius: 10 } : panel(t)), padding: 10 };
  if (onPress) return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={({ pressed }) => [base, style, pressed && { backgroundColor: k.pressed }]}>{body}</Pressable>;
  return <View style={[base, style]}>{body}</View>;
}

export function Head({ children, right, style }) {
  const t = useTheme();
  const k = t.iosTok;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginLeft: k.inset, marginRight: k.inset, marginBottom: 5 }, style]}>
      <Text accessibilityRole="header" style={{ color: k.secondary, fontSize: t.fs(k.headerText), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', flexShrink: 1 }}>{children}</Text>
      {right}
    </View>
  );
}

export function MBtn({ title, onPress, kind = 'filled', classic, icon, disabled, style, accessibilityLabel }) {
  const t = useTheme();
  if (!t.ios) return <Btn title={title} onPress={onPress} kind={classic || (kind === 'filled' ? 'primary' : kind === 'destructive' ? 'danger' : 'ghost')} icon={icon} disabled={disabled} style={style} />;
  return <IosButton title={title} onPress={onPress} kind={kind} icon={icon} disabled={disabled} style={style} accessibilityLabel={accessibilityLabel} />;
}

export function Chip({ label, on, onPress, accessibilityLabel, strong, style }) {
  const t = useTheme();
  const k = t.iosTok;
  const hi = on != null ? on : !!strong;
  return (
    <Pressable accessibilityRole="button" accessibilityState={on != null ? { selected: !!on } : undefined} accessibilityLabel={accessibilityLabel || tr(label)} onPress={onPress} hitSlop={{ top: 7, bottom: 7, left: 2, right: 2 }}
      style={({ pressed }) => [{ height: 30, justifyContent: 'center', paddingHorizontal: 12, marginRight: 6, marginBottom: 6, opacity: pressed ? 0.7 : 1 }, t.ios ? { borderRadius: 15, backgroundColor: hi ? k.blue : k.fill } : chipGlass(t, hi), style]}>
      <Text numberOfLines={1} style={{ color: t.ios ? (hi ? k.onBlue : k.blue) : (hi ? BRAND.white : t.text), fontWeight: '600', fontSize: t.fs(13) }}>{label}</Text>
    </Pressable>
  );
}

/** Drop-in for ui.js Card (same props). iOS: a flat card in the group colour with the radius of the kit; otherwise the glass Card. */
export function AdaptCard({ children, style, onPress, tone }) {
  const t = useTheme();
  const inCard = React.useContext(InCardCtx);
  if (!t.ios) return <Card style={style} onPress={onPress} tone={tone}>{children}</Card>;
  const k = t.iosTok;
  const flat = { ...(StyleSheet.flatten(style) || {}) };
  if (inCard) {
    // A card inside a card is not drawn twice: the content sits on the card that is already there.
    ['backgroundColor', 'borderRadius', 'borderWidth', 'borderColor', 'padding', 'paddingHorizontal', 'paddingVertical'].forEach((p) => delete flat[p]);
    if (onPress) return <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [flat, pressed && { opacity: 0.6 }]}>{children}</Pressable>;
    return <View style={flat}>{children}</View>;
  }
  delete flat.borderRadius;
  const base = [{ ...panel(t), ...(tone ? { backgroundColor: tone } : null), padding: 12 }, flat];
  if (onPress) return <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [...base, pressed && { backgroundColor: k.pressed }]}>{children}</Pressable>;
  return <View style={base}>{children}</View>;
}
