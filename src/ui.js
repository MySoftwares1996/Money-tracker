import { softSpring } from './kit/softMotionCore';
import React from 'react';
import { quiet } from './errorLog';
import {
  View, Text, Pressable, TextInput, ScrollView, Modal, StyleSheet, Platform,
  Keyboard, useWindowDimensions, Animated, PanResponder, Easing, AccessibilityInfo,
} from 'react-native';
import { alertTr } from './alertTr';
import KeyboardScroll from './KeyboardScroll';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import TabIcon from './tabIcons';
import ToolIcon, { TOOL_TILE } from './toolIcons';
import { useTheme, blend, BRAND, TILE, keyboardLook } from './theme';
import { isDark, rgba } from './colour';
import { tr, trChildren, trf } from './i18n';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { SheetCtx, SheetScrollCtx, SheetButtons, useSheetHeader, useSheetTabBar } from './sheetCtx';
import { UiGlyph, UiIcon, hasUiIcon } from './uiIcons';
import { IosTabBar, IosCard, IosRowView, tintFor } from './iosChrome';
import { GlassButton } from './kit/Glass';
import { iosTone, iosTint } from './iosGlass';

export { UiGlyph, UiIcon, hasUiIcon };
import { isSmooth, fadeParams, pressParams } from './smoothMode';
import { effectiveReduce } from './motionMode';
import { useSheetMotion } from './kit/sheetMotion';
import { FULL_SHEET, SOFT_PRESS } from './kit/tokens';
import { settle } from './motion';
import { blurSupported, BlurScopeCtx, BlurTarget, BlurFill, useBlurScope, useBlurOn } from './blurSafe';
import { isGlassLook, glassBox, glassField, glassPill, chipGlass, tintGlass, Sheen, GlassCard, ColourGlass, colourGlassBox, Wallpaper, WallpaperCtx, Backdrop, usePageBg, GlassSwitch, rimStyle, segTrack, segPill, dockMetrics, CHIP_ROW } from './glass';

export { glassBox, glassField, glassPill, chipGlass, tintGlass, Sheen, GlassCard, ColourGlass, colourGlassBox, Wallpaper, WallpaperCtx, Backdrop, usePageBg, GlassSwitch, rimStyle, segTrack, segPill, dockMetrics, CHIP_ROW };

/**
 * @param headerless  true only for screens with the navigation header hidden.
 *
 * A screen under a header must NOT add the top safe-area inset: the header
 * already sits below the status bar. Adding it again left a blank band the
 * height of the status bar between the header and the content on every
 * screen that has a title bar.
 */
/** Room left at the foot of a screen for the floating bottom tab bar, so the last card is never under it. */
export const BOTTOM_BAR_SPACE = 100;

/**
 * The floating dock at the foot of a screen: a glass capsule (more solid than the panels - the page scrolls under it;
 * real blur behind it only on a build that has expo-blur) with one round icon per tab and its name under it; the current one sits in a glowing
 * bubble of coloured glass. tabs: [{ key, label, icon }] - icon is a tabIcons.js name. badges: { [key]: number }.
 */
export function BottomTabs(props) {
  const t = useTheme();
  // The iOS style (t.ios): a flat bar with the icon over a small name, the current tab in system blue (src/iosChrome.js).
  return t.ios ? <IosDock {...props} /> : <GlassTabs {...props} />;
}

function IosDock({ tabs, value, onChange, badges, look }) {
  useSheetTabBar();   // inside a tool sheet: the sheet draws no bottom bar of its own over these tabs
  return <IosTabBar tabs={tabs} value={value} onChange={onChange} badges={badges} look={look} />;
}

function GlassTabs({ tabs, value, onChange, badges = {} }) {
  const t = useTheme();
  useSheetTabBar();   // inside a tool sheet: the sheet draws no bottom bar of its own over these tabs (its ‹ ✕ go to the title row)
  const insets = useSafeAreaInsets();
  // Sized from the text size (dockMetrics): the pill and the name under it always fit inside with room to spare.
  const m = dockMetrics(t.fs);
  return (
    <View
      accessibilityRole="tablist"
      style={{
        position: 'absolute', left: 0, right: 0, bottom: 0,
        height: m.height + insets.bottom, paddingBottom: insets.bottom,
        flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-around', paddingHorizontal: 6, paddingTop: m.pad,
        backgroundColor: t.glass.dock, borderTopWidth: 1, borderTopColor: t.glass.line,
      }}
    >
      {tabs.map((x) => (
        <TabItem key={x.key} x={x} m={m} on={value === x.key} badge={badges[x.key]} onChange={onChange} />
      ))}
    </View>
  );
}

/**
 * One tab: a round icon with its name under it; the current one is a coloured-glass bubble (the same size as the
 * others, so nothing moves) that pops a little (m.pop) when it becomes current - never out of the dock or onto its name.
 */
function TabItem({ x, m, on, badge, onChange }) {
  const t = useTheme();
  const pop = React.useRef(new Animated.Value(1)).current;
  const was = React.useRef(on);
  React.useEffect(() => {
    if (on && !was.current && !reduceNow() && !isSmooth()) {
      Animated.sequence([
        Animated.timing(pop, { toValue: m.pop, duration: 110, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.spring(pop, { toValue: 1, ...softSpring(18, 6), overshootClamping: true, useNativeDriver: true }),
      ]).start();
    }
    was.current = on;
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = m.bubble / 2;
  return (
    <Pressable onPress={() => onChange(x.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${tr(x.label)}${badge ? `, ${badge}` : ''}`}
      style={{ flex: 1, minWidth: 48, alignItems: 'center', justifyContent: 'flex-start' }}>
      <Animated.View style={{ transform: [{ scale: pop }], width: m.bubbleWidth, height: m.bubble, borderRadius: r, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? rgba(t.accent, 0.12) : 'transparent' }}>
        <TabIcon name={x.icon || x.key} color={on ? t.accentText || t.accent : t.textDim} active={on} size={22} />
      </Animated.View>
      <Text numberOfLines={1} maxFontSizeMultiplier={m.maxTextScale} style={{ marginTop: m.gap, lineHeight: m.labelLine, color: on ? t.accentText || t.accent : t.textDim, fontSize: t.fs(m.labelSize), fontWeight: on ? '800' : '600' }}>{tr(x.label)}</Text>
      {!!badge && (
        <View style={{ position: 'absolute', top: -2, right: '18%', minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: x.key === 'bin' ? t.danger : t.accent, borderWidth: 1.5, borderColor: t.surface }}>
          <Text style={{ color: BRAND.white, fontSize: t.fs(8.5), fontWeight: '800' }}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** How far the dock's top sits above the foot of the screen: its height, its lift off the edge and the safe area. */
export function useDockTop() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return insets.bottom + dockMetrics(t.fs).height;
}

/** Where a floating action button sits on a screen with the bottom tab bar: just above it. */
export function useAboveBottomBar() {
  return useDockTop() + 12;
}

/**
 * The room a scrolling page leaves at its foot when a dock floats over it: the dock (as tall as the text size makes it)
 * plus a gap, so the last card scrolls clear above it. Never less than the old fixed BOTTOM_BAR_SPACE + 48.
 */
export function useBottomBarSpace() {
  return Math.max(useDockTop() + 24, 48 + BOTTOM_BAR_SPACE);
}

export function Screen({ children, scroll = true, padded = true, headerless = false, bottomBar = false, bg, scrollEnabled = true, overlay, scrollTopKey, refreshControl, onScrollY, onScrollBegin, onScrollEnd }) {
  const t = useTheme();
  // Inside a tool sheet (SheetFrame) the aurora wallpaper is already painted behind the whole sheet: the page is see-through.
  const behind = React.useContext(WallpaperCtx);
  const sheetScroll = React.useContext(SheetScrollCtx);   // inside a tool sheet: tells it how far the page is scrolled (its status bar frost)
  const Body = scroll ? KeyboardScroll : View;
  // A screen that swaps its content in place (Settings: the list and each page) starts every new page at the top, not where the last one was left.
  const scroller = React.useRef(null);
  React.useEffect(() => { if (scrollTopKey !== undefined) scroller.current?.scrollTo?.({ y: 0, animated: false }); }, [scrollTopKey]);   // keeps the field being typed in above the keyboard
  // Inside a tool sheet the sheet already starts below the status bar: the top edge is not added a second time (no blank band).
  const edges = headerless && !sheetScroll ? ['top', 'left', 'right'] : ['left', 'right'];
  const scope = useBlurScope();
  // Whether this page carries the blur target is fixed when it opens (smooth mode off, build has blur): flipping the switch
  // must not rebuild the page that is open, only the pages opened after it.
  const withBlur = React.useRef(null);
  if (withBlur.current === null) withBlur.current = blurSupported();
  const barSpace = useBottomBarSpace();
  const page = (inner) => (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg || (behind ? 'transparent' : t.bg) }} edges={edges}>
      {/* The aurora wallpaper (once: not again inside a sheet that has it). */}
      {!bg && !behind && (!t.smooth || isGlassLook(t)) && <Wallpaper />}
      <WallpaperCtx.Provider value={!bg}>
      <Body
        ref={scroll ? scroller : undefined}
        style={{ flex: 1 }}
        scrollEnabled={scrollEnabled}
        refreshControl={scroll ? refreshControl : undefined}
        contentContainerStyle={scroll ? { paddingHorizontal: padded ? 12 : 0, paddingTop: padded ? 8 : 0, paddingBottom: bottomBar ? barSpace : 48 } : undefined}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={scroll ? 'on-drag' : undefined}
        onScroll={scroll && (sheetScroll || onScrollY) ? (e) => { const y = e.nativeEvent.contentOffset.y; if (sheetScroll) sheetScroll.setValue(y); if (onScrollY) onScrollY(y); } : undefined}
        scrollEventThrottle={scroll && onScrollY ? 16 : undefined}
        onScrollBeginDrag={scroll ? onScrollBegin : undefined}
        onScrollEndDrag={scroll ? onScrollEnd : undefined}
        onMomentumScrollEnd={scroll ? onScrollEnd : undefined}
      >
        {children}
      </Body>
      {inner}
      </WallpaperCtx.Provider>
    </SafeAreaView>
  );
  // A build without the real blur (src/blurSafe.js): the page exactly as it always was, the overlay (the dock) inside it.
  if (!withBlur.current) return <BlurScopeCtx.Provider value={scope}>{page(overlay)}</BlurScopeCtx.Provider>;
  // With it, the page is the dock's blur target and the overlay sits beside it (a target may not hold its own blur), in
  // a box with the same safe-area padding so it lands where it did.
  return (
    <BlurScopeCtx.Provider value={scope}>
      <View style={{ flex: 1 }}>
        <BlurTarget scope={scope} keep style={{ flex: 1 }}>{page(null)}</BlurTarget>
        {!!overlay && (
          <SafeAreaView pointerEvents="box-none" edges={edges} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
            <WallpaperCtx.Provider value={!bg}>{overlay}</WallpaperCtx.Provider>
          </SafeAreaView>
        )}
      </View>
    </BlurScopeCtx.Provider>
  );
}

function PressCard({ base, style, onPress, children }) {
  const spring = usePressSpring(0.975);
  return (
    <AnimatedPressable onPress={onPress} onPressIn={spring.onPressIn} onPressOut={spring.onPressOut} style={[base, style, { transform: [{ scale: spring.scale }] }]}>
      {children}
    </AnimatedPressable>
  );
}

/**
 * A glass card (src/glass.js): see-through fill, bright rim, sheen across the top, soft shadow. A colour given in
 * `tone` or the style's backgroundColor tints the glass (still see-through; its shadow is a boxShadow, drawn outside
 * the box only, so no grey box shows through on Android).
 */
export function Card({ children, style, onPress, tone }) {
  const t = useTheme();
  const flat = StyleSheet.flatten(style) || {};
  const radius = flat.borderRadius ?? t.radius;
  if (flat.backgroundColor) style = [style, { backgroundColor: tintGlass(t, flat.backgroundColor) }];
  const base = {
    ...glassBox(t, { radius: t.radius }),
    ...(tone ? { backgroundColor: tintGlass(t, tone) } : null),
    padding: 16,
  };
  const body = <><Sheen radius={radius} />{children}</>;
  if (onPress) {
    return <PressCard base={base} style={style} onPress={onPress}>{body}</PressCard>;
  }
  return <View style={[base, style]}>{body}</View>;
}

/** The top of a tool screen. On a home tab page: a small grey group label above a big bold title, with an optional action on
 * the right. Inside a tool sheet it is the one slim title row (the name, about 21 points bold, at the left; no kicker, no
 * big title) starting right under the status bar, with the page's own action on the right. `sub` is a one-line detail that
 * carries information (a date, a count) and stays under the title there. The first header on the page also carries the
 * round ‹ ✕ when the page keeps its own bottom tab bar (the others have them in the bottom bar, src/screenBar.js); a clear
 * downward drag on the title closes the sheet.
 */
export function PageHeader({ kicker, title, right, style, sub }) {
  const t = useTheme();
  const { sheet, mine } = useSheetHeader();
  const slim = !!sheet && !!sheet.ownTitle;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: slim ? 0 : 4, marginBottom: slim ? 8 : 14, gap: 8, ...(slim ? { minHeight: 44 } : null) }, style]}>
      <View style={{ flex: 1, minWidth: 0, paddingRight: 2 }} {...(mine ? sheet.pan.panHandlers : null)}>
        {!slim && !!kicker && <Text style={{ color: t.textDim, fontSize: t.fs(13), fontWeight: t.ios ? '400' : '500' }} numberOfLines={1}>{tr(kicker)}</Text>}
        <Text accessibilityRole="header" style={[{ color: t.text, fontSize: t.fs(slim ? 21 : 28), fontWeight: '800', letterSpacing: slim ? -0.3 : -0.6, lineHeight: t.fs(slim ? 26 : 32) }, t.ios ? { fontSize: t.fs(slim ? 20 : 34), fontWeight: '700', letterSpacing: 0.3, lineHeight: t.fs(slim ? 25 : 41) } : null]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{tr(title)}</Text>
        {slim && !!sub && <Text style={{ color: t.textDim, fontSize: t.fs(12.5) }} numberOfLines={1}>{sub}</Text>}
      </View>
      {right}
      {mine && <SheetButtons sheet={sheet} />}
    </View>
  );
}

/** The summary card at the top of a screen: a soft lavender-to-mint wash with dark text. figures: [{ label, value, sub }]. */
export function HeroCard({ label, figures = [], right, style }) {
  const t = useTheme();
  return (
    <View style={[{ ...glassBox(t, { radius: t.radius }), marginBottom: 14 }, style]}>
      <Sheen radius={t.radius} />
      <View style={{ padding: 18 }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <Text style={{ color: t.textDim, fontSize: t.fs(13), flexShrink: 1 }}>{tr(label)}</Text>
          {right}
        </Row>
        <Row style={{ alignItems: 'flex-end', gap: 0 }}>
          {figures.map((f, i) => (
            <View key={i} style={{ flex: 1 }}>
              <Text style={{ color: t.textDim, fontSize: t.fs(12) }} numberOfLines={1}>{tr(f.label)}</Text>
              <Text style={{ color: t.text, fontSize: t.fs(28), fontWeight: '800', letterSpacing: -0.5 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{f.value}</Text>
              {!!f.sub && <Text style={{ color: t.textDim, fontSize: t.fs(11.5) }} numberOfLines={1}>{f.sub}</Text>}
            </View>
          ))}
        </Row>
      </View>
    </View>
  );
}

/**
 * A rounded square icon tile (the clean look's tool icons): one solid colour per tool with a white line icon on it.
 * `name` is a tool key (the colour and the drawn icon come from src/toolIcons.js); without it `icon` is a drawn glyph or
 * an emoji on the `to` colour.
 */
export function GradTile({ icon, name, from, to, size = 46, radius, fontSize }) {
  const t = useTheme();
  const bg = name ? TILE[TOOL_TILE[name]] || TILE.indigo : to || from || TILE.indigo;
  return (
    <View style={{ width: size, height: size, borderRadius: radius ?? Math.round(size * 0.28), backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      {name ? <ToolIcon name={name} color={BRAND.white} size={Math.round(size * 0.52)} />
        : hasUiIcon(icon) ? <UiGlyph name={icon} size={Math.round(size * 0.52)} color={BRAND.white} />
          : <Text style={{ fontSize: fontSize || t.fs(Math.round(size * 0.46)) }}>{icon}</Text>}
    </View>
  );
}

/**
 * A tinted glass box for a status message (set up, a warning, an error, a tip): the tone's colour at a pale strength
 * as see-through glass with the glass rim, and the tone's small drawn icon at its start. Instead of an outlined box.
 * tone: 'ok' | 'warn' | 'danger' | 'info'. `children` may be text or anything; a plain string is drawn as body text.
 */
export function Notice({ tone = 'info', icon, title, children, style, role }) {
  const t = useTheme();
  const c = { ok: t.ok, warn: t.warn, danger: t.danger, info: t.accent }[tone] || t.accent;
  const ink = { ok: t.okText, warn: t.warnText, danger: t.dangerText, info: t.accentText }[tone] || t.text;
  const name = icon || { ok: 'check', warn: 'warning', danger: 'warning', info: 'info' }[tone] || 'info';
  // The iOS style: a flat grouped row, a pale fill of the tone's system colour, its icon in that colour, a semibold title, 15 sp text.
  if (t.ios) {
    const k = t.iosTok;
    const sys = iosTone(t, c);
    return (
      <View accessibilityRole={role} style={[{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, backgroundColor: iosTint(t, sys, 0.12), borderRadius: k.radius }, style]}>
        <UiIcon name={name} size={28} tone={sys} />
        <View style={{ flex: 1, minWidth: 0, justifyContent: 'center', minHeight: 28 }}>
          {!!title && <Text style={{ color: k.label, fontWeight: '600', fontSize: t.fs(k.rowText) }}>{tr(title)}</Text>}
          {typeof children === 'string' ? <Text style={{ color: k.label, fontSize: t.fs(15), lineHeight: t.fs(20), marginTop: title ? 2 : 0 }}>{tr(children)}</Text> : children}
        </View>
      </View>
    );
  }
  return (
    <View accessibilityRole={role} style={[{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, ...glassBox(t, { radius: 16, flat: true }), backgroundColor: tintGlass(t, blend(c, 0.13, t.surface)) }, style]}>
      <UiIcon name={name} size={28} tone={c} />
      <View style={{ flex: 1, minWidth: 0, justifyContent: 'center', minHeight: 28 }}>
        {!!title && <Text style={{ color: ink || t.text, fontWeight: '800', fontSize: t.fs(14.5) }}>{tr(title)}</Text>}
        {typeof children === 'string' ? <Text style={{ color: t.text, fontSize: t.fs(13), lineHeight: t.fs(18), marginTop: title ? 2 : 0 }}>{tr(children)}</Text> : children}
      </View>
    </View>
  );
}

/** A card's heading: its small drawn icon on a tinted glass tile, then the title (up to two lines, never cut to one). */
export function CardTitle({ icon, tone, children, style, size = 15.5 }) {
  const t = useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, style]}>
      {!!icon && <UiIcon name={icon} size={28} tone={tone} />}
      <Text accessibilityRole="header" numberOfLines={2} style={{ color: t.text, fontWeight: '800', fontSize: t.fs(size), flexShrink: 1, minWidth: 0 }}>{trChildren(children)}</Text>
    </View>
  );
}

/** A section title between cards. */
export function SectionTitle({ children, right, style }) {
  const t = useTheme();
  return (
    <Row style={[{ justifyContent: 'space-between', marginTop: 18, marginBottom: 10 }, style]}>
      <Text accessibilityRole="header" style={[{ color: t.text, fontSize: t.fs(18), fontWeight: '800', letterSpacing: -0.3, flexShrink: 1 }, t.ios ? { fontSize: t.fs(20), fontWeight: '700', letterSpacing: 0.2 } : null]}>{tr(children)}</Text>
      {right}
    </Row>
  );
}

export function H2({ children, style, numberOfLines }) {
  const t = useTheme();
  return <Text numberOfLines={numberOfLines} style={[{ fontSize: t.fs(t.ios ? 20 : 18), fontWeight: t.ios ? '700' : '800', letterSpacing: t.ios ? 0.2 : -0.3, color: t.text, marginBottom: 8 }, style]}>{trChildren(children)}</Text>;
}

/**
 * Icon-badge + title, with an optional trailing action - the shared
 * building block every section header in the app should use instead of a
 * bare <H2>, so every screen's sections carry the same rhythm and the same
 * bit of colour instead of one screen looking plain text-only and the next
 * looking different.
 */
export function SectionHeader({ icon, title, tone, right }) {
  const t = useTheme();
  return (
    <Row style={{ justifyContent: 'space-between', marginBottom: 10 }}>
      <Row style={{ gap: 10, flex: 1 }}>
        {!!icon && (hasUiIcon(icon) ? <UiIcon name={icon} size={30} tone={tone || t.accent} /> : (
          <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: (tone || t.accent) + '18', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: t.fs(15) }}>{icon}</Text>
          </View>
        ))}
        <Text style={{ fontSize: t.fs(17), fontWeight: t.ios ? '600' : '800', letterSpacing: t.ios ? 0 : -0.2, color: t.text, flexShrink: 1 }} numberOfLines={2}>{tr(title)}</Text>
      </Row>
      {right}
    </Row>
  );
}
export function P({ children, dim, style, numberOfLines }) {
  const t = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[{ fontSize: t.fs(14), color: dim ? t.textDim : t.text, lineHeight: t.fs(20) }, style]}>
      {trChildren(children)}
    </Text>
  );
}
export function Small({ children, style, numberOfLines }) {
  const t = useTheme();
  return <Text numberOfLines={numberOfLines} style={[{ fontSize: t.fs(11.5), color: t.textDim }, style]}>{trChildren(children)}</Text>;
}

export function Btn({ title: rawTitle, onPress, kind = 'primary', style, disabled, icon }) {
  const t = useTheme();
  const title = tr(rawTitle);
  const spring = usePressSpring(0.96);
  const map = {
    primary: { bg: t.accent, fg: BRAND.white },
    ghost: { bg: 'transparent', fg: t.accent, border: t.accent },
    soft: { bg: t.glass.pill, fg: t.text, border: t.glass.rim.left },
    danger: { bg: t.danger, fg: BRAND.white, tone: 'danger' },
    ok: { bg: t.ok, fg: BRAND.white, tone: 'ok' },
  }[kind] || { bg: t.accent, fg: BRAND.white };
  const radius = StyleSheet.flatten(style)?.borderRadius ?? 999;
  // The filled buttons are coloured glass (violet, or red for a destructive one, green for a confirming one) unless
  // the caller paints it a colour of its own: the gradient, the sheen across the top and the bright rim.
  const glassy = (kind === 'primary' || kind === 'danger' || kind === 'ok') && !StyleSheet.flatten(style)?.backgroundColor;
  // An icon is one of the drawn line icons (src/uiIcons.js) by name; anything else is shown as text before the title.
  const drawn = hasUiIcon(icon);
  // The iOS style: primary a filled blue pill, ok a filled green one, ghost / soft plain blue text, danger red text; 48 high, no gradient, shadow or border.
  // iOS 27: a glass capsule. primary the blue glass, ok the green glass, ghost / soft clear glass, danger clear glass with red text.
  if (t.ios && !t.bento && !StyleSheet.flatten(style)?.backgroundColor) {
    return <GlassButton title={drawn || !icon ? rawTitle : `${icon}  ${title}`} onPress={onPress} disabled={disabled} style={style} icon={drawn ? icon : undefined}
      kind={kind === 'primary' || kind === 'ok' ? 'prominent' : kind === 'danger' ? 'destructive' : 'glass'} colour={kind === 'ok' ? t.iosTok.green : undefined} />;
  }
  if (t.ios) {
    const k = t.iosTok;
    const filled = kind !== 'ghost' && kind !== 'soft' && kind !== 'danger';
    const fg = filled ? k.onBlue : kind === 'danger' ? k.red : k.blue;
    const bg = filled ? (kind === 'ok' ? k.green : k.blue) : 'transparent';
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: !!disabled }} onPress={onPress} disabled={disabled}
        style={({ pressed }) => [{ backgroundColor: bg, minHeight: 48, paddingVertical: 11, paddingHorizontal: 20, borderRadius: radius, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }, style]}>
        {drawn && <UiGlyph name={icon} size={t.fs(18)} color={fg} />}
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: fg, fontWeight: filled ? '600' : '400', fontSize: t.fs(k.rowText), textAlign: 'center', flexShrink: 1 }}>
          {icon && !drawn ? icon + '  ' : ''}{title}
        </Text>
      </Pressable>
    );
  }
  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={spring.onPressIn}
      onPressOut={spring.onPressOut}
      style={[{
        backgroundColor: map.bg,
        borderColor: map.border || 'transparent',
        borderWidth: map.border ? 1.5 : 0,
        minHeight: 48,
        paddingVertical: 11,
        paddingHorizontal: 18,
        borderRadius: radius,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.45 : 1,
        transform: [{ scale: spring.scale }],
        ...(glassy && !disabled ? colourGlassBox(t, { radius, tone: map.tone }) : null),
      }, style]}
    >
      {glassy && <ColourGlass radius={radius} tone={map.tone || 'accent'} />}
      {drawn && <UiGlyph name={icon} size={t.fs(17)} color={map.fg} />}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        style={{ color: map.fg, fontWeight: '700', fontSize: t.fs(15), textAlign: 'center', flexShrink: 1 }}
      >
        {icon && !drawn ? icon + '  ' : ''}{title}
      </Text>
    </AnimatedPressable>
  );
}

/**
 * Extra props (secureTextEntry, autoCapitalize, autoCorrect, maxLength...) are
 * forwarded to the TextInput. They used to be dropped silently, so the backup
 * passphrase field showed the passphrase in plain text.
 */
export function Field({ label: rawLabel, value, onChangeText, placeholder, keyboardType, multiline, style, onFocus, onBlur, live, ...inputProps }) {
  const t = useTheme();
  /*
   * Number fields keep their own text while focused. Callers store
   * Number(v) || default, so clearing the field used to snap straight back
   * to the default - you could not delete "150" to type "80". Now the field
   * shows what you type and settles to the stored value when you leave it.
   */
  const label = tr(rawLabel);
  // `live`: the caller formats while you type (a card number in fours, an expiry with its slash), so show its value at once.
  const numeric = !live && (keyboardType === 'numeric' || keyboardType === 'decimal-pad' || keyboardType === 'number-pad');
  const [editing, setEditing] = React.useState(null);
  const [focused, setFocused] = React.useState(false);
  const halo = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    if (reduceNow()) halo.setValue(focused ? 1 : 0);
    else Animated.timing(halo, { toValue: focused ? 1 : 0, duration: 160, useNativeDriver: true }).start();     // opacity of the ring, on the native side
  }, [focused]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = numeric && editing != null ? editing : (value == null ? '' : String(value));
  const handleChange = (v) => { if (numeric) setEditing(v); onChangeText?.(v); };
  // A one-line box cannot wrap its placeholder: while it is empty a long hint (Telugu and Hindi run longer) is drawn a
  // little smaller so it is not cut off.
  const longHint = !multiline && !shown && String(placeholder || '').length > 26;
  // The iOS style: a small grey label, then a white rounded box (0.5 pt hairline) with 17 sp text, a grey placeholder, a blue cursor and a clear (x) button while it is focused and not empty.
  if (t.ios) {
    const k = t.iosTok;
    const canClear = focused && !multiline && inputProps.editable !== false && !inputProps.secureTextEntry && shown !== '';
    return (
      <View style={[{ marginBottom: 12 }, style]}>
        {!!label && <Text style={{ color: k.secondary, fontSize: t.fs(k.headerText), marginLeft: 4, marginBottom: 6 }}>{label}</Text>}
        <View style={{ flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center', backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.sepWidth, borderColor: focused ? k.blue : k.sep, paddingLeft: 16, paddingRight: canClear ? 8 : 16, minHeight: multiline ? 96 : k.rowMin }}>
          <TextInput keyboardAppearance={keyboardLook()}
            accessibilityLabel={label || placeholder}
            value={shown}
            onChangeText={handleChange}
            onFocus={(e) => { setFocused(true); if (numeric) setEditing(value == null ? '' : String(value)); onFocus?.(e); }}
            onBlur={(e) => { setFocused(false); if (numeric) setEditing(null); onBlur?.(e); }}
            placeholder={placeholder}
            placeholderTextColor={k.secondary}
            selectionColor={k.blue}
            cursorColor={k.blue}
            keyboardType={keyboardType}
            multiline={multiline}
            {...inputProps}
            style={{ flex: 1, color: k.label, fontSize: t.fs(longHint ? 14 : k.rowText), paddingVertical: multiline ? 12 : Platform.OS === 'ios' ? 12 : 9, minHeight: multiline ? 96 : undefined, textAlignVertical: multiline ? 'top' : 'center' }}
          />
          {canClear && (
            <Pressable accessibilityRole="button" accessibilityLabel={tr('Clear')} onPress={() => handleChange('')} hitSlop={12}
              style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: k.secondary, alignItems: 'center', justifyContent: 'center', marginLeft: 6 }}>
              <Text style={{ color: k.group, fontSize: t.fs(11), fontWeight: '800' }}>✕</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  }
  return (
    <View style={[{ marginBottom: 12 }, style]}>
      {!!label && <Small style={{ marginBottom: 5 }}>{label}</Small>}
      {/* A soft ring that fades in around the box while it is being typed in. */}
      <View style={{ borderRadius: t.radius - 5, padding: 3, margin: -3 }}>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: t.radius - 5, backgroundColor: t.accent + '2E', opacity: halo }} />
      <TextInput keyboardAppearance={keyboardLook()}
        accessibilityLabel={label || placeholder}
        value={shown}
        onChangeText={handleChange}
        onFocus={(e) => { setFocused(true); if (numeric) setEditing(value == null ? '' : String(value)); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); if (numeric) setEditing(null); onBlur?.(e); }}
        placeholder={placeholder}
        placeholderTextColor={t.textDim}
        keyboardType={keyboardType}
        multiline={multiline}
        {...inputProps}
        style={{
          ...glassField(t, { radius: t.radius - 8, focused }),
          borderWidth: focused ? 1.5 : 1.2,
          paddingHorizontal: 12,
          paddingVertical: Platform.OS === 'ios' ? 12 : 9,
          color: t.text,
          fontSize: t.fs(longHint ? 13 : 15),
          minHeight: multiline ? 80 : 44,
          textAlignVertical: multiline ? 'top' : 'center',
        }}
      />
      </View>
    </View>
  );
}

export function Chips({ label, options, value, onChange, multi, onLongPress }) {
  const t = useTheme();
  const selected = multi ? (value || []) : value;
  const isOn = (o) => (multi ? selected.includes(o) : selected === o);
  const toggle = (o) => {
    if (!multi) return onChange(o);
    onChange(selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o]);
  };
  // The iOS style: pills; the chosen one filled system blue with white text, the others the light grey fill with label-colour text.
  if (t.ios) {
    const k = t.iosTok;
    return (
      <View style={{ marginBottom: 12 }}>
        {!!label && <Text style={{ color: k.secondary, fontSize: t.fs(k.headerText), marginLeft: 4, marginBottom: 6 }}>{label}</Text>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }} style={{ flexGrow: 0 }}>
          {(options || []).map((o) => {
            const on = isOn(o);
            return (
              <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={String(o)} onPress={() => toggle(o)} onLongPress={onLongPress ? () => onLongPress(o) : undefined}
                style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 999, backgroundColor: on ? k.blue : k.fill, opacity: pressed ? 0.7 : 1 })}>
                <Text numberOfLines={1} style={{ color: on ? k.onBlue : k.label, fontSize: t.fs(15), fontWeight: on ? '600' : '400' }}>{tr(String(o))}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={{ marginBottom: 12 }}>
      {!!label && <Small style={{ marginBottom: 6 }}>{label}</Small>}
      {/* The glow and shadows spill a little past each chip, so the row keeps room round them (CHIP_ROW) and none is cut off flat. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={CHIP_ROW.content} style={CHIP_ROW.frame}>
        {(options || []).map((o) => (
          <Pressable accessibilityRole="button"
            key={String(o)}
            onPress={() => toggle(o)}
            onLongPress={onLongPress ? () => onLongPress(o) : undefined}
            style={{
              paddingHorizontal: 13,
              paddingVertical: 7,
              marginRight: 8,
              ...(isOn(o) ? colourGlassBox(t) : glassPill(t)),
            }}
          >
            {isOn(o) && <ColourGlass />}
            <Text numberOfLines={1} style={{ color: isOn(o) ? BRAND.white : t.text, fontSize: t.fs(13), fontWeight: isOn(o) ? '700' : '500' }}>{tr(String(o))}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** Height of the on-screen keyboard, 0 when hidden. */
function useKeyboardHeight() {
  const [h, setH] = React.useState(0);
  React.useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setH(e?.endCoordinates?.height || 0));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setH(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return h;
}

/**
 * Every popup in the app. Opens as a dialog in the MIDDLE of the screen.
 *
 * Sized in real pixels from the window, not percentages: the old sheet used
 * maxHeight: '85%' of a parent with no height, which resolved against nothing
 * and clipped lists after two or three rows. When the keyboard opens the
 * dialog moves up and shrinks to the space left above it, so a search or
 * name field is never hidden. Tapping outside closes it.
 *
 * `full` keeps a full-screen page for long content (category drill-down).
 */
/**
 * `dismissable = false` locks the sheet: no X button, the backdrop no longer
 * closes it, and the Android back button is swallowed.
 */
/**
 * Swipe down to close a full page (Soft pass): the card follows the finger down (never up); let go past 110 points or with a quick
 * flick and it closes, otherwise it springs back. With typed changes the card springs back and the "Discard changes?" question shows.
 */
function useSwipeDown(visible, close, dirty) {
  const y = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => { if (visible) y.setValue(0); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = React.useRef({ close, dirty });
  ref.current = { close, dirty };
  const pan = React.useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (e, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
    onPanResponderMove: (e, g) => y.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (e, g) => {
      const go = g.dy > FULL_SHEET.swipeClose || (g.vy > 0.9 && g.dy > 30);
      if (go && !ref.current.dirty) { ref.current.close(); return; }
      Animated.spring(y, { toValue: 0, ...softSpring(18, 4), useNativeDriver: true }).start();
      if (go) ref.current.close();
    },
    onPanResponderTerminate: () => Animated.spring(y, { toValue: 0, ...softSpring(18, 4), useNativeDriver: true }).start(),
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  return { y, handlers: pan.panHandlers };
}

export function Sheet({ visible, onClose: closeNow, title: rawTitle, children, full, dismissable = true, footer, dirty = false, inline = false }) {
  const t = useTheme();
  // A form with typed changes asks before it closes (the backdrop, the Close button, the phone's Back): "Discard changes?"
  const onClose = dirty ? () => alertTr('Discard changes?', 'What you typed has not been saved.', [{ text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: closeNow }]) : closeNow;
  const lastTitle = React.useRef(rawTitle);
  if (visible) lastTitle.current = rawTitle;
  const title = tr(visible ? rawTitle : lastTitle.current);
  const { height } = useWindowDimensions();
  const kb = useKeyboardHeight();
  const sheetMotion = useSheetMotion(visible);     // iOS bottom sheets: the backdrop fades in and the sheet springs up (src/kit/sheetMotion.js)
  const insets = useSafeAreaInsets();
  const fullDrag = useSwipeDown(visible, () => { if (dismissable) onClose(); }, dirty);
  // While a sheet glides out, it keeps showing what it showed (the caller has usually cleared it already), so it never empties mid-exit.
  const lastKids = React.useRef(children);
  if (visible) lastKids.current = children;
  const kids = visible ? children : lastKids.current;
  const margin = 20;
  const available = height - kb - margin * 2 - (Platform.OS === 'android' ? 24 : 44);
  const maxH = Math.max(220, Math.min(available, height * 0.82));
  const requestClose = dismissable ? onClose : () => {};

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
      <H2 style={{ flex: 1, marginBottom: 0, paddingRight: 8 }} numberOfLines={2}>{title}</H2>
      {dismissable && (
        <Pressable accessibilityRole="button" onPress={onClose} hitSlop={12} style={{ padding: 4 }} accessibilityLabel={tr('Close')}>
          <UiGlyph name="close" size={18} color={t.textDim} />
        </Pressable>
      )}
    </View>
  );

  // The iOS style: an iOS page sheet. Rounded top corners over the dimmed page, a grabber, the page's grey inside, a bar with the centred
  // semibold title and a blue plain-text Close at the left (none when the sheet is locked), 16 of padding, the footer bar under the form.
  if (t.ios) {
    const k = t.iosTok;
    const bar = (
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 16 }}>
        <View style={{ minWidth: 72, alignItems: 'flex-start' }}>
          {dismissable && (
            <Pressable accessibilityRole="button" accessibilityLabel={tr('Close')} onPress={onClose} hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: k.blue, fontSize: t.fs(k.rowText) }}>{tr('Close')}</Text>
            </Pressable>
          )}
        </View>
        <Text accessibilityRole="header" numberOfLines={2} style={{ flex: 1, textAlign: 'center', color: k.label, fontSize: t.fs(k.navTitle), fontWeight: '600' }}>{title}</Text>
        <View style={{ minWidth: 72 }} />
      </View>
    );
    const foot = !!footer && <View style={{ backgroundColor: k.sheet || k.bg, borderTopWidth: k.sepWidth, borderTopColor: k.sep, paddingHorizontal: 16, paddingVertical: 12 }}>{footer}</View>;
    const body = <SheetCtx.Provider value={null}><WallpaperCtx.Provider value>{kids}</WallpaperCtx.Provider></SheetCtx.Provider>;
    // inline: the same page drawn as a tab of the app (title bar, scrolling body, footer bar) instead of a sheet over it.
    if (inline) {
      return (
        <View style={{ flex: 1, backgroundColor: k.sheet || k.bg }}>
          {bar}
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} automaticallyAdjustKeyboardInsets={!!footer}
            contentContainerStyle={{ paddingHorizontal: k.inset, paddingTop: 8, paddingBottom: 24 + kb }}>
            {body}
          </ScrollView>
          {foot}
        </View>
      );
    }
    if (full) {
      // A full page rises as a soft card (Soft pass): the page dims behind it, the card springs up with rounded top corners and a grabber,
      // and a swipe down on the grabber or title bar closes it (a form with typed changes still asks first). Reduce motion: no movement.
      const topGap = insets.top + FULL_SHEET.gap;
      return (
        <Modal visible={sheetMotion.mounted} animationType="none" transparent onRequestClose={requestClose} statusBarTranslucent>
          <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, sheetMotion.settled ? null : { opacity: sheetMotion.backdrop }]}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: t.glass.scrim }]} />
          </Animated.View>
          <Animated.View style={{ flex: 1, marginTop: topGap, transform: [{ translateY: sheetMotion.settled ? fullDrag.y : Animated.add(fullDrag.y, sheetMotion.y.interpolate({ inputRange: [0, 1], outputRange: [0, height] })) }] }}>
            <SafeAreaView style={{ flex: 1, backgroundColor: k.sheet || k.bg, borderTopLeftRadius: FULL_SHEET.radius, borderTopRightRadius: FULL_SHEET.radius, overflow: 'hidden' }} edges={['bottom']}>
              <View style={{ flex: 1, paddingBottom: footer ? kb : 0 }}>
                <View {...(dismissable ? fullDrag.handlers : null)}>
                  <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: k.chevron, marginTop: 6, marginBottom: 2 }} />
                  {bar}
                </View>
                <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} automaticallyAdjustKeyboardInsets={!!footer}
                  contentContainerStyle={{ paddingHorizontal: k.inset, paddingTop: 8, paddingBottom: footer ? 16 : 24 + kb }}>
                  {body}
                </ScrollView>
                {foot}
              </View>
            </SafeAreaView>
          </Animated.View>
        </Modal>
      );
    }
    const sheetMax = Math.max(260, Math.min(height - kb - (Platform.OS === 'android' ? 24 : 44) - 20, height * 0.9));
    return (
      <Modal visible={sheetMotion.mounted} animationType="none" transparent onRequestClose={requestClose} statusBarTranslucent>
        <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: kb }}>
          <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, sheetMotion.settled ? null : { opacity: sheetMotion.backdrop }]}>
            <Pressable accessibilityRole="button" onPress={dismissable ? onClose : undefined} disabled={!dismissable} style={[StyleSheet.absoluteFill, { backgroundColor: t.glass.scrim }]} accessibilityLabel={tr('Close')} />
          </Animated.View>
          <Animated.View style={sheetMotion.settled ? { width: '100%' } : { width: '100%', transform: [{ translateY: sheetMotion.y.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) }] }}>
          <SafeAreaView edges={['bottom']} style={{ width: '100%', backgroundColor: k.sheet || k.bg, borderTopLeftRadius: k.sheet ? 26 : 14, borderTopRightRadius: k.sheet ? 26 : 14, overflow: 'hidden' }}>
            <View style={{ maxHeight: sheetMax }}>
              <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: k.chevron, marginTop: 6, marginBottom: 2 }} />
              {bar}
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }}
                contentContainerStyle={{ paddingHorizontal: k.inset, paddingTop: 8, paddingBottom: 16 }}>
                {body}
              </ScrollView>
              {foot}
            </View>
          </SafeAreaView>
          </Animated.View>
        </View>
      </Modal>
    );
  }

  if (inline) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Wallpaper />
        <View style={{ flex: 1, paddingHorizontal: 12, paddingTop: 16 }}>
          {header}
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 + kb }}>
            <SheetCtx.Provider value={null}><WallpaperCtx.Provider value>{children}</WallpaperCtx.Provider></SheetCtx.Provider>
          </ScrollView>
          {!!footer && <View>{footer}</View>}
        </View>
      </View>
    );
  }

  if (full) {
    return (
      <Modal visible={visible} animationType="slide" onRequestClose={requestClose} statusBarTranslucent>
        <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom']}>
          <Wallpaper />
          <View style={{ flex: 1, paddingHorizontal: 12, paddingTop: 16, paddingBottom: footer ? kb : 0 }}>
            {header}
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} automaticallyAdjustKeyboardInsets={!!footer}
              contentContainerStyle={{ paddingBottom: footer ? 16 : 24 + kb }}>
              <SheetCtx.Provider value={null}><WallpaperCtx.Provider value>{children}</WallpaperCtx.Provider></SheetCtx.Provider>
            </ScrollView>
            {/* `footer`: a bar that stays under the scrolling form, above the keyboard (Cancel and Save). */}
            {!!footer && <View>{footer}</View>}
          </View>
        </SafeAreaView>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={requestClose} statusBarTranslucent>
      {/* Anchored to the bottom edge with a top grabber handle - the standard
          iOS action-sheet presentation, instead of a centred fading dialog. */}
      <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: kb }}>
        <Pressable accessibilityRole="button" onPress={dismissable ? onClose : undefined} disabled={!dismissable} style={[StyleSheet.absoluteFill, { backgroundColor: t.glass.scrim }]} accessibilityLabel={tr('Close')} />
        <SafeAreaView edges={['bottom']} style={{ width: '100%' }}>
          {/* A pane of glass: the aurora wallpaper inside it (nothing real to see through in a popup), the solid
              sheet glass over that, a bright rim along the top and the sheen. */}
          <View style={{
            maxHeight: maxH,
            backgroundColor: t.bg,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            paddingHorizontal: 12,
            paddingTop: 8,
            paddingBottom: 6,
            overflow: 'hidden',
          }}>
            <Wallpaper />
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.glass.strong, borderTopLeftRadius: 26, borderTopRightRadius: 26, ...rimStyle(t.glass.rim, t.glass.rimWidth), borderBottomWidth: 0 }} />
            <Sheen radius={26} height={90} />
            <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: rgba(t.text, 0.22), marginBottom: 10 }} />
            {header}
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
              contentContainerStyle={{ paddingBottom: 14 }}
              style={{ flexGrow: 0 }}
            >
              <SheetCtx.Provider value={null}><WallpaperCtx.Provider value>{children}</WallpaperCtx.Provider></SheetCtx.Provider>
            </ScrollView>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export function Row({ children, style, gap = 10 }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Stat({ label, value, tone }) {
  const t = useTheme();
  return (
    <Card style={{ flex: 1, minWidth: 100 }}>
      <Text style={{ fontSize: t.fs(20), fontWeight: '700', color: tone || t.text }}>{value}</Text>
      <Small style={{ marginTop: 2 }}>{label}</Small>
    </Card>
  );
}

/* ---------- v2 additions ---------- */

import DateTimePicker from '@react-native-community/datetimepicker';

/** `clearable` adds a ✕ that empties the field (onChange(null)) - an optional date could be set but never removed. */
export function DateTimeField({ label, value, onChange, mode = 'datetime', minimumDate, maximumDate, placeholder, labelColor, clearable, flat }) {
  const t = useTheme();
  const [show, setShow] = React.useState(null); // 'date' | 'time' | null
  
  // d is only used to provide a default starting position for the popup picker if value is null
  const d = value ? new Date(value) : new Date();

  const onPicked = (event, picked) => {
    if (Platform.OS === 'android') setShow(null);
    if (event?.type === 'dismissed' || !picked) return;
    
    // Ensure we build upon the existing selected value or start fresh
    const next = value ? new Date(value) : new Date();
    
    if (show === 'time') { 
      next.setHours(picked.getHours(), picked.getMinutes(), 0, 0); 
    } else { 
      next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate()); 
    }
    onChange(next.toISOString());
    if (Platform.OS === 'android' && show === 'date' && mode === 'datetime') setTimeout(() => setShow('time'), 120);
  };

  return (
    <View style={{ marginBottom: flat && t.ios ? 0 : 12 }}>
      {t.ios ? (
        // The iOS style: a white rounded row, the title at the left and the date and the time as grey pills (blue text) at the right, a small x to clear.
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: t.iosTok.rowMin, paddingVertical: flat ? 2 : 6, paddingHorizontal: flat ? 0 : 14, backgroundColor: flat ? 'transparent' : t.iosTok.group, borderRadius: t.iosTok.radius }}>
          {!!label && <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ flex: 1, minWidth: 0, color: labelColor || t.iosTok.label, fontSize: t.fs(t.iosTok.rowText) }}>{label}</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel={`${label ? `${label}, ` : ''}${value ? d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' }) : tr(placeholder || 'Select Date')}`} onPress={() => setShow('date')}
            style={({ pressed }) => ({ minHeight: 36, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 8, backgroundColor: t.iosTok.fill, opacity: pressed ? 0.6 : 1 })}>
            <Text numberOfLines={1} style={{ color: value ? t.iosTok.blue : t.iosTok.secondary, fontSize: t.fs(15) }}>
              {value ? d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' }) : tr(placeholder || 'Select Date')}
            </Text>
          </Pressable>
          {mode !== 'date' && (
            <Pressable accessibilityRole="button" accessibilityLabel={`${label ? `${label}, ` : ''}${value ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : tr('Select Time')}`} onPress={() => setShow('time')}
              style={({ pressed }) => ({ minHeight: 36, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 8, backgroundColor: t.iosTok.fill, opacity: pressed ? 0.6 : 1 })}>
              <Text numberOfLines={1} style={{ color: value ? t.iosTok.blue : t.iosTok.secondary, fontSize: t.fs(15) }}>
                {value ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : tr('Select Time')}
              </Text>
            </Pressable>
          )}
          {!!clearable && !!value && (
            <Pressable accessibilityRole="button" onPress={() => { setShow(null); onChange(null); }} hitSlop={12} accessibilityLabel={`Clear ${label || 'date'}`}
              style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.iosTok.secondary, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: t.iosTok.group, fontSize: t.fs(11), fontWeight: '800' }}>✕</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
      {!!label && <Small style={[{ marginBottom: 5 }, labelColor ? { color: labelColor, fontWeight: '800' } : null]}>{label}</Small>}
        <Row>
          <Pressable accessibilityRole="button" onPress={() => setShow('date')} style={{
            flex: 1, ...glassField(t, { radius: t.radius - 8 }), paddingHorizontal: 12, paddingVertical: 11,
          }}>
            <Text style={{ color: value ? t.text : t.textDim, fontSize: t.fs(15) }}>
              {value ? d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' }) : tr(placeholder || 'Select Date')}
            </Text>
          </Pressable>
          {mode !== 'date' && (
            <Pressable accessibilityRole="button" onPress={() => setShow('time')} style={{
              // At least 110 wide, wider when a large text size needs it, so "10:30 pm" is never cut.
              minWidth: 110, ...glassField(t, { radius: t.radius - 8 }), paddingHorizontal: 12, paddingVertical: 11,
            }}>
              <Text numberOfLines={1} style={{ color: value ? t.text : t.textDim, fontSize: t.fs(15) }}>
                {value ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : tr('Select Time')}
              </Text>
            </Pressable>
          )}
          {!!clearable && !!value && (
            <Pressable accessibilityRole="button" onPress={() => { setShow(null); onChange(null); }} hitSlop={8} accessibilityLabel={`Clear ${label || 'date'}`} style={{
              width: 42, alignItems: 'center', justifyContent: 'center',
              ...glassField(t, { radius: t.radius - 8 }), paddingVertical: 11,
            }}>
              <Text style={{ color: t.textDim, fontSize: t.fs(15), fontWeight: '700' }}>✕</Text>
            </Pressable>
          )}
        </Row>
        </>
      )}
      {show === 'time' && (
        <TimeSheetLazy
          visible
          value={`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`}
          title={label || 'Select time'}
          onChange={(hm) => { const [hh, mm] = hm.split(':').map(Number); const next = value ? new Date(value) : new Date(); next.setHours(hh, mm, 0, 0); onChange(next.toISOString()); }}
          onClose={() => setShow(null)}
        />
      )}
      {show === 'date' && (
        <DateTimePicker
          value={d}
          mode="date"
          is24Hour={false}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          themeVariant={t.dark ? 'dark' : 'light'}
          onChange={onPicked}
        />
      )}
      {Platform.OS === 'ios' && show === 'date' && <Btn kind="soft" title="Done" onPress={() => setShow(null)} />}
    </View>
  );
}

/** The time sheet is loaded when first needed (it uses this file's Sheet and Btn). */
function TimeSheetLazy(props) {
  const TimeSheet = require('./TimeSheet').default;
  return <TimeSheet {...props} />;
}

export function TimeField({ label, value, onChange }) {
  const t = useTheme();
  const [show, setShow] = React.useState(false);
  const [h, m] = String(value || '09:00').split(':').map(Number);
  const d = new Date(); d.setHours(h || 0, m || 0, 0, 0);
  // The iOS style: a white rounded row, the title at the left and the time as a grey pill (blue text) at the right.
  if (t.ios) {
    const k = t.iosTok;
    return (
      <View style={{ marginBottom: 12, flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: k.rowMin, paddingVertical: 6, paddingHorizontal: 16, ...panel(t) }}>
          {!!label && <Text numberOfLines={2} style={{ flex: 1, color: k.label, fontSize: t.fs(k.rowText) }}>{label}</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel={`${label ? `${label}, ` : ''}${value || tr('Select Time')}`} onPress={() => setShow(true)}
            style={({ pressed }) => ({ minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, backgroundColor: k.fill, opacity: pressed ? 0.6 : 1, ...(label ? null : { flex: 1 }) })}>
            <Text style={{ color: value ? k.blue : k.secondary, fontSize: t.fs(k.rowText) }}>{value || tr('Select Time')}</Text>
          </Pressable>
        </View>
        {show && <TimeSheetLazy visible value={String(value || '09:00')} title={label || 'Select time'} onChange={onChange} onClose={() => setShow(false)} />}
      </View>
    );
  }
  return (
    <View style={{ marginBottom: 12, flex: 1 }}>
      {!!label && <Small style={{ marginBottom: 5 }}>{label}</Small>}
      <Pressable accessibilityRole="button" onPress={() => setShow(true)} style={{
        ...glassField(t, { radius: t.radius - 8 }), paddingHorizontal: 12, paddingVertical: 11,
      }}>
        <Text style={{ color: value ? t.text : t.textDim, fontSize: t.fs(15) }}>{value || tr('Select Time')}</Text>
      </Pressable>
      {show && <TimeSheetLazy visible value={String(value || '09:00')} title={label || 'Select time'} onChange={onChange} onClose={() => setShow(false)} />}
    </View>
  );
}

export function Segmented({ options, value, onChange, style }) {
  const t = useTheme();
  // The iOS style: the grey track with a white thumb under the chosen segment, label-colour text (src/iosKit.js IosSegmented).
  if (t.ios) {
    const k = t.iosTok;
    return (
      <View accessibilityRole="radiogroup" style={[{ flexDirection: 'row', backgroundColor: k.fill, borderRadius: 9, padding: 2 }, style]}>
        {options.map((o) => {
          const key = typeof o === 'string' ? o : o.key;
          const label = tr(typeof o === 'string' ? o : o.label);
          const on = value === key;
          return (
            <Pressable key={key} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ selected: on, checked: on }} onPress={() => onChange(key)} hitSlop={{ top: 6, bottom: 6 }}
              style={{ flex: (typeof o === 'object' && o.flex) || 1, minHeight: k.segHeight + 4, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: on ? k.segThumb : 'transparent' }}>
              <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: k.label, fontSize: t.fs(13), fontWeight: on ? '600' : '500', textAlign: 'center' }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    // A clear glass track sunk into the page (segTrack: even padding all round); the selected segment a piece of
    // coloured glass exactly the track's inner height, its corners nested in the track's, its glow kept inside.
    <View style={[segTrack(t), style]}>
      {options.map((o) => {
        const key = typeof o === 'string' ? o : o.key;
        const label = tr(typeof o === 'string' ? o : o.label);
        const on = value === key;
        const pill = segPill(t, on);
        return (
          <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={key} onPress={() => onChange(key)} style={{
            // Optional per-option weight, so a long label can have more room
            // than a short one instead of every segment being equal.
            flex: (typeof o === 'object' && o.flex) || 1,
            paddingVertical: 6, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', ...pill,
          }}>
            {on && <ColourGlass radius={pill.borderRadius} />}
            {/* Up to two lines (Telugu and Hindi labels run long), shrunk a little before any "…": every segment grows
                to the tallest, so the label always stays inside its glass. */}
            <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: on ? BRAND.white : t.text, fontWeight: on ? '700' : '500', fontSize: t.fs(12.5), lineHeight: t.fs(16), textAlign: 'center' }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function MonthNav({ monthKeyValue, onChange, label }) {
  const t = useTheme();
  return (
    <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
      <Pressable accessibilityLabel={tr('Previous')} accessibilityRole="button" onPress={() => onChange(-1)} hitSlop={14} style={{ padding: 6, ...(t.ios ? { minWidth: 44, alignItems: 'center' } : null) }}>
        <Text style={{ color: t.ios ? t.iosTok.blue : t.accentText, fontSize: t.fs(t.ios ? 26 : 20) }}>‹</Text>
      </Pressable>
      <Text style={{ color: t.text, fontWeight: '700', fontSize: t.fs(16), flexShrink: 1, textAlign: 'center' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
      <Pressable accessibilityLabel={tr('Next')} accessibilityRole="button" onPress={() => onChange(1)} hitSlop={14} style={{ padding: 6, ...(t.ios ? { minWidth: 44, alignItems: 'center' } : null) }}>
        <Text style={{ color: t.ios ? t.iosTok.blue : t.accentText, fontSize: t.fs(t.ios ? 26 : 20) }}>›</Text>
      </Pressable>
    </Row>
  );
}

export function Pill({ label, tone, onPress }) {
  const t = useTheme();
  const Wrap = onPress ? Pressable : View;
  // The iOS style: the tone as its system colour on a pale fill of itself, no border.
  if (t.ios) {
    const c = iosTone(t, tone || t.accent);
    return (
      <Wrap onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: iosTint(t, c, 0.15) }}>
        <Text numberOfLines={1} style={{ color: c, fontSize: t.fs(12), fontWeight: '600' }}>{tr(label)}</Text>
      </Wrap>
    );
  }
  return (
    <Wrap onPress={onPress} style={{
      paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999,
      backgroundColor: (tone || t.accent) + '22', borderWidth: 1.5, borderColor: (tone || t.accent) + '55',
    }}>
      <Text numberOfLines={1} style={{ color: tone || t.accent, fontSize: t.fs(10.5), fontWeight: '700' }}>{tr(label)}</Text>
    </Wrap>
  );
}
/* ---------- ringtone picker ---------- */

import { RINGTONES, ringtoneLabel, previewRingtone, stopPreview } from './ringtones';

/**
 * Field that opens a list of ringtones, each auditionable before choosing.
 * Used by Settings (the default alert tones).
 */
export function RingtonePicker({ label = 'Ringtone', value = 'default', onChange, compact }) {
  const t = useTheme();
  const [open, setOpen] = React.useState(false);
  const [playing, setPlaying] = React.useState(null);

  React.useEffect(() => () => { stopPreview(); }, []);

  const play = async (id) => {
    if (playing === id) { await stopPreview(); setPlaying(null); return; }
    setPlaying(id);
    const ok = await previewRingtone(id);
    if (!ok) setPlaying(null);
  };

  const close = async () => { await stopPreview(); setPlaying(null); setOpen(false); };

  return (
    <View style={{ marginBottom: compact ? 0 : 12 }}>
      {!!label && <Small style={{ marginBottom: 5 }}>{label}</Small>}
      <Pressable accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={{
          ...glassField(t, { radius: t.radius - 8 }), paddingHorizontal: 12, paddingVertical: 11,
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        }}
      >
        <Text style={{ color: t.text, fontSize: t.fs(15) }}>{ringtoneLabel(value)}</Text>
        <Text style={{ color: t.textDim, fontSize: t.fs(13) }}>Change</Text>
      </Pressable>

      <Sheet visible={open} onClose={close} title="Choose a ringtone">
        <View>
          {RINGTONES.map((r) => {
            const selected = r.id === value;
            return (
              <Row key={r.id} style={{ alignItems: 'center', marginBottom: 8 }}>
                <Pressable accessibilityRole="button"
                  onPress={() => { onChange?.(r.id); }}
                  style={{
                    flex: 1, flexDirection: 'row', alignItems: 'center',
                    ...glassField(t, { radius: t.radius - 8, focused: selected }),
                    paddingHorizontal: 12, paddingVertical: 12,
                  }}
                >
                  <View style={{
                    width: 18, height: 18, borderRadius: 9, marginRight: 10,
                    borderWidth: 2, borderColor: selected ? t.accent : t.border,
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    {selected && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.accent }} />}
                  </View>
                  <Text style={{ color: t.text, fontSize: t.fs(15), fontWeight: selected ? '600' : '400' }}>{r.label}</Text>
                </Pressable>
                {!!r.asset && (
                  <Pressable accessibilityRole="button"
                    onPress={() => play(r.id)}
                    style={{
                      width: 46, paddingVertical: 12, alignItems: 'center',
                      ...glassPill(t, { radius: t.radius - 8 }),
                    }}
                  >
                    <Text style={{ fontSize: t.fs(15) }}>{playing === r.id ? '■' : '▶'}</Text>
                  </Pressable>
                )}
              </Row>
            );
          })}
          <Small style={{ marginTop: 6 }}>
            Android locks a sound to its notification channel, so the first alert after a change
            creates a fresh channel. If a tone ever stops applying, clear the app's notification
            categories in system settings and pick it again.
          </Small>
          <Btn style={{ marginTop: 14 }} title="Done" onPress={close} />
        </View>
      </Sheet>
    </View>
  );
}

/* ---------- option picker: the one dropdown for the whole app ---------- */

import { useStore as useStoreForPicker } from './store';

const ACCOUNT_KINDS = ['bank', 'credit card', 'cash', 'wallet'];

/**
 * Replaces every dropdown and chip-selector in the app.
 *
 * Options come from a source in optionSources.js, which points at exactly one
 * list in the database. Typing a name that does not exist offers to create
 * it; the new option is saved immediately and appears in every picker that
 * uses the same source. Each row can be deleted in place, with a warning that
 * says how many records use it.
 *
 * @param source   an entry from SOURCES, or fixedSource(...)
 * @param multi    select several (tags)
 * @param allowAny show an "Any" row that clears the value (filters)
 */
export function OptionPicker({
  label, value, onChange, source, multi = false, allowAny = false,
  placeholder = 'Select', anyLabel = 'Any', compact = false, editChip = false, fieldLabel = false,
}) {
  const t = useTheme();
  const { data, update } = useStoreForPicker();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [kind, setKind] = React.useState('bank');
  const [editing, setEditing] = React.useState(false);     // iOS Edit mode: delete buttons on the rows

  const options = React.useMemo(() => (source ? source.read(data) : []), [source, data]);
  const selected = multi ? (Array.isArray(value) ? value : []) : value;
  const labelOf = (v) => options.find((o) => o.value === v)?.label ?? v;

  const q = query.trim().toLowerCase();
  // Matched on the name as well as the label: a label may carry a symbol the stored name does not ("🥛 Milk"),
  // and typing the plain name must find the existing one, not offer to add a duplicate.
  const named = (o) => [String(o.label).toLowerCase(), String(o.value ?? '').toLowerCase()];
  const visible = q ? options.filter((o) => named(o).some((n) => n.includes(q))) : options;
  const exact = options.some((o) => named(o).includes(q));
  const canCreate = !!q && !exact && !source?.fixed;

  const close = () => { setOpen(false); setQuery(''); setEditing(false); };

  const pick = (v) => {
    if (multi) {
      const has = selected.includes(v);
      onChange?.(has ? selected.filter((x) => x !== v) : [...selected, v]);
    } else {
      onChange?.(v);
      close();
    }
  };

  /** Enter: select the exact match if there is one, otherwise create it. */
  const submit = () => {
    if (!q) return;
    const match = options.find((o) => named(o).includes(q));
    if (match) { setQuery(''); pick(match.value); return; }
    if (canCreate) { create(); return; }
    if (visible.length === 1) { setQuery(''); pick(visible[0].value); }
  };

  const create = () => {
    const name = query.trim();
    const extra = source.id === 'account' ? { kind } : {};
    const probe = source.add(data, name, extra);
    if (probe.error) { alertTr('Cannot add', probe.error); return; }
    const fixed = source.id === 'account' ? { ...extra, id: probe.value } : extra;
    update((db) => source.add(db, name, fixed).db);
    setQuery('');
    pick(probe.value);
  };

  const remove = (o) => {
    const used = source.usage ? source.usage(data, o.value) : 0;
    const probe = source.remove(data, o.value);
    if (probe.error) { alertTr('Cannot delete', probe.error); return; }
    alertTr(
      trf('Delete "{name}"?', { name: o.label }),
      used
        ? trf(used > 1 ? '{n} existing records use it. They keep "{name}" - it just stops being offered here.' : '{n} existing record uses it. It keeps "{name}" - it just stops being offered here.', { n: used, name: o.label })
        : 'It will be removed from this list everywhere in the app.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: () => {
            update((db) => source.remove(db, o.value).db);
            if (multi && selected.includes(o.value)) onChange?.(selected.filter((x) => x !== o.value));
            if (!multi && selected === o.value) onChange?.(null);
          },
        },
      ],
    );
  };

  const shown = multi
    ? (selected.length ? selected.map(labelOf).join(', ') : '')
    : (selected != null && selected !== '' ? labelOf(selected) : '');
  const anySelected = multi ? !selected.length : selected == null || selected === '';
  const openPicker = (edit = false) => { setEditing(edit); setOpen(true); };

  const row = (key, content, { onPress, checked, first, tone, onDelete, italic } = {}) => (
    <Pressable accessibilityRole="button"
      key={key}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingLeft: 14, backgroundColor: pressed ? t.glass.press : 'transparent' })}
    >
      {editing && onDelete && (
        <Pressable accessibilityRole="button" onPress={onDelete} hitSlop={8} accessibilityLabel={`Delete ${content}`} style={{ marginRight: 10 }}>
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.ios ? t.iosTok.red : t.danger, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 10, height: 2.2, borderRadius: 1, backgroundColor: BRAND.white }} />
          </View>
        </Pressable>
      )}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: t.ios ? t.iosTok.rowMin : 46, paddingRight: 14, borderTopWidth: first ? 0 : (t.ios ? t.iosTok.sepWidth : 1), borderTopColor: t.glass.line }}>
        <Text numberOfLines={2} style={{ flex: 1, color: t.ios && tone ? t.iosTok.blue : tone || t.text, fontSize: t.fs(t.ios ? 17 : 16.5), fontStyle: italic ? 'italic' : 'normal' }}>{content}</Text>
        {checked && <Text style={{ color: t.ios ? t.iosTok.blue : t.accentText, fontSize: t.fs(17), fontWeight: '700', marginLeft: 8 }}>✓</Text>}
      </View>
    </Pressable>
  );

  return (
    <View style={{ marginBottom: compact ? 0 : 12 }}>
      {!!label && !fieldLabel && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
          <Small>{label}</Small>
          {editChip && !source?.fixed && (
            <Pressable accessibilityRole="button" onPress={() => openPicker(true)} hitSlop={6} style={{ backgroundColor: t.accent + '22', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ color: t.accentText, fontWeight: '800', fontSize: t.fs(12) }}>Edit</Text>
            </Pressable>
          )}
        </View>
      )}
      <PickerButton text={shown || tr(allowAny ? anyLabel : placeholder)} dim={!shown} onPress={() => openPicker(false)} label={fieldLabel ? label : undefined} />

      <Sheet visible={open} onClose={close} title={label ? label.charAt(0) + label.slice(1).toLowerCase() : source?.title || 'Select'}>
        <View>
          {/* iOS search bar: type and press Enter - an exact match is selected, a new name is created. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', ...glassField(t, { radius: 19 }), ...(t.ios ? { backgroundColor: t.iosTok.fill, borderWidth: 0, borderRadius: t.iosTok.searchRadius } : null), paddingHorizontal: 12, height: 40 }}>
              <Text style={{ color: t.textDim, marginRight: 6, fontSize: t.fs(14) }}>🔍</Text>
              <TextInput keyboardAppearance={keyboardLook()}
                accessibilityLabel={tr(source?.fixed ? 'Search' : 'Search or add new')}
                value={query}
                onChangeText={setQuery}
                placeholder={source?.fixed ? 'Search' : 'Search or add new'}
                placeholderTextColor={t.textDim}
                autoCapitalize="words"
                returnKeyType="done"
                blurOnSubmit={false}
                onSubmitEditing={submit}
                style={{ flex: 1, color: t.text, fontSize: t.fs(16), paddingVertical: 0 }}
              />
              {!!query && <Pressable accessibilityLabel={tr('Clear')} accessibilityRole="button" onPress={() => setQuery('')} hitSlop={8}><Text style={{ color: t.textDim, fontSize: t.fs(14) }}>✕</Text></Pressable>}
            </View>
            {!source?.fixed && !!options.length && (
              <Pressable accessibilityRole="button" onPress={() => setEditing((e) => !e)} hitSlop={8}>
                <Text style={{ color: t.ios ? t.iosTok.blue : t.accentText, fontSize: t.fs(16), fontWeight: editing ? '700' : '400' }}>{editing ? 'Done' : 'Edit'}</Text>
              </Pressable>
            )}
          </View>

          {canCreate && source.id === 'account' && (
            <Row style={{ flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {ACCOUNT_KINDS.map((k) => (
                <Pressable accessibilityRole="button"
                  key={k}
                  onPress={() => setKind(k)}
                  style={{ paddingHorizontal: 12, paddingVertical: 6, ...(kind === k ? colourGlassBox(t) : glassPill(t)) }}
                >
                  {kind === k && <ColourGlass />}
                  <Text style={{ color: kind === k ? BRAND.white : t.text, fontSize: t.fs(12), textTransform: 'capitalize' }}>{k}</Text>
                </Pressable>
              ))}
            </Row>
          )}

          <View style={{ ...glassBox(t, { radius: 16, flat: true }), overflow: 'hidden' }}>
            {canCreate && row('__create', `+ Add "${query.trim()}"`, { onPress: create, first: true, tone: t.accent })}
            {allowAny && !q && row('__any', anyLabel, { onPress: () => { onChange?.(multi ? [] : null); close(); }, checked: anySelected, first: !canCreate, italic: true })}
            {visible.map((o, i) => {
              const on = multi ? selected.includes(o.value) : selected === o.value;
              return row(String(o.value), `${o.label}${o.kind ? `  ·  ${o.kind}` : ''}`, {
                onPress: editing ? undefined : () => pick(o.value),
                checked: on && !editing,
                first: i === 0 && !canCreate && !(allowAny && !q),
                onDelete: source?.fixed ? undefined : () => remove(o),
              });
            })}
            {!options.length && !q && (
              <Small style={{ textAlign: 'center', paddingVertical: 16 }}>
                {source?.fixed ? 'Nothing to choose.' : 'Nothing here yet. Type a name above to add the first one.'}
              </Small>
            )}
            {!!options.length && !visible.length && !canCreate && (
              <Small style={{ textAlign: 'center', paddingVertical: 16 }}>No match.</Small>
            )}
          </View>
          {editing && <Small style={{ marginTop: 8, marginLeft: 4 }}>Tap ⊖ to remove an option. Records that use it keep their value.</Small>}

          {multi && <Btn style={{ marginTop: 12 }} title={`Done${selected.length ? ` (${selected.length})` : ''}`} onPress={close} />}
        </View>
      </Sheet>
    </View>
  );
}

/** iOS pop-up button: the current value, then the up/down chevron. Used by every drop-down. */
function PickerButton({ text, dim, onPress, style, label }) {
  const t = useTheme();
  if (t.ios) return <IosPickerButton text={text} dim={dim} onPress={onPress} style={style} label={label} />;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label ? `${label}: ${text}` : undefined}
      style={({ pressed }) => [{
        ...glassField(t, { radius: label ? 16 : 14 }), paddingHorizontal: 12, minHeight: label ? 54 : 44,
        flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.7 : 1,
      }, style]}
    >
      {label ? (
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.textDim, fontSize: t.fs(11), fontWeight: '600' }} numberOfLines={1}>{label}</Text>
          <Text numberOfLines={1} style={{ color: dim ? t.textDim : t.text, fontSize: t.fs(15), marginTop: 1 }}>{text}</Text>
        </View>
      ) : <Text numberOfLines={2} style={{ color: dim ? t.textDim : t.text, fontSize: t.fs(15.5), flex: 1 }}>{text}</Text>}
      <Svg width={12} height={18} viewBox="0 0 12 18" style={{ marginLeft: 8 }}>
        <Path d="M2.5 6.5 6 3l3.5 3.5M2.5 11.5 6 15l3.5-3.5" stroke={t.accent} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
    </Pressable>
  );
}

/** The iOS look of PickerButton: a white rounded row, the title at the left (when it has one), the value in grey at the right, then a chevron. */
function IosPickerButton({ text, dim, onPress, style, label }) {
  const t = useTheme();
  const k = t.iosTok;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label ? `${label}: ${text}` : undefined}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', minHeight: k.rowMin, paddingHorizontal: 16, paddingVertical: 6, backgroundColor: pressed ? k.pressed : k.group, borderRadius: k.radius }, style]}>
      {!!label && <Text numberOfLines={2} style={{ color: k.label, fontSize: t.fs(k.rowText), flexShrink: 1, maxWidth: '55%', marginRight: 12 }}>{label}</Text>}
      <Text numberOfLines={2} style={{ flex: 1, color: dim ? k.secondary : (label ? k.secondary : k.label), fontSize: t.fs(k.valueText), textAlign: label ? 'right' : 'left' }}>{text}</Text>
      <Text style={{ color: k.chevron, fontSize: t.fs(26), marginLeft: 8, marginTop: -2 }}>›</Text>
    </Pressable>
  );
}

/* ---------- large time tile ---------- */

/** A big, tappable time for editors where the time is the whole point. */
export function TimeTile({ caption, icon, value, onChange, tone }) {
  const t = useTheme();
  const [show, setShow] = React.useState(false);
  const [h, m] = String(value || '09:00').split(':').map(Number);
  const d = new Date(); d.setHours(h || 0, m || 0, 0, 0);
  const shown = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const c = t.ios ? iosTone(t, tone || t.accent) : tone || t.accent;
  return (
    <View style={{ flex: 1 }}>
      <Pressable accessibilityRole="button"
        onPress={() => setShow(true)}
        style={{
          ...glassBox(t, { radius: t.radius - 4, flat: true }), backgroundColor: t.ios ? t.iosTok.group : tintGlass(t, blend(c, 0.12, t.surface)),
          paddingVertical: 16, paddingHorizontal: 14, alignItems: 'center',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {hasUiIcon(icon) ? <UiGlyph name={icon} size={t.fs(14)} color={c} /> : null}
          <Text style={{ fontSize: t.fs(11), fontWeight: t.ios ? '600' : '800', color: c, letterSpacing: t.ios ? 0.5 : 1, flexShrink: 1 }}>{hasUiIcon(icon) || !icon ? '' : `${icon} `}{tr(caption)}</Text>
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: t.fs(26), fontWeight: t.ios ? '600' : '800', color: t.text, marginTop: 6 }}>
          {shown}
        </Text>
        <Text style={{ fontSize: t.fs(11), color: t.textDim, marginTop: 2 }}>{tr('tap to change')}</Text>
      </Pressable>
      {show && <TimeSheetLazy visible value={`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`} title={caption || 'Select time'} onChange={onChange} onClose={() => setShow(false)} />}
    </View>
  );
}

/* ---------- swipeable tabs ---------- */

import { tabAfterSwipe, isHorizontalDrag } from './swipe';
import { panel } from './panelStyle';

/**
 * Wraps a tabbed screen so a left/right swipe changes tab. Tapping the tabs
 * keeps working exactly as before - this only adds the gesture.
 *
 * Only a clearly horizontal drag is claimed (see swipe.js), so vertical
 * scrolling is untouched, and a child that scrolls sideways natively keeps
 * its own gesture.
 */
export function SwipeTabs({ tabs, value, onChange, children, style }) {
  const valueRef = React.useRef(value);
  const changeRef = React.useRef(onChange);
  valueRef.current = value;
  changeRef.current = onChange;

  const slide = React.useRef(new Animated.Value(0)).current;
  const prev = React.useRef(tabs.indexOf(value));
  React.useEffect(() => {
    const i = tabs.indexOf(value);
    if (prev.current !== i && prev.current >= 0 && i >= 0) {
      slide.setValue(i > prev.current ? 28 : -28);
      Animated.timing(slide, { toValue: 0, duration: 170, useNativeDriver: true }).start();
    }
    prev.current = i;
  }, [value]);

  const key = tabs.join('|');
  const responder = React.useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => isHorizontalDrag(g.dx, g.dy),
    onPanResponderTerminationRequest: () => true,
    onPanResponderRelease: (_, g) => {
      const next = tabAfterSwipe(tabs, valueRef.current, g.dx, g.dy, g.vx);
      if (next) changeRef.current?.(next);
    },
  }), [key]);

  return (
    <Animated.View {...responder.panHandlers} style={[{ transform: [{ translateX: slide }] }, style]}>
      {children}
    </Animated.View>
  );
}


/* ---------- motion helpers ---------- */

let phoneReduceCache = false;
AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { phoneReduceCache = !!v; }).catch(quiet('ui'));
/** The reduce-motion answer every animation below uses: the phone's switch, unless Settings > Look and feel > Animations is 'Always show animations'. */
const reduceNow = () => effectiveReduce(phoneReduceCache);
// The setting can be switched while the app is open: follow it, so every animation below respects it at once.
try { AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => { phoneReduceCache = !!v; }); } catch { /* an older runtime without the event */ }

/**
 * A press spring: the pressed thing dips and bounces back. `to` is how small it gets (0.96 for a button, 0.985 for a
 * big card). With reduced motion it only dims, it does not move.
 */
export function usePressSpring(to = 0.98) {
  const scale = React.useRef(new Animated.Value(1)).current;
  const onPressIn = React.useCallback(() => {
    if (reduceNow()) return;
    const p = pressParams(to);
    // Smooth mode: a quick dip to 0.98 with no spring; otherwise the spring below.
    if (!p.spring) Animated.timing(scale, { toValue: p.to, duration: p.inMs, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    else Animated.spring(scale, { toValue: p.to, speed: 60, bounciness: 0, useNativeDriver: true }).start();
  }, [scale, to]);
  const onPressOut = React.useCallback(() => {
    if (reduceNow()) return;
    const p = pressParams(to);
    if (!p.spring) Animated.timing(scale, { toValue: 1, duration: p.outMs, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    else Animated.spring(scale, { toValue: 1, ...softSpring(24, 9), useNativeDriver: true }).start();
  }, [scale, to]);
  return { scale, onPressIn, onPressOut };
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A bar that springs up from the foot of the screen with a message and one action (Undo). Mount it with `message`
 * set to show it; it leaves by itself after `seconds`. Give it to Screen as `overlay`.
 */
export function UndoBar({ message, actionLabel = 'Undo', onAction, onDone, seconds = 6, above = 0 }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const y = React.useRef(new Animated.Value(120)).current;
  React.useEffect(() => {
    if (!message) return undefined;
    if (reduceNow()) y.setValue(0); else { y.setValue(120); settle(y, 0, { ...softSpring(14, 9), ms: 260 }).start(); }
    const timer = setTimeout(() => {
      if (reduceNow()) { onDone?.(); return; }
      Animated.timing(y, { toValue: 120, duration: 200, useNativeDriver: true }).start(() => onDone?.());
    }, seconds * 1000);
    return () => clearTimeout(timer);
  }, [message]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!message) return null;
  return (
    <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: Math.max(insets.bottom, 8) + 8 + above, transform: [{ translateY: y }] }}>
      <View style={t.ios
        // The iOS style: a rounded banner in the inverse of the page (dark on light, light on dark), no shadow, the action in system blue.
        ? { flexDirection: 'row', alignItems: 'center', backgroundColor: t.iosTok.label, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16, minHeight: 48 }
        : { flexDirection: 'row', alignItems: 'center', backgroundColor: t.text, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16, elevation: 8, ...t.shadow }}>
        <Text style={{ flex: 1, color: t.ios ? t.iosTok.bg : t.bg, fontSize: t.fs(t.ios ? 15 : 14.5) }}>{tr(message)}</Text>
        {!!onAction && (
          <Pressable onPress={() => { onAction(); onDone?.(); }} hitSlop={10} accessibilityRole="button">
            <Text style={{ color: t.ios ? t.iosTok.blue : t.accentText, fontWeight: t.ios ? '600' : '800', fontSize: t.fs(t.ios ? 15 : 14.5), marginLeft: 16 }}>{tr(actionLabel)}</Text>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

/** Fades its children in while rising into place; `delay` staggers a list. Skipped when the phone asks for reduced motion. */
export function FadeInUp({ children, delay = 0, distance = 18, duration = 420, style }) {
  // Long staggers (a list of 20 cards) are capped; in smooth mode the wait is at most 90 ms, the rise short and nothing grows (fadeParams).
  const f = React.useRef(fadeParams({ delay, distance, duration })).current;
  const v = React.useRef(new Animated.Value(reduceNow() ? 1 : 0)).current;
  React.useEffect(() => {
    if (reduceNow()) return undefined;
    const a = Animated.timing(v, { toValue: 1, duration: f.duration, delay: f.wait, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View
      style={[style, {
        // Never fully invisible: if the phone is busy and the fade is late, the content is still there to read and tap.
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [f.from, 1] }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [f.distance, 0] }) },
          ...(f.grow ? [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] : []),
        ],
      }]}
    >
      {children}
    </Animated.View>
  );
}

/** A number that counts up (or down) to its value instead of jumping. */
export function AnimatedNumber({ value, style, duration = 700, decimals = 0, format }) {
  const target = Number(value) || 0;
  const f = 10 ** decimals;
  // Smooth mode (like reduced motion) shows the number at once: counting up re-renders the text on every frame, on the JS thread.
  const still = reduceNow() || isSmooth();
  const v = React.useRef(new Animated.Value(still ? target : 0)).current;
  const [shown, setShown] = React.useState(still ? target : 0);
  React.useEffect(() => {
    const id = v.addListener(({ value: x }) => setShown(Math.round(x * f) / f));
    if (reduceNow() || isSmooth()) { v.setValue(target); setShown(target); return () => v.removeListener(id); }
    const a = Animated.timing(v, { toValue: target, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => { a.stop(); v.removeListener(id); };
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Text style={style}>{format ? format(shown) : decimals ? shown.toFixed(decimals) : shown}</Text>;
}

/**
 * iOS grouped section: a title, a rounded block of rows, an optional footnote.
 * With `collapsible` the block is one header - a marker, the title, how many options it holds and an arrow - and
 * tapping it opens the options right below it (tap again to close), so a long page reads as a short list of groups.
 */
/** Settings turns this on: sections become the phone's own style (grey title above a plain white card, no icons). */
export const FlatCtx = React.createContext(false);

/** A group's glass panel. Its shadow is on an outer view; the inner one clips the rows (pressed highlight) to the corners. */
function Panel({ children }) {
  const t = useTheme();
  return (
    <View style={{ borderRadius: 22, boxShadow: t.glass.shadow }}>
      <View style={{ ...glassBox(t, { radius: 22, flat: true }), overflow: 'hidden' }}><Sheen radius={22} />{children}</View>
    </View>
  );
}

export function Group({ title: rawTitle, footer, children, tone, collapsible = false, defaultOpen = false }) {
  const t = useTheme();
  const title = tr(rawTitle);
  const flat = React.useContext(FlatCtx);
  const [open, setOpen] = React.useState(!collapsible || defaultOpen);
  const k = tone && isDark(tone) ? 0.45 : 1;
  const marker = !!tone && (
    <View style={{ width: collapsible ? 30 : 22, height: collapsible ? 30 : 22, borderRadius: collapsible ? 15 : 11, backgroundColor: blend(tone, 0.3 * (k < 1 ? 0.5 : 1), t.surface), alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: collapsible ? 10 : 8, height: collapsible ? 10 : 8, borderRadius: 5, backgroundColor: tone }} />
    </View>
  );

  // The iOS style (t.ios): a Settings-style list (FlatCtx) is the iOS grouped list (src/iosChrome.js), so a page that still uses Group / Item turns iOS too.
  if (t.ios && flat && flat !== 'color') return <IosCard title={title} footer={footer}>{children}</IosCard>;
  // ...and so does any other plain (not collapsible) group: the same iOS grouped card.
  if (t.ios && !flat && !collapsible) return <IosCard title={title} footer={footer}>{children}</IosCard>;

  if (flat === 'color') {
    // ColorOS (OPPO) grouped list: a quiet heading in normal case, one big rounded card, a small note under it.
    return (
      <View style={{ marginBottom: 14 }}>
        {!!title && <Text style={{ color: t.textDim, fontSize: t.fs(13), marginLeft: 16, marginBottom: 6 }}>{title}</Text>}
        <View><Panel>{children}</Panel></View>
        {!!footer && <Text style={{ color: t.textDim, fontSize: t.fs(12.5), lineHeight: t.fs(18), marginHorizontal: 16, marginTop: 7 }}>{trChildren(footer)}</Text>}
      </View>
    );
  }

  if (flat) {
    // iOS grouped list: a small upper-case heading, a white card with 10pt corners, a small footnote under it.
    return (
      <View style={{ marginBottom: 24 }}>
        {!!title && <Text style={{ color: t.textDim, fontSize: t.fs(13), textTransform: 'uppercase', marginLeft: 16, marginBottom: 6 }}>{title}</Text>}
        <View><Panel>{children}</Panel></View>
        {!!footer && <Text style={{ color: t.textDim, fontSize: t.fs(13), lineHeight: t.fs(18), marginHorizontal: 16, marginTop: 7 }}>{trChildren(footer)}</Text>}
      </View>
    );
  }

  if (collapsible) {
    const n = React.Children.toArray(children).length;
    return (
      <View style={{ marginBottom: 12 }}>
        <Panel>
          <Pressable
            onPress={() => setOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={`${title}, ${n} option${n === 1 ? '' : 's'}`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14, backgroundColor: pressed ? t.glass.press : 'transparent' })}
          >
            {marker}
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.text, fontSize: t.fs(16.5), fontWeight: '800' }}>{title}</Text>
              <Text style={{ color: t.textDim, fontSize: t.fs(12), marginTop: 1 }}>{n} option{n === 1 ? '' : 's'}</Text>
            </View>
            <Text style={{ color: t.textDim, fontSize: t.fs(20), transform: [{ rotate: open ? '90deg' : '0deg' }] }}>›</Text>
          </Pressable>
          {open && <View style={{ borderTopWidth: 1, borderTopColor: t.glass.line }}>{children}</View>}
        </Panel>
        {open && !!footer && <Text style={{ color: t.textDim, fontSize: t.fs(12.5), lineHeight: t.fs(17), marginHorizontal: 4, marginTop: 7 }}>{trChildren(footer)}</Text>}
      </View>
    );
  }

  return (
    <View style={{ marginBottom: 22 }}>
      {!!title && (
        <Row style={{ alignItems: 'center', gap: 8, marginLeft: 4, marginBottom: 8 }}>
          {marker}
          <Text style={{ color: tone ? t.text : t.textDim, fontSize: t.fs(tone ? 15 : 13), fontWeight: tone ? '800' : '400', textTransform: tone ? 'none' : 'uppercase', flexShrink: 1 }}>{title}</Text>
        </Row>
      )}
      <Panel>{children}</Panel>
      {!!footer && <Text style={{ color: t.textDim, fontSize: t.fs(12.5), lineHeight: t.fs(17), marginHorizontal: 4, marginTop: 7 }}>{trChildren(footer)}</Text>}
    </View>
  );
}

/**
 * One row: icon tile, label, then a value and chevron, a switch, or both a
 * value and nothing else. `last` removes the divider under the final row of a group.
 */
export function Item({ icon, color, tile, label: rawLabel, sub, subColor, value, valueColor, onPress, right, last, destructive, chevron = true }) {
  const t = useTheme();
  const flatCtx = React.useContext(FlatCtx);
  const co = flatCtx === 'color';
  const flat = !!flatCtx;
  const label = tr(rawLabel);
  const tappable = !!onPress;
  if (t.ios && flat && !co) {
    return (
      <IosRowView title={label} subtitle={sub} subtitleColor={subColor} value={value} valueColor={valueColor} icon={React.isValidElement(icon) ? undefined : icon} iconBg={tintFor(t, color)}
        onPress={onPress} chevron={tappable && chevron && !right} right={right} last={last} destructive={destructive} />
    );
  }
  // ...and a plain (not Settings-style) row without a drawn-element icon: the same iOS row.
  if (t.ios && !co && !flat && !React.isValidElement(icon)) {
    return (
      <IosRowView title={label} subtitle={sub} subtitleColor={subColor} value={value} valueColor={valueColor} icon={React.isValidElement(icon) ? undefined : icon} iconBg={tintFor(t, color)}
        onPress={onPress} chevron={tappable && chevron && !right} right={right} last={last} destructive={destructive} />
    );
  }
  if (co) {
    // ColorOS: a round pastel bubble, a 16pt title with a small grey line under it, a light arrow, an inset hairline.
    return (
      <Pressable accessibilityRole="button" onPress={onPress} disabled={!tappable} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingLeft: 16, minHeight: 58, backgroundColor: pressed && tappable ? t.glass.press : 'transparent' })}>
        {!!icon && React.isValidElement(icon) && <View style={{ marginRight: 14 }}>{icon}</View>}
        {!!icon && !React.isValidElement(icon) && (hasUiIcon(icon) ? <View style={{ marginRight: 14 }}><UiIcon name={icon} size={38} tone={color || t.accent} /></View> : (
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: blend(color || t.accent, 0.2, t.surface), alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
            <Text style={{ fontSize: t.fs(18) }}>{icon}</Text>
          </View>
        ))}
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 58, borderBottomWidth: last ? 0 : 1, borderBottomColor: t.glass.line, paddingVertical: 9, paddingRight: 16 }}>
          <View style={{ flex: 1, flexShrink: 1, minWidth: 120, paddingRight: 8 }}>
            <Text style={{ color: destructive ? t.danger : t.text, fontSize: t.fs(16.5), fontWeight: '500' }}>{label}</Text>
            {!!sub && <Text numberOfLines={3} style={{ color: subColor || t.textDim, fontSize: t.fs(12.5), marginTop: 2 }}>{tr(sub)}</Text>}
          </View>
          {value != null && <Text numberOfLines={1} style={{ color: valueColor || t.textDim, fontSize: t.fs(14.5), flexShrink: 1, maxWidth: '50%' }}>{value}</Text>}
          {right}
          {tappable && chevron && !right && <Text style={{ color: t.textDim, fontSize: t.fs(22), marginLeft: 6, marginTop: -2, opacity: 0.5 }}>›</Text>}
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable accessibilityRole="button"
      onPress={onPress}
      disabled={!tappable}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingLeft: flat ? 16 : 14, paddingRight: flat ? 0 : 12, minHeight: flat ? 44 : 48, backgroundColor: pressed && tappable ? t.glass.press : 'transparent' })}
    >
      {!!icon && flat && !!tile && (
        // iOS settings tile: a solid rounded square with the glyph on it.
        <View style={{ width: 30, height: 30, borderRadius: 7, backgroundColor: color || t.accent, alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
          {hasUiIcon(icon) ? <UiGlyph name={icon} size={18} color={BRAND.white} /> : <Text style={{ fontSize: t.fs(17) }}>{icon}</Text>}
        </View>
      )}
      {!!icon && !flat && (
        // A round pastel bubble: the row's colour at a very pale strength, so the rows are soft, not a rainbow.
        <View style={{ marginRight: 12 }}><GradTile icon={icon} from={blend(color || t.accent, 0.5, t.surface)} to={color || t.accent} size={40} radius={13} fontSize={t.fs(18)} /></View>
      )}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: flat ? 44 : 48, borderBottomWidth: last ? 0 : 1, borderBottomColor: t.glass.line, paddingVertical: flat ? 10 : 8, paddingRight: flat ? 16 : 0 }}>
        <View style={{ flex: 1, flexShrink: 1, minWidth: 120, paddingRight: 8 }}>
          <Text style={{ color: destructive ? t.danger : t.text, fontSize: t.fs(17) }}>{label}</Text>
          {!!sub && <Text numberOfLines={3} style={{ color: subColor || t.textDim, fontSize: t.fs(13), marginTop: 2 }}>{tr(sub)}</Text>}
        </View>
        {value != null && <Text numberOfLines={1} style={{ color: valueColor || t.textDim, fontSize: t.fs(flat ? 17 : 16), flexShrink: 1, maxWidth: '50%' }}>{value}</Text>}
        {right}
        {tappable && chevron && !right && <Text style={{ color: t.textDim, fontSize: t.fs(flat ? 26 : 22), marginLeft: flat ? 8 : 6, marginTop: -2, opacity: flat ? 0.6 : 1 }}>›</Text>}
      </View>
    </Pressable>
  );
}

/**
 * The soft look of a screen's top "hero" card: a faintly tinted card with a thin border, dark text, and
 * pale tiles inside - no saturated gradient. Used by the big summary cards so the whole app stays light.
 */
export function heroInk(t, tone) {
  const c = tone || t.accent;
  return {
    text: t.text, dim: t.textDim,
    tile: blend(c, 0.08, t.surface), chip: blend(c, 0.14, t.surface), track: t.border,
    good: t.ok, warn: t.warn, bad: t.danger,
    card: { ...glassBox(t, { radius: t.radius }), backgroundColor: tintGlass(t, blend(c, 0.06, t.surface)) },
  };
}

/** A choice list inside a sheet, with a tick on the current one (iOS style). */
export function Choices({ options, value, onChange }) {
  const t = useTheme();
  // The iOS style: a grouped tick list, 46 high rows with 0.5 pt separators, a blue check.
  if (t.ios) {
    const k = t.iosTok;
    return (
      <View style={{ ...panel(t), overflow: 'hidden' }}>
        {options.map(([key, label, sub], i) => {
          const on = String(value) === String(key);
          return (
            <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={String(key)} onPress={() => onChange(key)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: k.rowMin, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: i ? k.sepWidth : 0, borderTopColor: k.sep, backgroundColor: pressed ? k.pressed : k.group })}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: k.label, fontSize: t.fs(k.rowText) }}>{tr(label)}</Text>
                {!!sub && <Text style={{ color: k.secondary, fontSize: t.fs(k.subText) }}>{tr(sub)}</Text>}
              </View>
              {on && <Text style={{ color: k.blue, fontSize: t.fs(18), fontWeight: '700' }}>✓</Text>}
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <View style={{ ...glassBox(t, { radius: 16, flat: true }), overflow: 'hidden' }}>
      {options.map(([key, label, sub], i) => (
        <Pressable accessibilityRole="button" key={String(key)} onPress={() => onChange(key)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderTopColor: t.glass.line, backgroundColor: pressed ? t.glass.press : 'transparent' })}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.text, fontSize: t.fs(16) }}>{tr(label)}</Text>
            {!!sub && <Text style={{ color: t.textDim, fontSize: t.fs(12) }}>{tr(sub)}</Text>}
          </View>
          {String(value) === String(key) && <Text style={{ color: t.accentText, fontSize: t.fs(18), fontWeight: '700' }}>✓</Text>}
        </Pressable>
      ))}
    </View>
  );
}
