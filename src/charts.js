import { iosTone } from './iosGlass';
import React from 'react';
import { View, Text, Pressable, Animated, Easing } from 'react-native';
import { useMotionPlan } from './iosMotion';
import Svg, { G, Path, Circle, Line, Rect, Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg';
import { useTheme } from './theme';
import { compactNumber } from './storeCore';
import { blend } from './colour';

// The logo's four ring colours first, then shades that sit with them.
const PALETTE = ['#5B3FE0', '#2EC4B6', '#FFB703', '#FF6B57', '#8B6BFF', '#14A89B', '#FF9F1C', '#5B8DEF', '#E8503C', '#9BA7BF'];
// On the dark look the deep violet nearly disappears into the navy: a chart draws the logo's lighter violet there instead.
const ON_DARK = { '#5B3FE0': '#8B6BFF' };
const ink = (c, t) => (t.dark && ON_DARK[c]) || c;

/* ---------- the glass look for charts (tokens: t.glass.chart, in themeData.js) ---------- */
const FALLBACK_LOOK = { accent: null, grid: null, glow: 0, area: 0, lift: 0, tag: null, tagRim: null, shine: null, flat: true };
/** The chart tokens of the theme; flat (solid colours, no glow) with Reduce transparency or a theme without them. */
export function chartLook(t) {
  const c = t?.glass?.chart;
  return c ? { ...c, flat: !!c.flat } : FALLBACK_LOOK;
}
const isHex = (c) => /^#[0-9a-f]{6}$/i.test(String(c || ''));
/** The theme's accent colours: their bars and areas take the violet-to-teal gradient. */
const accentFamily = (t) => [t.accent, t.accentText, t.indigo, t.purple, PALETTE[0], PALETTE[4]].filter(Boolean);
/**
 * The two stops (top, bottom) a bar or slice of `color` is painted with: violet to teal for the accent, else the colour
 * lightened toward white at the top. Flat look: the colour alone.
 */
export function barStops(t, color) {
  const look = chartLook(t);
  if (look.flat || !isHex(color)) return [color, color];
  if (look.accent && accentFamily(t).includes(color)) return look.accent;
  return [blend('#FFFFFF', look.lift, color), color];
}
/** A gradient id safe inside url(#...): React's useId has colons. */
const useGradId = (name) => `${name}${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
/** A bar with soft round top corners and a flat foot. */
export function roundTop(x, y, w, h, r) {
  if (!(h > 0) || !(w > 0)) return '';
  const k = Math.max(0, Math.min(r, w / 2, h));
  return `M ${x} ${y + h} L ${x} ${y + k} A ${k} ${k} 0 0 1 ${x + k} ${y} L ${x + w - k} ${y} A ${k} ${k} 0 0 1 ${x + w} ${y + k} L ${x + w} ${y + h} Z`;
}
/** A vertical gradient def from two stops (each [colour] at full opacity, or with stopOpacity). */
function VGrad({ id, stops, horizontal = false, opacity = [1, 1] }) {
  return (
    <LinearGradient id={id} x1="0" y1="0" x2={horizontal ? '1' : '0'} y2={horizontal ? '0' : '1'}>
      <Stop offset="0" stopColor={stops[0]} stopOpacity={opacity[0]} />
      <Stop offset="1" stopColor={stops[1]} stopOpacity={opacity[1]} />
    </LinearGradient>
  );
}

function arc(cx, cy, r, start, end) {
  const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [sx, sy] = p(start);
  const [ex, ey] = p(end);
  const large = end - start > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${sx} ${sy} A ${r} ${r} 0 ${large} 1 ${ex} ${ey} Z`;
}

/** A donut slice: the ring between the outer and inner radius, from `start` to `end`. */
function ringSlice(cx, cy, R, r, start, end) {
  const p = (rad, a) => [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
  const large = end - start > Math.PI ? 1 : 0;
  const [a1, b1] = p(R, start); const [a2, b2] = p(R, end); const [c1, d1] = p(r, end); const [c2, d2] = p(r, start);
  return `M ${a1} ${b1} A ${R} ${R} 0 ${large} 1 ${a2} ${b2} L ${c1} ${d1} A ${r} ${r} 0 ${large} 0 ${c2} ${d2} Z`;
}
/** A whole ring (one slice holding everything). */
const fullRing = (cx, cy, R, r) => `M ${cx - R} ${cy} A ${R} ${R} 0 1 1 ${cx + R} ${cy} A ${R} ${R} 0 1 1 ${cx - R} ${cy} Z M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;

/** Donut/pie. data = [{ label, value }] */
export function PieChart({ data = [], size = 170, donut = 0.58, centerLabel, centerValue }) {
  const t = useTheme();
  const look = chartLook(t);
  const gid = useGradId('pie');
  const total = data.reduce((s, d) => s + Math.max(0, Number(d.value) || 0), 0);
  const r = size / 2;
  if (!total) {
    return (
      <View style={{ height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: t.textDim, fontSize: t.fs(13) }}>Nothing logged yet</Text>
      </View>
    );
  }
  let a = -Math.PI / 2;
  const hole = donut > 0 ? r * donut : 0;
  const fills = data.map((d, i) => ink(d.color || PALETTE[i % PALETTE.length], t));
  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width={size} height={size}>
        <Defs>
          {fills.map((f, i) => {
            const [top, bottom] = barStops(t, f);
            return <VGrad key={i} id={`${gid}-${i}`} stops={[top, bottom]} />;
          })}
        </Defs>
        <G>
          {data.map((d, i) => {
            const frac = Math.max(0, Number(d.value) || 0) / total;
            const start = a;
            const end = a + frac * Math.PI * 2;
            a = end;
            const fill = look.flat ? fills[i] : `url(#${gid}-${i})`;
            // One slice holding everything starts and ends at the same point, and SVG drops an arc
            // like that - a month with spending in a single category drew an empty ring.
            if (frac >= 0.9999) return hole ? <Path key={i} d={fullRing(r, r, r, hole)} fill={fill} fillRule="evenodd" /> : <Circle key={i} cx={r} cy={r} r={r} fill={fill} />;
            // The hole is cut out (not painted over), so the glass card shows through it.
            return <Path key={i} d={hole ? ringSlice(r, r, r, hole, start, end) : arc(r, r, r, start, end)} fill={fill} />;
          })}
          {!look.flat && hole > 0 && <Circle cx={r} cy={r} r={hole} fill="none" stroke={look.tagRim} strokeWidth={1} />}
          {!look.flat && <Circle cx={r} cy={r} r={r - 0.6} fill="none" stroke={look.shine} strokeWidth={1.2} />}
        </G>
      </Svg>
      {(centerValue != null) && (
        <View style={{ position: 'absolute', top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: t.text, fontWeight: '700', fontSize: t.fs(16) }}>{centerValue}</Text>
          {!!centerLabel && <Text style={{ color: t.textDim, fontSize: t.fs(11) }}>{centerLabel}</Text>}
        </View>
      )}
    </View>
  );
}

export function Legend({ data = [], formatter = (v) => v }) {
  const t = useTheme();
  const total = data.reduce((s, d) => s + (Number(d.value) || 0), 0) || 1;
  return (
    <View style={{ marginTop: 10 }}>
      {data.map((d, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4 }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: ink(d.color || PALETTE[i % PALETTE.length], t), marginRight: 8 }} />
          <Text style={{ flex: 1, color: t.text, fontSize: t.fs(13) }} numberOfLines={1}>{d.label}</Text>
          <Text style={{ color: t.textDim, fontSize: t.fs(12), marginRight: 8 }}>
            {Math.round(((Number(d.value) || 0) / total) * 100)}%
          </Text>
          <Text style={{ color: t.text, fontSize: t.fs(13), fontWeight: '600' }}>{formatter(d.value)}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Vertical grouped bar chart. Drop-in replacement for LineChart's
 * `series`/`labels` shape (one group of bars per label, one bar per series),
 * plus a `data = [{ label, value, color }]` shorthand for the old single-series
 * PieChart shape so a Pie can be swapped for a Bar without reshaping its data.
 */
/**
 * `showValues` writes each bar's value just above it: in full ("8,537") when
 * the bar is wide enough, shortened ("8.5k") when not, and left out when the
 * bars are too narrow for any label to stay readable (e.g. 30 bars).
 * `valueFormat(value, barWidth)` replaces that default, e.g. for rupees.
 */
export function BarChart({ series = [], labels = [], height = 150, width: fixedWidth, data, onBarPress, showValues = false, valueFormat, labelSize = 11 }) {
  const t = useTheme();
  const look = chartLook(t);
  const gid = useGradId('bar');
  // Without a width it fills the card it sits in. It was a fixed 320, wider than a card on a
  // 360 dp-wide phone (360 - 60 of padding), so the last bar and its label ran past the edge.
  const [measured, setMeasured] = React.useState(0);
  const width = fixedWidth || measured || 320;
  const onLayout = fixedWidth ? undefined : (e) => {
    const w = Math.floor(e.nativeEvent.layout.width) || 320;   // 0 in a row that sizes to its content
    if (w !== measured) setMeasured(w);
  };

  let barSeries = series;
  let barLabels = labels;
  if (data && data.length) {
    barSeries = [{ points: data.map((d) => Math.max(0, Number(d.value) || 0)), colors: data.map((d, i) => d.color || PALETTE[i % PALETTE.length]) }];
    barLabels = data.map((d) => d.label);
  }

  const all = barSeries.flatMap((s) => s.points || []);
  const max = Math.max(1, ...all);
  const pad = { l: 8, r: 8, t: showValues ? 20 : 10, b: Math.max(20, labelSize + 9) };
  const colourOf = (s, si, gi) => ink((s.colors && s.colors[gi]) || s.color || PALETTE[si % PALETTE.length], t);
  const colours = [...new Set(barSeries.flatMap((s, si) => (s.points || []).map((_, gi) => colourOf(s, si, gi))))];
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;
  const n = Math.max(barLabels.length, ...barSeries.map((s) => (s.points || []).length), 1);
  const groupW = w / n;
  const seriesCount = Math.max(1, barSeries.length);
  const barGap = 3;
  const barW = Math.max(3, (groupW - barGap * (seriesCount + 1)) / seriesCount);
  const valueText = !showValues || barW < 18 ? null
    : valueFormat ? (v) => valueFormat(v, barW)
      : barW >= 32 ? (v) => Math.round(v).toLocaleString() : compactNumber;

  if (!all.length || !all.some((v) => v > 0)) {
    return (
      <View style={{ height, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: t.textDim, fontSize: t.fs(13) }}>Nothing logged yet</Text>
      </View>
    );
  }

  if (!fixedWidth && !measured) return <View style={{ height }} onLayout={onLayout} />;

  return (
    <View onLayout={onLayout}>
      <View style={{ width, height }}>
        <Svg width={width} height={height}>
          {/* One gradient per colour in use: violet to teal for the accent, else lighter to full. */}
          <Defs>
            {colours.map((c, i) => <VGrad key={i} id={`${gid}-${i}`} stops={barStops(t, c)} />)}
            {!look.flat && <VGrad id={`${gid}-shine`} stops={[look.shine, look.shine]} horizontal opacity={[1, 0]} />}
          </Defs>
          {[0.25, 0.5, 0.75, 1].map((f, i) => (
            <Line key={i} x1={pad.l} y1={pad.t + h - f * h} x2={width - pad.r} y2={pad.t + h - f * h} stroke={look.grid || t.border} strokeWidth={1} strokeDasharray={look.flat ? undefined : '3 4'} />
          ))}
          {barLabels.map((l, gi) => {
            const groupX = pad.l + gi * groupW;
            return (
              <G key={gi}>
                {barSeries.map((s, si) => {
                  const v = Number((s.points || [])[gi]) || 0;
                  const barH = (v / max) * h;
                  const bx = groupX + barGap + si * (barW + barGap);
                  const by = pad.t + h - barH;
                  const color = colourOf(s, si, gi);
                  const fill = look.flat ? color : `url(#${gid}-${colours.indexOf(color)})`;
                  const rad = look.flat ? 2 : Math.min(7, barW / 2);
                  const label = valueText && v > 0 ? String(valueText(v)) : '';
                  const tagW = label.length * 5.8 + 8;
                  return (
                    <G key={si}>
                      {/* A faint glow of the bar's own colour round it. */}
                      {!look.flat && barH > 0 && <Path d={roundTop(bx - 1.5, by - 1.5, barW + 3, barH + 1.5, rad + 1.5)} fill={color} opacity={look.glow} />}
                      <Path d={roundTop(bx, by, barW, Math.max(0, barH), rad)} fill={fill} />
                      {/* The glass shine down the bar's left side. */}
                      {!look.flat && barH > 4 && barW >= 6 && <Path d={roundTop(bx + 1, by + 1, barW * 0.42, barH - 1, Math.max(0, rad - 1))} fill={`url(#${gid}-shine)`} />}
                      {!!label && !look.flat && (
                        <Rect x={bx + barW / 2 - tagW / 2} y={by - 16} width={tagW} height={13} rx={6.5} fill={look.tag} stroke={look.tagRim} strokeWidth={0.8} />
                      )}
                      {!!label && (
                        <SvgText x={bx + barW / 2} y={by - 6} fontSize="10" fontWeight="700" fill={t.text} textAnchor="middle">{label}</SvgText>
                      )}
                    </G>
                  );
                })}
                <SvgText x={groupX + groupW / 2} y={height - 4} fontSize={String(labelSize)} fontWeight="600" fill={t.text} textAnchor="middle">{l}</SvgText>
              </G>
            );
          })}
        </Svg>
        {/* Tap targets: one invisible column per group, laid over the SVG so
            each bar/label group is tappable without touching SVG hit-testing. */}
        {onBarPress && (
          <View style={{ position: 'absolute', left: pad.l, top: 0, right: pad.r, bottom: 0, flexDirection: 'row' }}>
            {barLabels.map((l, gi) => (
              <Pressable accessibilityRole="button" accessibilityLabel={String(l)} key={gi} onPress={() => onBarPress(gi, l)} style={{ width: groupW }} />
            ))}
          </View>
        )}
      </View>
      {barSeries.some((s) => s.label) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 }}>
          {barSeries.map((s, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: ink(s.color || PALETTE[i % PALETTE.length], t) }} />
              <Text style={{ color: t.textDim, fontSize: t.fs(11) }}>{s.label}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/** The iOS look of ProgressBar: a thin track on the light grey fill, the fill in the system colour of the tone. */
function IosProgressBar({ pct, height, fill, grow }) {
  const t = useTheme();
  const plan = useMotionPlan();
  const first = React.useRef(!!grow && plan.animate).current;
  const v = React.useRef(new Animated.Value(first ? 0 : pct)).current;
  React.useEffect(() => {
    if (!grow) return undefined;
    if (!plan.animate) { v.setValue(pct); return undefined; }
    const a = Animated.timing(v, { toValue: pct, duration: plan.spring ? 600 : 220, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [grow, pct, plan.animate, plan.spring]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ height, backgroundColor: t.iosTok.fill, borderRadius: height, overflow: 'hidden' }}>
      {grow
        ? <Animated.View style={{ width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), height: '100%', borderRadius: height, backgroundColor: iosTone(t, fill) }} />
        : <View style={{ width: `${pct * 100}%`, height: '100%', borderRadius: height, backgroundColor: iosTone(t, fill) }} />}
    </View>
  );
}

export function ProgressBar({ value, max, color, height = 10, grow = false }) {
  const t = useTheme();
  const look = chartLook(t);
  const gid = useGradId('pb');
  const pct = Math.max(0, Math.min(1, (Number(value) || 0) / (Number(max) || 1)));
  const fill = color || t.accent;
  if (t.ios) return <IosProgressBar pct={pct} height={height} fill={fill} grow={grow} />;
  if (look.flat) {
    return (
      <View style={{ height, backgroundColor: t.surfaceAlt, borderRadius: height, overflow: 'hidden', borderWidth: 1, borderColor: t.border }}>
        <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: fill }} />
      </View>
    );
  }
  // Glass: a sunk glass track, the fill a gradient (violet to teal for the accent) with a light sheen on its top half.
  const [a, b] = barStops(t, fill);
  return (
    <View style={{ height, backgroundColor: t.glass.field, borderRadius: height, overflow: 'hidden', borderWidth: 1, borderColor: look.grid }}>
      {pct > 0 && (
        <Svg width="100%" height="100%">
          <Defs>
            <VGrad id={gid} stops={[b, a]} horizontal />
            <VGrad id={`${gid}-s`} stops={[look.shine, look.shine]} opacity={[1, 0]} />
          </Defs>
          <Rect x="0" y="0" width={`${pct * 100}%`} height="100%" rx={height / 2} fill={`url(#${gid})`} />
          <Rect x="0" y="0" width={`${pct * 100}%`} height="55%" rx={height / 2} fill={`url(#${gid}-s)`} />
        </Svg>
      )}
    </View>
  );
}

/**
 * One bar of a hand-laid chart (the Water history): the glass gradient with soft round top corners, or the plain colour
 * with Reduce transparency. `style` carries the caller's own opacity / outline.
 */
export function GlassBar({ width, height, color, radius = 6, style }) {
  const t = useTheme();
  const look = chartLook(t);
  const gid = useGradId('gb');
  const box = { width, height, borderTopLeftRadius: radius, borderTopRightRadius: radius, borderBottomLeftRadius: Math.min(radius, 3), borderBottomRightRadius: Math.min(radius, 3), overflow: 'hidden' };
  if (look.flat) return <View style={[box, { borderRadius: radius, backgroundColor: color }, style]} />;
  return (
    <View style={[box, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <VGrad id={gid} stops={barStops(t, color)} />
          <VGrad id={`${gid}-s`} stops={[look.shine, look.shine]} horizontal opacity={[1, 0]} />
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gid})`} />
        <Rect x="0" y="0" width="45%" height="100%" fill={`url(#${gid}-s)`} />
      </Svg>
    </View>
  );
}

/**
 * A health measure over time: one or two lines (e.g. top and bottom blood pressure) of dated points, oldest left,
 * with the normal band shaded. series = [{ label, color, points: [{ at, value }] }]; band = [low, high], either
 * null for open-ended. Each point is a dot whose colour the caller sets (the reading's verdict).
 */
export function TrendChart({ series = [], band = null, height = 150, unit = '' }) {
  const t = useTheme();
  const look = chartLook(t);
  const gid = useGradId('trend');
  const [width, setWidth] = React.useState(0);
  const onLayout = (e) => { const w = Math.floor(e.nativeEvent.layout.width); if (w && w !== width) setWidth(w); };
  const pts = series.flatMap((s) => s.points);
  if (pts.length < 2) return null;
  const times = pts.map((p) => new Date(p.at).getTime());
  const t0 = Math.min(...times); const t1 = Math.max(...times);
  const vals = [...pts.map((p) => p.value), ...(band || []).filter((v) => v != null)];
  let lo = Math.min(...vals); let hi = Math.max(...vals);
  const padV = (hi - lo) * 0.12 || Math.abs(hi) * 0.1 || 1;
  lo -= padV; hi += padV;
  const pad = { l: 34, r: 10, t: 8, b: 20 };
  if (!width) return <View style={{ height }} onLayout={onLayout} />;
  const w = width - pad.l - pad.r; const h = height - pad.t - pad.b;
  const x = (at) => pad.l + (t1 === t0 ? w / 2 : ((new Date(at).getTime() - t0) / (t1 - t0)) * w);
  const y = (v) => pad.t + h - ((v - lo) / (hi - lo)) * h;
  const bandTop = band ? y(band[1] == null ? hi : Math.min(band[1], hi)) : 0;
  const bandBottom = band ? y(band[0] == null ? lo : Math.max(band[0], lo)) : 0;
  const ticks = [lo + padV, (lo + hi) / 2, hi - padV];
  const fmtTick = (v) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));
  const date = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
  return (
    <View onLayout={onLayout}>
      <Svg width={width} height={height}>
        {/* Each line's area fades from its colour to nothing; flat look: no area. */}
        {!look.flat && (
          <Defs>
            {series.map((s, si) => <VGrad key={si} id={`${gid}-${si}`} stops={[s.color || t.accent, s.color || t.accent]} opacity={[look.area, 0]} />)}
          </Defs>
        )}
        {!!band && bandBottom > bandTop && <Rect x={pad.l} y={bandTop} width={w} height={bandBottom - bandTop} fill={t.ok} opacity={0.14} />}
        {ticks.map((v, i) => (
          <G key={i}>
            <Line x1={pad.l} y1={y(v)} x2={width - pad.r} y2={y(v)} stroke={look.grid || t.border} strokeWidth={look.flat ? 0.6 : 1} strokeDasharray={look.flat ? undefined : '3 4'} />
            <SvgText x={pad.l - 4} y={y(v) + 3} fontSize="9.5" fill={t.textDim} textAnchor="end">{fmtTick(v)}</SvgText>
          </G>
        ))}
        {series.map((s, si) => {
          const ps = [...s.points].sort((a, b) => new Date(a.at) - new Date(b.at));
          const d = ps.map((p, i) => `${i ? 'L' : 'M'} ${x(p.at).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
          const floor = (pad.t + h).toFixed(1);
          const area = `${d} L ${x(ps[ps.length - 1].at).toFixed(1)} ${floor} L ${x(ps[0].at).toFixed(1)} ${floor} Z`;
          return (
            <G key={si}>
              {!look.flat && <Path d={area} fill={`url(#${gid}-${si})`} />}
              {/* A faint glow under the line: the same line, wide and see-through. */}
              {!look.flat && <Path d={d} stroke={s.color || t.accent} strokeWidth={7} strokeOpacity={look.glow} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
              <Path d={d} stroke={s.color || t.accent} strokeWidth={look.flat ? 2 : 2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              {ps.map((p, i) => <Circle key={i} cx={x(p.at)} cy={y(p.value)} r={3.6} fill={p.color || s.color || t.accent} stroke={t.surface} strokeWidth={1} />)}
            </G>
          );
        })}
        <SvgText x={pad.l} y={height - 5} fontSize="9.5" fill={t.textDim}>{date(t0)}</SvgText>
        <SvgText x={width - pad.r} y={height - 5} fontSize="9.5" fill={t.textDim} textAnchor="end">{date(t1)}</SvgText>
      </Svg>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 2 }}>
        {series.length > 1 && series.map((s, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 10, height: 3, borderRadius: 2, backgroundColor: s.color || t.accent }} />
            <Text style={{ color: t.textDim, fontSize: t.fs(11) }}>{s.label}</Text>
          </View>
        ))}
        {!!band && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 10, height: 8, borderRadius: 2, backgroundColor: t.ok, opacity: 0.35 }} />
            <Text style={{ color: t.textDim, fontSize: t.fs(11) }}>Normal{unit ? ` (${unit})` : ''}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

export { PALETTE };
