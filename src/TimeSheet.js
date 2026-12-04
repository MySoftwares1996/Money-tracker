import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Sheet, Btn } from './ui';
import BigTimePicker from './BigTimePicker';

/** A sheet with the minute-by-minute time picker and OK: what a time field opens instead of the phone's clock dial. */
export default function TimeSheet({ visible, value, title = 'Select time', onChange, onClose }) {
  const [draft, setDraft] = useState(value || '09:00');
  useEffect(() => { if (visible) setDraft(value || '09:00'); }, [visible, value]);
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <BigTimePicker value={draft} onChange={setDraft} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Btn title="Cancel" kind="soft" onPress={onClose} /></View>
        <View style={{ flex: 1 }}><Btn title="OK" onPress={() => { onChange(draft); onClose(); }} /></View>
      </View>
    </Sheet>
  );
}
