/**
 * The pastel gradient tile of the Widgets look (from the widgets-cards kit): a soft two-tone box with dark text that dips a little when
 * pressed. Tiles stay pastel in light and dark, as in the kit. Used by the Settings cards.
 */
import { softSpring } from '../kit/softMotionCore';
import React from 'react';
import { View, Text, Pressable, Animated } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { TILE, GRID } from './widgetTokens';

const START = { x: 0.25, y: 0 }; const END = { x: 0.75, y: 1 };

/** A pressable that dips to 0.96 and springs back. */
export function PressScale({ onPress, style, children, ...rest }) {
  const s = React.useRef(new Animated.Value(1)).current;
  const to = (x) => Animated.spring(s, { toValue: x, ...(x < 1 ? { speed: 40, bounciness: 0 } : softSpring(40, 4)), useNativeDriver: true }).start();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} onPressIn={() => to(0.96)} onPressOut={() => to(1)} style={style} {...rest}>
      <Animated.View style={{ transform: [{ scale: s }] }}>{children}</Animated.View>
    </Pressable>
  );
}

/** A settings tile: `grad` (a key of TILE), a name, a line under it and a faint symbol; `fs` scales the text with the app's text size. */
export function SettingTile({ grad = 'violet', title, value, sub, mark, onPress, fs = (n) => n, style }) {
  const g = TILE[grad] || TILE.violet;
  return (
    <PressScale onPress={onPress} accessibilityRole="button" accessibilityLabel={[title, value, sub].filter(Boolean).join('. ')} style={style}>
      <LinearGradient colors={g.colors} start={START} end={END} style={{ borderRadius: GRID.radius, padding: GRID.pad, minHeight: 96, overflow: 'hidden' }}>
        <Text style={{ position: 'absolute', right: 8, bottom: -4, fontSize: fs(46), opacity: 0.16 }}>{mark}</Text>
        <Text numberOfLines={1} style={{ color: g.ink, fontSize: fs(16), fontWeight: '700' }}>{title}</Text>
        <View style={{ flex: 1, minHeight: 6 }} />
        {value != null ? <Text numberOfLines={1} style={{ color: g.ink, fontSize: fs(22), fontWeight: '800', letterSpacing: -0.4 }}>{value}</Text> : null}
        <Text numberOfLines={2} style={{ color: g.dim, fontSize: fs(12.5), fontWeight: '600', marginRight: 26 }}>{sub}</Text>
      </LinearGradient>
    </PressScale>
  );
}
