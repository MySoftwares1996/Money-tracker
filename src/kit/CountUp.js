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

export const COUNT_MAX_CHARS = 11;

/** Indian grouping (12,34,567) with `decimals` places, the way the app writes money. */
export function groupIN(n, decimals = 0) {
  const neg = n < 0;
  const fixed = Math.abs(n).toFixed(decimals);
  const [int, frac] = fixed.split('.');
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${rest ? `${rest},${last3}` : last3}${frac ? `.${frac}` : ''}`;
}

/** The parts of a written amount ("−₹1,23,456.50 left"): { before, value, decimals, after }, or null when there is no number in it. */
export function moneyParts(text) {
  const m = /^([^\d]*?)(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(String(text == null ? '' : text));
  if (!m || !/^[−+-]?\s*₹?\s*$/.test(m[1])) return null;     // only an amount: "₹1,234", "−₹500", "1,234" (not "v1.2.8")
  const digits = m[2].replace(/,/g, '');
  const value = Number(digits);
  if (!Number.isFinite(value)) return null;
  const dot = digits.indexOf('.');
  return { before: m[1], value, decimals: dot < 0 ? 0 : digits.length - dot - 1, after: m[3] };
}

/**
 * A written amount that counts up to itself when it first shows and glides to each new value (Soft pass): the hero figures
 * (Spent this month, Free until salary, You owe, the portfolio). Text without a number is shown as it is. Reduce motion: no counting.
 */
export function CountText({ text, style, ...rest }) {
  const p = moneyParts(text);
  const v = useCountValue(p ? p.value : 0, { decimals: p ? Math.min(2, p.decimals) : 0 });
  // A very long figure is shown as it is: while counting it would grow past the width and shrink mid-way (adjustsFontSizeToFit).
  if (!p || String(text).length > COUNT_MAX_CHARS) return <Text {...rest} style={style}>{text}</Text>;
  return <Text {...rest} style={style}>{`${p.before}${groupIN(v, p.decimals)}${p.after}`}</Text>;
}
