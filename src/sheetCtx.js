import React from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from './theme';
import { tr } from './i18n';
import { glassPill } from './glassCore';
import { UiGlyph } from './uiIcons';
import { TITLE_BUTTON, PLACE } from './screenBarCore';

/**
 * What a tool sheet (src/SheetFrame.js) tells the page inside it: how to close, the swipe-down handlers for the header,
 * and which PageHeader carries the close button. A page's first PageHeader claims it (claim(id) returns the release),
 * so the ✕ sits in the header row beside the title instead of in a band of its own above the page. Null outside a sheet.
 */
export const SheetCtx = React.createContext(null);

/**
 * How far the page inside a tool sheet is scrolled (an Animated.Value the sheet owns; Screen feeds it). The status bar
 * frost shows only once something is scrolled up under it, so an unscrolled page has a clear top, no pale band.
 */
export const SheetScrollCtx = React.createContext(null);

/** The close size: 32 points, so it fits beside a header action. */
export const CLOSE_SIZE = 32;

/** The round clear-glass close button of a tool sheet (32 points; `size` for the bottom bar's 44). */
export function SheetClose({ onPress, style, size = CLOSE_SIZE }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tr('Close')} onPress={onPress} hitSlop={8}
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center', ...glassPill(t, { radius: size / 2 }) }, style]}>
      <UiGlyph name="close" size={size > CLOSE_SIZE ? 18 : 15} color={t.textDim} />
    </Pressable>
  );
}

/** The round clear-glass back button (‹): the same look and the same size as SheetClose. */
export function SheetBack({ onPress, style, size = CLOSE_SIZE }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tr('Back')} onPress={onPress} hitSlop={8}
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center', ...glassPill(t, { radius: size / 2 }) }, style]}>
      <UiGlyph name="chevronLeft" size={size > CLOSE_SIZE ? 20 : 17} color={t.textDim} />
    </Pressable>
  );
}

/**
 * The round ‹ and ✕ on a page's slim title row. Only a page that keeps its own bottom tab bar (or opted out of the bottom
 * bar) shows them there; every other page has them in the bottom bar (src/screenBar.js), so this draws nothing.
 */
export function SheetButtons({ sheet, style }) {
  const layout = sheet && sheet.layout;
  if (!layout || layout.placement !== PLACE.TITLE) return null;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, style]}>
      {layout.back && <SheetBack onPress={sheet.back} size={TITLE_BUTTON} />}
      {layout.close && <SheetClose onPress={sheet.close} size={TITLE_BUTTON} />}
    </View>
  );
}

/**
 * A page that draws its own bottom tab bar (BottomTabs calls this): the frame then keeps no bottom bar of its own, so the
 * two never stack, and the round ‹ ✕ come to the title row. Layout effect, so the first frame is already right.
 */
export function useSheetTabBar() {
  const reg = React.useContext(SheetCtx)?.tabBar;
  React.useLayoutEffect(() => (reg ? reg() : undefined), [reg]);
}

/** For a PageHeader: whether this header carries the sheet's ✕ (the first one on the page does), and the sheet. */
export function useSheetHeader() {
  const sheet = React.useContext(SheetCtx);
  const id = React.useRef(null);
  if (!id.current) id.current = {};
  const claim = sheet?.claim;
  React.useEffect(() => (claim ? claim(id.current) : undefined), [claim]);
  return { sheet, mine: !!sheet && sheet.owner === id.current };
}
