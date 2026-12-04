/**
 * Pieces of the Cards screen: a card face (the stacked list and the top of a card's page) and a small bar. Colours come from the theme
 * and the tool tiles (TILE) only. A face never shows more than the last four digits unless the screen asks it to (`reveal`).
 */
import React from 'react';
import { liftOf } from './smoothMode';
import { View, Text, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme, blend, BRAND, TILE } from './theme';
import { tr } from './i18n';
import { maskNumber, groupNumber, last4Of, typeWord } from './cardsCore';

export const FACE_HEIGHT = 176;
export const FACE_STRIP = 86;          // how much of a card shows when another is stacked on it
const TONES = ['indigo', 'teal', 'purple', 'navyBlue', 'violet', 'brown', 'pink', 'blue'];

/** One card's own colour: the bank's, shifted by the card's last four digits, so two cards of the same bank (or a main card and its add-on) never look alike. */
export function toneOfCard(card) {
  const own = toneOf(`${card?.bank ?? ''}|${last4Of(card?.number)}|${card?.addOnOf ? 'addon' : ''}`);
  const dark = blend(TILE.ink, 0.26, own);                              // darkened so white text keeps 4.5:1 on every colour
  return card?.addOnOf ? blend(BRAND.white, 0.1, dark) : dark;          // an add-on is a touch lighter
}

/** The same bank always wears the same colour. */
export function toneOf(bank) {
  const s = String(bank ?? '').trim().toLowerCase();
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return TILE[TONES[h % TONES.length]];
}

/** An add-on card passes `addOnNote` ("Shares limit with HDFC ••4821"): the face then wears an ADD-ON tag and the note under the type line.
 * `amount` is one line under the type: "Outstanding ₹12,500" or "Balance ₹5,000".
 * One card: bank, DEBIT / CREDIT · network, •••• last4, name and expiry. `chip` is a short status ("Due in 3 days") shown top right. */
/** A small round copy button drawn on the card (number, expiry, CVV). Shows a tick for a moment after the copy. */
function FaceCopy({ what, done, onPress, base }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={tr(what)}
      style={({ pressed }) => ({ minWidth: 30, height: 30, paddingHorizontal: 6, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: blend(BRAND.white, done ? 0.4 : 0.22, base), opacity: pressed ? 0.7 : 1 })}>
      <Text style={{ color: BRAND.white, fontWeight: '800', fontSize: t.fs(done ? 15 : 14) }}>{done ? '✓' : '⧉'}</Text>
    </Pressable>
  );
}

/** `onCopy(kind)` (kind 'num' | 'exp' | 'cvv') adds the copy buttons; `copiedKey` is the key of the last copy (`<id>:num`) so the tick shows. */
export function CardFace({ card, reveal, chip, amount, onPress, stacked, label, addOnNote, onCopy, copiedKey, billLine, gapTop = 0 }) {
  const t = useTheme();
  const faceH = billLine ? FACE_HEIGHT + 22 : FACE_HEIGHT;      // room for the statement / due date line
  const base = toneOf(card.bank);
  const deep = blend(TILE.ink, 0.42, base);
  const l4 = last4Of(card.number);
  const number = reveal ? groupNumber(card.number) : maskNumber(card.number) || `•••• ${l4}`;
  const ink = BRAND.white;
  const dim = blend(BRAND.white, 0.78, base);
  const body = (
    <View style={{ height: faceH, borderRadius: 22, overflow: 'hidden', padding: 16, justifyContent: 'space-between' }}>
      {t.smooth
        ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: base }} />
        : <LinearGradient pointerEvents="none" colors={[base, deep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />}
      <View pointerEvents="none" style={{ position: 'absolute', right: -40, top: -50, width: 170, height: 170, borderRadius: 85, backgroundColor: blend(BRAND.white, 0.1, base) }} />
      <View pointerEvents="none" style={{ position: 'absolute', right: 40, bottom: -70, width: 150, height: 150, borderRadius: 75, backgroundColor: blend(BRAND.white, 0.07, base) }} />
      <View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Text numberOfLines={1} style={{ flex: 1, color: ink, fontWeight: '800', fontSize: t.fs(18) }}>{card.bank}</Text>
          {!!addOnNote && (
            <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: blend(BRAND.white, 0.24, base) }}>
              <Text style={{ color: ink, fontWeight: '800', fontSize: t.fs(11), letterSpacing: 1 }}>{tr('ADD-ON')}</Text>
            </View>
          )}
          {!!card.network && <Text numberOfLines={1} accessibilityLabel={`${tr('Card network')} ${card.network}`} style={{ color: ink, fontWeight: '900', fontStyle: 'italic', fontSize: t.fs(stacked ? 18 : 30), letterSpacing: 0.5 }}>{String(card.network).toUpperCase()}</Text>}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2, gap: 8 }}>
          <Text numberOfLines={1} style={{ color: dim, fontWeight: '700', fontSize: t.fs(12), letterSpacing: 1 }}>{tr(typeWord(card.type)).toUpperCase()}</Text>
          {!!chip && <Text numberOfLines={1} style={{ color: ink, fontWeight: '800', fontSize: t.fs(12) }}>{chip}</Text>}
        </View>
        {!!addOnNote && <Text numberOfLines={1} style={{ color: dim, fontWeight: '700', fontSize: t.fs(12.5), marginTop: 4 }}>{addOnNote}</Text>}
        {!!amount && <Text numberOfLines={1} style={{ color: ink, fontWeight: '800', fontSize: t.fs(14), marginTop: addOnNote ? 3 : 6 }}>{amount}</Text>}
        {!!billLine && <Text numberOfLines={1} accessibilityLabel={billLine} style={{ color: dim, fontWeight: '700', fontSize: t.fs(12.5), marginTop: 3 }}>{billLine}</Text>}
      </View>
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, color: ink, fontWeight: '800', fontSize: t.fs(22), letterSpacing: 2 }}>{number}</Text>
          {!!onCopy && !stacked && <FaceCopy what="Copy card number" base={base} done={copiedKey === `${card.id}:num`} onPress={() => onCopy('num')} />}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, gap: 8 }}>
          <Text numberOfLines={1} style={{ flex: 1, color: dim, fontWeight: '700', fontSize: t.fs(12.5), letterSpacing: 1 }}>{String(card.name || '').toUpperCase()}</Text>
          <Text style={{ color: ink, fontWeight: '800', fontSize: t.fs(13) }}>{card.expiry}</Text>
          {!!onCopy && !stacked && !!card.expiry && <FaceCopy what="Copy expiry date" base={base} done={copiedKey === `${card.id}:exp`} onPress={() => onCopy('exp')} />}
          {!!onCopy && !stacked && !!card.cvv && (
            <Pressable onPress={() => onCopy('cvv')} hitSlop={8} accessibilityRole="button" accessibilityLabel={tr('Copy CVV')}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: blend(BRAND.white, copiedKey === `${card.id}:cvv` ? 0.4 : 0.22, base), opacity: pressed ? 0.7 : 1 })}>
              <Text style={{ color: ink, fontWeight: '800', fontSize: t.fs(12) }}>{copiedKey === `${card.id}:cvv` ? '✓' : 'CVV ⧉'}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
  if (!onPress) return <View style={stacked ? { marginTop: -(faceH - FACE_STRIP) } : gapTop ? { marginTop: gapTop } : null}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ marginTop: stacked ? -(faceH - FACE_STRIP) : gapTop, transform: [{ scale: pressed ? 0.98 : 1 }], borderRadius: 22, elevation: liftOf(3) })}>
      {body}
    </Pressable>
  );
}

/** A slim bar that fills with `share` (0-1). */
export function Bar({ share, color, height = 10 }) {
  const t = useTheme();
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: blend(color, 0.16, t.ios ? t.iosTok.fill : t.surface), overflow: 'hidden' }}>
      <View style={{ width: `${Math.round(Math.max(0, Math.min(1, share || 0)) * 100)}%`, height, borderRadius: height / 2, backgroundColor: color }} />
    </View>
  );
}

/** The network mark at the bottom right of a real card: VISA in bold italics, two circles for Mastercard, the name for the rest. */
function NetworkMark({ network }) {
  const t = useTheme();
  const n = String(network || '').toLowerCase();
  if (!n || n === 'other') return null;
  if (n.includes('master')) {
    return (
      <View accessibilityLabel={`${tr('Card network')} Mastercard`} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: TILE.pink }} />
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: TILE.amber, opacity: 0.92, marginLeft: -12 }} />
      </View>
    );
  }
  return <Text accessibilityLabel={`${tr('Card network')} ${network}`} numberOfLines={1} style={{ color: BRAND.white, fontWeight: '900', fontStyle: 'italic', fontSize: t.fs(n === 'visa' ? 28 : 20), letterSpacing: 0.5 }}>{String(network).toUpperCase()}</Text>;
}

/**
 * The iOS Cards list and page: a card drawn like a real one (credit-card shape, gold chip and contactless mark, embossed number,
 * VALID THRU, the name, the network mark). The bill and the copy buttons sit under it, on the screen, not on the card.
 */
export function RealCard({ card, reveal, onPress, label, addOnNote, gapTop = 0 }) {
  const t = useTheme();
  const base = toneOfCard(card);
  const flip = (parseInt(last4Of(card.number), 10) || 0) % 2 === 1;          // the light falls from the other corner on every second card
  const deep = blend(TILE.ink, 0.42, base);
  const l4 = last4Of(card.number);
  const number = reveal ? groupNumber(card.number) : maskNumber(card.number) || `•••• ${l4}`;
  const ink = BRAND.white;
  const dim = blend(BRAND.white, 0.78, base);
  const body = (
    <View style={{ aspectRatio: 1.586, borderRadius: 18, overflow: 'hidden', padding: 18, justifyContent: 'space-between' }}>
      {t.smooth
        ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: base }} />
        : <LinearGradient pointerEvents="none" colors={[base, deep]} start={flip ? { x: 1, y: 0 } : { x: 0, y: 0 }} end={flip ? { x: 0, y: 1 } : { x: 1, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />}
      <View pointerEvents="none" style={{ position: 'absolute', [flip ? 'left' : 'right']: -50, top: -60, width: 190, height: 190, borderRadius: 95, backgroundColor: blend(BRAND.white, 0.1, base) }} />
      <View pointerEvents="none" style={{ position: 'absolute', [flip ? 'right' : 'left']: 30, bottom: -90, width: 170, height: 170, borderRadius: 85, backgroundColor: blend(BRAND.white, 0.07, base) }} />
      <View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Text numberOfLines={1} style={{ flex: 1, color: ink, fontWeight: '800', fontSize: t.fs(17) }}>{card.bank}</Text>
          {!!addOnNote && <View style={{ paddingHorizontal: 9, paddingVertical: 2, borderRadius: 999, backgroundColor: blend(BRAND.white, 0.24, base) }}><Text style={{ color: ink, fontWeight: '800', fontSize: t.fs(11), letterSpacing: 1 }}>{tr('ADD-ON')}</Text></View>}
        </View>
        <Text numberOfLines={1} style={{ color: dim, fontWeight: '700', fontSize: t.fs(11), letterSpacing: 1, marginTop: 2 }}>{tr(typeWord(card.type)).toUpperCase()}{addOnNote ? ` · ${addOnNote.toUpperCase()}` : ''}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 46, height: 34, borderRadius: 7, backgroundColor: blend(BRAND.white, 0.35, TILE.amber), borderWidth: 1, borderColor: TILE.amber }} />
        <Text accessibilityElementsHidden style={{ color: dim, fontSize: t.fs(22), transform: [{ rotate: '90deg' }] }}>)))</Text>
      </View>
      <View>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: ink, fontWeight: '800', fontSize: t.fs(23), letterSpacing: 3, fontVariant: ['tabular-nums'] }}>{number}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Text style={{ color: dim, fontWeight: '700', fontSize: t.fs(8), lineHeight: t.fs(9), letterSpacing: 0.5 }}>{'VALID\nTHRU'}</Text>
          <Text style={{ color: ink, fontWeight: '800', fontSize: t.fs(15) }}>{card.expiry}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, gap: 8 }}>
          <Text numberOfLines={1} style={{ flex: 1, color: ink, fontWeight: '700', fontSize: t.fs(14), letterSpacing: 1 }}>{String(card.name || '').toUpperCase()}</Text>
          <NetworkMark network={card.network} />
        </View>
      </View>
    </View>
  );
  if (!onPress) return <View style={gapTop ? { marginTop: gapTop } : null}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ marginTop: gapTop, transform: [{ scale: pressed ? 0.98 : 1 }], borderRadius: 18, elevation: liftOf(3) })}>
      {body}
    </Pressable>
  );
}
