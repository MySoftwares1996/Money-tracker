/**
 * The iOS style kit: the pieces a screen is built from to look like the iOS Settings app, in light and dark. Wave 1 (Settings) uses
 * them all; every other screen can adopt them one at a time. They are theme-aware: when `t.ios` is on (Settings > Look and feel >
 * Style = iOS, the default) they draw the iOS look from `t.iosTok` (IOS in src/themeData.js); when it is off (Clean or Gradient
 * bento) each one draws the app's existing component instead (Group / Item / Segmented / Btn / SearchBox ...), so a screen written
 * with the kit looks exactly as it did before for people on the other styles. Nothing here has a colour of its own.
 *
 * USING THE KIT IN A SCREEN (what wave 2 does for each screen)
 *   <IosPage title="Settings" search={{ value, onChange, count }}>        replaces <Screen> + <PageHeader>
 *     <IosGroup title="Backup" footer="Small grey note under the group">
 *       <IosRow icon="cloud" tint="blue" title="Backup and restore" value="Today" onPress={...} />     a link row (chevron)
 *       <IosRow title="Smooth and soft mode" switchValue={on} onSwitch={setOn} />                      a switch row
 *       <IosRow title="Telugu" tick={lang === 'te'} onPress={() => setLang('te')} />                   a choice row (tick)
 *       <IosRow title="Delete everything" destructive onPress={...} />                                  red title
 *     </IosGroup>
 *     <IosSegmented options={[['dark','Dark'],['light','Light']]} value={v} onChange={setV} accessibilityLabel="Theme" />
 *     <IosButton title="Save" onPress={...} />   <IosButton kind="plain" title="Cancel" />   <IosButton kind="destructive" ... />
 *   </IosPage>
 *
 * IosPage       props: title (large 34 sp title; 28 sp when `detail`), detail (a page inside a page: 28 sp title and a "‹ backLabel"
 *               button when it is not inside a SheetFrame), backLabel, onBack, search { value, onChange, count, placeholder }, right
 *               (node beside the title), scrollTopKey, classicTitle (false: draw no title when t.ios is off, as before), and the
 *               <Screen> props it passes on (bottomBar, overlay, refreshControl, scroll ...). Content is inset 16 from the screen edge.
 *               Inside a SheetFrame the top bar (src/iosChrome.js IosNavBar) already has the back button and, for a route that is not in
 *               OWN_TITLE, the title: pass `title` only on a route that draws its own (OWN_TITLE) so it is not shown twice. A page
 *               that steps back inside itself calls useScreenActions({ back: fn, backLabel: 'Settings' }) (src/screenBar.js).
 * IosGroup      props: title (small upper-case header), footer (note below; a string), children = IosRow (or any element; fragments
 *               and false are skipped). Rounded 12, white (dark: near-black), no border or shadow; the last row has no separator.
 * IosRow        props: title, subtitle, subtitleColor, value (right, grey), valueColor, avatar (initials in a 58 dp circle: a profile row), icon (a src/uiIcons.js name or an emoji),
 *               tint ('blue' green orange red purple pink teal indigo gray yellow: the icon square colour), onPress, chevron (default:
 *               shown for onPress rows), switchValue + onSwitch (switch row, the whole row toggles), tick (true/false: choice row, a
 *               blue ✓ when true), destructive, right (node), disabled, a11y { label, hint }. Rows are at least 46 dp tall.
 * IosSwitch     props: value, onValueChange, accessibilityLabel (required), disabled. role "switch", green when on, white knob.
 * IosSegmented  props: options [[key, label]] or [{ key, label }] (2 to 4), value, onChange, accessibilityLabel. role radiogroup / radio.
 * IosButton     props: title, onPress, kind 'filled' (blue glass capsule, default) | 'plain' (clear glass) | 'destructive' (clear glass, red text), icon,
 *               disabled, style, accessibilityLabel. At least 48 dp tall.
 * IosSearchBar  props: value, onChange, count, placeholder. A rounded grey field with a magnifier and a clear button.
 * IosBadge      props: label (or count), tone 'red' (default) | 'blue' | 'gray'. A small pill, e.g. for a count.
 * useIos()      { on, k }: whether the iOS style is on and its tokens, for a screen that needs a colour of its own (k.blue, k.secondary ...).
 * The bottom tab bar and the top bar of a page route are drawn by BottomTabs (src/ui.js) and SheetFrame (src/SheetFrame.js) for you.
 */
import React from 'react';
import { View, Text, Pressable, TextInput } from 'react-native';
import { useTheme, BRAND, BENTO, keyboardLook } from './theme';
import { tr } from './i18n';
import { Screen, PageHeader, Group, Item, Btn } from './ui';
import { SearchBox } from './settingsPartsUI';
import { GlassSwitch } from './glass';
import { SheetCtx } from './sheetCtx';
import { UiGlyph } from './uiIcons';
import { Chip as KitChip } from './kit/Chip';
import { GlassButton } from './kit/Glass';
import { IosCard, IosRowView, IosSwitch as IosSwitchView, tintFor } from './iosChrome';

export { IosSwitchView };

/** Whether the iOS style is on, and its tokens (colours and sizes). */
export function useIos() {
  const t = useTheme();
  return { on: !!t.ios, k: t.iosTok };
}

const LastCtx = React.createContext(false);
/** Wrap a row that has more below it in the same cell (actions under it): it draws no line of its own. */
export const NoLine = ({ children }) => <LastCtx.Provider value>{children}</LastCtx.Provider>;

/** The rows of a group: fragments opened up, false / null left out. */
const flat = (children) => React.Children.toArray(children).flatMap((c) => (React.isValidElement(c) && c.type === React.Fragment ? flat(c.props.children) : [c]));

/** The theme colour a tint stands for when the iOS style is off (the existing look keeps its own palette). */
const classicTint = (t, tint) => ({ blue: t.accent, green: t.ok, orange: t.warn, red: t.danger, purple: t.purple, pink: t.pink, teal: t.teal, indigo: t.indigo, gray: t.textDim, yellow: t.warn }[tint] || t.accent);

/** A page: replaces Screen + PageHeader. See the header comment for the props. */
export function IosPage({ title, subtitle, compactTitle = false, detail = false, backLabel, onBack, search, right, scrollTopKey, classicTitle = true, children, ...screen }) {
  const t = useTheme();
  const sheet = React.useContext(SheetCtx);
  const k = t.iosTok;
  const back = !!onBack && !!backLabel;
  if (!t.ios) {
    return (
      <Screen headerless scrollTopKey={scrollTopKey} {...screen}>
        {!!search && <View style={{ paddingBottom: 12 }}><SearchBox value={search.value} onChange={search.onChange} count={search.count || 0} /></View>}
        {detail && back && (
          <View style={{ marginBottom: 6 }}>
            <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={`${tr('Back')}: ${tr(backLabel)}`} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' }}>
              <Text style={{ color: t.accentText, fontSize: t.fs(30), marginTop: -4, marginRight: 4 }}>‹</Text>
              <Text style={{ color: t.accentText, fontSize: t.fs(15), fontWeight: '600' }}>{tr(backLabel)}</Text>
            </Pressable>
          </View>
        )}
        {!!title && (detail || classicTitle) && <PageHeader title={title} right={right} style={detail ? { marginBottom: 0, marginTop: 2 } : undefined} />}
        {children}
      </Screen>
    );
  }
  return (
    <Screen headerless padded={false} scrollTopKey={scrollTopKey} {...screen}>
      <View style={{ paddingHorizontal: k.inset, paddingTop: 4 }}>
        {detail && back && !sheet && (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={`${tr('Back')}: ${tr(backLabel)}`} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 44 }}>
            <UiGlyph name="chevronLeft" size={24} color={k.blue} />
            <Text style={{ color: k.blue, fontSize: t.fs(k.navTitle), marginLeft: 2 }}>{tr(backLabel)}</Text>
          </Pressable>
        )}
        {(!!title || !!right) && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: compactTitle ? 4 : 8 }}>
            <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
              style={{ flex: 1, minWidth: 0, color: t.chat && !detail ? k.blue : k.label, fontSize: t.fs(compactTitle ? 26 : detail ? k.detailTitle : k.largeTitle), fontWeight: '700', letterSpacing: 0.3, lineHeight: t.fs((compactTitle ? 26 : detail ? k.detailTitle : k.largeTitle) + 6) }}>{tr(title || '')}{!!subtitle && <Text style={{ color: k.secondary, fontSize: t.fs(13), fontWeight: '400' }}>{`  ·  ${subtitle}`}</Text>}</Text>
            {right}
          </View>
        )}
        {!!search && <View style={{ marginBottom: 16 }}><IosSearchBar {...search} /></View>}
        {children}
      </View>
    </Screen>
  );
}

/** A rounded group of rows with an optional header and footnote. */
export function IosGroup({ title, footer, children, style }) {
  const t = useTheme();
  const list = flat(children);
  const body = list.map((c, i) => <LastCtx.Provider key={c.key == null ? i : c.key} value={i === list.length - 1}>{c}</LastCtx.Provider>);
  if (!t.ios) return <Group title={title || ''} footer={footer}>{body}</Group>;
  return <IosCard title={title} footer={footer} style={style}>{body}</IosCard>;
}

/** One row of a group. See the header comment for the props. */
export function IosRow({ title, subtitle, subtitleLines, subtitleColor, value, valueColor, icon, avatar, avatarImage, tint = 'blue', onPress, chevron, switchValue, onSwitch, tick, destructive, right, disabled, a11y, compact, solidIcon }) {
  const t = useTheme();
  const last = React.useContext(LastCtx);
  const isSwitch = switchValue !== undefined;
  if (!t.ios) {
    const isTick = tick !== undefined;
    const accessory = isSwitch
      ? <GlassSwitch accessibilityLabel={tr(title)} value={!!switchValue} onValueChange={onSwitch} disabled={disabled} trackColor={{ false: t.border, true: t.accent }} />
      : isTick ? (tick ? <Text style={{ color: t.accentText, fontSize: t.fs(18), fontWeight: '700' }}>✓</Text> : null) : right;
    return (
      <Item icon={avatar ? undefined : icon} color={classicTint(t, tint)} label={title} sub={subtitle} subColor={subtitleColor} value={value} valueColor={valueColor}
        onPress={isSwitch || disabled ? undefined : onPress} right={accessory || undefined} last={last} destructive={destructive}
        chevron={chevron !== undefined ? chevron : !isTick} />
    );
  }
  return (
    <IosRowView title={title} subtitle={subtitle} subtitleLines={subtitleLines} subtitleColor={subtitleColor} value={value} valueColor={valueColor} icon={icon} avatar={avatar} avatarImage={avatarImage} iconBg={tintFor(t, tint)}
      onPress={onPress} chevron={chevron} switchValue={switchValue} onSwitch={onSwitch} tick={tick} destructive={destructive} right={right} last={last} disabled={disabled} a11y={a11y} compact={compact} solidIcon={solidIcon} />
  );
}

/** The switch on its own (a row of your own making). iOS look when t.ios, the existing switch otherwise. */
export function IosSwitch({ value, onValueChange, accessibilityLabel, disabled }) {
  const t = useTheme();
  if (!t.ios) return <GlassSwitch accessibilityLabel={accessibilityLabel} value={!!value} onValueChange={onValueChange} disabled={disabled} trackColor={{ false: t.border, true: t.accent }} />;
  return <IosSwitchView value={value} onValueChange={onValueChange} accessibilityLabel={accessibilityLabel} disabled={disabled} />;
}

/** A segmented control of 2 to 4 options. */
/**
 * A choice between a few options. Owner's rule: every such choice is a row of SMALL CHIPS (src/kit/Chip.js: 30 pt, 13 pt text, the chosen one
 * filled system blue), never a big segmented bar - in every look. The name and props stay, so every screen that used the bar follows.
 */
export function IosSegmented({ options, value, onChange, accessibilityLabel, style, oneLine }) {
  const opts = options.map((o) => (Array.isArray(o) ? { key: o[0], label: o[1] } : o));
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel ? tr(accessibilityLabel) : undefined}
      style={[{ flexDirection: 'row', flexWrap: oneLine ? 'nowrap' : 'wrap', gap: oneLine ? 4 : 6 }, style]}>
      {opts.map((o) => <KitChip key={o.key} label={o.label} selected={value === o.key} small={!!oneLine} onPress={() => onChange(o.key)} />)}
    </View>
  );
}

/** A button: 'filled' (blue pill), 'plain' (blue text) or 'destructive' (red text). */
export function IosButton({ title, onPress, kind = 'filled', icon, disabled, style, accessibilityLabel, small }) {
  const t = useTheme();
  const k = t.iosTok;
  if (!t.ios) return <Btn title={title} onPress={onPress} kind={kind === 'filled' ? 'primary' : kind === 'destructive' ? 'danger' : 'ghost'} icon={icon} disabled={disabled} style={style} />;
  // iOS 27: every button is a glass capsule. filled = the blue glass, plain = clear glass, destructive = clear glass with red text.
  if (!t.bento) return <GlassButton title={title} onPress={onPress} kind={kind === 'filled' ? 'prominent' : kind === 'destructive' ? 'destructive' : 'glass'} small={small} icon={icon} disabled={disabled} style={style} accessibilityLabel={accessibilityLabel} />;
  const filled = kind === 'filled';
  const colour = filled ? k.onBlue : kind === 'destructive' ? k.red : k.blue;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || tr(title)} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [{ minHeight: k.button || 44, paddingHorizontal: 20, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: filled ? BENTO.pill.bg : 'transparent', opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }, style]}>
      {!!icon && <UiGlyph name={icon} size={t.fs(18)} color={colour} />}
      <Text numberOfLines={1} style={{ color: colour, fontSize: t.fs(k.rowText), fontWeight: filled ? '600' : '400', flexShrink: 1 }}>{tr(title)}</Text>
    </Pressable>
  );
}

/** The search field: a rounded grey field with a magnifier. */
export function IosSearchBar({ value, onChange, count = 0, placeholder }) {
  const t = useTheme();
  const k = t.iosTok;
  if (!t.ios) return <SearchBox value={value} onChange={onChange} count={count} />;
  const on = !!String(value || '').trim();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, backgroundColor: k.fill, borderRadius: k.searchRadius, paddingHorizontal: 8 }}>
      <UiGlyph name="search" size={18} color={k.secondary} />
      <TextInput accessibilityLabel={tr('Search')} keyboardAppearance={keyboardLook()} value={value} onChangeText={onChange} placeholder={tr(placeholder || 'Search')} placeholderTextColor={k.secondary}
        returnKeyType="search" style={{ flex: 1, color: k.label, fontSize: t.fs(k.rowText), paddingVertical: 8, marginLeft: 6 }} />
      {on && <Text style={{ color: k.secondary, fontSize: t.fs(13), marginRight: 6 }}>{count} {tr(count === 1 ? 'result' : 'results')}</Text>}
      {on && (
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Clear search')} onPress={() => onChange('')} hitSlop={13}
          style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: k.secondary, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: k.group, fontSize: t.fs(11), fontWeight: '800' }}>✕</Text>
        </Pressable>
      )}
    </View>
  );
}

/** A small count / status pill. */
export function IosBadge({ label, count, tone = 'red' }) {
  const t = useTheme();
  const k = t.iosTok;
  const text = label != null ? String(label) : count != null ? (count > 99 ? '99+' : String(count)) : '';
  const bg = t.ios ? { red: k.red, blue: k.blue, gray: k.icons.gray }[tone] : { red: t.danger, blue: t.accent, gray: t.textDim }[tone];
  if (!text) return null;
  return (
    <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: bg || k.red }}>
      <Text style={{ color: BRAND.white, fontSize: t.fs(13), fontWeight: '600' }}>{tr(text)}</Text>
    </View>
  );
}
