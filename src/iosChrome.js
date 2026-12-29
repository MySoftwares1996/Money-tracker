/**
 * The iOS style's chrome (Settings > Look and feel > Style = iOS, `t.ios`): the bottom tab bar and the bar at the top of a page.
 * Kept apart from src/iosKit.js (the rows, groups and buttons inside a page) because src/ui.js and src/SheetFrame.js draw these
 * and so cannot import the kit, which imports src/ui.js. Colours and sizes come from `t.iosTok` (IOS in src/themeData.js).
 *
 *   IosTabBar  the bottom tabs: a flat bar with a 0.5 pt top line, the icon over a 10 sp name, the current tab in system blue
 *              (no pill behind it). BottomTabs in src/ui.js draws it when t.ios; same props as BottomTabs.
 *   IosCard / IosRowView / IosSwitch  the bare pieces of a grouped list (the card, one row, the switch). src/iosKit.js wraps them as
 *              IosGroup / IosRow / IosSwitch for screens, and src/ui.js uses them so the old Group / Item rows of a Settings-style
 *              list (FlatCtx) turn iOS by themselves when t.ios.
 *   IosNavBar  the bar at the top of a page route: "‹ previous page" at the left (blue), the title centred (17 sp semibold) and
 *              text buttons at the right ("+ Add", "Done"). SheetFrame draws it for every page route when t.ios.
 */
import React from 'react';
import { View, Text, Pressable, Animated, Image, LayoutAnimation, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openJump } from './shell/jump';
import { useTheme, BRAND } from './theme';
import { tr, trChildren } from './i18n';
import { isSmooth } from './smoothMode';
import LiveTabIcon from './LiveTabIcon';
import { UiGlyph, hasUiIcon } from './uiIcons';
import { dockMetrics, glassBox, Sheen } from './glass';
import { useBlurOn, BlurFill } from './blurSafe';
import { LinearGradient } from 'expo-linear-gradient';
import { blend } from './colour';
import { PressScale } from './iosMotion';
import { panel } from './panelStyle';
import SoftPress from './kit/SoftPress';
import { SWITCH } from './kit/glassMotionCore';
import { GlassCircle } from './kit/Glass';

/** The bottom tab bar in the iOS look. tabs: [{ key, label, icon }]; badges: { [key]: number }; same as BottomTabs. */
export function IosTabBar({ tabs, value, onChange, badges = {}, look = null }) {
  const t = useTheme();
  const k = t.iosTok;
  const insets = useSafeAreaInsets();
  // As tall as the glass dock at this text size, so the room pages leave for a tab bar (useDockTop) stays right.
  const m = dockMetrics(t.fs);
  // The iOS look (iOS 26): the bar floats as a rounded glass capsule above the foot of the screen and the chosen tab sits on a lighter glass pill.
  // Clean and Bento keep the full-width flat bar.
  const liquid = !!t.glassy && t.flat === false;
  const blurOn = useBlurOn(t, 'dock');
  const frosted = liquid && blurOn;
  // The + (a tab with `center: true`) floats above the bar on the right, so the bar's whole width is for the tabs.
  const { width: screenW } = useWindowDimensions();
  const items = tabs.filter((x) => !x.center);
  const fab = tabs.find((x) => x.center);
  const barW = screenW - 28;
  const barH = Math.max(58, m.height - 10);
  const barBottom = Math.max(insets.bottom, 6) + 4;
  const hasSel = items.some((x) => x.key === value);
  // The chosen pill is as wide as its name needs (icon, gap, padding and the name at 13 pt), within 30-44% of the bar, so a long
  // name such as "Transactions" is never cut to "Transacti…" and the other icons keep at least 44 points each.
  const selLabel = tr((items.find((x) => x.key === value) || {}).label || '');
  const selNeed = Math.ceil(selLabel.length * t.fs(13) * 0.6) + 20 + 6 + 16 + 8;
  const selW = Math.min(Math.max(selNeed, Math.round(barW * 0.3)), Math.round(barW * 0.44), barW - 2 - 44 * Math.max(items.length - 1, 0));
  const otherW = hasSel ? (barW - 2 - selW) / Math.max(items.length - 1, 1) : (barW - 2) / Math.max(items.length, 1);   // exact widths, so the chosen pill always has room for its name
  const shownValue = React.useRef(value);
  if (shownValue.current !== value) { shownValue.current = value; try { LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity')); } catch { /* no animation is fine */ } }       // real blur behind the bar (Glass blur on, a build and a phone that can): the bar's own colour goes over it, see-through
  return (
    <>
    <View
      accessibilityRole="tablist"
      style={{
        // A floating pill at the foot of the screen in every iOS look (the glass look adds its rim and shadow).
        position: 'absolute', left: 14, right: 14, bottom: barBottom, height: barH, borderRadius: 34,
        flexDirection: 'row', alignItems: 'stretch', backgroundColor: frosted ? 'transparent' : k.bar, borderWidth: 1, borderColor: liquid ? t.glass.rim.top : k.sep,
        boxShadow: liquid ? t.glass.shadow : (k.dark ? '0 6px 18px rgba(0,0,0,0.5)' : '0 6px 18px rgba(0,0,0,0.12)'), overflow: 'visible',
      }}
    >
      {frosted && <BlurFill t={t} kind="dock" radius={34} fill={k.dark ? 'rgba(34,36,66,0.34)' : 'rgba(250,251,255,0.34)'} />}
      {liquid && <Sheen radius={34} height="55%" />}
      {items.map((x) => {
        const on = value === x.key;
        const badge = badges[x.key];
        const colour = on ? (look?.active || (t.chat ? k.pillInk : k.blue)) : k.secondary;
        // The chosen tab opens into a wide pill with its icon and name side by side; the others are the icon alone.
        return (
          <Pressable key={x.key} onPress={() => onChange(x.key)} onLongPress={x.key === '__dashboard' ? openJump : undefined} accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={`${tr(x.label)}${badge ? `, ${badge}` : ''}`} accessibilityHint={x.key === '__dashboard' ? tr('Hold to jump to another section') : undefined}
            style={{ width: on ? selW : otherW, alignItems: 'center', justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch', flex: 1, borderRadius: 26, gap: 6, paddingHorizontal: on ? 8 : 0, overflow: 'hidden', backgroundColor: on ? blend(colour, k.dark ? 0.22 : 0.13, k.bar) : 'transparent' }}>
              <LiveTabIcon name={x.icon || x.key} color={colour} size={k.tabIcon} on={on} />
              {on && <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.25} style={{ color: colour, fontSize: t.fs(13), fontWeight: '600', flexShrink: 1 }}>{tr(x.label)}</Text>}
            </View>
            {!!badge && (
              <View style={{ position: 'absolute', top: 6, right: '22%', minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: k.red }}>
                <Text style={{ color: k.onBlue, fontSize: t.fs(10), fontWeight: '700' }}>{badge > 99 ? '99+' : badge}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
    {!!fab && (
      <PressScale onPress={() => onChange(fab.key)} accessibilityLabel={tr(fab.label)} scaleTo={0.88} style={{ position: 'absolute', right: 18, bottom: barBottom + barH + 12 }}
        innerStyle={{ width: 56, height: 56, borderRadius: 28, backgroundColor: look?.center || k.blue, alignItems: 'center', justifyContent: 'center', elevation: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.25)' }}>
        <Text style={{ color: look?.centerInk || k.onBlue, fontSize: t.fs(32), marginTop: -2 }}>+</Text>
      </PressScale>
    )}
    </>
  );
}

/** One text button of the bar (blue; `bold` for Done; `plus` puts a + before the label). */
function NavButton({ x }) {
  const t = useTheme();
  const k = t.iosTok;
  const off = !!x.disabled;
  const label = tr(x.label);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={x.onPress} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      style={({ pressed }) => ({ minHeight: k.navHeight, flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%', opacity: off ? 0.4 : pressed ? 0.5 : 1 })}>
      {!!x.glyph && <UiGlyph name={x.glyph} size={20} color={k.blue} />}
      {!x.glyph && !!x.plus && <UiGlyph name="plus" size={18} color={k.blue} />}
      {!!label && !x.iconOnly && <Text numberOfLines={1} style={{ flexShrink: 1, color: k.blue, fontSize: t.fs(k.navTitle), fontWeight: x.bold ? '600' : '400' }}>{label}</Text>}
    </Pressable>
  );
}

/**
 * The bar at the top of a page. title: centred (leave empty on a page that draws its own large title). onBack + backLabel: the
 * "‹ label" button at the left (backLabel defaults to "Back"). right: [{ key, label, onPress, glyph?, plus?, bold?, disabled? }]
 * text buttons at the right, in order (`iconOnly`: the glyph alone, the label is only spoken). panHandlers: the swipe-down-to-close handlers of the sheet.
 */
export function IosNavBar({ title, onBack, backLabel, right = [], panHandlers, style }) {
  const t = useTheme();
  const k = t.iosTok;
  const back = backLabel ? tr(backLabel) : tr('Back');
  return (
    <View {...(panHandlers || null)} style={[{ flexDirection: 'row', alignItems: 'center', minHeight: k.navHeight, paddingHorizontal: 8, gap: 8 }, style]}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' }}>
        {!!onBack && (t.bento ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr('Back')} accessibilityHint={back === tr('Back') ? undefined : back} onPress={onBack} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={({ pressed }) => ({ minHeight: k.navHeight, flexDirection: 'row', alignItems: 'center', maxWidth: '100%', opacity: pressed ? 0.5 : 1 })}>
            <UiGlyph name="chevronLeft" size={24} color={k.blue} />
            <Text numberOfLines={1} style={{ flexShrink: 1, color: k.blue, fontSize: t.fs(k.navTitle), marginLeft: 2 }}>{back}</Text>
          </Pressable>
        ) : (
          // iOS 27: a round glass back button; where it goes back to is spoken as the hint.
          <View style={{ paddingLeft: 4 }}><GlassCircle glyph="chevronLeft" onPress={onBack} accessibilityLabel={tr('Back')} accessibilityHint={back === tr('Back') ? undefined : back} /></View>
        ))}
      </View>
      {!!title && <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, maxWidth: '46%', color: k.label, fontSize: t.fs(k.navTitle), fontWeight: '600', textAlign: 'center' }}>{title}</Text>}
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 14 }}>
        {right.map((x) => <NavButton key={x.key} x={x} />)}
      </View>
    </View>
  );
}

/** The iOS system colour a theme colour stands for on an icon square (the app's violet accent becomes system blue), else the colour itself. */
export function tintFor(t, colour) {
  const k = t.iosTok;
  if (!colour) return k.icons.blue;
  if (k.icons[colour]) return k.icons[colour];
  const map = [[t.accent, 'blue'], [t.accent2, 'teal'], [t.teal, 'teal'], [t.danger, 'red'], [t.ok, 'green'], [t.warn, 'orange'], [t.indigo, 'indigo'], [t.pink, 'pink'], [t.purple, 'purple'], [t.textDim, 'gray']];
  const hit = map.find(([c]) => c && c === colour);
  return hit ? k.icons[hit[1]] : colour;
}

/**
 * The iOS 27 switch: a wide flat track (64 x 28) with a pill-shaped knob (38 x 24), green when on. While a finger is on it the knob
 * grows into a clear glass lens and springs back on release (motion numbers in src/kit/glassMotionCore.js SWITCH).
 * `decorative` when the whole row is the control: the row then passes `pressed` so the lens shows under the finger anywhere on the row.
 */
export function IosSwitch({ value, onValueChange, accessibilityLabel, disabled, decorative, pressed }) {
  const t = useTheme();
  const k = t.iosTok;
  const still = isSmooth();
  const x = React.useRef(new Animated.Value(value ? 1 : 0)).current;
  const lens = React.useRef(new Animated.Value(0)).current;
  const [held, setHeld] = React.useState(false);
  const on = !!(pressed || held);
  React.useEffect(() => {
    if (still) { x.setValue(value ? 1 : 0); return undefined; }
    const a = Animated.spring(x, { toValue: value ? 1 : 0, tension: SWITCH.tension, friction: SWITCH.friction, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [value, x, still]);
  React.useEffect(() => {
    if (still) { lens.setValue(0); return undefined; }
    const a = on ? Animated.timing(lens, { toValue: 1, duration: SWITCH.lensMs, useNativeDriver: true }) : Animated.spring(lens, { toValue: 0, tension: SWITCH.tension, friction: SWITCH.friction, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [on, lens, still]);
  const kw = k.knobW || k.knob;
  const travel = k.switchW - kw - 4;
  const track = (
    <View style={{ width: k.switchW, height: k.switchH, borderRadius: k.switchH / 2, padding: 2, backgroundColor: value ? k.green : k.switchOff, opacity: disabled ? 0.5 : 1 }}>
      <Animated.View style={{ width: kw, height: k.knob, borderRadius: k.knob / 2, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, travel] }) }, { scaleX: lens.interpolate({ inputRange: [0, 1], outputRange: [1, SWITCH.LENS_X] }) }, { scaleY: lens.interpolate({ inputRange: [0, 1], outputRange: [1, SWITCH.LENS_Y] }) }],
        shadowColor: k.glassShadow, shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
        <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: k.knob / 2, backgroundColor: k.knobColor, opacity: lens.interpolate({ inputRange: [0, 1], outputRange: [1, SWITCH.LENS_FILL] }) }} />
        <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: k.knob / 2, borderWidth: 1, borderColor: k.glassRim || k.knobColor, backgroundColor: k.lens || 'transparent', opacity: lens }} />
      </Animated.View>
    </View>
  );
  if (decorative) return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{track}</View>;
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={accessibilityLabel} accessibilityState={{ checked: !!value, disabled: !!disabled }} disabled={disabled}
      onPressIn={() => setHeld(true)} onPressOut={() => setHeld(false)}
      onPress={() => onValueChange && onValueChange(!value)} hitSlop={{ top: 9, bottom: 9, left: 6, right: 6 }}>
      {track}
    </Pressable>
  );
}

/** The rounded group: an optional small upper-case header above, the white card (rows inside, clipped), an optional footnote below. */
export function IosCard({ title, footer, children, style }) {
  const t = useTheme();
  const k = t.iosTok;
  return (
    <View style={[{ marginBottom: k.softIcons ? 20 : 14 }, style]}>
      {!!title && <Text accessibilityRole="header" style={t.chat ? { color: k.blue, fontSize: t.fs(k.headerText), fontWeight: '600', marginLeft: k.inset, marginBottom: 5 } : { color: k.secondary, fontSize: t.fs(k.headerText), fontWeight: '600', letterSpacing: k.softIcons ? 0.1 : 0.7, textTransform: k.softIcons ? 'none' : 'uppercase', marginLeft: k.softIcons ? 4 : k.inset, marginBottom: k.softIcons ? 8 : 5 }}>{tr(title)}</Text>}   {/* Chat: a small green heading in the text's own case */}
      {k.cardShadow && t.flat !== false ? (
        <View style={panel(t)}><View style={{ borderRadius: k.radius, overflow: 'hidden' }}>{children}</View></View>
      ) : (
        <View style={[t.flat === false ? glassBox(t, { radius: 24 }) : { ...panel(t) }, { overflow: 'hidden' }]}>{!!t.glassy && t.flat === false && <Sheen radius={24} height={64} />}{children}</View>
      )}
      {!!footer && <Text style={{ color: k.secondary, fontSize: t.fs(12), lineHeight: t.fs(16), marginHorizontal: k.inset, marginTop: 5 }}>{trChildren(footer)}</Text>}
    </View>
  );
}

/**
 * One row of a card. Pass `onPress` for a tappable row, `switchValue` (with `onSwitch`) for a switch row, `tick` (true / false) for
 * a choice row, `destructive` for a red title. `icon` (a name from src/uiIcons.js, or an emoji) on a 30 x 30 square of `iconBg`
 * with a white glyph; the separator then starts after the icon (58), else at 16. `avatar` (initials) puts a 58 dp circle first and a larger title (a profile row). `last` hides the separator. `a11y` { label, hint }.
 */
export function IosRowView({ title, subtitle, subtitleLines = 3, subtitleColor, value, valueColor, icon, iconBg, avatar, avatarImage, onPress, chevron, switchValue, onSwitch, tick, destructive, right, last, disabled, a11y, switchLabel, compact, solidIcon }) {
  const t = useTheme();
  const k0 = t.iosTok;
  const k = solidIcon && k0.softIcons ? { ...k0, softIcons: false } : k0;   // solidIcon: the iOS Settings look, a white symbol on a coloured square
  const isSwitch = switchValue !== undefined;
  const isTick = tick !== undefined;
  const press = isSwitch ? (disabled ? undefined : () => onSwitch && onSwitch(!switchValue)) : onPress;
  const tappable = !!press && !disabled;
  const showChevron = chevron !== undefined ? chevron : (!!onPress && !isSwitch && !isTick && !right);
  const text = typeof title === 'string' ? tr(title) : title;
  const spoken = (a11y && a11y.label) || (typeof text === 'string' ? `${text}${value != null && value !== '' && typeof value === 'string' ? `, ${value}` : ''}${subtitle ? `, ${tr(subtitle)}` : ''}` : undefined);
  const body = (pressed) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: compact ? Math.min(k.rowMin, 42) : k.rowMin, paddingLeft: k.inset, paddingRight: k.inset, backgroundColor: 'transparent' }}>
      {!!avatar && (
        <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: iconBg || k.icons.gray, alignItems: 'center', justifyContent: 'center', marginRight: 14, marginVertical: 10, overflow: 'hidden' }}>
          {avatarImage ? <Image accessibilityIgnoresInvertColors source={{ uri: avatarImage }} style={{ width: 58, height: 58 }} /> : <Text style={{ color: k.onBlue, fontSize: t.fs(22), fontWeight: '600' }}>{avatar}</Text>}
        </View>
      )}
      {!!icon && !avatar && (
        <View style={{ width: k.icon, height: k.icon, borderRadius: k.iconRadius, backgroundColor: k.softIcons ? blend(iconBg || k.icons.blue, k.dark ? 0.24 : 0.13, k.group) : iconBg || k.icons.blue, alignItems: 'center', justifyContent: 'center', marginRight: 12, overflow: 'hidden' }}>
          {t.bento && <LinearGradient pointerEvents="none" colors={[blend(BRAND.white, 0.28, iconBg || k.icons.blue), iconBg || k.icons.blue]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />}
          {hasUiIcon(icon) ? <UiGlyph name={icon} size={k.glyph} color={k.softIcons ? iconBg || k.icons.blue : k.onBlue} /> : <Text style={{ fontSize: t.fs(k.softIcons ? 18 : 16) }}>{icon}</Text>}
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, paddingVertical: compact ? 5 : 9, paddingRight: 8 }}>
        <Text style={{ color: destructive ? k.red : k.label, fontSize: t.fs(avatar ? 20 : k.rowText), fontWeight: avatar ? '600' : k.softIcons ? '500' : '400' }}>{text}</Text>
        {!!subtitle && <Text numberOfLines={subtitleLines} style={{ color: subtitleColor || k.secondary, fontSize: t.fs(k.subText), marginTop: 2, lineHeight: t.fs(k.subText + 5) }}>{tr(subtitle)}</Text>}
      </View>
      {value != null && value !== '' && <Text numberOfLines={1} style={{ color: valueColor || k.secondary, fontSize: t.fs(k.valueText), flexShrink: 1, maxWidth: '50%', textAlign: 'right' }}>{value}</Text>}
      {isSwitch && <View style={{ marginLeft: 10 }}><IosSwitch decorative pressed={pressed} value={!!switchValue} /></View>}
      {right}
      {isTick && tick && <Text style={{ color: k.blue, fontSize: t.fs(20), fontWeight: '700' }}>✓</Text>}
      {showChevron && <Text style={{ color: k.chevron, fontSize: t.fs(22), fontWeight: '600', marginLeft: 6, marginTop: -2 }}>›</Text>}
      {!last && <View pointerEvents="none" style={{ position: 'absolute', left: icon || avatar ? k.sepInsetIcon : k.sepInset, right: 0, bottom: 0, height: k.sepWidth, backgroundColor: k.sep }} />}
    </View>
  );
  if (!press) return <View>{body(false)}</View>;
  return (
    <SoftPress onPress={press} disabled={disabled} scale={1} highlight={k.pressed} accessibilityRole={isSwitch ? 'switch' : 'button'} accessibilityLabel={spoken} accessibilityHint={a11y && a11y.hint}
      accessibilityState={isSwitch ? { checked: !!switchValue, disabled: !!disabled } : isTick ? { selected: !!tick, disabled: !!disabled } : { disabled: !!disabled }} hitSlop={{ top: 1, bottom: 1 }}>
      {({ pressed }) => body(pressed)}
    </SoftPress>
  );
}
