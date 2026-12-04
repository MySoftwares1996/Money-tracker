import React, { useState, useRef } from 'react';
import { View, Text, Pressable, PanResponder } from 'react-native';
import { useTheme } from './theme';
import { tr } from './i18n';
import { to12, setPm, setMinute, setHour12 } from './alarmQuickUI';

const DIAL = 264;

/**
 * The round clock: tap or drag anywhere on it. In "hour" mode the numbers are the 12 hours; lifting the finger moves on to
 * the minutes (every 5 on the face, any minute 0-59 by dragging). The chosen number sits in a violet circle on the hand.
 */
function Dial({ value, onChange, mode, setMode }) {
  const t = useTheme();
  const c = to12(value);
  const live = useRef({});
  live.current = { value, onChange, mode, setMode };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => set(e),
    onPanResponderMove: (e) => set(e),
    onPanResponderRelease: () => { if (live.current.mode === 'h') live.current.setMode('m'); },
  })).current;
  function set(e) {
    const { value: v, onChange: oc, mode: md } = live.current;
    const x = e.nativeEvent.locationX - DIAL / 2, y = e.nativeEvent.locationY - DIAL / 2;
    if (x === 0 && y === 0) return;
    const deg = (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360;
    if (md === 'h') oc(setHour12(v, (Math.round(deg / 30) % 12) || 12));
    else oc(setMinute(v, Math.round(deg / 6) % 60));
  }
  const hourMode = mode === 'h';
  const angle = hourMode ? (c.h12 % 12) * 30 : c.m * 6;
  const R = DIAL / 2 - 34;                 // the ring the numbers sit on
  const knob = 40;
  const shown = hourMode ? c.h12 : c.m;
  const nums = [];
  for (let i = 1; i <= 12; i++) {
    const a = (i * 30 * Math.PI) / 180;
    const label = hourMode ? i : (i * 5) % 60;
    const on = hourMode ? c.h12 === i : c.m === label;
    nums.push(<Text key={i} style={{ position: 'absolute', width: 40, textAlign: 'center', left: DIAL / 2 + R * Math.sin(a) - 20, top: DIAL / 2 - R * Math.cos(a) - 11, color: on ? '#fff' : t.text, fontSize: t.fs(19), fontWeight: on ? '800' : '500', zIndex: 2 }}>{hourMode ? label : String(label).padStart(2, '0')}</Text>);
  }
  // A minute that is not a multiple of 5 has no number: the knob shows it instead.
  const odd = !hourMode && c.m % 5 !== 0;
  return (
    <View {...pan.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={`${tr(hourMode ? 'Hour' : 'Minute')} ${shown}. ${tr('Drag to set')}`}
      style={{ width: DIAL, height: DIAL, borderRadius: DIAL / 2, backgroundColor: t.bg, alignSelf: 'center', marginVertical: 8 }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: DIAL, height: DIAL }}>
        <View style={{ position: 'absolute', left: 0, top: 0, width: DIAL, height: DIAL, transform: [{ rotate: `${angle}deg` }] }}>
          <View style={{ position: 'absolute', left: DIAL / 2 - 1.5, top: DIAL / 2 - R, width: 3, height: R, backgroundColor: t.ios ? t.iosTok.blue : t.accent }} />
          <View style={{ position: 'absolute', left: DIAL / 2 - knob / 2, top: DIAL / 2 - R - knob / 2, width: knob, height: knob, borderRadius: knob / 2, backgroundColor: t.ios ? t.iosTok.blue : t.accent, alignItems: 'center', justifyContent: 'center' }}>
            {odd && <Text style={{ color: '#fff', fontWeight: '800', fontSize: t.fs(15), transform: [{ rotate: `${-angle}deg` }] }}>{String(c.m).padStart(2, '0')}</Text>}
          </View>
        </View>
        <View style={{ position: 'absolute', left: DIAL / 2 - 6, top: DIAL / 2 - 6, width: 12, height: 12, borderRadius: 6, backgroundColor: t.ios ? t.iosTok.blue : t.accent }} />
        {nums}
      </View>
    </View>
  );
}

/**
 * The time picker used everywhere a time is chosen: the time in big digits (tap the hour or the minute to switch between
 * them), AM / PM beside it and one round clock to tap or drag. `value` is 'HH:MM'.
 */
export default function BigTimePicker({ value, onChange }) {
  const t = useTheme();
  const c = to12(value);
  const [mode, setMode] = useState('h');
  const seg = (k, text, label) => (
    <Pressable onPress={() => setMode(k)} accessibilityRole="button" accessibilityState={{ selected: mode === k }} accessibilityLabel={`${tr(label)} ${text}`}
      style={{ paddingHorizontal: 12, paddingVertical: 2, borderRadius: 16, backgroundColor: mode === k ? t.glass.press : 'transparent' }}>
      <Text style={{ color: mode === k ? (t.ios ? t.iosTok.blue : t.accentText || t.accent) : t.text, fontSize: t.fs(52), fontWeight: '700' }}>{text}</Text>
    </Pressable>
  );
  return (
    <View style={{ alignItems: 'center', marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {seg('h', String(c.h12), 'Hour')}
        <Text style={{ color: t.text, fontSize: t.fs(48), fontWeight: '700' }}>:</Text>
        {seg('m', String(c.m).padStart(2, '0'), 'Minute')}
        <View style={{ marginLeft: 12, gap: 6 }}>
          {[['AM', false], ['PM', true]].map(([k, pm]) => {
            const on = c.pm === pm;
            return (
              <Pressable key={k} onPress={() => onChange(setPm(value, pm))} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={{ minWidth: 52, paddingVertical: 8, borderRadius: 12, alignItems: 'center', backgroundColor: on ? (t.ios ? t.iosTok.blue : t.accent) : t.bg }}>
                <Text style={{ color: on ? '#fff' : t.textDim, fontWeight: '800', fontSize: t.fs(14) }}>{k}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Text style={{ color: t.textDim, fontSize: t.fs(13) }}>{tr(mode === 'h' ? 'Tap the hour' : 'Now the minutes')}</Text>
      <Dial value={value} onChange={onChange} mode={mode} setMode={setMode} />
    </View>
  );
}
