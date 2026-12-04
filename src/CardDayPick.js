import React from 'react';
import { Text } from 'react-native';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { usePal } from './iosMoney';
import { Sheet } from './ui';
import { Chip, ChipRow } from './kit/Chip';
import { ordinal } from './cardPlanCore';

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

/** A sheet of small chips to choose a day of the month, 1 to 31 (a statement day or a due day), or "Not set". onPick(0) clears it. */
export default function DayPick({ visible, onClose, title, value, onPick }) {
  const t = useTheme();
  const K = usePal();
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <Text style={{ color: K.dim, fontSize: t.fs(13), marginBottom: 10 }}>{value ? tr(ordinal(value)) : tr('Not set')}</Text>
      <ChipRow wrap>
        {DAYS.map((n) => <Chip key={n} label={String(n)} accessibilityLabel={trf('Day {n}', { n })} selected={value === n} onPress={() => onPick(n)} />)}
        <Chip label="Not set" accessibilityLabel={tr('Not set')} onPress={() => onPick(0)} />
      </ChipRow>
    </Sheet>
  );
}
