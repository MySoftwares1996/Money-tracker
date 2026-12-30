/**
 * The small chip button used across the app (tabs, ranges, filters, quick actions): 30 pt high, 13 pt text (12 pt `small`), a touch
 * area of at least 44 pt through hitSlop, a gentle dip under the finger.
 *
 *   <Chip label="Today" selected onPress tone="plain|good|bad|blue|warn" small icon="＋" />
 *   <ChipRow>...chips...</ChipRow>            a horizontal scrolling row (`wrap` makes it wrap onto lines instead)
 * `tone` colours a chip that is not selected (good = green, bad = red, blue = quick actions); a selected chip is the system blue fill.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme, blend } from '../theme';
import { chipGlass } from '../glass';
import { BENTO } from '../theme';
import { tr } from '../i18n';
import { PressScale, useReduceMotion } from '../iosMotion';
import { chipPalette } from './kitCore';
import { CHIP, CHIP_FADE_MS } from './tokens';

export function Chip({ label, selected, onPress, tone = 'plain', small, icon, accessibilityLabel, style }) {
  const t = useTheme();
  const k = t.iosTok;
  const pal0 = chipPalette(selected ? 'on' : tone, k, (c) => blend(c, 0.14, k.group));
  const pal = t.chat && selected ? { ...pal0, bg: k.pill, fg: k.pillInk } : pal0;   // Chat: the chosen chip is light green with dark green text
  // Soft pass: choosing a chip fades its fill and text between the two colours (CHIP_FADE_MS) instead of switching at once.
  const soften = (c) => blend(c, 0.14, k.group);
  const offPal = chipPalette(tone, k, soften);
  const onPal0 = chipPalette('on', k, soften);
  const onPal = t.chat ? { ...onPal0, bg: k.pill, fg: k.pillInk } : onPal0;
  const reduce = useReduceMotion();
  const sel = useRef(new Animated.Value(selected ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { sel.setValue(selected ? 1 : 0); return undefined; }
    const a = Animated.timing(sel, { toValue: selected ? 1 : 0, duration: CHIP_FADE_MS, easing: Easing.out(Easing.quad), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [selected, reduce]); // eslint-disable-line react-hooks/exhaustive-deps
  const size = small ? CHIP.textSmall : CHIP.text;
  const hit = Math.max(CHIP.hit, Math.ceil((44 - CHIP.height) / 2));
  // Clean and Bento draw the chip as glass (Bento's selected chip is its dark pill); the iOS skin keeps the flat fills.
  const skin = t.flat === false ? (t.bento && selected ? { backgroundColor: BENTO.pill.bg } : chipGlass(t, !!selected, { radius: 99 })) : null;
  const fades = !skin;                                   // the flat Ledger chip (glass skins keep their own look)
  return (
    <PressScale onPress={onPress} disabled={!onPress} hitSlop={{ top: hit, bottom: hit, left: 4, right: 4 }} accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={accessibilityLabel || (typeof label === 'string' ? tr(label) : undefined)} accessibilityState={{ selected: !!selected }}
      innerStyle={[{ height: small ? CHIP.height - 4 : CHIP.height, paddingHorizontal: small ? CHIP.padX - 2 : CHIP.padX, borderRadius: 99, backgroundColor: fades ? 'transparent' : pal.bg, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }, skin, style]}>
      {fades && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 99, backgroundColor: sel.interpolate({ inputRange: [0, 1], outputRange: [offPal.bg, onPal.bg] }) }]} />}
      {!!icon && <Text style={{ color: pal.fg, fontSize: t.fs(size) }}>{icon}</Text>}
      {fades ? (
        <Animated.Text numberOfLines={1} style={{ color: sel.interpolate({ inputRange: [0, 1], outputRange: [offPal.fg, onPal.fg] }), fontSize: t.fs(size), fontWeight: selected || tone === 'blue' ? '600' : '500' }}>{typeof label === 'string' ? tr(label) : label}</Animated.Text>
      ) : (
        <Text numberOfLines={1} style={{ color: pal.fg, fontSize: t.fs(size), fontWeight: selected || tone === 'blue' ? '600' : '500' }}>{typeof label === 'string' ? tr(label) : label}</Text>
      )}
    </PressScale>
  );
}

/** The parts of a style that place the chips inside the row (a scrolling row must get them on its content, not on itself). */
const CONTENT_KEYS = ['justifyContent', 'alignItems', 'alignContent', 'flexWrap', 'gap', 'rowGap', 'columnGap'];

export function ChipRow({ children, wrap, style, contentStyle }) {
  if (wrap) return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, style]}>{children}</View>;
  const outer = { ...(StyleSheet.flatten(style) || {}) };
  const inner = {};
  for (const k of CONTENT_KEYS) if (outer[k] !== undefined) { inner[k] = outer[k]; delete outer[k]; }
  // A centred row needs its content as wide as the row, or there is nothing to centre in.
  if (inner.justifyContent) { inner.flexGrow = 1; inner.paddingRight = 0; }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={outer} contentContainerStyle={[{ gap: 6, paddingVertical: 4, paddingRight: 8 }, inner, contentStyle]}>
      {children}
    </ScrollView>
  );
}
