import React from 'react';
import { View, Platform, AccessibilityInfo } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { quiet } from './errorLog';
import { isSmooth } from './smoothMode';
import { detectBlurWhy, deviceCanBlur, blurOn, blurViewProps } from './blurCore';

/**
 * Real blur, only where the running build has it.
 *
 * expo-blur is native. A phone on a build made before it was added still gets this code by an over-the-air update, and
 * there its BlurView has no native view behind it (a red-box error the moment it draws). So nothing imports expo-blur
 * directly: this file asks the native side first (detectBlur: the 'ExpoBlur' module and its ExpoBlurView /
 * ExpoBlurTargetView view configs) and only then requires the package, once. Everywhere else - an older build, the web,
 * Reduce transparency, a panel with nothing to blur - the faked glass is drawn exactly as before: no extra views at all.
 *
 * Android's blur (dimezisBlurView) draws a snapshot of a "blur target" - the content behind the panel, which must not
 * contain the panel itself. A BlurScope holds that target: Screen and SheetFrame open one, the content goes in a
 * <BlurTarget>, and the dock (or the strip) outside it blurs it through <BlurFill>.
 */

let supported = null;
let blurLib = null;
// The iOS glass look blurs on its own say-so (Settings > Look and feel > Glass blur), also while Smooth and soft mode is on (which is the default).
let glassBlur = false;
export const setGlassBlur = (on) => { glassBlur = !!on; };
const smoothBlocks = () => isSmooth() && !glassBlur;

/** The phone's memory in bytes (expo-device, read without importing it: an older build may not have it), or null. */
function phoneMemory() {
  try { return requireOptionalNativeModule('ExpoDevice')?.totalMemory ?? null; } catch (e) { quiet('blur')(e); return null; }
}

/**
 * Whether this build has expo-blur's native views and the phone can draw them smoothly (deviceCanBlur: Android 12 or newer,
 * enough memory). Asked once. Without it every page is drawn exactly as on a build without expo-blur: no blur target either.
 */
export function blurSupported() {
  // Smooth and soft mode never blurs: no BlurView, no blur target, the flat fallback everywhere (checked on every call, not cached).
  if (smoothBlocks()) return false;
  return buildCanBlur();
}

let moduleOk = null;
let detail = 'ok';
let deviceOk = null;
/** What the build and the phone can do, whatever smooth mode says (asked once). */
function buildCanBlur() {
  if (supported === null) {
    detail = detectBlurWhy({
      os: Platform.OS,
      getModule: requireOptionalNativeModule,
      getViewConfig: typeof globalThis.expo?.getViewConfig === 'function' ? (m, v) => globalThis.expo.getViewConfig(m, v) ?? null : undefined,
      onError: quiet('blur'),
    });
    moduleOk = detail === 'ok';
    deviceOk = deviceCanBlur({ os: Platform.OS, apiLevel: Platform.Version, totalMemory: phoneMemory() });
    supported = moduleOk && deviceOk;
  }
  return supported;
}

/** Which check failed when this build has no blur ('module', 'config', 'view', 'target', 'error', 'os'), for the Glass blur row. */
export const blurDetail = () => { buildCanBlur(); return detail; };

/** Why the real blur is or is not available on this phone, for the Glass blur setting: 'ok', 'build' (this app build has no blur), 'phone' (too old or too little memory) or 'motion' (Remove animations is on). */
export function blurWhy() {
  buildCanBlur();
  if (!moduleOk) return 'build';
  if (!deviceOk) return 'phone';
  if (reduceMotion) return 'motion';
  return 'ok';
}

// The phone's Remove animations setting, kept current: with it on, the panels keep the faked glass.
let reduceMotion = false;
try {
  AccessibilityInfo?.isReduceMotionEnabled?.()?.then?.((v) => { reduceMotion = !!v; }, quiet('blur'));
  AccessibilityInfo?.addEventListener?.('reduceMotionChanged', (v) => { reduceMotion = !!v; });
} catch (e) { quiet('blur')(e); }

/** expo-blur itself, required only after blurSupported() said yes (so its native lookups never run on an older build). */
function lib() {
  if (!blurLib && buildCanBlur()) {
    try { blurLib = require('expo-blur'); } catch (e) { quiet('blur')(e); supported = false; }
  }
  return blurLib;
}

/** The blur target of the page around a panel: a ref that a <BlurTarget> fills in. */
export const BlurScopeCtx = React.createContext(null);

/** A new scope for a page (Screen, SheetFrame): the ref its BlurTarget fills and its panels read. */
export function useBlurScope() {
  const outer = React.useContext(BlurScopeCtx);
  const own = React.useRef(null);
  return outer || own;
}

/**
 * The content a panel blurs. Without the blur it is nothing but its children (the page is drawn exactly as before);
 * with it, expo-blur's BlurTargetView around them, attached to `scope` (or the page's scope).
 */
export function BlurTarget({ scope, style, children, keep = false }) {
  const fromPage = React.useContext(BlurScopeCtx);
  const ref = scope || fromPage;
  // `keep`: a page that was opened with the target keeps it when smooth mode is switched on meanwhile, so what is inside
  // it is not rebuilt (Screen passes it; smooth mode only stops new pages from making a target).
  const L = ref && (keep ? buildCanBlur() : blurSupported()) ? lib() : null;
  if (!L) return <>{children}</>;
  const Target = L.BlurTargetView;
  return <Target ref={ref} collapsable={false} style={style}>{children}</Target>;
}

/**
 * Whether a panel draws the real blur: the build has it, the phone can draw it smoothly, Reduce transparency and Remove
 * animations are off, the theme gives it a strength, and (Android) its scope's target is on screen. Checked after the first frame, once the target is attached.
 */
export function useBlurOn(t, kind, scope) {
  const fromPage = React.useContext(BlurScopeCtx);
  const ref = scope || fromPage;
  const smooth = smoothBlocks();
  const [hasTarget, setHasTarget] = React.useState(false);
  React.useEffect(() => { setHasTarget(!!ref?.current); }, [ref]);
  if (smooth) return false;
  return blurOn({ supported: blurSupported(), reduce: !!t.glass.reduce, reduceMotion, os: Platform.OS, intensity: blurViewProps(t.glass, kind).intensity, hasTarget }) && !!lib();
}

const FILL = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 };

/**
 * The blurred layer of a panel, put first inside it while useBlurOn says so: the blur, clipped to the panel's corners,
 * and the panel's own see-through fill over it (the panel's background goes transparent meanwhile), so the glass looks
 * as it did, only with what is behind it softened.
 */
export function BlurFill({ t, kind, radius = 0, fill, scope }) {
  const fromPage = React.useContext(BlurScopeCtx);
  const ref = scope || fromPage;
  const L = smoothBlocks() ? null : lib();
  if (!L) return null;
  const BlurView = L.BlurView;
  const p = blurViewProps(t.glass, kind);
  return (
    <View pointerEvents="none" style={[FILL, { borderRadius: radius, overflow: 'hidden' }]}>
      <BlurView tint={p.tint} intensity={p.intensity} blurMethod={p.blurMethod} blurTarget={Platform.OS === 'android' ? ref : undefined} style={FILL} />
      {!!fill && <View style={[FILL, { backgroundColor: fill }]} />}
    </View>
  );
}
