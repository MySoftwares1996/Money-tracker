import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Calc from '../calc';
import { CATEGORIES } from '../categories';
import { useTheme } from '../theme';
import { countHoldings, rowsFor, useStore } from '../store';
import { refreshWithAlert } from '../components/refreshAlert';
import { gainsTotal } from '../gainsTotal';
import { fmtDate, fmtTime, money, moneyShort, pct, signed, today } from '../format';
import { FloatingAdd, Group, LargeTitle, ListRow, Muted, SectionLabel } from '../components/ui';
import TargetCard from '../components/TargetCard';
import { CountText } from '../../kit/CountUp';

/** Home: net worth and one list of everything you own. */
export default function Home({ onOpenCat, onAdd, onLoadSample, onRestore, onImport }) {
  const t = useTheme();
  const { state, refresh } = useStore();
  const [refreshing, setRefreshing] = useState(false);
  const total = countHoldings(state);

  const data = useMemo(() => {
    const perCat = CATEGORIES.map((cat) => {
      const rows = rowsFor(state, cat);
      return { cat, n: rows.length, s: Calc.summarize(rows.map((r) => r.v)) };
    });
    const all = Calc.summarize(perCat.map((x) => x.s));
    // Today's move: only the holdings with a live quote and a previous close count.
    all.day = perCat.reduce((a, x) => a + x.s.day, 0);
    all.dayHoldings = perCat.reduce((a, x) => a + x.s.dayHoldings, 0);
    all.dayPct = all.dayHoldings && all.current - all.day > 0 ? all.day / (all.current - all.day) : null;
    const soon = state.holdings.others
      .filter((x) => Calc.toDate(x.maturityDate))
      .map((x) => ({ x, days: Calc.daysBetween(today(), x.maturityDate) }))
      .filter((m) => m.days <= 60)
      .sort((a, b) => a.days - b.days);
    const moves = perCat.flatMap((x) => rowsFor(state, x.cat).filter((r) => r.gainPct != null && r.v.invested > 0).map((r) => ({ id: r.item.id, name: r.item.name || r.item.title || x.cat.label, pct: r.gainPct })));
    moves.sort((a, b) => b.pct - a.pct);
    const best = moves.filter((m) => m.pct > 0).slice(0, 2);
    const worst = moves.slice().reverse().filter((m) => m.pct < 0).slice(0, 2);
    return { perCat, all, soon, best, worst };
  }, [state]);

  const gainRows = data.perCat.filter((x) => ['stocks', 'mf', 'metals'].includes(x.cat.id) && (x.s.profit > 0 || x.s.loss > 0));
  const gainSum = gainsTotal(gainRows.map((x) => x.s));
  const empty = total === 0;
  const { perCat, all, soon, best, worst } = data;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 100 }}
        refreshControl={!empty ? <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await refreshWithAlert(refresh, undefined, null, true); setRefreshing(false); }} tintColor={t.accent} colors={[t.accent]} /> : undefined}>
        <LargeTitle>Portfolio</LargeTitle>

        <View style={[styles.hero, { backgroundColor: t.accent }]}>
          <Text style={{ color: t.accentInk, opacity: 0.85, fontSize: 13 }}>Net worth</Text>
          <CountText style={[styles.heroValue, { color: t.accentInk }]} accessibilityLabel={`Net worth ${money(all.net)}`} text={moneyShort(all.net)} />
          {empty ? (
            <Text style={{ color: t.accentInk, opacity: 0.9, fontSize: 14, marginTop: 2 }}>Add your first holding to see it grow here.</Text>
          ) : null}
          {all.dayHoldings > 0 ? (
            <View style={styles.heroPill}>
              <Text style={{ color: t.accentInk, fontSize: 12.5, fontWeight: '700' }}>
                Today {all.day >= 0 ? '+' : '−'}{money(Math.abs(all.day)).replace(/^[+−]/, '')}{all.dayPct !== null ? ` · ${all.dayPct >= 0 ? '+' : '−'}${Math.abs(all.dayPct * 100).toFixed(2)}%` : ''}
              </Text>
            </View>
          ) : null}
          {all.invested > 0 ? (
            <View style={styles.heroPill}>
              <Text style={{ color: t.accentInk, fontSize: 12.5, fontWeight: '700' }}>
                {all.gain >= 0 ? '▲' : '▼'} {signed(Math.abs(all.gain), true).replace(/^[+−]/, '')} · {pct(all.gainPct, 1).replace('+', '')} overall
              </Text>
            </View>
          ) : null}
        </View>

        {!empty ? (
          <>
            <View style={styles.alloc} accessibilityRole="image" accessibilityLabel={`Where your money is: ${perCat.filter((x) => x.s.current > 0).map((x) => `${x.cat.label} ${Math.round((x.s.current / Math.max(1, all.current)) * 100)} percent`).join(', ')}`}>
              {perCat.filter((x) => x.s.current > 0).map((x) => <View key={x.cat.id} style={{ flex: x.s.current, backgroundColor: t[x.cat.colorKey] }} />)}
            </View>
            <View style={styles.legend}>
              {perCat.filter((x) => x.s.current > 0).map((x) => (
                <Text key={x.cat.id} style={{ color: t.muted, fontSize: 12 }}><Text style={{ color: t[x.cat.colorKey] }}>● </Text>{x.cat.label} {Math.round((x.s.current / Math.max(1, all.current)) * 100)}%</Text>
              ))}
            </View>
            {state.settings.pricesUpdated ? <Text style={{ color: t.muted, fontSize: 12.5, marginTop: 10, marginLeft: 4 }}>Prices updated {fmtTime(state.settings.pricesUpdated)}. Pull down to refresh</Text> : null}
          </>
        ) : null}

        {empty ? (
          <>
            <SectionLabel>Get started</SectionLabel>
            <Group inset={56}>
              <ListRow icon="camera" color={t.accent} title="Import from a broker screenshot" subtitle="A stock or mutual fund, read on this phone" chevron onPress={onImport} />
              <ListRow icon="plus" color={t.c1} title="Add something by hand" subtitle="Stocks, funds, gold, property, EPF and more" chevron onPress={onAdd} />
              {onRestore ? <ListRow icon="restore" color={t.c5} title="Restore from a backup" chevron onPress={onRestore} /> : null}
              <ListRow icon="dashboard" color={t.c6} title="Try it with sample data" subtitle="See how the app looks when it has data" chevron onPress={onLoadSample} />
            </Group>
          </>
        ) : null}

        {!empty ? <TargetCard perCat={perCat} /> : null}

        {!empty && gainRows.length > 0 ? (
          <>
            <SectionLabel>Gains and losses</SectionLabel>
            <Group>
              {gainRows.map((x, i) => (
                <View key={x.cat.id} style={{ padding: 14, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: t.line }}>
                  <Text style={{ color: t.text, fontSize: 15, fontWeight: '700' }}>{x.cat.label}</Text>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                    <Text style={{ color: t.pos, fontSize: 14, fontWeight: '600' }}>Gains +{moneyShort(x.s.profit)}</Text>
                    <Text style={{ color: t.neg, fontSize: 14, fontWeight: '600' }}>Losses −{moneyShort(x.s.loss)}</Text>
                    <Text style={{ color: t.muted, fontSize: 14 }}>Net {x.s.gain >= 0 ? '+' : '−'}{moneyShort(Math.abs(x.s.gain))}</Text>
                  </View>
                </View>
              ))}
              {gainRows.length > 1 ? (
                <View accessible accessibilityLabel={`Total. Gains ${moneyShort(gainSum.profit)}, losses ${moneyShort(gainSum.loss)}, net ${gainSum.gain >= 0 ? 'plus' : 'minus'} ${moneyShort(Math.abs(gainSum.gain))}`}
                  style={{ padding: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line, backgroundColor: t.accentSoft || t.line }}>
                  <Text style={{ color: t.text, fontSize: 15, fontWeight: '800' }}>Total</Text>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                    <Text style={{ color: t.pos, fontSize: 14, fontWeight: '700' }}>Gains +{moneyShort(gainSum.profit)}</Text>
                    <Text style={{ color: t.neg, fontSize: 14, fontWeight: '700' }}>Losses −{moneyShort(gainSum.loss)}</Text>
                    <Text style={{ color: gainSum.gain >= 0 ? t.pos : t.neg, fontSize: 14, fontWeight: '800' }}>Net {gainSum.gain >= 0 ? '+' : '−'}{moneyShort(Math.abs(gainSum.gain))}</Text>
                  </View>
                </View>
              ) : null}
            </Group>
          </>
        ) : null}

        {!empty && (best.length || worst.length) ? (
          <>
            <SectionLabel>Best and worst</SectionLabel>
            <Group>
              {[...best, ...worst].map((m, i) => (
                <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: t.line }}>
                  <Text numberOfLines={1} style={{ flex: 1, color: t.text, fontSize: 15 }}>{m.name}</Text>
                  <Text style={{ color: m.pct >= 0 ? t.pos : t.neg, fontSize: 14, fontWeight: '700' }}>{`${m.pct >= 0 ? '▲' : '▼'} ${Math.abs(m.pct * 100).toFixed(1)}%`}</Text>
                </View>
              ))}
            </Group>
          </>
        ) : null}

        <SectionLabel>Assets</SectionLabel>
        <Group inset={56}>
          {perCat.map((x) => (
            <ListRow
              key={x.cat.id}
              icon={x.cat.icon}
              color={t[x.cat.colorKey]}
              title={x.cat.label}
              subtitle={x.n ? `${x.n} holding${x.n === 1 ? '' : 's'}` : 'Nothing yet'}
              value={x.n ? moneyShort(x.s.current) : undefined}
              chevron
              onPress={() => onOpenCat(x.cat.id)}
              accessibilityLabel={`${x.cat.label}, ${x.n} holdings, ${moneyShort(x.s.current)}`}
            />
          ))}
        </Group>
        {all.liability > 0 ? <Muted style={{ marginTop: 8, marginLeft: 16 }}>Net worth is after {moneyShort(all.liability)} of property loans.</Muted> : null}

        {soon.length ? (
          <>
            <SectionLabel>Coming up</SectionLabel>
            <Group>
              {soon.map((m) => (
                <ListRow key={m.x.id} title={m.x.name}
                  subtitle={m.days < 0 ? `Matured ${-m.days} days ago` : m.days === 0 ? 'Matures today' : `${fmtDate(m.x.maturityDate)} · in ${m.days} days`}
                  value={m.x.currentValue !== undefined ? moneyShort(Calc.num(m.x.currentValue)) : undefined} />
              ))}
            </Group>
          </>
        ) : null}
      </ScrollView>
      <FloatingAdd label="Add" onPress={onAdd} />
    </View>
  );
}

const styles = StyleSheet.create({
  alloc: { flexDirection: 'row', height: 10, borderRadius: 99, overflow: 'hidden', marginTop: 14 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, columnGap: 12, marginTop: 8, marginLeft: 2 },
  hero: { borderRadius: 22, padding: 18, shadowColor: '#1f8f6a', shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 5 },
  heroValue: { fontSize: 44, fontWeight: '800', letterSpacing: -1.2, marginVertical: 2 },
  heroPill: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3, marginTop: 4 },
});
