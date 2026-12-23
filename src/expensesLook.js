/**
 * Daily Expenses' own look (iOS style only). The colours live in themeData.js (EXPENSES_LOOK); screens read them here.
 * Primitives: LookCard (rounded card, soft shadow), RoundIconButton, LookPill, DarkButton.
 */
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTheme } from './theme';
import { EXPENSES_LOOK } from './themeData';
import { ledgerExpensesLook } from './ledgerCore';

/** The palette for the current light / dark mode. */
export function useExpensesLook() {
  const t = useTheme();
  return ledgerExpensesLook(EXPENSES_LOOK[t.dark ? 'dark' : 'light'], t.dark);
}

/** The fill, corners and soft shadow of a card (Design 2.0): one recipe for every hand-drawn card, so they all match. */
export const cardBox = (L) => ({
  backgroundColor: L.card, borderRadius: L.radius || 18, borderWidth: L.border ? 1 : 0, borderColor: L.border,
  shadowColor: L.shadow, shadowOpacity: L.shadowOpacity ?? 0.07, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: L.elevation ?? 2,
});

/** A rounded white card with a soft shadow. */
export function LookCard({ children, style, padded = true }) {
  const L = useExpensesLook();
  return <View style={[{ ...cardBox(L), paddingHorizontal: padded ? 14 : 0, paddingVertical: padded ? 4 : 0, marginBottom: 12 }, style]}>{children}</View>;
}

/** A 44 pt round button with a glyph (the header and Transactions icons). */
export function RoundIconButton({ glyph, label, onPress, active }) {
  const t = useTheme();
  const L = useExpensesLook();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: active ? L.primary : L.card, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1, shadowColor: L.shadow, shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: L.elevation ?? 2 })}>
      <Text style={{ color: active ? L.onPrimary : L.ink, fontSize: t.fs(17) }}>{glyph}</Text>
    </Pressable>
  );
}

/** A white rounded pill (Trends, Categories). */
export function LookPill({ label, glyph, onPress }) {
  const t = useTheme();
  const L = useExpensesLook();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 20, borderRadius: 99, backgroundColor: L.card, opacity: pressed ? 0.7 : 1, shadowColor: L.shadow, shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: L.elevation ?? 2 })}>
      {!!glyph && <Text style={{ fontSize: t.fs(15) }}>{glyph}</Text>}
      <Text style={{ color: L.ink, fontSize: t.fs(15), fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

/** The dark green primary button (＋ Add, Review {month}). */
export function DarkButton({ label, onPress, style, small }) {
  const t = useTheme();
  const L = useExpensesLook();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [{ minHeight: small ? 36 : 48, paddingHorizontal: small ? 16 : 28, borderRadius: 99, backgroundColor: L.primary, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 }, style]}>
      <Text style={{ color: L.onPrimary, fontSize: t.fs(small ? 13 : 16), fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}

/** Ledger's small square icon button (36 dp, 10 dp corners; a 44 dp touch area through hitSlop): grey, or the accent when `active`. */
export function SquareIconButton({ glyph, label, onPress, active, badge }) {
  const t = useTheme();
  const L = useExpensesLook();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 10, backgroundColor: active ? L.primary : L.chip, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <Text style={{ color: active ? L.onPrimary : L.ink, fontSize: t.fs(15) }}>{glyph}</Text>
      {badge > 0 && <View style={{ position: 'absolute', top: -3, right: -3, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: L.danger }}><Text style={{ color: L.onPrimary, fontSize: t.fs(10), fontWeight: '800' }}>{badge}</Text></View>}
    </Pressable>
  );
}
