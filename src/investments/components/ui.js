import { Children, Fragment, useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import TabIcon from './TabIcon';
import { useKeyboardVisible } from './BottomTabBar';
import { TabChipsCtx } from './tabChipsCtx';

// ---------------------------------------------------------------- text ------

export function Muted({ children, style, numberOfLines }) {
  const t = useTheme();
  return <Text numberOfLines={numberOfLines} style={[{ color: t.muted, fontSize: 13 }, style]}>{children}</Text>;
}

export function LargeTitle({ children }) {
  const t = useTheme();
  const chips = useContext(TabChipsCtx);      // the page's tabs as chips, right under the title
  return (
    <>
      <Text accessibilityRole="header" style={[styles.largeTitle, { color: t.text }]} numberOfLines={1}>{children}</Text>
      {chips}
    </>
  );
}

/** Small upper-case caption above a group, as in iOS settings. */
export function SectionLabel({ children }) {
  const t = useTheme();
  return <Text style={[styles.sectionLabel, { color: t.muted }]}>{String(children).toUpperCase()}</Text>;
}

// -------------------------------------------------------------- layout ------

export function Row({ children, style }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>;
}

/** Rounded white card whose children are separated by thin inset dividers. */
export function Group({ children, inset = 14, style }) {
  const t = useTheme();
  const kids = Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.group, { backgroundColor: t.surface }, style]}>
      {kids.map((k, i) => (
        <Fragment key={i}>
          {i > 0 ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.line, marginLeft: inset }} /> : null}
          {k}
        </Fragment>
      ))}
    </View>
  );
}

/** Coloured rounded square with a white glyph (iOS Settings style). */
export function IconSquare({ icon, color, size = 30 }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <TabIcon name={icon} color="#ffffff" size={size * 0.58} />
    </View>
  );
}

/** Small coloured capsule: gains and losses. */
export function Pill({ value, tone, children }) {
  const t = useTheme();
  const positive = tone === undefined ? value >= 0 : tone === 'pos';
  return (
    <View style={[styles.pill, { backgroundColor: positive ? t.posBg : t.negBg }]}>
      <Text style={{ color: positive ? t.pos : t.neg, fontSize: 11.5, fontWeight: '700' }}>{children}</Text>
    </View>
  );
}

/**
 * One row of a Group: optional icon, title and subtitle on the left, value (and pill) on
 * the right, optional chevron. Pressable when onPress is given.
 */
export function ListRow({ icon, color, title, subtitle, value, valueSub, pill, chevron, onPress, destructive, accessibilityLabel }) {
  const t = useTheme();
  const body = (
    <View style={styles.listRow}>
      {icon ? <View style={{ marginRight: 12 }}><IconSquare icon={icon} color={color} /></View> : null}
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text style={{ color: destructive ? t.neg : t.text, fontSize: 16, fontWeight: icon || subtitle ? '600' : '400' }} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text style={{ color: t.muted, fontSize: 12.5, marginTop: 1 }} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {value !== undefined && value !== null ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>{value}</Text>
          {pill || valueSub ? <View style={{ marginTop: 2 }}>{pill || <Text style={{ color: t.muted, fontSize: 12 }}>{valueSub}</Text>}</View> : null}
        </View>
      ) : null}
      {chevron ? <Text style={{ color: t.muted, opacity: 0.6, fontSize: 22, marginLeft: 8, marginTop: -2 }}>›</Text> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel || (typeof title === 'string' ? title : undefined)}
      style={({ pressed }) => ({ backgroundColor: pressed ? t.surface2 : 'transparent' })}>
      {body}
    </Pressable>
  );
}

// ----------------------------------------------------------- navigation -----

/** Top bar: back text on the left, actions on the right (as nodes). */
export function NavBar({ back, onBack, right, title }) {
  const t = useTheme();
  return (
    <View style={styles.navBar}>
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        {back ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={`Back to ${back}`} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ color: t.accent, fontSize: 30, lineHeight: 32, marginRight: 2, marginTop: -2 }}>‹</Text>
            <Text style={{ color: t.accent, fontSize: 17 }}>{back}</Text>
          </Pressable>
        ) : null}
      </View>
      {title ? <Text style={{ color: t.text, fontSize: 17, fontWeight: '700' }} numberOfLines={1}>{title}</Text> : null}
      <View style={{ flex: 1, alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>{right}</View>
    </View>
  );
}

/** Round white button for the top bar ("+", "⋯"). */
export function CircleButton({ label, onPress, children }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => [styles.circle, { backgroundColor: t.surface, opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ color: t.accent, fontSize: 24, lineHeight: 26, fontWeight: '500' }}>{children}</Text>
    </Pressable>
  );
}

/** The one "+" button, floating at the bottom right above the tab bar. */
export function FloatingAdd({ label, onPress }) {
  const t = useTheme();
  const keyboard = useKeyboardVisible();
  if (keyboard) return null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [styles.fab, { backgroundColor: t.accent, opacity: pressed ? 0.85 : 1 }]}>
      <Text style={{ color: t.accentInk, fontSize: 34, lineHeight: 36, fontWeight: '300' }}>+</Text>
    </Pressable>
  );
}

/** Text button for the top bar ("Edit", "Save"). */
export function TextButton({ children, onPress, bold, color }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={10}>
      <Text style={{ color: color || t.accent, fontSize: 17, fontWeight: bold ? '700' : '400' }}>{children}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------- buttons ---

export function Button({ title, onPress, variant = 'default', style, disabled, accessibilityLabel }) {
  const t = useTheme();
  const v = {
    primary: { bg: t.accent, fg: t.accentInk },
    danger: { bg: t.negBg, fg: t.neg },
    default: { bg: t.surface, fg: t.accent },
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      style={({ pressed }) => [styles.btn, { backgroundColor: v.bg, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 }, variant === 'primary' && styles.btnShadow, style]}
    >
      <Text style={[styles.btnText, { color: v.fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Badge({ label }) {
  const t = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: t.accentSoft }]}>
      <Text style={{ color: t.accent, fontSize: 10, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

/** Bottom action bar for detail screens, above the system navigation. */
export function Toolbar({ children, bottomInset = 0 }) {
  return <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: bottomInset + 12 }}>{children}</View>;
}

export const styles = StyleSheet.create({
  largeTitle: { fontSize: 34, fontWeight: '800', letterSpacing: -0.6, marginTop: 2, marginBottom: 10, paddingHorizontal: 2 },
  sectionLabel: { fontSize: 12, letterSpacing: 0.5, marginTop: 20, marginBottom: 6, marginLeft: 16 },
  group: { borderRadius: 16, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, minHeight: 46 },
  pill: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1.5, alignSelf: 'flex-end' },
  navBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 44 },
  circle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  fab: { position: 'absolute', right: 18, bottom: 18, width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', shadowColor: '#1f8f6a', shadowOpacity: 0.4, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 7 },
  btn: { borderRadius: 14, paddingVertical: 13, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  btnShadow: { shadowColor: '#1f8f6a', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  btnText: { fontSize: 16, fontWeight: '700' },
  badge: { borderRadius: 99, paddingHorizontal: 6, paddingVertical: 1, marginLeft: 6 },
});
