import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { Chip, ChipRow } from './kit/Chip';
import { countInMonth, countedMonth } from './expenseSplit';

const monthLong = (y, m) => new Date(y, m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
// Fixed short names: phones differ ("Sep" or "Sept"), and a chip must not change width from phone to phone.
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthShort = (m) => tr(SHORT[m]);
const MONTHS = Array.from({ length: 12 }, (_, m) => m);

/**
 * Which month a payment counts in (a rent or school fee paid on the 31st for next month): small chips for the month it was paid,
 * the next month, or any month and year. `at` is the date it counts on, `paidAt` the day it was really paid (only when moved);
 * onChange gets { at, paidAt } (see countInMonth in expenseSplit.js). `inset` is the row's side padding.
 */
export default function CountMonthPick({ at, paidAt, onChange, inset = 16 }) {
  const t = useTheme();
  const k = t.iosTok;
  const paid = new Date(paidAt || at);
  const py = paid.getFullYear();
  const pm = paid.getMonth();
  const { y: cy, m: cm } = countedMonth(at);
  const next = { y: pm === 11 ? py + 1 : py, m: (pm + 1) % 12 };
  const isPaid = !paidAt;
  const isNext = !isPaid && cy === next.y && cm === next.m;
  const other = !isPaid && !isNext;
  const [open, setOpen] = useState(other);
  const [year, setYear] = useState(cy);
  // A month chosen elsewhere (an edited entry, the next-month chip) shows its own year when the months open again.
  useEffect(() => { setYear(cy); }, [cy]);
  const pick = (y, m) => onChange(countInMonth(paid.toISOString(), y, m));
  const years = [...new Set([py - 1, py, py + 1, cy])].sort((a, b) => a - b);

  return (
    <View style={{ paddingHorizontal: inset, paddingTop: 8, paddingBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 30, marginBottom: 6 }}>
        <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, color: k.label, fontSize: t.fs(k.rowText) }}>{tr('Count in month')}</Text>
        <Text numberOfLines={1} style={{ color: isPaid ? k.secondary : k.blue, fontSize: t.fs(15), fontWeight: isPaid ? '400' : '600' }}>{monthLong(cy, cm)}</Text>
      </View>
      <ChipRow wrap>
        <Chip label="Paid month" accessibilityLabel={trf('Count in the month it was paid, {month}', { month: monthLong(py, pm) })} selected={isPaid && !open} onPress={() => { setOpen(false); pick(py, pm); }} />
        <Chip label="Next month" accessibilityLabel={trf('Count in next month, {month}', { month: monthLong(next.y, next.m) })} selected={isNext && !open} onPress={() => { setOpen(false); pick(next.y, next.m); }} />
        <Chip label="Pick month" accessibilityLabel={tr('Pick a month and year')} selected={open || other} onPress={() => { setYear(cy); setOpen((o) => !o || other); }} />
      </ChipRow>
      {open && (
        <View style={{ marginTop: 10 }}>
          <ChipRow wrap>
            {years.map((y) => <Chip key={y} label={String(y)} accessibilityLabel={trf('Year {year}', { year: y })} selected={year === y} onPress={() => setYear(y)} />)}
          </ChipRow>
          <View style={{ height: 8 }} />
          <ChipRow wrap>
            {MONTHS.map((m) => <Chip key={m} label={monthShort(m)} accessibilityLabel={monthLong(year, m)} selected={year === cy && m === cm} onPress={() => pick(year, m)} />)}
          </ChipRow>
        </View>
      )}
      <Text style={{ color: k.secondary, fontSize: t.fs(k.subText || 13), marginTop: 8, lineHeight: t.fs((k.subText || 13) + 5) }}>
        {isPaid
          ? tr('Rent or a fee paid early? Count it in the month it is for.')
          : trf('Paid on {date}. Totals, budgets and reports count it in {month}.', { date: paid.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }), month: monthLong(cy, cm) })}
      </Text>
    </View>
  );
}
