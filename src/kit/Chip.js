/**
 * The small chip button used across the app (tabs, ranges, filters, quick actions): 30 pt high, 13 pt text (12 pt `small`), a touch
 * area of at least 44 pt through hitSlop, a gentle dip under the finger.
 *
 *   <Chip label="Today" selected onPress tone="plain|good|bad|blue|warn" small icon="＋" />
 *   <ChipRow>...chips...</ChipRow>            a horizontal scrolling row (`wrap` makes it wrap onto lines instead)
 * `tone` colours a chip that is not selected (good = green, bad = red, blue = quick actions); a selected chip is the system blue fill.
 */
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useTheme, blend } from '../theme';
import { chipGlass } from '../glass';
import { BENTO } from '../theme';
import { tr } from '../i18n';
import { PressScale } from '../iosMotion';
import { chipPalette } from './kitCore';
import { CHIP } from './tokens';

export function Chip({ label, selected, onPress, tone = 'plain', small, icon, accessibilityLabel, style }) {
  const t = useTheme();
  const k = t.iosTok;
  const pal0 = chipPalette(selected ? 'on' : tone, k, (c) => blend(c, 0.14, k.group));
  const pal = t.chat && selected ? { ...pal0, bg: k.pill, fg: k.pillInk } : pal0;   // Chat: the chosen chip is light green with dark green text
  const size = small ? CHIP.textSmall : CHIP.text;
  const hit = Math.max(CHIP.hit, Math.ceil((44 - CHIP.height) / 2));
  // Clean and Bento draw the chip as glass (Bento's selected chip is its dark pill); the iOS skin keeps the flat fills.
  const skin = t.flat === false ? (t.bento && selected ? { backgroundColor: BENTO.pill.bg } : chipGlass(t, !!selected, { radius: 99 })) : null;
  return (
    <PressScale onPress={onPress} disabled={!onPress} hitSlop={{ top: hit, bottom: hit, left: 4, right: 4 }} accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={accessibilityLabel || (typeof label === 'string' ? tr(label) : undefined)} accessibilityState={{ selected: !!selected }}
      innerStyle={[{ height: small ? CHIP.height - 4 : CHIP.height, paddingHorizontal: small ? CHIP.padX - 2 : CHIP.padX, borderRadius: 99, backgroundColor: pal.bg, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }, skin, style]}>
      {!!icon && <Text style={{ color: pal.fg, fontSize: t.fs(size) }}>{icon}</Text>}
      <Text numberOfLines={1} style={{ color: pal.fg, fontSize: t.fs(size), fontWeight: selected || tone === 'blue' ? '600' : '500' }}>{typeof label === 'string' ? tr(label) : label}</Text>
    </PressScale>
  );
}

export function ChipRow({ children, wrap, style, contentStyle }) {
  if (wrap) return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, style]}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={style} contentContainerStyle={[{ gap: 6, paddingVertical: 4, paddingRight: 8 }, contentStyle]}>
      {children}
    </ScrollView>
  );
}
