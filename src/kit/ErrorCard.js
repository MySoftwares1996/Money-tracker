import React from 'react';
import { View, Text } from 'react-native';
import { useTheme } from '../theme';
import { tr } from '../i18n';
import { panel } from '../panelStyle';
import { UiGlyph } from '../uiIcons';
import { Chip } from './Chip';

/**
 * The one card for something that did not work: a warning icon, what happened in a short title, the whole reason (selectable, so it can be
 * copied) and up to three small chips for what to do next - the first chip is the main one.
 *
 *   <ErrorCard title="Backup did not finish" text={reason} actions={[{ label: 'Try again', onPress }, { label: 'Open settings', onPress }]} />
 *   tone: 'bad' (red, the default) | 'warn' (orange)
 */
export default function ErrorCard({ title, text, actions = [], tone = 'bad', style }) {
  const t = useTheme();
  const k = t.iosTok;
  const colour = tone === 'warn' ? k.icons.orange : k.red;
  const shown = actions.filter((a) => a && a.label).slice(0, 3);
  return (
    <View accessible accessibilityRole="alert" accessibilityLabel={`${tr(title)}. ${text ? tr(text) : ''}`}
      style={[{ ...panel(t), padding: 14, marginBottom: 12, borderWidth: 1, borderColor: colour }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <UiGlyph name="warning" size={Math.round(t.fs(20))} color={colour} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={{ color: k.label, fontWeight: '700', fontSize: t.fs(15.5) }}>{tr(title)}</Text>
          {!!text && <Text selectable style={{ color: k.secondary, fontSize: t.fs(13.5), marginTop: 4 }}>{tr(text)}</Text>}
        </View>
      </View>
      {!!shown.length && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
          {shown.map((a, i) => <Chip key={a.label} label={a.label} selected={i === 0} onPress={a.onPress} />)}
        </View>
      )}
    </View>
  );
}
