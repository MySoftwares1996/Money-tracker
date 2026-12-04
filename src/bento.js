/**
 * The "Gradient bento" style's pieces (Settings > Appearance > Style). Drawn only when the person picked it (t.bento);
 * the clean look never reaches this file. Colours come from BENTO (src/themeData.js), layout from src/bentoCore.js.
 *
 *  - BentoGrid: a 4-column grid of tiles of different sizes (packBento places them).
 *  - BentoTile: one diagonal gradient tile: a label at the top, a big value, a sub line, a faint tool icon in the corner.
 *  - BentoHero / BentoStat: the same gradient tile for a tool page's top summary and its small figures.
 *  - BentoRing, BentoBar, BentoSpark, BentoButton, BentoPill: white rings, bars, a trend line and buttons on a tile.
 */
import React from 'react';
import { View, Text as RNText, Pressable, PixelRatio } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme, BENTO } from './theme';
import ToolIcon from './toolIcons';
import { packBento, bentoUnit, MAX_FONT_SCALE } from './bentoCore';
import { ringArc } from './ringArc';
import { tr, trf } from './i18n';

// Every Text on a tile stops growing with the phone's font size at the same limit the grid's rows grow to (bentoUnit).
const Text = (props) => <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />;

// About 150 degrees: from the top, a little left, to the bottom, a little right.
const START = { x: 0.25, y: 0 };
const END = { x: 0.75, y: 1 };
export const gradColours = (grad) => BENTO.grads[grad] || BENTO.grads.violet;

/** The grid. tiles: [{ key, w, h, ...BentoTile props }] in order; `render(cell)` draws a tile's own content instead. */
export function BentoGrid({ tiles = [], style }) {
  const t = useTheme();
  const { gap, unit } = BENTO.grid;
  const u = bentoUnit(t.fs(unit), PixelRatio.getFontScale());   // rows grow with the Text size setting and the phone's font size, so big text still fits
  const { cells, rows } = packBento(tiles);
  if (!cells.length) return null;
  return (
    <View style={[{ marginHorizontal: -gap / 2, marginTop: -gap / 2, marginBottom: 14 - gap / 2, height: rows * (u + gap) }, style]}>
      {cells.map(({ key, ...c }) => (
        <View key={key} style={{ position: 'absolute', left: `${c.col * 25}%`, width: `${c.w * 25}%`, top: c.row * (u + gap), height: c.h * (u + gap), padding: gap / 2 }}>
          {c.render ? c.render(c) : <BentoTile {...c} />}
        </View>
      ))}
    </View>
  );
}

/** The gradient box itself, with the faint tool icon in the bottom-right corner. */
export function BentoFill({ grad = 'violet', tool, iconSize = 64, style, children }) {
  const g = gradColours(grad);
  const { radius, pad } = BENTO.grid;
  return (
    <LinearGradient colors={g.colors} start={START} end={END} style={[{ flex: 1, borderRadius: radius, padding: pad, overflow: 'hidden' }, style]}>
      {!!tool && (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', right: -8, bottom: -8, opacity: BENTO.iconOpacity }}>
          <ToolIcon name={tool} color={g.ink} size={iconSize} />
        </View>
      )}
      {children}
    </LinearGradient>
  );
}

/**
 * One tile. `small` (1 x 1): only the name, centred. A 4 x 1 strip: label and line on the left, an "Open" pill on the right.
 * Otherwise: the label at the top, the value and sub line at the foot (or `children` in their place).
 */
export function BentoTile({ grad = 'violet', tool, label, value, sub, small, w = 2, h = 1, onPress, onLongPress, a11y, children, pill, valueSize }) {
  const t = useTheme();
  const g = gradColours(grad);
  const strip = w >= 4 && h === 1;
  const big = h >= 2;
  const name = label ? tr(label) : '';
  const lab = <Text style={{ color: g.ink, fontSize: t.fs(13), fontWeight: '700' }} numberOfLines={small ? 2 : 1}>{name}</Text>;
  const subText = !!sub && <Text style={{ color: g.dim, opacity: BENTO.subOpacity, fontSize: t.fs(12), fontWeight: '600' }} numberOfLines={big ? 2 : 1}>{sub}</Text>;
  const valText = value != null && value !== '' && (
    <Text style={{ color: g.ink, fontSize: t.fs(valueSize || (big ? (w >= 4 ? 30 : 26) : 22)), fontWeight: '800', letterSpacing: -0.5 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.55}>{value}</Text>
  );
  let body;
  if (small) {
    body = <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: g.ink, fontSize: t.fs(12), fontWeight: '700', textAlign: 'center' }} numberOfLines={/\s/.test(name) ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.6}>{name}</Text></View>;
  } else if (strip) {
    body = (
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {lab}
          {children || <Text style={{ color: g.ink, fontSize: t.fs(14), fontWeight: '700', marginTop: 2 }} numberOfLines={1}>{[value, sub].filter(Boolean).join(' · ')}</Text>}
        </View>
        {pill !== false && <BentoPill label={pill || 'Open'} light={g.light} />}
      </View>
    );
  } else if (!big && !children) {
    // One row is too short for the name, the figure and its line stacked (they drew over each other): the name on top, then
    // the figure and its line side by side on one line; a long figure shrinks to fit before the line is cut.
    body = (
      <View style={{ flex: 1, justifyContent: 'space-between' }}>
        {lab}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, minWidth: 0 }}>
          {value != null && value !== '' && (
            <Text style={{ color: g.ink, fontSize: t.fs(valueSize || 19), fontWeight: '800', letterSpacing: -0.4, flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</Text>
          )}
          {!!sub && <Text style={{ color: g.dim, opacity: BENTO.subOpacity, fontSize: t.fs(12), fontWeight: '600', flexShrink: 1, flexGrow: 1 }} numberOfLines={1}>{sub}</Text>}
        </View>
      </View>
    );
  } else {
    body = (
      <View style={{ flex: 1 }}>
        {lab}
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          {children || <>{valText}{subText}</>}
        </View>
      </View>
    );
  }
  const fill = <BentoFill grad={grad} tool={small ? null : tool} iconSize={big ? 72 : 52} style={small ? { padding: 5 } : null}>{body}</BentoFill>;
  if (!onPress && !onLongPress) return <View style={{ flex: 1 }} accessible accessibilityLabel={a11y || [name, value, sub].filter(Boolean).join('. ')}>{fill}</View>;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" accessibilityLabel={a11y || [name, value, sub].filter(Boolean).join('. ')}
      accessibilityHint={name ? trf('Opens {name}', { name }) : undefined}
      style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.86 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      {fill}
    </Pressable>
  );
}

/** The small "Open" pill: dark on a light tile, see-through white on a dark one. */
export function BentoPill({ label = 'Open', light = true }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: light ? BENTO.pill.bg : BENTO.chip, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
      <Text style={{ color: BENTO.pill.ink, fontSize: t.fs(12), fontWeight: '700' }} numberOfLines={1}>{tr(label)}</Text>
    </View>
  );
}

/** A white button on a tile ("Taken", "Open"). */
export function BentoButton({ title, onPress, a11y }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y || tr(title)} hitSlop={6}
      style={({ pressed }) => ({ alignSelf: 'flex-start', backgroundColor: BENTO.button.bg, opacity: pressed ? 0.85 : 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 })}>
      <Text style={{ color: BENTO.button.ink, fontSize: t.fs(13), fontWeight: '800' }} numberOfLines={1}>{tr(title)}</Text>
    </Pressable>
  );
}

/** A white progress ring (track white at 22%), with anything inside it. */
export function BentoRing({ pct = 0, size = 96, width = 9, children }) {
  const c = size / 2; const r = c - width / 2 - 1;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={c} cy={c} r={r} stroke={BENTO.ring.track} strokeWidth={width} fill="none" />
        {pct > 0 && <Path d={ringArc(c, c, r, Math.min(1, pct))} stroke={BENTO.ring.fill} strokeWidth={width} fill="none" strokeLinecap="round" />}
      </Svg>
      <View style={{ maxWidth: size - width * 2 - 6, alignItems: 'center' }}>{children}</View>
    </View>
  );
}

/** A thin white bar (a budget or a goal) on a tile. */
export function BentoBar({ pct = 0, style }) {
  return (
    <View style={[{ height: 6, borderRadius: 3, backgroundColor: BENTO.bar.track, overflow: 'hidden' }, style]}>
      <View style={{ width: `${Math.max(0, Math.min(1, pct)) * 100}%`, height: 6, borderRadius: 3, backgroundColor: BENTO.bar.fill }} />
    </View>
  );
}

/** A small white trend line (the net worth's months). Fewer than two values: nothing. */
export function BentoSpark({ values = [], width = 110, height = 34 }) {
  const v = values.map(Number).filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const lo = Math.min(...v); const hi = Math.max(...v); const span = hi - lo || 1;
  const d = v.map((x, i) => `${i ? 'L' : 'M'} ${((i / (v.length - 1)) * (width - 4) + 2).toFixed(1)} ${(height - 3 - ((x - lo) / span) * (height - 6)).toFixed(1)}`).join(' ');
  return <Svg width={width} height={height}><Path d={d} stroke={BENTO.ring.fill} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}

/** A tool page's top summary as a gradient hero tile: label, big value, sub line, then `children` (a bar, a button...). */
export function BentoHero({ grad = 'violet', tool, label, value, sub, right, children, style, onPress, a11y }) {
  const t = useTheme();
  const g = gradColours(grad);
  const inner = (
    <BentoFill grad={grad} tool={tool} iconSize={84} style={{ padding: 16, flex: 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {!!label && <Text style={{ color: g.ink, fontSize: t.fs(13), fontWeight: '700' }} numberOfLines={1}>{tr(label)}</Text>}
          {value != null && value !== '' && <Text style={{ color: g.ink, fontSize: t.fs(30), fontWeight: '800', letterSpacing: -0.6, marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{value}</Text>}
          {!!sub && <Text style={{ color: g.dim, opacity: BENTO.subOpacity, fontSize: t.fs(12.5), fontWeight: '600', marginTop: 2 }} numberOfLines={2}>{sub}</Text>}
        </View>
        {right}
      </View>
      {children}
    </BentoFill>
  );
  const box = [{ marginBottom: 12 }, style];
  if (!onPress) return <View style={box} accessible={!children} accessibilityLabel={a11y || [label && tr(label), value, sub].filter(Boolean).join('. ')}>{inner}</View>;
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y || [label && tr(label), value, sub].filter(Boolean).join('. ')} style={box}>{inner}</Pressable>;
}

/** A small gradient figure tile for a row of stats (flex: 1 each). */
export function BentoStat({ grad = 'violet', label, value, sub, onPress }) {
  const t = useTheme();
  const g = gradColours(grad);
  const inner = (
    <BentoFill grad={grad} style={{ padding: 12, minHeight: t.fs(74) }}>
      {!!label && <Text style={{ color: g.ink, fontSize: t.fs(12), fontWeight: '700' }} numberOfLines={1}>{tr(label)}</Text>}
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Text style={{ color: g.ink, fontSize: t.fs(19), fontWeight: '800' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.55}>{value}</Text>
        {!!sub && <Text style={{ color: g.dim, opacity: BENTO.subOpacity, fontSize: t.fs(11.5), fontWeight: '600' }} numberOfLines={1}>{sub}</Text>}
      </View>
    </BentoFill>
  );
  const a11y = [label && tr(label), value, sub].filter(Boolean).join('. ');
  if (!onPress) return <View style={{ flex: 1, minWidth: 0 }} accessible accessibilityLabel={a11y}>{inner}</View>;
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={{ flex: 1, minWidth: 0 }}>{inner}</Pressable>;
}

/**
 * A tool page's summary card in its tool's gradient: the screen keeps its own card and figures and only swaps its colour
 * tokens for these (text, dim, tile, chip, track, good, warn, bad; all white on the gradient) and its card View for
 * <HeroSurface>. In the clean look neither is used, so nothing there changes.
 */
export const bentoHeroInk = () => {
  const o = BENTO.onTile;
  return { text: o.text, dim: o.dim, tile: o.tile, chip: o.chip, track: o.track, good: o.text, warn: o.text, bad: o.text, line: o.line, card: { borderRadius: BENTO.grid.radius, overflow: 'hidden' } };
};

/** The summary card's box: a plain View in the clean look, the tool's diagonal gradient in bento (`grad`). */
export function HeroSurface({ grad = 'violet', tool, style, children, ...rest }) {
  const t = useTheme();
  if (!t.bento) return <View style={style} {...rest}>{children}</View>;
  const g = gradColours(grad);
  return (
    <LinearGradient colors={g.colors} start={START} end={END} style={[style, { borderRadius: BENTO.grid.radius, overflow: 'hidden', borderWidth: 0, boxShadow: undefined }]} {...rest}>
      {!!tool && (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', right: -10, bottom: -10, opacity: BENTO.iconOpacity }}>
          <ToolIcon name={tool} color={g.ink} size={96} />
        </View>
      )}
      {children}
    </LinearGradient>
  );
}

/** Behind a floating add button: the violet gradient in bento (put it first inside the button); nothing in the clean look. */
export function BentoBack({ radius = 28, grad = 'violet' }) {
  const t = useTheme();
  if (!t.bento) return null;
  return <LinearGradient pointerEvents="none" colors={gradColours(grad).colors} start={START} end={END} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius }} />;
}
