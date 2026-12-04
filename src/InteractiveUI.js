/**
 * Small interactive building blocks shared by the tool screens: a number that rolls to its new value, a progress
 * ring that sweeps, a − / + button that repeats while held, swipeable quick-pick chips, a "dial" tile that opens its
 * controls, and a big number input. Colours come from the theme.
 */
import React, { useEffect, useRef, useState } from 'react';
import { formatMoney } from './currency';
import { View, Text, TextInput, Pressable, Animated, Easing, ScrollView, LayoutAnimation } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Row, chipGlass, CHIP_ROW } from './ui';
import { useTheme, blend, keyboardLook } from './theme';
import { tr, trChildren } from './i18n';
import { isSmooth } from './smoothMode';

export const money = (n) => formatMoney(Number(n || 0));
/** A short layout animation for opening and closing sections. */
export const animate = () => LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));

/** A number that rolls up to its new value instead of jumping. */
export function CountUp({ value, style, format = money }) {
  const v = useRef(new Animated.Value(value)).current;
  const [shown, setShown] = useState(value);
  useEffect(() => {
    // Smooth mode: no per-frame count (each step re-renders this text on the JS thread; this value cannot use the native driver).
    if (isSmooth()) { v.setValue(value); setShown(value); return undefined; }
    const id = v.addListener(({ value: x }) => setShown(x));
    Animated.timing(v, { toValue: value, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Text style={style} numberOfLines={1} adjustsFontSizeToFit>{format(shown)}</Text>;
}

/** Principal and interest as a ring: the interest part grows round as the numbers change. */
export function Ring({ share, color, track, size = 112, stroke = 14, label = 'interest', center }) {
  const t = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const a = useRef(new Animated.Value(share)).current;
  const [s, setS] = useState(share);
  useEffect(() => {
    if (isSmooth()) { a.setValue(share); setS(share); return undefined; }     // smooth mode: the ring jumps (it is redrawn from JS state every frame otherwise)
    const id = a.addListener(({ value }) => setS(value));
    Animated.timing(a, { toValue: share, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => a.removeListener(id);
  }, [share]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${Math.max(0.001, Math.min(1, s)) * c} ${c}`} />
      </Svg>
      <Text style={{ color, fontWeight: '800', fontSize: t.fs(20) }}>{center ?? `${Math.round(s * 100)}%`}</Text>
      {!!label && <Text style={{ color: t.textDim, fontSize: t.fs(10.5) }}>{tr(label)}</Text>}
    </View>
  );
}

/** A round − / + button that repeats while held. */
export function Step({ label, onPress }) {
  const t = useTheme();
  const timer = useRef(null);
  const stop = () => { clearInterval(timer.current); timer.current = null; };
  useEffect(() => stop, []);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} onLongPress={() => { timer.current = setInterval(onPress, 90); }} onPressOut={stop} delayLongPress={350} hitSlop={8}
      accessibilityLabel={label === '+' ? 'More' : 'Less'}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: t.ios ? (pressed ? t.iosTok.pressed : t.iosTok.fill) : pressed ? blend(t.accent, 0.2, t.surface) : t.surfaceAlt, borderWidth: t.ios ? 0 : 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center', transform: [{ scale: t.ios ? 1 : pressed ? 0.92 : 1 }] })}>
      <Text style={{ color: t.ios ? t.iosTok.blue : t.text, fontSize: t.fs(22), fontWeight: '600', marginTop: -2 }}>{label}</Text>
    </Pressable>
  );
}

/** Quick-pick chips in a row you can swipe. */
export function Chips({ items, isOn, onPick, text }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[CHIP_ROW.frame, { marginTop: 8 }]} contentContainerStyle={[CHIP_ROW.content, { gap: 6, paddingRight: 8 }]}>
      {items.map((it, i) => {
        const on = isOn(it);
        return (
          <Pressable accessibilityRole="button" key={i} onPress={() => onPick(it)} style={({ pressed }) => ({ paddingHorizontal: 13, paddingVertical: 7, ...(t.ios ? { minHeight: 36, justifyContent: 'center' } : null), ...chipGlass(t, on), transform: [{ scale: pressed ? 0.94 : 1 }] })}>
            <Text style={{ color: on ? '#fff' : t.text, fontSize: t.fs(t.ios ? 15 : 13), fontWeight: t.ios ? (on ? '600' : '400') : '700' }}>{trChildren(text(it))}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** One of the three dials (amount, rate, time): its value large; tapping it opens its controls below. */
export function Dial({ icon, label, value, sub, open, onPress, color }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({
      flex: 1, padding: 10, borderRadius: t.ios ? t.iosTok.radius : 16, borderWidth: open ? (t.ios ? 1.5 : 2) : (t.ios ? 0 : 1),
      borderColor: open ? (t.ios ? t.iosTok.blue : color) : t.border, backgroundColor: open ? blend(color, 0.12, t.surface) : t.surface,
      transform: [{ scale: t.ios ? 1 : pressed ? 0.97 : 1 }], opacity: t.ios && pressed ? 0.7 : 1,
    })}>
      <Text style={{ color: t.textDim, fontSize: t.fs(11.5), fontWeight: '600' }}>{icon} {tr(label)}</Text>
      <Text style={{ color: open ? color : t.text, fontSize: t.fs(18), fontWeight: '800', marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {!!sub && <Text style={{ color: t.textDim, fontSize: t.fs(10.5) }} numberOfLines={1}>{sub}</Text>}
    </Pressable>
  );
}

/** A large value with − / + either side and a slider under it. */
export function BigInput({ value, onChangeText, onStep, prefix, suffix }) {
  const t = useTheme();
  return (
    <Row style={{ alignItems: 'center', gap: 10 }}>
      <Step label="−" onPress={() => onStep(-1)} />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderBottomWidth: t.ios ? 1 : 2, borderColor: t.ios ? t.iosTok.blue : t.accent, paddingBottom: 2 }}>
        {!!prefix && <Text style={{ color: t.textDim, fontSize: t.fs(22), fontWeight: '700' }}>{prefix}</Text>}
        <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={[prefix, suffix].filter(Boolean).join(' ') || tr('Amount')} value={value} onChangeText={onChangeText} keyboardType="decimal-pad" selectTextOnFocus
          style={{ color: t.text, fontSize: t.fs(26), fontWeight: '800', textAlign: 'center', paddingVertical: 2, minWidth: 70, flexShrink: 1 }} />
        {!!suffix && <Text style={{ color: t.textDim, fontSize: t.fs(14), fontWeight: '700', marginLeft: 4 }}>{suffix}</Text>}
      </View>
      <Step label="+" onPress={() => onStep(1)} />
    </Row>
  );
}
