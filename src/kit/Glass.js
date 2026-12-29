/**
 * The iOS 27 (Liquid Glass) controls of the iOS look (`t.ios`). Colours come from `t.iosTok` (IOS_COLOURS in src/themeData.js);
 * the motion numbers from ./glassMotionCore.js.
 *
 *   <GlassButton title="Back up now" onPress kind="prominent|glass|destructive" colour icon small disabled style />
 *        A capsule. prominent: the blue glass (a lighter top, a shine, a soft blue shadow). glass: clear frosted glass with a thin
 *        (colour: another fill for the prominent one, e.g. green to confirm)
 *        bright rim and blue text. destructive: clear glass with red text. It swells a little under the finger and springs back.
 *   <GlassCircle glyph="chevronLeft" onPress accessibilityLabel size />
 *        A round glass button (the back button at the top of a page).
 *   <GlassMenu visible anchor={{ y, height }} options={[{ key, label }]} value onPick onClose accessibilityLabel />
 *        A pop-up menu that grows out of its row, a ✓ on the chosen option. MenuRow below opens one for you.
 *   <MenuRow title icon tint options value onPick last />
 *        An IosRow-style row whose value shows ⌃⌄; tapping it opens the GlassMenu under the row.
 * On Android the frosted blur is lighter than on an iPhone: the shapes, rim, shine and spring are the same.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme, BRAND } from '../theme';
import { blend } from '../colour';
import { tr } from '../i18n';
import { isSmooth } from '../smoothMode';
import { UiGlyph } from '../uiIcons';
import { BUTTON, MENU, menuPlace } from './glassMotionCore';

/** The spring that makes glass swell under the finger. */
function useGrow() {
  const s = useRef(new Animated.Value(1)).current;
  const to = (v) => { if (isSmooth()) { s.setValue(1); return; } Animated.spring(s, { toValue: v, tension: BUTTON.tension, friction: BUTTON.friction, useNativeDriver: true }).start(); };
  return { scale: s, onPressIn: () => to(BUTTON.PRESS_GROW), onPressOut: () => to(1) };
}

/**
 * The look of glass of a kind. Android draws a raised shadow THROUGH a see-through fill (a grey square inside a round button, a dark
 * band under a capsule), so every fill here is solid: prominent = the blue with a soft blue shadow; glass = a light tint of the blue,
 * flat, with a hairline rim; circle = the card colour, lifted with a soft shadow.
 */
export function glassFace(k, kind, colour) {
  if (kind === 'prominent') return { backgroundColor: colour || k.blue, shadowColor: colour || k.blue, shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 };
  if (kind === 'circle') return { backgroundColor: k.group, borderWidth: k.dark ? 1 : 0, borderColor: k.glassRim, shadowColor: k.glassShadow, shadowOpacity: k.dark ? 0.4 : 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 };
  return { backgroundColor: blend(kind === 'destructive' ? k.red : k.blue, k.dark ? 0.2 : 0.1, k.group), borderWidth: 1, borderColor: blend(kind === 'destructive' ? k.red : k.blue, k.dark ? 0.3 : 0.16, k.group) };
}

export function GlassButton({ title, onPress, kind = 'prominent', colour: fill, icon, small, disabled, style, accessibilityLabel }) {
  const t = useTheme();
  const k = t.iosTok;
  const g = useGrow();
  const h = small ? 44 : 50;
  const prominent = kind === 'prominent';
  const colour = prominent ? k.onBlue : kind === 'destructive' ? k.red : k.blue;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || tr(title)} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      onPressIn={g.onPressIn} onPressOut={g.onPressOut} style={[{ minHeight: 48, justifyContent: 'center' }, style]}>
      <Animated.View style={[{ height: h, borderRadius: h / 2, paddingHorizontal: small ? 14 : 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: disabled ? 0.45 : 1, transform: [{ scale: g.scale }] }, glassFace(k, kind, fill)]}>
        {prominent && <LinearGradient pointerEvents="none" colors={[blend(BRAND.white, 0.14, fill || k.blue), fill || k.blue]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: h / 2 }} />}
        {!!icon && <UiGlyph name={icon} size={t.fs(18)} color={colour} />}
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: colour, fontSize: t.fs(small ? 15 : 17), fontWeight: '600', flexShrink: 1 }}>{tr(title)}</Text>
      </Animated.View>
    </Pressable>
  );
}

export function GlassCircle({ glyph = 'chevronLeft', onPress, accessibilityLabel, accessibilityHint, size = 44 }) {
  const t = useTheme();
  const k = t.iosTok;
  const g = useGrow();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} onPress={onPress} onPressIn={g.onPressIn} onPressOut={g.onPressOut} hitSlop={4}>
      <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', transform: [{ scale: g.scale }] }, glassFace(k, 'circle')]}>
        <UiGlyph name={glyph} size={22} color={k.label} />
      </Animated.View>
    </Pressable>
  );
}

export function GlassMenu({ visible, anchor, options, value, onPick, onClose, accessibilityLabel }) {
  const t = useTheme();
  const k = t.iosTok;
  const { height: screenH, width: screenW } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) { grow.setValue(0); return undefined; }
    if (isSmooth()) { grow.setValue(1); return undefined; }
    const a = Animated.spring(grow, { toValue: 1, tension: MENU.tension, friction: MENU.friction, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [visible, grow]);
  if (!visible || !anchor) return null;
  const place = menuPlace(anchor, options.length, screenH, ins.top, ins.bottom);
  const width = Math.min(MENU.width, screenW - 32);
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityRole="button" accessibilityLabel={tr('Close menu')} onPress={onClose} style={{ flex: 1 }}>
        <Animated.View accessibilityRole="menu" accessibilityLabel={accessibilityLabel ? tr(accessibilityLabel) : undefined}
          style={{ position: 'absolute', top: place.top, right: 20, width, borderRadius: 24, paddingVertical: 6, backgroundColor: k.menuBg, borderWidth: 1, borderColor: k.dark ? k.glassRim : k.glassEdge,
            shadowColor: k.glassShadow, shadowOpacity: k.dark ? 0.5 : 0.2, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12,
            transformOrigin: place.up ? 'right bottom' : 'right top',
            opacity: grow.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
            transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [MENU.MENU_FROM, 1] }) }] }}>
          {options.map((o) => {
            const sel = o.key === value;
            return (
              <Pressable key={String(o.key)} accessibilityRole="menuitem" accessibilityLabel={tr(o.label)} accessibilityState={{ selected: sel }} onPress={() => { onPick(o.key); onClose(); }}
                style={({ pressed }) => ({ height: MENU.rowHeight, flexDirection: 'row', alignItems: 'center', marginHorizontal: 6, paddingHorizontal: 10, borderRadius: 14, backgroundColor: sel || pressed ? k.menuPick : 'transparent' })}>
                <Text style={{ width: 24, color: k.label, fontSize: t.fs(15), fontWeight: '700' }}>{sel ? '✓' : ''}</Text>
                <Text numberOfLines={1} style={{ flex: 1, color: o.destructive ? k.red : k.label, fontSize: t.fs(17) }}>{tr(o.label)}</Text>
              </Pressable>
            );
          })}
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

/** A row with a pop-up menu: the chosen option in grey with ⌃⌄; tap to choose another. Put it inside an IosGroup. */
export function MenuRow({ title, subtitle, valueLabel, options, value, onPick, last, disabled }) {
  const t = useTheme();
  const k = t.iosTok;
  const ref = useRef(null);
  const [anchor, setAnchor] = useState(null);
  const chosen = options.find((o) => o.key === value);
  const shown = valueLabel != null ? valueLabel : chosen ? tr(chosen.label) : '';
  const open = () => { if (ref.current && ref.current.measureInWindow) ref.current.measureInWindow((x, y, w, h) => setAnchor({ y, height: h })); else setAnchor({ y: 200, height: 46 }); };
  return (
    <View ref={ref} collapsable={false}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${tr(title)}, ${shown}`} accessibilityHint={tr('Opens a menu')} disabled={disabled} onPress={open}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: k.rowMin, paddingHorizontal: k.inset, backgroundColor: pressed ? k.pressed : 'transparent', opacity: disabled ? 0.5 : 1 })}>
        <View style={{ flex: 1, minWidth: 0, paddingVertical: 9, paddingRight: 8 }}>
          <Text style={{ color: k.label, fontSize: t.fs(k.rowText) }}>{tr(title)}</Text>
          {!!subtitle && <Text numberOfLines={2} style={{ color: k.secondary, fontSize: t.fs(k.subText), marginTop: 2 }}>{tr(subtitle)}</Text>}
        </View>
        <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(k.valueText), maxWidth: '55%' }}>{shown}</Text>
        <Text style={{ color: k.secondary, fontSize: t.fs(11), marginLeft: 5, lineHeight: t.fs(11) }}>{'⌃\n⌄'}</Text>
      </Pressable>
      {!last && <View pointerEvents="none" style={{ position: 'absolute', left: k.sepInset, right: 0, bottom: 0, height: k.sepWidth, backgroundColor: k.sep }} />}
      <GlassMenu visible={!!anchor} anchor={anchor} options={options} value={value} onPick={onPick} onClose={() => setAnchor(null)} accessibilityLabel={title} />
    </View>
  );
}
