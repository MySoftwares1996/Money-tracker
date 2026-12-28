/**
 * The Cards list as a Wallet stack (iOS look): card faces that overlap like Apple Wallet. Tap one and it springs forward with Show /
 * Copy / Open under it while the others make room; tap it again (or Open) for the card page; tap anywhere else to put it back.
 *
 * Live motion, all from the shared plan (src/cardsMotionCore.js times, src/cardsWalletCore.js numbers): after an unlock the faces fall
 * in one by one from below with a spring and a light sheen crosses each as it lands; the stack breathes very slowly while it is idle
 * (paused while a face is open, while scrolling, when the screen is behind and when the app is in the background); a face dips under
 * the finger; the faces tilt a little by their distance from the middle of the screen while scrolling; faces that stay after a
 * filter slide to their new place, new ones fall in and removed ones fade out. With reduce motion every face is simply in place.
 *
 * A face shows only the last four digits. The whole number appears only inside the open face, after Show, and the screen hides it again
 * by itself (Cards.js useAutoHide). All native-driven values sit on the outer view of a face; the tilt (driven by the scroll offset)
 * sits on its own inner view, because one view cannot mix the two.
 */
import { softSpring } from './kit/softMotionCore';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme, blend, withAlpha, BRAND, TILE } from './theme';
import { tr } from './i18n';
import { usePressScale } from './iosMotion';
import { Chip } from './kit';
import { cardDates, hasDates } from './cardPlanCore';
import { fmtDay, whenWords } from './CardBillDates';
import { useCardsTimes, FlipText } from './CardsMotion';
import { toneOfCard } from './cardParts';
import { CARD_FACE } from './themeData';
import { maskNumber, groupNumber, expiryState } from './cardsCore';
import {
  WALLET, walletTops, walletHeight, expandedIndex, walletTimes, flyDelay, sheenAfter, expandDelay, breathKeyframes, tiltRange,
  faceGradient, faceLines, faceSpeech,
} from './cardsWalletCore';

/* ---------- one face ---------- */

/** The small copy symbol on the card (after the number, after the CVV): a rounded square that turns into a green tick for a moment. */
function CopySquare({ label, done, onPress, ink, small, fs }) {
  const size = small ? 24 : 28;
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? CARD_FACE.tick : 'rgba(255,255,255,0.22)', opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: ink, fontSize: fs(small ? 13 : 15), fontWeight: '700' }}>{done ? '✓' : '⧉'}</Text>
    </Pressable>
  );
}

/** The network's mark on the card's corner: Mastercard's two circles, Visa's italic word, else the name. */
function NetworkMark({ network, ink, fs }) {
  const n = String(network || '');
  if (!n || n === 'Other') return null;
  if (n === 'Mastercard') {
    return (
      <View accessibilityLabel={`${tr('Card network')} ${n}`} style={{ flexDirection: 'row', width: 48, height: 30 }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: CARD_FACE.mcRed }} />
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: CARD_FACE.mcOrange, opacity: 0.92, marginLeft: -12 }} />
      </View>
    );
  }
  if (n === 'Visa') return <Text accessibilityLabel={`${tr('Card network')} ${n}`} style={{ color: ink, fontWeight: '900', fontStyle: 'italic', fontSize: fs(26), letterSpacing: -1 }}>VISA</Text>;
  return <Text numberOfLines={1} accessibilityLabel={`${tr('Card network')} ${n}`} style={{ color: ink, fontWeight: '800', fontSize: fs(15), letterSpacing: 0.5 }}>{n.toUpperCase()}</Text>;
}

/** The room above each face for its soft shadow (inside the face's own view, never outside it). */
const FACE_SHADOW = 10;

const Face = React.memo(function Face({
  card, index, top, enter, sheenAt, moveDelay, expanded, revealNum, wt, breath, amp, scrollY, stackY, viewH, width, onPress, ghost, leaving, onGone, pill, onCopy, copiedKey,
}) {
  const t = useTheme();
  const base = toneOfCard(card);
  const [from, deep] = faceGradient(base, TILE.ink);
  const ink = BRAND.white;
  const dim = blend(BRAND.white, 0.78, base);
  const lines = faceLines(card, tr);
  const press = usePressScale(0.97);

  // where it is: springs to its place when the stack changes (the faces nearest the tapped one move first)
  const pos = useRef(new Animated.Value(top)).current;
  const firstTop = useRef(true);
  const delayRef = useRef(moveDelay);
  delayRef.current = moveDelay;
  useEffect(() => {
    if (firstTop.current) { firstTop.current = false; pos.setValue(top); return undefined; }
    if (ghost || !wt.animate) { pos.setValue(top); return undefined; }
    const a = wt.spring
      ? Animated.spring(pos, { toValue: top, delay: delayRef.current, ...softSpring(14, 6), useNativeDriver: true })
      : Animated.timing(pos, { toValue: top, delay: delayRef.current, duration: wt.expandMs, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [top]); // eslint-disable-line react-hooks/exhaustive-deps

  // falling in: from below, turned and a little small, settling with a tiny overshoot; then the sheen crosses once
  const fly = useRef(new Animated.Value(enter >= 0 && wt.animate ? 0 : 1)).current;
  const sheen = useRef(new Animated.Value(sheenAt >= 0 && wt.animate ? 0 : 1)).current;
  useEffect(() => {
    if (enter < 0 || !wt.animate) { fly.setValue(1); sheen.setValue(1); return undefined; }
    const a = wt.spring
      ? Animated.spring(fly, { toValue: 1, delay: enter, ...softSpring(10, 7), useNativeDriver: true })
      : Animated.timing(fly, { toValue: 1, delay: enter, duration: wt.flyMs, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    const b = sheenAt >= 0 && wt.sheenMs ? Animated.timing(sheen, { toValue: 1, delay: sheenAt, duration: wt.sheenMs, easing: Easing.inOut(Easing.quad), useNativeDriver: true }) : null;
    a.start();
    if (b) b.start();
    return () => { a.stop(); if (b) b.stop(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // going away (a delete, or the filter took it out): it fades and shrinks a little
  const leave = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!leaving && !ghost) return undefined;
    if (!wt.animate) { leave.setValue(0); const id = setTimeout(() => onGone && onGone(card.id), 0); return () => clearTimeout(id); }
    const a = Animated.timing(leave, { toValue: 0, duration: wt.ghostMs, easing: Easing.in(Easing.quad), useNativeDriver: true });
    a.start(({ finished }) => { if (finished && onGone) onGone(card.id); });
    return () => a.stop();
  }, [leaving, ghost]); // eslint-disable-line react-hooks/exhaustive-deps

  const breathY = useMemo(() => (wt.breathPx ? Animated.multiply(breath.interpolate(breathKeyframes(index, wt)), amp) : 0), [wt.breathPx, wt.breathMs, index]); // eslint-disable-line react-hooks/exhaustive-deps
  const flyY = fly.interpolate({ inputRange: [0, 1], outputRange: [WALLET.fromBelow, 0] });
  const flyRot = fly.interpolate({ inputRange: [0, 1], outputRange: [`${WALLET.fromAngle}deg`, '0deg'] });
  const flyScale = fly.interpolate({ inputRange: [0, 1], outputRange: [WALLET.fromScale, 1] });
  const alpha = Animated.multiply(fly.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), leave);
  const scale = Animated.multiply(Animated.multiply(flyScale, press.scale), leave.interpolate({ inputRange: [0, 1], outputRange: [WALLET.fromScale, 1] }));
  const sheenX = sheen.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.7, width * 1.1] });

  // the tilt while scrolling (JS-driven, on its own inner view)
  const centre = stackY + top + WALLET.faceH / 2;
  const tilt = useMemo(() => {
    if (!wt.tiltDeg || !scrollY || ghost) return null;
    const r = tiltRange(centre, viewH, wt.tiltDeg);
    return scrollY.interpolate({ inputRange: r.inputRange, outputRange: r.outputRange.map((d) => `${d}deg`), extrapolate: 'clamp' });
  }, [centre, viewH, wt.tiltDeg]); // eslint-disable-line react-hooks/exhaustive-deps

  const number = revealNum ? groupNumber(card.number) : expanded ? (maskNumber(card.number) || `•••• ${lines.last4}`) : `•••• ${lines.last4}`;
  const sheenColors = [withAlpha(BRAND.white, '00'), withAlpha(BRAND.white, '55'), withAlpha(BRAND.white, '00')];

  const body = (
    <Pressable onPress={() => onPress(card.id)} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button"
      accessibilityLabel={faceSpeech(card, tr)} accessibilityState={{ expanded: !!expanded }} accessibilityHint={tr(expanded ? 'Opens the card' : 'Shows this card')}
      style={{ height: WALLET.faceH, borderRadius: 18, overflow: 'hidden', paddingHorizontal: 18, paddingTop: 15, paddingBottom: 16, justifyContent: 'space-between' }}>
      {t.smooth
        ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: from }} />
        : <LinearGradient pointerEvents="none" colors={[from, deep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />}
      {/* No big circle (it drew an arc on every strip of the stack): a thin bright top edge so each card reads as its own layer. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 1, backgroundColor: withAlpha(BRAND.white, '59') }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'transparent' }}>
        <LinearGradient colors={[withAlpha(BRAND.white, '40'), withAlpha(BRAND.white, '00'), withAlpha(TILE.ink, '22')]} locations={[0, 0.4, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
      </View>
      {/* The strip that shows in the stack: the name (shrinks a little before it is cut), the days pill and the last four digits. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78} style={{ flex: 1, color: ink, fontWeight: '800', fontSize: t.fs(18) }}>{lines.title}</Text>
          {expiryState(card.expiry) === 'expired' && <Text style={{ color: ink, fontWeight: '800', fontSize: t.fs(11), letterSpacing: 0.5 }}>{tr('Expired').toUpperCase()}</Text>}
          {!!pill && <Text numberOfLines={1} style={{ color: pill.best ? CARD_FACE.best : ink, backgroundColor: pill.best ? withAlpha(BRAND.white, 'E6') : withAlpha(BRAND.white, '38'), fontWeight: pill.best ? '700' : '600', fontSize: t.fs(12), paddingHorizontal: 10, height: 26, lineHeight: 26, borderRadius: 13, overflow: 'hidden' }}>{pill.text}</Text>}
        {!!lines.last4 && <Text numberOfLines={1} style={{ color: ink, fontWeight: '700', fontSize: t.fs(13.5), letterSpacing: 0.5, opacity: 0.92 }}>{`•• ${lines.last4}`}</Text>}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 }}>
        <View pointerEvents="none" style={{ width: 44, height: 34, borderRadius: 7, backgroundColor: CARD_FACE.chip, borderWidth: 1, borderColor: 'rgba(0,0,0,0.18)', overflow: 'hidden' }}>
          <View style={{ position: 'absolute', left: 0, right: 0, top: 10, height: 13, borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(0,0,0,0.28)' }} />
          <View style={{ position: 'absolute', top: 0, bottom: 0, left: 15, width: 13, borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(0,0,0,0.28)' }} />
        </View>
        <Text numberOfLines={1} style={{ color: dim, fontWeight: '700', fontSize: t.fs(11), letterSpacing: 1.4 }}>{lines.kind.toUpperCase()}</Text>
        <View style={{ flex: 1 }} />
        <Text style={{ color: ink, fontSize: t.fs(16), opacity: 0.9 }}>)))</Text>
      </View>
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flexShrink: 1 }}>
            <FlipText text={number} revealed={!!revealNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: ink, fontWeight: '700', fontSize: t.fs(revealNum ? 20 : 19), letterSpacing: 2.5, textShadowColor: 'rgba(0,0,0,0.35)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1 }} />
          </View>
          {!!expanded && <CopySquare label={tr('Copy card number')} done={copiedKey === `${card.id}:num`} onPress={() => onCopy(card, 'num')} ink={ink} fs={t.fs} />}
        </View>
        {!!expanded && !!card.cvv && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <Text style={{ color: dim, fontSize: t.fs(10), letterSpacing: 0.6 }}>CVV</Text>
            <Text style={{ color: ink, fontWeight: '700', fontSize: t.fs(16), letterSpacing: 2 }}>{revealNum ? card.cvv : '•'.repeat(String(card.cvv).length)}</Text>
            <CopySquare small label={tr('Copy CVV')} done={copiedKey === `${card.id}:cvv`} onPress={() => onCopy(card, 'cvv')} ink={ink} fs={t.fs} />
          </View>
        )}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
        <View style={{ flex: 1 }}>
          {!!card.name && <Text numberOfLines={1} style={{ color: ink, fontWeight: '600', fontSize: t.fs(13), letterSpacing: 1.2 }}>{String(card.name).toUpperCase()}</Text>}
        </View>
        {!!card.expiry && (
          <View>
            <Text style={{ color: dim, fontSize: t.fs(8), letterSpacing: 0.5 }}>{tr('VALID THRU')}</Text>
            <Text style={{ color: ink, fontWeight: '700', fontSize: t.fs(13), letterSpacing: 1 }}>{card.expiry}</Text>
          </View>
        )}
        <NetworkMark network={card.network} ink={ink} fs={t.fs} />
      </View>
      {wt.animate && wt.sheenMs > 0 && (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -20, bottom: -20, width: 90, transform: [{ translateX: sheenX }, { rotate: '20deg' }] }}>
          <LinearGradient pointerEvents="none" colors={sheenColors} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1 }} />
        </Animated.View>
      )}
    </Pressable>
  );

  return (
    <Animated.View pointerEvents={leaving || ghost ? 'none' : 'auto'}
      style={{ position: 'absolute', left: 0, right: 0, top: -FACE_SHADOW, height: WALLET.faceH + FACE_SHADOW, paddingTop: FACE_SHADOW, zIndex: index + 1, opacity: alpha, transform: [{ translateY: Animated.add(Animated.add(pos, flyY), breathY) }, { rotate: flyRot }, { scale }] }}>
      {/* A soft shadow just above the face, falling on the card behind it, so the layers of the stack stay apart. It is drawn INSIDE this
          view (the view starts FACE_SHADOW higher): Android does not redraw what a view paints outside its own box, which left copies of
          other cards on the screen while the stack moved. */}
      {index > 0 && <LinearGradient pointerEvents="none" colors={[withAlpha(TILE.ink, '00'), withAlpha(TILE.ink, '2E')]} style={{ position: 'absolute', left: 6, right: 6, top: 0, height: FACE_SHADOW, borderTopLeftRadius: 18, borderTopRightRadius: 18 }} />}
      {tilt ? <Animated.View style={{ transform: [{ perspective: 700 }, { rotateX: tilt }] }}>{body}</Animated.View> : body}
    </Animated.View>
  );
});

/* ---------- Show / Copy / Open under the open face ---------- */

function DateTile({ label, date, days, onPress, fs, group, text, dim, blue, warn }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${tr(label)}, ${fmtDay(date)}, ${whenWords(days)}. ${tr('Change the day')}`}
      style={{ flex: 1, minWidth: 0, backgroundColor: group, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14 }}>
      <Text numberOfLines={1} style={{ color: dim, fontSize: fs(12) }}>{tr(label)}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: text, fontSize: fs(22), fontWeight: '700' }}>{fmtDay(date)}</Text>
      <Text numberOfLines={1} style={{ color: warn ? CARD_FACE.warn : CARD_FACE.best, fontSize: fs(12) }}>{whenWords(days)}</Text>
    </Pressable>
  );
}

function ActionChips({ card, top, visible, wt, revealNum, onToggleNum, onOpen, onPickDay }) {
  const t = useTheme();
  const k = t.iosTok;
  const [mounted, setMounted] = useState(!!visible);
  const v = useRef(new Animated.Value(visible && !wt.animate ? 1 : 0)).current;
  useEffect(() => {
    if (visible) setMounted(true);
    if (!wt.animate || !wt.chipsMs) { v.setValue(visible ? 1 : 0); if (!visible) setMounted(false); return undefined; }
    const a = Animated.timing(v, { toValue: visible ? 1 : 0, duration: wt.chipsMs, delay: visible ? Math.round(wt.chipsMs * 0.6) : 0, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    a.start(({ finished }) => { if (finished && !visible) setMounted(false); });
    return () => a.stop();
  }, [visible, card && card.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!mounted || !card) return null;
  const d = hasDates(card) ? cardDates(card) : null;
  const credit = card.type === 'credit';
  return (
    <Animated.View pointerEvents={visible ? 'auto' : 'none'}
      style={{ position: 'absolute', left: 0, right: 0, top: top + WALLET.faceH + 6, height: WALLET.actionH - 6 + (d ? WALLET.datesH : 0), opacity: v, zIndex: 100, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) }] }}>
      {!!d && (
        <View style={{ flexDirection: 'row', gap: 10, height: WALLET.datesH - 8, marginBottom: 8 }}>
          <DateTile label="Next statement" date={d.statement} days={d.daysToStatement} onPress={() => onPickDay(card, 'statementDay')} fs={t.fs} group={k.group} text={k.label} dim={k.secondary} />
          <DateTile label="Next due date" date={d.dueNext} days={d.daysToDueNext} onPress={() => onPickDay(card, 'dueDay')} fs={t.fs} group={k.group} text={k.label} dim={k.secondary} warn={d.daysToDueNext <= 5} />
        </View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: WALLET.actionH - 6 }}>
        <Chip label={revealNum ? 'Hide' : 'Show'} accessibilityLabel={tr(revealNum ? 'Hide card number' : 'Show card number')} onPress={() => onToggleNum(card.id)} />
        <Chip label="Open" tone="blue" accessibilityLabel={tr('Open card')} onPress={() => onOpen(card.id)} />
        {credit && !d && <Chip label="Set bill days" tone="blue" onPress={() => onPickDay(card, 'statementDay')} />}
      </View>
    </Animated.View>
  );
}

/* ---------- the stack ---------- */

/**
 * cards: the cards to draw (already searched and filtered). expandedId / onTap(id) / onOpen(id) / onCollapse(). revealNum: the open
 * face's number is shown. firstPlay: the faces fall in (right after an unlock). scrollY: an Animated.Value of the page's scroll offset.
 * scrolling: the page is being scrolled (the breathing waits). leavingId + onGone(id): a face that is being deleted.
 */
export default function WalletStack({ cards, expandedId, onTap, onOpen, onCollapse, revealNum, onToggleNum, onCopyNum, onPickDay, pills, copied, firstPlay, scrollY, scrolling, leavingId, onGone }) {
  const times = useCardsTimes();
  const wt = useMemo(() => walletTimes(times), [times.animate, times.spring, times.stagger, times.slideMs]); // eslint-disable-line react-hooks/exhaustive-deps
  const { width: winW, height: viewH } = useWindowDimensions();
  const width = Math.max(240, winW - 32);
  const [stackY, setStackY] = useState(0);
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  const e = expandedIndex(cards, expandedId);
  const openCard = e >= 0 ? cards[e] : null;
  const extra = openCard && hasDates(openCard) ? WALLET.datesH : 0;           // room for the two date tiles under an open credit card
  const tops = useMemo(() => walletTops(cards.length, e, extra), [cards.length, e, extra]);
  const height = walletHeight(cards.length, e, extra);

  // which faces are new: the first batch falls in only after an unlock; later ones (the filter brought them back) fall in too
  const seen = useRef(null);
  const isFirstBatch = seen.current === null;
  const fresh = useRef(new Map());
  fresh.current = new Map();
  if (isFirstBatch) { cards.forEach((c, i) => fresh.current.set(c.id, firstPlay ? flyDelay(i, wt) : -1)); }
  else { let k = 0; cards.forEach((c) => { if (!seen.current.has(c.id)) { fresh.current.set(c.id, flyDelay(k, wt)); k += 1; } }); }
  useEffect(() => { seen.current = new Set(cards.map((c) => c.id)); }, [cards]);

  // faces the filter or the search took out fade away where they were
  const prev = useRef({ list: [], tops: [] });
  const [ghosts, setGhosts] = useState([]);
  const lastLeaving = useRef(null);
  if (leavingId) lastLeaving.current = leavingId;
  useEffect(() => {
    const ids = new Set(cards.map((c) => c.id));
    const gone = prev.current.list.filter((c) => !ids.has(c.id) && c.id !== lastLeaving.current);
    if (gone.length && wt.animate) setGhosts(gone.map((c) => ({ card: c, top: prev.current.tops[prev.current.list.indexOf(c)] || 0 })));
    prev.current = { list: cards, tops };
  }, [cards]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ghosts.length) return undefined;
    const id = setTimeout(() => setGhosts([]), wt.ghostMs + 80);
    return () => clearTimeout(id);
  }, [ghosts, wt.ghostMs]);

  // the slow breath of the whole stack
  const breath = useRef(new Animated.Value(0)).current;
  const amp = useRef(new Animated.Value(0)).current;
  const run = !!wt.breathPx && e < 0 && !scrolling && appActive && cards.length > 0;
  useEffect(() => {
    const fade = Animated.timing(amp, { toValue: run ? 1 : 0, duration: 300, useNativeDriver: true });
    fade.start();
    if (!run) return () => fade.stop();
    breath.setValue(0);
    const loop = Animated.loop(Animated.timing(breath, { toValue: 1, duration: wt.breathMs, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => { fade.stop(); loop.stop(); };
  }, [run, wt.breathMs]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = e >= 0 ? cards[e] : null;
  const lastOpen = useRef(null);
  if (open) lastOpen.current = open;
  return (
    <Pressable accessible={false} accessibilityRole="none" onPress={onCollapse} style={{ minHeight: 8, paddingBottom: 14 }}>
      <View style={{ height }} onLayout={(ev) => setStackY(ev.nativeEvent.layout.y)}>
        {cards.map((c, i) => (
          <Face key={c.id} card={c} index={i} top={tops[i]} enter={fresh.current.has(c.id) ? fresh.current.get(c.id) : -1}
            sheenAt={fresh.current.has(c.id) ? sheenAfter(fresh.current.get(c.id), wt) : -1} moveDelay={expandDelay(i, e, wt)} expanded={i === e} revealNum={i === e && !!revealNum} wt={wt}
            breath={breath} amp={amp} scrollY={scrollY} stackY={stackY} viewH={viewH} width={width} onPress={onTap} leaving={leavingId === c.id} onGone={onGone} pill={pills ? pills[c.id] : null} onCopy={onCopyNum} copiedKey={copied ? copied.key : ''} />
        ))}
        {ghosts.map((g) => (
          <Face key={`ghost:${g.card.id}`} card={g.card} index={0} top={g.top} enter={-1} sheenAt={-1} moveDelay={0} expanded={false} revealNum={false} wt={wt}
            breath={breath} amp={amp} scrollY={null} stackY={stackY} viewH={viewH} width={width} onPress={() => {}} ghost />
        ))}
        <ActionChips card={open || lastOpen.current} top={e >= 0 ? tops[e] : 0} visible={!!open} wt={wt} revealNum={!!revealNum} onToggleNum={onToggleNum} onOpen={onOpen} onPickDay={onPickDay} />
      </View>
    </Pressable>
  );
}
