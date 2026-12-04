import { Animated, Easing } from 'react-native';
import { isSmooth } from './smoothMode';

/**
 * Settle a value at `toValue`: a spring with a little bounce normally, a short ease-out timing in smooth mode (no
 * overshoot, and always on the native driver). For transform and opacity values only.
 */
export function settle(value, toValue, { speed = 18, bounciness = 8, ms = 160, native = true } = {}) {
  if (isSmooth()) return Animated.timing(value, { toValue, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: native });
  return Animated.spring(value, { toValue, speed, bounciness, useNativeDriver: native });
}
