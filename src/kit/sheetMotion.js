/**
 * The motion of every bottom sheet (src/ui.js Sheet, iOS look): the dimmed backdrop fades in while the sheet springs up from the bottom,
 * and both leave again when it closes. The Modal stays mounted until the exit has finished. It follows the same switches as all motion
 * (reduce motion unless "Always show animations", Smooth and soft mode); it does NOT depend on a navigator, because a sheet can sit
 * outside one.
 *
 *   const m = useSheetMotion(visible);   { mounted, settled, y, backdrop }:
 *     mounted   give this to <Modal visible> (true until the exit has ended)
 *     settled   the entrance has ended: draw the sheet and its backdrop plainly, with no animated style left on them
 *     y         Animated.Value 1 (off screen) .. 0 (in place): translateY = y x the window height
 *     backdrop  Animated.Value 0..1 for the scrim's opacity
 *
 * Two rules keep a sheet from ever getting stuck on screen:
 *   1. "mounted" is worked out while rendering (sheetPhase in kitCore.js), so there is no frame with the Modal torn down between the
 *      caller hiding the sheet and the exit starting (that frame made the exit run on views that had just been recreated, and the sheet
 *      never closed).
 *   2. The exit ends on a timer as well as on the animation's own callback (and whether or not that callback says it finished), so a
 *      cancelled or never-reported animation can only delay the close by a moment, never block it.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { useReduceMotion } from '../iosMotion';
import { isSmooth } from '../smoothMode';
import { motionPlan } from '../iosMotionCore';
import { sheetPlan, sheetPhase, sheetMounted, SHEET_FAILSAFE_MS } from './kitCore';
import { SPRING } from './tokens';

export function useSheetMotion(visible) {
  const reduce = useReduceMotion();
  const y = useRef(new Animated.Value(visible ? 0 : 1)).current;
  const backdrop = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const [phase, setPhase] = useState(visible ? 'open' : 'closed');
  const [settled, setSettled] = useState(!!visible);
  const seen = useRef(!!visible);
  const shown = useRef(!!visible);        // the sheet has been open at least once (nothing to leave before that)
  let ph = phase;
  if (seen.current !== !!visible) {       // the caller changed `visible`: the phase changes in this very render
    seen.current = !!visible;
    ph = sheetPhase(phase, visible ? 'show' : 'hide');
    setPhase(ph);
    if (visible) setSettled(false);
  }
  useEffect(() => {
    const sp = sheetPlan({ ...motionPlan({ reduce, smooth: isSmooth(), focused: true }) });
    let cancelled = false;
    let timer = null;
    let anim = null;
    if (visible) {
      shown.current = true;
      if (!sp.animate) { y.setValue(0); backdrop.setValue(1); setSettled(true); return undefined; }
      y.setValue(1); backdrop.setValue(0);
      const done = () => { if (!cancelled) { y.setValue(0); backdrop.setValue(1); setSettled(true); } };
      anim = Animated.parallel([
        sp.spring ? Animated.spring(y, { toValue: 0, ...SPRING.soft, useNativeDriver: true }) : Animated.timing(y, { toValue: 0, duration: sp.inMs, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(backdrop, { toValue: 1, duration: sp.backdropMs, useNativeDriver: true }),
      ]);
      anim.start(done);
      timer = setTimeout(done, Math.max(sp.inMs, 600) + SHEET_FAILSAFE_MS);
    } else {
      if (!shown.current) return undefined;
      const close = () => { if (!cancelled) { setSettled(false); setPhase((p) => sheetPhase(p, 'leaveDone')); } };
      if (!sp.animate) { y.setValue(1); backdrop.setValue(0); close(); return undefined; }
      setSettled(false);
      anim = Animated.parallel([
        Animated.timing(y, { toValue: 1, duration: sp.outMs, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        Animated.timing(backdrop, { toValue: 0, duration: sp.outMs, useNativeDriver: true }),
      ]);
      anim.start(() => { if (!cancelled) { y.setValue(1); backdrop.setValue(0); close(); } });   // finished or not: the exit is over
      timer = setTimeout(close, sp.outMs + SHEET_FAILSAFE_MS);
    }
    return () => { cancelled = true; if (timer) clearTimeout(timer); if (anim) anim.stop(); };
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  return { mounted: sheetMounted(ph), settled: settled && ph === 'open', y, backdrop };
}
