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

export default function SwipeRow({ children, onCommit, label, actionLabel = 'Delete', tone = 'bad', disabled, last, separator = true, style, secondary }) {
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
  const second = useRef(secondary);
  second.current = secondary;
  const wide = !!secondary;
  const reveal = wide ? SWIPE.reveal * 2 + 8 : SWIPE.reveal;
  const geo = useRef({ wide, reveal });
  geo.current = { wide, reveal };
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
      const end = swipeEnd(swipeX(base.current, g.dx, { max: o.wide ? o.reveal + 90 : SWIPE.max }), g.vx, { reveal: o.reveal, commit: o.wide ? o.reveal + 70 : SWIPE.commit });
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
  const secWord = secondary ? tr(secondary.actionLabel || secondary.label || '') : '';
  const secFill = secondary && secondary.tone === 'bad' ? k.red : secondary && secondary.tone === 'good' ? k.green : secondary && secondary.tone === 'blue' ? k.blue : k.fill;
  const secInk = secondary && ['bad', 'good', 'blue'].includes(secondary.tone) ? k.onBlue : k.label;
  const mainW = wide ? SWIPE.reveal + 4 : SWIPE.reveal + 12;
  return (
    <Animated.View onLayout={(e) => { if (!foldingRef.current) { const nh = e.nativeEvent.layout.height; setH((cur) => (cur === nh ? cur : nh)); } }}
      style={[{ overflow: folding || !isGlassLook(t) ? 'hidden' : 'visible', opacity: fold }, folding && h != null && { height: fold.interpolate({ inputRange: [0, 1], outputRange: [0, h] }) }, style]}>
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { opacity: shown }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={word} onPress={() => commitRef.current()}
        style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: mainW, backgroundColor: fill, alignItems: 'center', justifyContent: 'center' }}>
        {ACTION_SYMBOLS[actionLabel] ? <ActionGlyph name={ACTION_SYMBOLS[actionLabel]} color={k.onBlue} size={wide ? 20 : 22} /> : <Text numberOfLines={2} style={{ color: k.onBlue, fontWeight: '600', fontSize: t.fs(wide ? 13.5 : 15), textAlign: 'center' }}>{word}</Text>}
      </Pressable>
      {wide && (
        <Pressable accessibilityRole="button" accessibilityLabel={secWord} onPress={() => { snap(0); second.current && second.current.onPress && second.current.onPress(); }}
          style={{ position: 'absolute', right: mainW, top: 0, bottom: 0, width: SWIPE.reveal + 4, backgroundColor: secFill, alignItems: 'center', justifyContent: 'center' }}>
          <Text numberOfLines={2} style={{ color: secInk, fontWeight: '600', fontSize: t.fs(13.5), textAlign: 'center' }}>{secWord}</Text>
        </Pressable>
      )}
      </Animated.View>
      <Animated.View {...pan.panHandlers} accessible={!!label} accessibilityLabel={label}
        accessibilityActions={wide ? [{ name: 'commit', label: word }, { name: 'secondary', label: secWord }] : [{ name: 'commit', label: word }]}
        onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'commit') commitRef.current(); else if (e.nativeEvent.actionName === 'secondary') { second.current && second.current.onPress && second.current.onPress(); } }}
        style={{ backgroundColor: isGlassLook(t) ? 'transparent' : k.group, transform: [{ translateX: x }], borderBottomWidth: last || !separator ? 0 : k.sepWidth, borderBottomColor: k.sep }}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}
