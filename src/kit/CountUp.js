/**
 * A number that counts up to its value once when it first appears (and follows it afterwards); with reduce motion it just shows the value.
 *
 *   <CountUp value={105185.84} format={(n) => inr(n)} style={...} />    `format` gets the whole current number (or the fraction while it runs when `decimals`)
 *   useCountValue(value, { decimals })                                   the animated number for your own Text
 * Uses the app's useCountUp (src/iosMotion.js) for whole numbers; `decimals` > 0 scales the value so paise count up too.
 */
import React from 'react';
import { Text } from 'react-native';
import { useCountUp } from '../iosMotion';

export function useCountValue(value, { decimals = 0 } = {}) {
  const scale = 10 ** Math.max(0, Math.min(4, decimals));
  const whole = useCountUp(Math.round((Number(value) || 0) * scale));
  return whole / scale;
}

export default function CountUp({ value, format, decimals = 0, style, ...rest }) {
  const v = useCountValue(value, { decimals });
  return <Text {...rest} style={style}>{format ? format(v) : String(v)}</Text>;
}
