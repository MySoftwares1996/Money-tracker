import React from 'react';
import { View, Text, Pressable, Keyboard, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, BRAND } from './theme';
import { tr } from './i18n';
import { glassPill } from './glassCore';
import { UiGlyph } from './uiIcons';
import { BentoBack } from './bento';
import { SheetCtx, SheetBack, SheetClose } from './sheetCtx';
import { BAR_BUTTON, BAR_GAP, BAR_PAD_V, TITLE_SIZE, pillHeight, barBottomPad, actionsKey } from './screenBarCore';

/**
 * The shared pieces of a tool page's top and bottom (the rules are in src/screenBarCore.js):
 *   SlimTitleRow     the one title row at the top: the name (bold, left) and whatever the page puts on its right.
 *   BottomActionBar  the bar above the gesture area: ‹ (and small round extras) at the left, the primary action as a pill
 *                    in the middle, ✕ at the right. SheetFrame draws it for every sheet route.
 *   useScreenActions a page declares its primary action and extras: useScreenActions({ primary: { label, onPress }, extras: [...] }).
 */

/** True while the keyboard is open. Changes only when it opens or closes, never per frame. */
export function useKeyboardShown() {
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    const ios = Platform.OS === 'ios';
    const a = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true));
    const b = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  return shown;
}

/**
 * A page tells its sheet what its bottom bar should offer. `primary` { label, onPress, icon?, disabled? } is the pill in the
 * middle (leave it out, or pass null, when there is nothing to add right now); `extras` [{ key, label, glyph, onPress }] are
 * small round buttons beside ‹ (a gear); `ownBar: true` says the page draws a bottom bar of its own (two equal actions, tabs)
 * so the frame adds none and puts ‹ ✕ on the title row; `ownHeader: true` (iOS style) says the page draws its own top row (a ‹, its title, its own controls), so the frame draws no Back / Done bar; `back` is an optional handler for ‹ when the page steps back inside itself (a
 * settings page) before it leaves, and `backLabel` the name the iOS style's "‹ label" button shows for it ("Settings"). Only the labels reach the frame (a key of them): the handlers are read at the moment of
 * the press, so a page that re-renders on every tick does not redraw the bar. Outside a tool sheet it does nothing.
 */
export function useScreenActions(cfg) {
  const sheet = React.useContext(SheetCtx);
  const setActions = sheet && sheet.setActions;
  const handlers = sheet && sheet.handlers;
  React.useLayoutEffect(() => { if (handlers) handlers.current = cfg || null; });
  const key = actionsKey(cfg);
  React.useLayoutEffect(() => {
    if (!setActions) return undefined;
    setActions(key);
    return () => setActions('');
  }, [setActions, key]);
}

/** The slim title row: the name at the left (about 21 points, bold, one line), the page's own control on the right. */
export function SlimTitleRow({ title, right, style, panHandlers }) {
  const t = useTheme();
  return (
    <View {...(panHandlers || null)} style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }, style]}>
      <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
        style={{ flex: 1, minWidth: 0, color: t.text, fontSize: t.fs(TITLE_SIZE), fontWeight: '800', letterSpacing: -0.3 }}>{title}</Text>
      {right}
    </View>
  );
}

/** The primary action's pill (the accent colour, white label); the same look as the floating buttons it replaces. */
function PrimaryPill({ action, onPress }) {
  const t = useTheme();
  const h = pillHeight(t.fs);
  const off = !!action.disabled;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tr(action.label)} accessibilityState={{ disabled: off }} disabled={off} onPress={onPress}
      style={({ pressed }) => ({ flex: 1, minWidth: 0, height: h, borderRadius: h / 2, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent, opacity: off ? 0.5 : pressed ? 0.85 : 1, boxShadow: t.glass.shadow })}>
      <BentoBack radius={h / 2} />
      <Text numberOfLines={1} style={{ color: BRAND.white, fontSize: t.fs(15), fontWeight: '800', flexShrink: 1 }}>{tr(action.label)}</Text>
    </Pressable>
  );
}

/** A small round extra button (the gear) next to ‹. */
function ExtraButton({ x, onPress }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tr(x.label)} onPress={onPress} hitSlop={4}
      style={{ width: BAR_BUTTON, height: BAR_BUTTON, alignItems: 'center', justifyContent: 'center', ...glassPill(t, { radius: BAR_BUTTON / 2 }) }}>
      <UiGlyph name={x.glyph || 'dot'} size={20} color={t.textDim} />
    </Pressable>
  );
}

/**
 * The bottom bar. In the page's column (the page ends where it starts, so nothing is hidden behind it and a floating button
 * of the page rides above it), standing on the gesture area. `layout` comes from screenBarLayout(); `press(key)` runs the
 * page's handler for 'primary' or an extra's key.
 */
export function BottomActionBar({ layout, onBack, onClose, press }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="toolbar" style={{
      flexDirection: 'row', alignItems: 'center', gap: BAR_GAP, paddingHorizontal: 12, paddingTop: BAR_PAD_V, paddingBottom: BAR_PAD_V + barBottomPad(insets.bottom),
      backgroundColor: t.glass.dock, borderTopWidth: 1, borderTopColor: t.glass.line,
    }}>
      {layout.back && <SheetBack onPress={onBack} size={BAR_BUTTON} />}
      {layout.extras.map((x) => <ExtraButton key={x.key} x={x} onPress={() => press(x.key)} />)}
      {layout.primary ? <PrimaryPill action={layout.primary} onPress={() => press('primary')} /> : <View style={{ flex: 1 }} />}
      {layout.close && <SheetClose onPress={onClose} size={BAR_BUTTON} />}
    </View>
  );
}
