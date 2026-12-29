import React from 'react';
import { View, Switch as NativeSwitch, StyleSheet, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Stop, Circle } from 'react-native-svg';
import { useTheme, BENTO } from './theme';
import { IosSwitch } from './iosChrome';
import { rimStyle, glassBox, glassField, glassPill, chipGlass, tintGlass, colourGlassBox, glassLine, wallpaperBlobs, makeWallCache, segTrack, segPill, dockMetrics, DOCK, SEG_PAD, CHIP_ROW } from './glassCore';

export { rimStyle, glassBox, glassField, glassPill, chipGlass, tintGlass, colourGlassBox, glassLine, wallpaperBlobs, segTrack, segPill, dockMetrics, DOCK, SEG_PAD, CHIP_ROW };

/**
 * The glass look, built from what an over-the-air update can ship: the glass is faked (real blur only under the dock
 * and a sheet's strip, and only on a build that has expo-blur - src/blurSafe.js) - see-through
 * fills over a soft aurora wallpaper, a rim that is bright on the top-left edge and faint on the bottom-right, a white
 * sheen over the top of each panel and a soft shadow (boxShadow, which Android draws outside the box only, so a
 * see-through fill never shows a grey shadow inside it). Every colour comes from the theme's `glass` tokens
 * (src/themeData.js); Settings > Look > Reduce transparency swaps them for near-opaque ones and drops the wallpaper's
 * blobs and the glows (glassTokens in themeData.js).
 */

const FILL = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 };


/** The white sheen across the top of a panel. Put it first inside the panel. */
export function Sheen({ radius = 24, height = '46%', colors, inset = 0 }) {
  const t = useTheme();
  const c = colors || t.glass.sheen;
  if ((t.ios || t.flat === true) && t.flat !== false) return null;         // the iOS style: flat panels, no sheen
  if (t.smooth && !isGlassLook(t)) return null;      // smooth mode: the clean look's sheen is clear anyway, so no gradient view is made for it (the iOS glass look keeps its sheen: it is the glass finish)
  return (
    <LinearGradient pointerEvents="none" colors={c} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }}
      style={{ position: 'absolute', left: inset, right: inset, top: 0, height, borderTopLeftRadius: radius, borderTopRightRadius: radius }} />
  );
}

/**
 * A glass panel: the box plus the sheen. `strong` for floating panels. Pass `radius` when the corners differ from 24.
 * The shadow is drawn by the panel itself; give it no overflow: 'hidden' (wrap the content in a clipped View instead).
 */
export function GlassCard({ children, style, strong, radius, sheen = true, flat, pointerEvents }) {
  const t = useTheme();
  const r = radius ?? StyleSheet.flatten(style)?.borderRadius ?? 24;
  return (
    <View pointerEvents={pointerEvents} style={[glassBox(t, { radius: r, strong, flat }), style]}>
      {sheen && <Sheen radius={r} />}
      {children}
    </View>
  );
}

/**
 * Coloured glass: the layers that fill a selected chip, segment or tab (put them first inside it, with the glow from
 * colourGlassBox on the chip). Violet to indigo, or violet to teal (`alt`), a white sheen on the top half and a bright rim.
 */
export function ColourGlass({ radius = 999, alt = false, tone }) {
  const t = useTheme();
  const g = t.glass;
  // The iOS style: one flat system-colour fill (blue; red for danger, green for ok), no gradient, sheen or rim.
  if ((t.ios || t.flat === true) && t.flat !== false) return <View pointerEvents="none" style={[FILL, { borderRadius: radius, backgroundColor: tone === 'danger' ? t.iosTok.red : tone === 'ok' ? t.iosTok.green : t.iosTok.blue }]} />;
  const colors = tone === 'danger' ? g.selDanger : tone === 'ok' ? g.selOk : tone === 'accent' || alt ? g.sel : g.selInk;
  // Smooth mode: one plain view in the (flat) selected colour instead of two gradients and a rim.
  if (t.smooth) return <View pointerEvents="none" style={[FILL, { borderRadius: radius, backgroundColor: colors[1] }]} />;
  return (
    <>
      <LinearGradient pointerEvents="none" colors={colors} locations={[0, 0.55, 1]} start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={[FILL, { borderRadius: radius }]} />
      <LinearGradient pointerEvents="none" colors={g.selSheen} style={{ position: 'absolute', left: '6%', right: '6%', top: 1.5, height: '48%', borderTopLeftRadius: radius, borderTopRightRadius: radius, borderBottomLeftRadius: radius / 3, borderBottomRightRadius: radius / 3 }} />
      <View pointerEvents="none" style={[FILL, { borderRadius: radius, ...rimStyle(g.selRim, 1.2) }]} />
    </>
  );
}

/** Set by whatever already painted the wallpaper (a Screen, a tool sheet, a popup), so what is inside does not paint it again. */
export const WallpaperCtx = React.createContext(false);

/**
 * The drawn wallpaper for one look and screen size, built once and then handed out as the very same element to every
 * page that shows it (each Screen, tool sheet and popup): the blobs are laid out and the SVG tree is described once per
 * look and size for the whole app, and React skips an element it has already seen, so a page re-rendering never touches
 * it. On the phone each SVG is then drawn once into a bitmap that is reused on every frame (react-native-svg's SvgView
 * keeps its mBitmap until its props change), so scrolling and the sheet's slide never redraw it.
 *
 * Why every page still has its own copy instead of one wallpaper behind the whole app: tool sheets are transparentModal
 * routes - the page under a sheet stays attached and drawn while the sheet is open - and the other screens fade up over
 * the one before. With see-through pages over one shared wallpaper, Home would show through every open tool and two pages'
 * content would overlap during each transition. So each page (card) stays opaque and carries the wallpaper itself.
 */
export const wallpaperElement = makeWallCache((wall, bg, width, height) => {
  const blobs = wallpaperBlobs(wall, width, height);
  return (
    <View pointerEvents="none" style={[FILL, { backgroundColor: bg, overflow: 'hidden' }]}>
      <LinearGradient pointerEvents="none" colors={wall.base} locations={[0, 0.45, 0.7, 1]} start={{ x: 0.41, y: 0 }} end={{ x: 0.59, y: 1 }} style={FILL} />
      {!!blobs.length && (
        <Svg pointerEvents="none" width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
          <Defs>
            {blobs.map((b, i) => (
              <RadialGradient key={i} id={`wall${i}`} cx="50%" cy="50%" r="50%">
                {b.stops.map(([o, a], j) => <Stop key={j} offset={o} stopColor={b.colour} stopOpacity={a} />)}
              </RadialGradient>
            ))}
          </Defs>
          {blobs.map((b, i) => <Circle key={i} cx={b.cx} cy={b.cy} r={b.r} fill={`url(#wall${i})`} />)}
        </Svg>
      )}
    </View>
  );
});

/**
 * The aurora wallpaper behind a page: a top-to-bottom wash and a few large faded blobs (violet, sky, teal, amber, pink).
 * Drawn once per page, behind everything, never touched; memoised on the look and the screen size (wallpaperElement).
 * With Reduce transparency it is just the plain page colour.
 */
const WallpaperGlass = React.memo(function WallpaperGlass() {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  const wall = t.glass.wall;
  const bg = t.bg;
  // Smooth mode: one solid view in the theme's background colour (no gradient, no SVG, nothing to cache).
  // The iOS glass look always has its coloured wallpaper (the glass shows nothing without it), also in smooth mode: it is drawn once and cached.
  const plain = t.smooth && !isGlassLook(t);
  const drawn = React.useMemo(() => (plain ? null : wallpaperElement(wall, bg, width, height)), [plain, wall, bg, width, height]);
  return drawn || <View pointerEvents="none" style={[FILL, { backgroundColor: bg }]} />;
});

/** The wallpaper behind a page: the page's plain colour in the iOS style (no aurora), else the drawn one above. */
export const Wallpaper = React.memo(function Wallpaper() {
  const t = useTheme();
  return (t.ios || t.flat === true) && t.flat !== false ? <View pointerEvents="none" style={[FILL, { backgroundColor: t.bg }]} /> : <WallpaperGlass />;
});

/** The wallpaper, unless something around this page already painted it. */
export function Backdrop() {
  return React.useContext(WallpaperCtx) ? null : <Wallpaper />;
}

/** True in the iOS 26 glass look (iOS style, Reduce transparency off): pages are see-through over the wallpaper. */
export const isGlassLook = (t) => !!t.glassy && t.flat === false;

/** The root colour of an iOS page: see-through in the glass look (the wallpaper is behind), else the look's page colour. */
export function useIosPageBg() {
  const t = useTheme();
  return isGlassLook(t) ? 'transparent' : t.iosTok.bg;
}

/** A page's own background: see-through when the wallpaper is already behind it, else the page colour (Backdrop paints over it). */
export function usePageBg() {
  const t = useTheme();
  return React.useContext(WallpaperCtx) ? 'transparent' : t.bg;
}

/**
 * The phone's own switch, coloured for the glass look: a clear track when off, the caller's colour (or the accent) when on.
 * A drop-in for react-native's Switch.
 */
export function GlassSwitch({ trackColor, thumbColor, ...props }) {
  const t = useTheme();
  const g = t.glass;
  // The iOS style: the green iOS switch on, grey off, a white knob (src/themeData.js IOS).
  // The iOS look (not Bento): the iOS 27 pill switch used in Settings (src/iosChrome.js), so Reminders, Ring settings and every
  // other page show the same switch instead of the old small Android one.
  if (t.ios && !t.bento) return <IosSwitch value={!!props.value} onValueChange={props.onValueChange} accessibilityLabel={props.accessibilityLabel} disabled={props.disabled} />;
  if (t.ios) return <NativeSwitch {...props} trackColor={{ false: t.iosTok.switchOff, true: t.iosTok.green }} thumbColor={t.iosTok.knobColor} ios_backgroundColor={t.iosTok.switchOff} />;
  return (
    <NativeSwitch
      {...props}
      trackColor={{ false: g.trackOff, true: t.bento ? BENTO.grads.violet.colors[0] : trackColor?.true || t.accent }}
      thumbColor={thumbColor || g.thumb}
      ios_backgroundColor={g.trackOff}
    />
  );
}
