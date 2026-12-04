/**
 * The decisions behind the real blur (src/blurSafe.js), kept free of React and native code so they can be tested.
 *
 * expo-blur is a native module. Phones still on a build made before it was added get this JavaScript by an over-the-air
 * update, and drawing its BlurView there would fail (no view config for ExpoBlurView - a red-box error). So the blur is
 * used only when the running build really has it: the module 'ExpoBlur' is installed and it registers the native views
 * the blur needs. Those names are the ones expo-blur 57 registers (android/src/main/java/expo/modules/blur/BlurModule.kt:
 * Name("ExpoBlur"), View Name("ExpoBlurView") and Name("ExpoBlurTargetView"); build/NativeBlurModule*.js asks for the same).
 */

export const BLUR_MODULE = 'ExpoBlur';
export const BLUR_VIEW = 'ExpoBlurView';
export const BLUR_TARGET_VIEW = 'ExpoBlurTargetView';

/**
 * Whether this build can draw expo-blur's views.
 * getModule(name): the native module or null (expo-modules-core's requireOptionalNativeModule).
 * getViewConfig(module, view): the native view's config or null (globalThis.expo.getViewConfig).
 * Android needs the blur target view too (the blur there draws a target's snapshot); iOS only the blur view.
 * Anything that throws counts as "not there" (and goes to onError - blurSafe passes quiet()).
 */
export function detectBlur(args) {
  return detectBlurWhy(args) === 'ok';
}

/** The same, saying which check failed: 'ok', 'os', 'module' (no ExpoBlur module in the build), 'config' (no view-config lookup), 'view' (no blur view), 'target' (no blur target view) or 'error'. For the Glass blur row. */
export function detectBlurWhy({ os, getModule, getViewConfig, onError }) {
  if (os !== 'android' && os !== 'ios') return 'os';
  try {
    if (!getModule || !getModule(BLUR_MODULE)) return 'module';
    if (typeof getViewConfig !== 'function') return 'config';
    if (!getViewConfig(BLUR_MODULE, BLUR_VIEW)) return 'view';
    if (os === 'android' && !getViewConfig(BLUR_MODULE, BLUR_TARGET_VIEW)) return 'target';
    return 'ok';
  } catch (e) {
    onError?.(e);
    return 'error';
  }
}

/**
 * Whether this phone is one the real blur stays smooth on. The blur is cheap only on Android 12 (API 31) and newer, where
 * the GPU blurs the page as it is drawn; on older Android BlurView redraws the whole page behind the dock into a bitmap on
 * every frame, in software, which made scrolling stutter and the app seem to hang. A phone with little memory (under
 * BLUR_MIN_RAM, about a 3 GB phone or smaller) gets the faked glass too. An unknown memory size does not count against it.
 */
export const BLUR_MIN_API = 31;
export const BLUR_MIN_RAM = 3.5e9;
export function deviceCanBlur({ os, apiLevel, totalMemory }) {
  if (os === 'android' && !(Number(apiLevel) >= BLUR_MIN_API)) return false;
  if (Number(totalMemory) > 0 && Number(totalMemory) < BLUR_MIN_RAM) return false;
  return true;
}

/**
 * Whether one panel (the dock, a sheet's strip) draws the real blur right now.
 * supported: detectBlur's answer (and deviceCanBlur's). reduce: Reduce transparency (the setting or the phone's own) - always
 * the plain look. reduceMotion: the phone's Remove animations setting, which a person also turns on to make a slow phone faster.
 * intensity: the theme's strength for this panel (0 = none). Android blurs a target's snapshot, so it also needs one
 * (hasTarget); without it expo-blur would only warn and draw a flat tint, so the faked glass stays instead.
 */
export function blurOn({ supported, reduce, os, intensity, hasTarget, reduceMotion }) {
  if (!supported || reduce || reduceMotion || !(intensity > 0)) return false;
  if (os === 'android' && !hasTarget) return false;
  return true;
}

/** The props given to expo-blur's BlurView for a panel. blurMethod, not the deprecated experimentalBlurMethod (57 warns). */
export function blurViewProps(glass, kind) {
  const b = glass.blur || {};
  return { tint: b.tint === 'dark' ? 'dark' : 'light', intensity: b[kind] || 0, blurMethod: 'dimezisBlurView' };
}
