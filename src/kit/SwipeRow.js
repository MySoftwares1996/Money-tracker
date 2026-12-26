/**
 * A row you swipe left to reveal one action (Done, Delete, Archive...). A short swipe opens the action, a long one (or a hard flick)
 * does it at once; the row then slides away and folds shut, and `onCommit` runs when it has gone. No vibration. It never claims a
 * mostly vertical drag, so the list still scrolls. Generalised from the Water drink rows (src/WaterLive.js).
 *
 *   <SwipeRow label="Pay bill" actionLabel="Done" tone="good" onCommit={() => ...} last>{row}</SwipeRow>
 *     label        what a screen reader says for the row
 *     actionLabel  the action's word (translated here); `tone` 'good' (green) | 'bad' (red, the default) | 'blue'
 *     onCommit     the action ran: remove or complete the item here (and show an Undo with useUndo)
 *     disabled     no swipe at all (the row is only drawn)
 *     last         no bottom hairline
 *     secondary    { actionLabel, tone ('plain' | 'good' | 'bad' | 'blue'), onPress }: a second action beside the main one (the row opens twice as far;
 *                  only the far swipe runs the main action). Used by Daily Expenses: "Not expense" beside "Delete".
 *                  Or a list of them, drawn side by side (narrower): the transactions list's Duplicate, Split, Not expense.
 * Screen readers get a custom action with the same word; with reduce motion the row simply goes.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { isGlassLook } from '../glass';
import ActionGlyph, { ACTION_SYMBOLS } from './ActionGlyph';
import { tr } from '../i18n';
import { useKitPlan } from './useKitPlan';
import { swipeX, swipeStarts, swipeEnd, swipeRest } from './kitCore';
import { DUR, SPRING, SWIPE } from './tokens';

export default function SwipeRow({ children, onCommit, label, actionLabel = 'Delete', tone = 'bad', disabled, last, separator = true, style, secondary, radius }) {
  const t = useTheme();
  const k = t.iosTok;
  const plan = useKitPlan();
  const x = useRef(new Animated.Value(0)).current;
  const fold = useRef(new Animated.Value(1)).current;
  const base = useRef(0);
  const [h, setH] = useState(null);
  const [folding, setFolding] = useState(false);   // the height is fixed only while the row folds shut: a row whose content changes size must not keep an old height (the action showed under it)
  const foldingRef = useRef(false);
  const go = useRef(onCommit);
  go.current = onCommit;
  // An optional second action beside the main one (e.g. "Not expense" next to "Delete"): the row opens twice as far; the far swipe still runs the main action.
  // `secondary` may also be a list of actions (e.g. Duplicate, Split, Not expense): they sit side by side, narrower.
  const secs = (Array.isArray(secondary) ? secondary : secondary ? [secondary] : []).filter(Boolean);
  const second = useRef(secs);
  second.current = secs;
  const wide = secs.length > 0;
  const many = secs.length > 1;
  const secW = many ? 70 : SWIPE.reveal + 4;
  const mainW = wide ? (many ? 74 : SWIPE.reveal + 4) : SWIPE.reveal + 12;
  const reveal = wide ? mainW + secW * secs.length : SWIPE.reveal;
  const geo = useRef({ wide, reveal, many });
  geo.current = { wide, reveal, many };
  const planRef = useRef(plan);
  planRef.current = plan;
  useEffect(() => () => { x.stopAnimation(); fold.stopAnimation(); }, [x, fold]);

  const commit = () => {
    const p = planRef.current;
    if (!p.animate || h == null) { go.current && go.current(); return; }
    foldingRef.current = true; setFolding(true);
    Animated.parallel([
      Animated.timing(x, { toValue: -480, duration: DUR.fast + 40, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      Animated.timing(fold, { toValue: 0, duration: DUR.base, delay: DUR.fast - 40, useNativeDriver: false }),
    ]).start(() => { go.current && go.current(); });
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const snap = (to) => {
    base.current = to;
    if (!planRef.current.animate) { x.setValue(to); return; }
    Animated.spring(x, { toValue: to, ...SPRING.snappy, useNativeDriver: true }).start();
  };
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => swipeStarts(g.dx, g.dy),
    onPanResponderMove: (_, g) => x.setValue(swipeX(base.current, g.dx, { max: geo.current.wide ? geo.current.reveal + 90 : SWIPE.max })),
    onPanResponderRelease: (_, g) => {
      const o = geo.current;
      const end = swipeEnd(swipeX(base.current, g.dx, { max: o.wide ? o.reveal + 90 : SWIPE.max }), g.vx, { reveal: o.reveal, commit: o.wide ? o.reveal + (o.many ? 40 : 70) : SWIPE.commit });
      if (end === 'commit') commitRef.current();
      else snap(swipeRest(end, { reveal: o.reveal }));
    },
    onPanResponderTerminate: () => snap(0),
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (disabled) return <View style={style}>{children}</View>;
  // A glass card carries a soft shadow: clipping it to the row's box left a square tinted band behind the rounded card, so in the glass look the row is clipped only while it folds shut.
  const fill = tone === 'good' ? k.green : tone === 'blue' ? k.blue : k.red;
  const shown = x.interpolate({ inputRange: [-480, -6, 0, 480], outputRange: [1, 1, 0, 0], extrapolate: 'clamp' });   // nothing of the action shows through a see-through row at rest
  const word = tr(actionLabel);
  const secWordOf = (s) => tr(s.actionLabel || s.label || '');
  const secFillOf = (s) => (s.tone === 'bad' ? k.red : s.tone === 'good' ? k.green : s.tone === 'blue' ? k.blue : k.fill);
  const secInkOf = (s) => (['bad', 'good', 'blue'].includes(s.tone) ? k.onBlue : k.label);
  const runSec = (i) => { snap(0); const s = second.current[i]; s && s.onPress && s.onPress(); };
  return (
    <Animated.View onLayout={(e) => { if (!foldingRef.current) { const nh = e.nativeEvent.layout.height; setH((cur) => (cur === nh ? cur : nh)); } }}
      style={[{ overflow: folding || !isGlassLook(t) || radius ? 'hidden' : 'visible', opacity: fold }, radius ? { borderRadius: radius } : null, folding && h != null && { height: fold.interpolate({ inputRange: [0, 1], outputRange: [0, h] }) }, style]}>
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { opacity: shown }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={word} onPress={() => commitRef.current()}
        style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: mainW, backgroundColor: fill, alignItems: 'center', justifyContent: 'center' }}>
        {ACTION_SYMBOLS[actionLabel] ? <ActionGlyph name={ACTION_SYMBOLS[actionLabel]} color={k.onBlue} size={wide ? 20 : 22} /> : <Text numberOfLines={2} style={{ color: k.onBlue, fontWeight: '600', fontSize: t.fs(wide ? 13.5 : 15), textAlign: 'center' }}>{word}</Text>}
      </Pressable>
      {secs.map((s, i) => (
        <Pressable key={i} accessibilityRole="button" accessibilityLabel={secWordOf(s)} onPress={() => runSec(i)}
          style={{ position: 'absolute', right: mainW + secW * (secs.length - 1 - i), top: 0, bottom: 0, width: secW, backgroundColor: secFillOf(s), alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 }}>
          <Text numberOfLines={2} style={{ color: secInkOf(s), fontWeight: '600', fontSize: t.fs(many ? 12.5 : 13.5), textAlign: 'center' }}>{secWordOf(s)}</Text>
        </Pressable>
      ))}
      </Animated.View>
      <Animated.View {...pan.panHandlers} accessible={!!label} accessibilityLabel={label}
        accessibilityActions={[{ name: 'commit', label: word }, ...secs.map((s, i) => ({ name: i ? `secondary${i}` : 'secondary', label: secWordOf(s) }))]}
        onAccessibilityAction={(e) => { const n = e.nativeEvent.actionName; if (n === 'commit') commitRef.current(); else if (n.startsWith('secondary')) runSec(Number(n.slice(9)) || 0); }}
        style={{ backgroundColor: isGlassLook(t) || radius ? 'transparent' : k.group, transform: [{ translateX: x }], borderBottomWidth: last || !separator ? 0 : k.sepWidth, borderBottomColor: k.sep }}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}
