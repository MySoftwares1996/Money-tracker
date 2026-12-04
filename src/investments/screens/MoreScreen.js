import { ScrollView, View } from 'react-native';
import Calc from '../calc';
import { CATEGORIES } from '../categories';
import { useTheme } from '../theme';
import { rowsFor, useStore } from '../store';
import { moneyShort } from '../format';
import { Group, LargeTitle, ListRow, SectionLabel } from '../components/ui';

const EXTRA = ['property', 'epf', 'others'];

/** More: the asset types without their own tab, plus backup and settings. */
export default function MoreScreen({ onOpenCat, onAction, themeLabel, updateHint, embedded = false }) {
  const t = useTheme();
  const { state } = useStore();
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 }}>
        <LargeTitle>More</LargeTitle>
        <SectionLabel>Investments</SectionLabel>
        <Group inset={56}>
          {EXTRA.map((id) => {
            const cat = CATEGORIES.find((c) => c.id === id);
            const rows = rowsFor(state, cat);
            const s = Calc.summarize(rows.map((r) => r.v));
            return (
              <ListRow key={id} icon={cat.icon} color={t[cat.colorKey]} title={id === 'others' ? 'Other investments' : cat.label}
                subtitle={rows.length ? `${rows.length} holding${rows.length === 1 ? '' : 's'}` : 'Nothing yet'}
                value={rows.length ? moneyShort(s.current) : undefined} chevron onPress={() => onOpenCat(id)} />
            );
          })}
        </Group>

        <SectionLabel>Prices</SectionLabel>
        <Group>
          <ListRow title="Refresh all prices" subtitle="Fund NAV, stock prices, gold, silver and platinum rates" chevron onPress={() => onAction('prices')} />
        </Group>

        <SectionLabel>Your data</SectionLabel>
        <Group>
          {embedded ? <ListRow title="Back up and restore" subtitle="One file for the whole app: Settings > Backup. Old Investment Tracker files open there too." /> : null}
          {embedded ? null : <ListRow title="Back up data" subtitle="Save a file to Drive, email or WhatsApp" chevron onPress={() => onAction('backup')} />}
          {embedded ? null : <ListRow title="Restore from backup" chevron onPress={() => onAction('restore')} />}
          <ListRow title="Export all as CSV" subtitle="Open in Excel or Google Sheets" chevron onPress={() => onAction('csvAll')} />
        </Group>

        <SectionLabel>{embedded ? 'Sample' : 'App'}</SectionLabel>
        <Group>
          {embedded ? null : <ListRow title="Appearance" value={themeLabel} chevron onPress={() => onAction('theme')} />}
          {embedded ? null : <ListRow title="Check for updates" subtitle={updateHint} chevron onPress={() => onAction('update')} />}
          <ListRow title="Load sample data" chevron onPress={() => onAction('sample')} />
        </Group>

        <View style={{ height: 20 }} />
        <Group>
          <ListRow title="Clear all data" destructive onPress={() => onAction('clear')} />
        </Group>
      </ScrollView>
    </View>
  );
}
