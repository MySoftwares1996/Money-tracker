import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CATEGORIES } from '../categories';
import { useTheme } from '../theme';
import { Group, ListRow } from './ui';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** The "+" chooser: add any kind of holding, or import stocks from a screenshot. */
export default function AddMenu({ visible, currentCat, onClose, onAdd, onEntry, onImport }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  // The type you are looking at comes first.
  // Stocks and funds are added with New entry; the other asset types keep their own forms.
  const cats = CATEGORIES.filter((c) => c.id !== 'stocks' && c.id !== 'mf').sort((a, b) => (b.id === currentCat) - (a.id === currentCat));
  const pick = (fn) => () => { onClose(); setTimeout(fn, 250); };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: t.overlay }]} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: t.bg, paddingBottom: insets.bottom + 12 }]} onPress={() => {}}>
          <View style={[styles.grabber, { backgroundColor: t.line }]} />
          <Text style={[styles.title, { color: t.text }]}>Add to your portfolio</Text>
          <Group inset={56}>
            <ListRow icon="plus" color={t.accent} title="New entry" subtitle="Buy, SIP or sell a stock or mutual fund"
              accessibilityLabel="New entry" chevron onPress={pick(onEntry)} />
          </Group>
          <View style={{ height: 14 }} />
          <Group inset={56}>
            {cats.map((c) => (
              <ListRow key={c.id} icon={c.icon} color={t[c.colorKey]} title={c.id === 'others' ? 'Other investment' : cap(c.singular)}
                subtitle={c.id === 'others' ? 'PPF, NPS, FD, RD, bonds, crypto, cash…' : undefined}
                accessibilityLabel={`Add ${c.singular}`} chevron onPress={pick(() => onAdd(c.id))} />
            ))}
          </Group>
          <View style={{ height: 14 }} />
          <Group inset={56}>
            <ListRow icon="camera" color={t.accent} title="Import from a broker screenshot" subtitle="A stock or mutual fund, read on this phone"
              chevron onPress={pick(onImport)} />
          </Group>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 8 },
  grabber: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 10 },
  title: { fontSize: 20, fontWeight: '800', marginBottom: 12, marginLeft: 2 },
});
