/**
 * The money and calculator screens' iOS pieces (wave 2: Investment, EPFO, Gold & Silver, Insurance, Net worth, the Interest
 * calculator, Loan EMI, Mutual fund, the Calculator). Everything here is built on the kit (src/iosKit.js) and its tokens
 * (`t.iosTok`); with the iOS style off (Clean / Gradient bento) each piece draws the app's existing component instead, so a
 * screen that imports these looks exactly as before for people on the other styles.
 *
 *   Card         a drop-in for ui.js Card: a flat white (dark: near-black) rounded card on the iOS page, the glass Card otherwise.
 *   MoneyPage    <Screen> + <PageHeader> (old) or the kit's <IosPage> (iOS; the title is drawn only on a route that draws its own).
 *   Block        a titled card: a small grey upper-case caption above a flat card (iOS) / a Card with a bold title (old).
 *   Hero         the flat summary card of a page: a grey caption, one large number in the label colour, a small status with an icon AND words.
 *   Stats        a row of small flat tiles (caption over a figure) inside a card: the iOS "widget" tiles.
 *   CalcField    a calculator input: its label, a stepper, the number and quick-pick chips (iOS: a row with a right-aligned number).
 *   PickChips    quick-pick chips (iOS: flat grey pills, the chosen one blue).
 *   TableHead    a grey header line of a table.
 */
import React from 'react';
import { View, Text, TextInput, Pressable, ScrollView } from 'react-native';
import { Screen, Card as GlassCard, PageHeader, Small, Row, Btn as ClassicBtn, Chips as ClassicChips } from './ui';
import { useTheme, keyboardLook } from './theme';
import { tr, trChildren } from './i18n';
import { IosPage, IosButton, IosGroup, IosRow, useIos } from './iosKit';
import { GlassSwitch } from './glass';
import { UiGlyph, hasUiIcon } from './uiIcons';
import { Chips, BigInput } from './InteractiveUI';
import { panel } from './panelStyle';
import { Chip, ChipRow } from './kit/Chip';

/** Drop-in for ui.js Card. iOS: flat, radius 12, no border or shadow, padding 16; a style may still set margins, padding or a colour. */
export function Card({ children, style, onPress, tone }) {
  const t = useTheme();
  if (!t.ios) return <GlassCard style={style} onPress={onPress} tone={tone}>{children}</GlassCard>;
  const k = t.iosTok;
  const base = [{ ...panel(t), padding: 16, overflow: 'hidden' }, style];
  if (onPress) return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [...base, { opacity: pressed ? 0.7 : 1 }]}>{children}</Pressable>;
  return <View style={base}>{children}</View>;
}

/**
 * A page: old = Screen + PageHeader (kicker, title, right); iOS = IosPage. A route that draws its own title (SheetFrame OWN_TITLE) passes
 * `own`: the title is then drawn by the page; any other route has its title in the top bar, so only `right` (an action) is kept.
 */
export function MoneyPage({ own = false, kicker, title, right, children, ...screen }) {
  const t = useTheme();
  if (!t.ios) {
    return (
      <Screen {...screen}>
        {!!title && <PageHeader kicker={kicker} title={title} right={right} />}
        {children}
      </Screen>
    );
  }
  return (
    <IosPage title={own ? title : undefined} right={own ? right : undefined} {...screen}>
      {!own && !!right && <View style={{ alignItems: 'flex-end', marginBottom: 8 }}>{right}</View>}
      {children}
    </IosPage>
  );
}

/**
 * A switch with its name and a short note, in a form or sheet. iOS: a one-row group (name, note, green switch); old: the name and note
 * on the left and the glass switch on the right, as before. `bold` the name's weight in the old path.
 */
export function SwitchRow({ title, sub, value, onValueChange, disabled, style }) {
  const t = useTheme();
  if (t.ios) {
    return (
      <View style={[{ marginBottom: 12 }, style]}>
        <IosGroup><IosRow title={title} subtitle={sub} switchValue={!!value} onSwitch={onValueChange} disabled={disabled} /></IosGroup>
      </View>
    );
  }
  return (
    <Row style={[{ alignItems: 'center', marginBottom: 10 }, style]}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={{ color: t.text, fontWeight: '700', fontSize: t.fs(14) }}>{tr(title)}</Text>
        {!!sub && <Small>{tr(sub)}</Small>}
      </View>
      <GlassSwitch accessibilityLabel={tr(title)} value={!!value} onValueChange={onValueChange} disabled={disabled} />
    </Row>
  );
}

/** A small grey upper-case caption above a group (iOS). */
export function Caption({ children, style }) {
  const t = useTheme();
  const k = t.iosTok;
  return <Text accessibilityRole="header" style={[{ color: k.secondary, fontSize: t.fs(k.headerText), textTransform: 'uppercase', marginLeft: k.inset, marginBottom: 7 }, style]}>{trChildren(children)}</Text>;
}

/** A titled card. iOS: caption above, flat card below. Old: a Card with a bold title inside (`size` its font size). */
export function Block({ title, emoji, size = 16, children, style, gap = 8 }) {
  const t = useTheme();
  if (!t.ios) {
    return (
      <GlassCard style={style}>
        {!!title && <Text accessibilityRole="header" style={{ color: t.text, fontWeight: '800', fontSize: t.fs(size), marginBottom: gap }}>{emoji ? `${emoji} ` : ''}{tr(title)}</Text>}
        {children}
      </GlassCard>
    );
  }
  return (
    <View style={[{ marginBottom: 16 }, style]}>
      {!!title && <Caption>{title}</Caption>}
      <Card>{children}</Card>
    </View>
  );
}

/**
 * The flat summary card: grey caption, one large number in the label colour, a small status (icon and words) and, below, anything else.
 * tone: 'ok' | 'bad' | 'warn' | 'plain' colours only the status line (never the number, unless `bad` and `valueTone`).
 */
export function Hero({ label, value, valueBad, sub, status, tone = 'plain', icon, a11y, right, children, style }) {
  const t = useTheme();
  const k = t.iosTok;
  const col = tone === 'ok' ? k.green : tone === 'bad' ? k.red : tone === 'warn' ? k.icons.orange : k.secondary;
  const glyph = icon || (tone === 'ok' ? 'check' : tone === 'plain' ? 'info' : 'warning');
  return (
    <View style={[{ ...panel(t), padding: 16, marginBottom: 16 }, style]}>
      <View accessible={!!a11y} accessibilityLabel={a11y} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {!!label && <Text style={{ color: k.secondary, fontSize: t.fs(k.subText), fontWeight: '500' }}>{tr(label)}</Text>}
          {value != null && value !== '' && (
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: valueBad ? k.red : k.label, fontSize: t.fs(40), fontWeight: '700', letterSpacing: -0.5, marginTop: 2 }}>{value}</Text>
          )}
          {!!sub && <Text style={{ color: k.secondary, fontSize: t.fs(k.subText), marginTop: 2 }}>{sub}</Text>}
          {!!status && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
              <UiGlyph name={glyph} size={t.fs(16)} color={col} />
              <Text accessibilityLiveRegion="polite" style={{ flexShrink: 1, color: col, fontSize: t.fs(k.subText), fontWeight: '600' }}>{status}</Text>
            </View>
          )}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

/** A row of small flat tiles: [{ label, value, color? }]. */
export function Stats({ items, style }) {
  const t = useTheme();
  const k = t.iosTok;
  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }, style]}>
      {items.map((it, i) => (
        // The small-chip look: one capsule, "Interest  ₹12,400".
        <View key={i} accessible accessibilityLabel={`${tr(it.label)}: ${it.value}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', minHeight: 34, paddingHorizontal: 12, borderRadius: 999, backgroundColor: k.fill }}>
          <Text numberOfLines={1} style={{ flexShrink: 1, color: k.secondary, fontSize: t.fs(13) }}>{tr(it.label)}</Text>
          <Text numberOfLines={1} style={{ flexShrink: 0, color: it.color || k.label, fontWeight: '700', fontSize: t.fs(14) }}>{it.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** Quick-pick chips. Old: the app's Chips. iOS: flat grey pills, the chosen one system blue. */
export function PickChips({ items, isOn, onPick, text }) {
  const t = useTheme();
  if (!t.ios) return <Chips items={items} isOn={isOn} onPick={onPick} text={text} />;
  const k = t.iosTok;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 8 }} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
      {items.map((it, i) => {
        const on = isOn(it);
        return (
          <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onPick(it)}
            style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 999, backgroundColor: on ? k.blue : k.fill, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: on ? k.onBlue : k.label, fontSize: t.fs(14), fontWeight: on ? '600' : '400' }}>{trChildren(text(it))}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * A calculator input with its quick picks. Old: the small label, BigInput (with − and +) and Chips, exactly as before. iOS: a row (label left,
 * the number right-aligned, a − / + stepper) and the chips under it.
 */
export function CalcField({ label, first = false, value, onChangeText, onStep, prefix, suffix, chips }) {
  const t = useTheme();
  if (!t.ios) {
    return (
      <View>
        {!!label && <Small style={first ? { marginBottom: 4 } : { marginTop: 12, marginBottom: 4 }}>{label}</Small>}
        <BigInput value={value} onChangeText={onChangeText} prefix={prefix} suffix={suffix} onStep={onStep} />
        {chips}
      </View>
    );
  }
  const k = t.iosTok;
  return (
    <View style={{ marginTop: first ? 0 : 14 }}>
      {!!label && <Text style={{ color: k.secondary, fontSize: t.fs(k.headerText), marginBottom: 6 }}>{label}</Text>}
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: 12, borderRadius: 10, backgroundColor: k.fill }}>
        {!!prefix && <Text style={{ color: k.secondary, fontSize: t.fs(k.rowText) }}>{prefix}</Text>}
        <TextInput keyboardAppearance={keyboardLook()} accessibilityLabel={[prefix, suffix].filter(Boolean).join(' ') || tr('Amount')} value={value} onChangeText={onChangeText}
          keyboardType="decimal-pad" selectTextOnFocus placeholderTextColor={k.secondary}
          style={{ flex: 1, minWidth: 60, color: k.label, fontSize: t.fs(k.rowText), paddingVertical: 10, paddingHorizontal: 4 }} />
        {!!suffix && <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(15), marginRight: 4, flexShrink: 1 }}>{suffix}</Text>}
        <IosStep sign="−" onPress={() => onStep(-1)} />
        <View style={{ width: StyleHair, height: 20, backgroundColor: k.sep }} />
        <IosStep sign="+" onPress={() => onStep(1)} />
      </View>
      {chips}
    </View>
  );
}
const StyleHair = 0.5;

/** The − / + of the stepper: repeats while held, like the app's Step. */
function IosStep({ sign, onPress }) {
  const t = useTheme();
  const timer = React.useRef(null);
  const stop = () => { clearInterval(timer.current); timer.current = null; };
  React.useEffect(() => stop, []);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={sign === '+' ? 'More' : 'Less'} onPress={onPress} onLongPress={() => { timer.current = setInterval(onPress, 90); }} onPressOut={stop} delayLongPress={350} hitSlop={6}
      style={({ pressed }) => ({ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
      <Text style={{ color: t.iosTok.blue, fontSize: t.fs(22), fontWeight: '500' }}>{sign}</Text>
    </Pressable>
  );
}

/** A grey header line of a table: texts [{ text, flex, align }]. */
export function TableHead({ cols }) {
  const t = useTheme();
  return (
    <Row style={{ paddingVertical: 6, borderBottomWidth: t.ios ? 0.5 : 1, borderColor: t.border }}>
      {cols.map((c, i) => <Text key={i} style={{ flex: c.flex, color: t.ios ? t.iosTok.secondary : t.textDim, fontSize: t.fs(12), fontWeight: '700', textAlign: c.right ? 'right' : 'left' }}>{tr(c.text)}</Text>)}
    </Row>
  );
}

/**
 * Drop-in for ui.js Btn. iOS: 'primary' is the blue pill, 'soft' / 'ghost' plain blue text, 'danger' red text (the kit's IosButton); the other
 * styles keep the app's Btn.
 */
export function Btn({ title, onPress, kind = 'primary', style, disabled, icon }) {
  const t = useTheme();
  if (!t.ios) return <ClassicBtn title={title} onPress={onPress} kind={kind} style={style} disabled={disabled} icon={icon} />;
  return <IosButton title={title} onPress={onPress} kind={kind === 'primary' || kind === 'ok' ? 'filled' : kind === 'danger' ? 'destructive' : 'plain'} icon={hasUiIcon(icon) ? icon : undefined} disabled={disabled} style={style} />;
}

/** Drop-in for ui.js Chips ({ label, options, value, onChange, multi, onLongPress }). iOS: flat grey pills, the chosen one system blue. */
export function OptionChips({ label, options, value, onChange, multi, onLongPress }) {
  const t = useTheme();
  if (!t.ios) return <ClassicChips label={label} options={options} value={value} onChange={onChange} multi={multi} onLongPress={onLongPress} />;
  const k = t.iosTok;
  const selected = multi ? (value || []) : value;
  const isOn = (o) => (multi ? selected.includes(o) : selected === o);
  const toggle = (o) => { if (!multi) return onChange(o); return onChange(selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o]); };
  // The owner's rule: a choice is a row of small chips that wraps onto lines (src/kit/Chip.js), so no option runs off the screen
  // (the card form's "Other" was cut to "Othe"). A list with a long-press keeps the plain pills below.
  if (!onLongPress) {
    return (
      <View style={{ marginBottom: 12 }}>
        {!!label && <Small style={{ marginBottom: 6 }}>{label}</Small>}
        <ChipRow wrap>
          {(options || []).map((o) => <Chip key={String(o)} label={String(o)} selected={isOn(o)} onPress={() => toggle(o)} />)}
        </ChipRow>
      </View>
    );
  }
  return (
    <View style={{ marginBottom: 12 }}>
      {!!label && <Small style={{ marginBottom: 6 }}>{label}</Small>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }} style={{ flexGrow: 0 }}>
        {(options || []).map((o) => {
          const on = isOn(o);
          return (
            <Pressable key={String(o)} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => toggle(o)} onLongPress={onLongPress ? () => onLongPress(o) : undefined}
              style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 999, backgroundColor: on ? k.blue : k.fill, opacity: pressed ? 0.6 : 1 })}>
              <Text numberOfLines={1} style={{ color: on ? k.onBlue : k.label, fontSize: t.fs(14), fontWeight: on ? '600' : '400' }}>{tr(String(o))}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/**
 * One palette for markup that is shared by both paths: the iOS tokens when t.ios, the app's theme colours otherwise.
 * text / dim (secondary) / red / amber / green (status inks) / blue (action ink) / sep (a hairline colour) / hair (its width) / bar (chart accent).
 */
export function usePal() { return palOf(useTheme()); }
/** The same palette from a theme `t` (for a helper that is not a component). */
export function palOf(t) {
  if (!t.ios) return { text: t.text, dim: t.textDim, red: t.dangerText, amber: t.warnText || t.warn, green: t.okText, blue: t.accentText, sep: t.border, hair: 1, bar: t.accent, fill: t.surface, ok: t.ok, warn: t.warn, danger: t.danger, bg: t.bg };
  const k = t.iosTok;
  return { text: k.label, dim: k.secondary, red: k.red, amber: k.icons.orange, green: k.green, blue: k.blue, sep: k.sep, hair: k.sepWidth || 0.5, bar: k.blue, fill: k.fill, ok: k.green, warn: k.icons.orange, danger: k.red, bg: k.group };
}

export { useIos };
