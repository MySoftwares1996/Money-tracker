import { softSpring } from './kit/softMotionCore';
import { Animated, Easing } from 'react-native';
import { isSmooth } from './smoothMode';

/**
 * Settle a value at `toValue`: a spring with a little bounce normally, a short ease-out timing in smooth mode (no
 * overshoot, and always on the native driver). For transform and opacity values only.
 */
export function settle(value, toValue, { speed = 18, bounciness = 0, ms = 220, native = true } = {}) {   // Softer ×3: no bounce (was 18 / 8 / 160)
  if (isSmooth()) return Animated.timing(value, { toValue, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: native });
  return Animated.spring(value, { toValue, ...softSpring(speed, bounciness), useNativeDriver: native });
}
