/**
 * The numbers behind the Wallet-style Cards list (iOS look): faces that overlap like Apple Wallet, one that springs forward when it is
 * tapped, the filter chips and the live motion (faces that fall in after an unlock, a light sheen, a slow breath, a tilt while
 * scrolling). Pure: no React Native, no timers, so it is tested (tests/suites/cards-wallet.mjs). src/CardsWallet.js draws it.
 *
 * Every time here is made from `times` (src/cardsMotionCore.js timesFor: all 0 with reduce motion, about half in Smooth and soft
 * mode), so with reduce motion each face is simply where it ends and nothing moves.
 */
import { blend } from './colour';
import { last4Of, typeWord } from './cardsCore';

export const WALLET = Object.freeze({
  faceH: 226,          // a card face: a real card's shape (85.6 x 54 mm) at the list's width
  peek: 58,            // how much of a face shows when another lies over it: one clean title row (name, days, last four), nothing cut
  peekAbove: 40,       // the faces above the tapped one squeeze to this
  datesH: 88,          // the two date tiles (next statement, next due date) under an open credit card that has its bill days
  actionH: 56,         // room under the tapped face for Show / Copy / Open
  fromBelow: 640,      // a face falls in from this far below its place
  fromAngle: -4,       // ... turned this many degrees, straightening as it lands
  fromScale: 0.92,
  flyRows: 8,          // only the first eight faces wait their turn
  flyStagger: 90,
  flyMs: 520,
  sheenMs: 600,
  sheenStagger: 90,
  expandStagger: 30,   // when a face is tapped the others follow this far apart ...
  expandCap: 150,      // ... up to this long
  expandMs: 380,
  chipsMs: 200,
  ghostMs: 220,        // a face removed by the filter fades out over this long
  breathPx: 2,         // the idle drift, up and down
  breathMs: 3600,
  breathPhase: 0.9,    // each face is this far (in radians) behind the one before
  tiltDeg: 3,          // while scrolling a face tilts by up to this much by its distance from the centre of the screen
});

const num = (n, d = 0) => (Number.isFinite(Number(n)) ? Number(n) : d);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ---------- the stack ---------- */

/** The index of the expanded face, or -1 (nothing expanded, or an index that is not in the list). */
export function expandedIndex(cards, expandedId) {
  if (expandedId == null) return -1;
  return (cards || []).findIndex((c) => c && c.id === expandedId);
}

/**
 * The top of each face inside the stack. Collapsed: each face shows `peek` of the one before. A face expanded: the faces above it
 * (and its own overlap on them) squeeze to `peekAbove`, it shows whole with `actionH` under it, and the faces below start after that.
 */
export function walletTops(count, expanded = -1, extra = 0) {
  const n = Math.max(0, Math.floor(num(count)));
  const e = Number.isInteger(expanded) && expanded >= 0 && expanded < n ? expanded : -1;
  const tops = [];
  for (let i = 0; i < n; i += 1) {
    if (i === 0) tops.push(0);
    else if (e < 0) tops.push(tops[i - 1] + WALLET.peek);
    else if (i <= e) tops.push(tops[i - 1] + WALLET.peekAbove);
    else if (i === e + 1) tops.push(tops[i - 1] + WALLET.faceH + WALLET.actionH + extra);
    else tops.push(tops[i - 1] + WALLET.peek);
  }
  return tops;
}

/** The height of the whole stack (the last face is whole; with the last face expanded, the actions are under it). */
export function walletHeight(count, expanded = -1, extra = 0) {
  const n = Math.max(0, Math.floor(num(count)));
  if (!n) return 0;
  const tops = walletTops(n, expanded, extra);
  const e = Number.isInteger(expanded) && expanded >= 0 && expanded < n ? expanded : -1;
  return tops[n - 1] + WALLET.faceH + (e === n - 1 ? WALLET.actionH + extra : 0);
}

/** The first tap on a face expands it; a second tap on the expanded face opens the card page. */
export function nextTap(expandedId, tappedId) {
  return { expanded: tappedId, open: expandedId != null && expandedId === tappedId };
}

/* ---------- filter chips ---------- */

/** { all, credit, debit } for the chips. Everything that is not a credit card is counted as debit. */
export function walletKinds(cards) {
  const list = (cards || []).filter(Boolean);
  const credit = list.filter((c) => c.type === 'credit').length;
  return { all: list.length, credit, debit: list.length - credit };
}

export function walletFilter(cards, kind) {
  const list = (cards || []).filter(Boolean);
  if (kind === 'credit') return list.filter((c) => c.type === 'credit');
  if (kind === 'debit') return list.filter((c) => c.type !== 'credit');
  return list;
}

/* ---------- the face ---------- */

/** The two colours of a face: the card's own colour and a deeper one (`ink` is the dark tile colour, passed in so no colour is written here). */
export function faceGradient(base, ink) {
  return [base, blend(ink, 0.42, base)];
}

/** What the face says: the bank, the line under it and the last four. `typeText` is the translated "Credit" / "Debit". */
export function faceLines(card, translate = (s) => s) {
  const kind = translate(typeWord(card && card.type));
  const network = card && card.network ? String(card.network) : '';
  return { title: String((card && card.bank) || ''), kind, sub: network ? `${kind} · ${network}` : kind, last4: last4Of(card && card.number), networkText: network.toUpperCase() };
}

/** The spoken name of a face: "HDFC Bank UPI, credit card, ending 7771". */
export function faceSpeech(card, translate = (s) => s) {
  return `${(card && card.bank) || ''}, ${translate(typeWord(card && card.type))}, ${translate('ending')} ${last4Of(card && card.number)}`;
}

/* ---------- motion times ---------- */

/** The wallet's times for this render, from the cards motion times (cardsMotionCore.timesFor). */
export function walletTimes(times) {
  const animate = !!(times && times.animate);
  const spring = animate && !!times.spring;
  const k = !animate ? 0 : spring ? 1 : 0.5;
  const ms = (n) => Math.round(n * k);
  return {
    animate, spring,
    flyStagger: ms(WALLET.flyStagger), flyMs: ms(WALLET.flyMs), sheenMs: ms(WALLET.sheenMs), sheenStagger: ms(WALLET.sheenStagger),
    expandStagger: ms(WALLET.expandStagger), expandMs: ms(WALLET.expandMs), chipsMs: ms(WALLET.chipsMs), ghostMs: ms(WALLET.ghostMs),
    breathPx: spring ? WALLET.breathPx : 0, breathMs: spring ? WALLET.breathMs : 0, tiltDeg: spring ? WALLET.tiltDeg : 0,
  };
}

/** How long face `index` waits before it falls in, or -1 (not animated: past the first eight, or nothing may move). */
export function flyDelay(index, wt) {
  const i = Math.floor(num(index, -1));
  if (!wt || !wt.animate || i < 0 || i >= WALLET.flyRows) return -1;
  return i * wt.flyStagger;
}

/** When the sheen starts crossing face `index`: just as it lands. -1 when it does not run. */
export function sheenDelay(index, wt) {
  const d = flyDelay(index, wt);
  if (d < 0 || !wt.sheenMs) return -1;
  return d + Math.round(wt.flyMs * 0.7);
}

/** The sheen for a face that falls in after `delay` ms (-1: it does not fall in): it starts as the face lands. */
export function sheenAfter(delay, wt) {
  if (!wt || !wt.animate || !wt.sheenMs || num(delay, -1) < 0) return -1;
  return Math.floor(delay) + Math.round(wt.flyMs * 0.7);
}

/** How long face `i` waits before it moves when face `e` is tapped (the ones nearest move first). 0 when nothing is expanded. */
export function expandDelay(i, e, wt) {
  if (!wt || !wt.animate || !Number.isInteger(e) || e < 0) return 0;
  return clamp(Math.abs(Math.floor(num(i)) - e) * wt.expandStagger, 0, WALLET.expandCap);
}

/** The slow idle drift of face `index`: the offset in points at `tMs`, each face a little behind the one before. */
export function breathOffset(index, tMs, wt) {
  if (!wt || !wt.breathMs || !wt.breathPx) return 0;
  const phase = (num(tMs) / wt.breathMs) * Math.PI * 2 + num(index) * WALLET.breathPhase;
  return Math.round(wt.breathPx * Math.sin(phase) * 1000) / 1000;
}

/** An interpolation for one face's drift over one loop (0..1): `steps` samples of the same sine. */
export function breathKeyframes(index, wt, steps = 8) {
  const n = Math.max(4, Math.floor(num(steps, 8)));
  const inputRange = []; const outputRange = [];
  for (let s = 0; s <= n; s += 1) {
    inputRange.push(s / n);
    outputRange.push(s === n ? outputRange[0] : breathOffset(index, (s / n) * (wt && wt.breathMs ? wt.breathMs : 1), wt));
  }
  return { inputRange, outputRange };
}

/** The tilt (degrees, + when the face is below the middle of the screen) of a face whose centre is `centre` inside the scrolled content. */
export function tiltAt(centre, scrollY, viewH, deg) {
  const h = Math.max(1, num(viewH, 1));
  const u = clamp((num(centre) - (num(scrollY) + h / 2)) / (h / 2), -1, 1);
  return u * num(deg);
}

/** The same as an interpolation of the scroll offset: the tilt is +deg when the face is at the bottom edge of the screen, 0 in the middle, -deg at the top. */
export function tiltRange(centre, viewH, deg) {
  const h = Math.max(1, num(viewH, 1));
  const c = num(centre);
  return { inputRange: [c - h, c], outputRange: [num(deg), -num(deg)] };
}
