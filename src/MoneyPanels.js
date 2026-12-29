/**
 * Daily Expenses upgrades drawn as cards: budget bars with what is left per day, repeating expenses, and the year at a
 * glance. The numbers come from moneyBudget.js (tested); this file only lays them out.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Small, Row, Field, Sheet, DateTimeField } from './ui';
import { Card, Btn, OptionChips, usePal } from './iosMoney';
import { IosGroup, IosRow, IosSegmented } from './iosKit';
import { BarChart, ProgressBar } from './charts';
import { useTheme } from './theme';
import { inr } from './store';
import { tr, trf } from './i18n';
import { parseAmountInput } from './expenseInsights';
import { balances, balanceTotals, settleEntry } from './billSplit';
import { alertTr } from './alertTr';
import { uid } from './storeCore';
import { yearSummary, makeRecurring, FREQUENCIES, ymd } from './moneyBudget';
import { skipNext, topPayees } from './expenseMore';
import { iconFor } from './categoryIcons';

const levelColor = (P, level) => (level === 'red' ? P.danger : level === 'amber' ? P.warn : P.ok);

function BudgetLine({ line, title, current }) {
  const t = useTheme();
  const P = usePal();
  const c = levelColor(P, line.level);
  const note = line.left < 0 ? trf('Over by {amt}', { amt: inr(-line.left) }) : trf('{amt} left', { amt: inr(line.left) });
  const day = current && line.level !== 'ok' && line.days > 0 && line.left > 0 ? trf('{amt} a day for {n} days', { amt: inr(line.perDay), n: line.days }) : '';
  const dayAll = current && line.level === 'ok' && line.days > 0 && line.left > 0 ? trf('{amt} a day for {n} days', { amt: inr(line.perDay), n: line.days }) : '';
  return (
    <View accessible accessibilityLabel={`${title} ${inr(line.spent)} / ${inr(line.limit)}. ${note}. ${day || dayAll}`}>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <Text style={{ color: P.text, fontWeight: '700', flex: 1, fontSize: t.fs(15) }} numberOfLines={2}>{title}</Text>
        <Text style={{ color: line.level === 'red' ? P.red : P.text, fontWeight: '700', fontSize: t.fs(14) }}>{inr(line.spent)} / {inr(line.limit)}</Text>
      </Row>
      <ProgressBar value={line.spent} max={line.limit} color={c} height={8} />
      <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={{ color: line.level === 'ok' ? P.dim : (line.level === 'red' ? P.red : P.amber), fontSize: t.fs(12.5), fontWeight: line.level === 'ok' ? '400' : '700' }}>{note}</Text>
        {!!(day || dayAll) && <Text style={{ color: P.dim, fontSize: t.fs(12.5) }}>{day || dayAll}</Text>}
      </Row>
    </View>
  );
}

/** The month's budget and each category budget as bars: amber from 80% used, red from 100%, with left per day for the rest of the month. */
export function BudgetBars({ lines, current, onEdit }) {
  const t = useTheme();
  const P = usePal();
  if (!lines?.month && !lines?.cats?.length) return null;
  return (
    <Card style={{ marginBottom: 18 }}>
      {!!lines.month && <BudgetLine line={lines.month} title={tr('This month')} current={current} />}
      {lines.cats.map((l) => (
        <View key={l.name} style={{ marginTop: 12, paddingTop: 12, borderTopWidth: P.hair, borderTopColor: P.sep }}>
          <BudgetLine line={l} title={l.name} current={current} />
        </View>
      ))}
      <Pressable accessibilityRole="button" accessibilityLabel={tr('Set budgets')} onPress={onEdit} hitSlop={8} style={{ marginTop: 12, minHeight: t.ios ? 44 : undefined, justifyContent: 'center' }}>
        <Text style={{ color: P.blue, fontWeight: t.ios ? '400' : '700', fontSize: t.fs(t.ios ? 17 : 14) }}>{tr('Set budgets')} ›</Text>
      </Pressable>
    </Card>
  );
}

/** The year: 12 bars, total, average per month, top 5 categories with shares, best and worst month. */
export function YearCard({ txns, now = new Date() }) {
  const t = useTheme();
  const P = usePal();
  const [year, setYear] = useState(now.getFullYear());
  const s = useMemo(() => yearSummary(txns, year, now), [txns, year]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = (mk) => new Date(Number(mk.slice(0, 4)), Number(mk.slice(5)) - 1, 1).toLocaleDateString([], { month: 'short' });
  const labels = s.months.map((m) => name(m.mk).slice(0, 1));
  return (
    <Card style={{ marginBottom: 18 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Previous year')} onPress={() => setYear((y) => y - 1)} hitSlop={10}><Text style={{ color: P.blue, fontSize: t.fs(22), fontWeight: '800' }}>‹</Text></Pressable>
        <Text style={{ color: P.text, fontWeight: '800', fontSize: t.fs(17) }}>{year}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Next year')} onPress={() => setYear((y) => y + 1)} hitSlop={10} disabled={year >= now.getFullYear()}><Text style={{ color: year >= now.getFullYear() ? P.dim : P.blue, fontSize: t.fs(22), fontWeight: '800' }}>›</Text></Pressable>
      </Row>
      {s.total <= 0 ? <Small>{tr('No spending recorded this year.')}</Small> : (
        <>
          <BarChart series={[{ label: 'Spend', points: s.months.map((m) => m.spent), color: P.blue }, ...(s.income > 0 ? [{ label: 'Income', points: s.months.map((m) => m.income), color: P.green }] : [])]} labels={labels} height={150} />
          {s.income > 0 && (
            <Row style={{ justifyContent: 'space-between', marginTop: 8 }}>
              <Small>{tr('Income')} {inr(s.income)}</Small>
              <Small style={{ color: s.saved >= 0 ? P.green : P.red, fontWeight: '700' }}>{s.saved >= 0 ? trf('Saved {amt}', { amt: inr(s.saved) }) : trf('Spent {amt} more than came in', { amt: inr(-s.saved) })}</Small>
            </Row>
          )}
          <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
            <View><Small>{tr('Total')}</Small><Text style={{ color: P.text, fontWeight: t.ios ? '700' : '800', fontSize: t.fs(18) }}>{inr(s.total)}</Text></View>
            <View style={{ alignItems: 'flex-end' }}><Small>{tr('Average per month')}</Small><Text style={{ color: P.text, fontWeight: '800', fontSize: t.fs(18) }}>{inr(s.avg)}</Text></View>
          </Row>
          {!!s.best && (
            <Row style={{ justifyContent: 'space-between', marginTop: 8 }}>
              <Text style={{ color: P.green, fontSize: t.fs(13), fontWeight: '600' }}>{tr('Lowest')}: {name(s.best.mk)} {inr(s.best.spent)}</Text>
              <Text style={{ color: P.red, fontSize: t.fs(13), fontWeight: '600' }}>{tr('Highest')}: {name(s.worst.mk)} {inr(s.worst.spent)}</Text>
            </Row>
          )}
          <Text style={{ color: P.text, fontWeight: '800', marginTop: 14, marginBottom: 6, fontSize: t.fs(15) }}>{tr('Top categories')}</Text>
          {s.top.map((c) => (
            <View key={c.name} accessible accessibilityLabel={`${c.name} ${inr(c.amount)}, ${Math.round(c.share * 100)}%`} style={{ marginBottom: 8 }}>
              <Row style={{ justifyContent: 'space-between', marginBottom: 3 }}>
                <Text style={{ color: P.text, flex: 1, fontSize: t.fs(14) }} numberOfLines={1}>{c.name}</Text>
                <Text style={{ color: P.text, fontWeight: '700', fontSize: t.fs(14) }}>{inr(c.amount)} · {Math.round(c.share * 100)}%</Text>
              </Row>
              <ProgressBar value={c.amount} max={s.total} color={P.bar} height={6} />
            </View>
          ))}
        </>
      )}
    </Card>
  );
}

const freqLabel = (f) => tr((FREQUENCIES.find((x) => x[0] === f) || FREQUENCIES[0])[1]);
const parseLocal = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d, 12); };

/** Repeating expenses in one place: add, edit, pause, delete. The entries themselves are made by generateRecurring when the screen opens. */
export function RecurringCard({ recurring = [], categories = [], onSave, onFind }) {
  const t = useTheme();
  const P = usePal();
  const [open, setOpen] = useState(false);
  const [d, setD] = useState(null);
  const edit = (r) => { setD(r ? { ...r, amount: String(r.amount), next: parseLocal(r.next) } : { id: null, title: '', amount: '', category: categories[0] || null, frequency: 'monthly', next: new Date(), paused: false }); setOpen(true); };
  const save = () => {
    const rec = makeRecurring({ ...d, amount: parseAmountInput(d.amount) || 0, next: ymd(d.next) }, d.id || undefined);
    if (!rec) return;
    const keep = d.id ? recurring.map((r) => (r.id === d.id ? { ...r, ...rec } : r)) : [...recurring, rec];
    onSave(keep); setOpen(false);
  };
  const remove = () => { onSave(recurring.filter((r) => r.id !== d.id)); setOpen(false); };
  return (
    <>
      {t.ios ? (
        <View style={{ marginBottom: 18 }}>
          <IosGroup footer={recurring.length ? undefined : 'Rent, subscriptions, a school fee: add it once and it is entered on its day.'}>
            {recurring.map((r) => (
              <IosRow key={r.id} icon={r.category ? iconFor(r.category) : '🔁'} title={r.title} value={inr(r.amount)} onPress={() => edit(r)}
                subtitle={`${freqLabel(r.frequency)}${r.category ? ` · ${r.category}` : ''} · ${r.paused ? tr('Paused') : `${tr('Next')} ${parseLocal(r.next).toLocaleDateString([], { day: 'numeric', month: 'short' })}`}`}
                a11y={{ label: `${r.title} ${inr(r.amount)} ${freqLabel(r.frequency)}${r.paused ? ', ' + tr('Paused') : ''}` }} />
            ))}
            <IosRow title="Add a repeating expense" icon="plus" onPress={() => edit(null)} chevron={false} />
            {/* Subscriptions finds the payments that already repeat in your entries; one tap there makes them repeating here. */}
            {!!onFind && <IosRow title="Find them in your entries" subtitle="Subscriptions spots payments that repeat every month" icon="🔍" onPress={onFind} />}
          </IosGroup>
        </View>
      ) : (
      <Card style={{ marginBottom: 18 }}>
        {!recurring.length && <Small>{tr('Rent, subscriptions, a school fee: add it once and it is entered on its day.')}</Small>}
        {recurring.map((r, i) => (
          <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`${r.title} ${inr(r.amount)} ${freqLabel(r.frequency)}${r.paused ? ', ' + tr('Paused') : ''}`} onPress={() => edit(r)}
            style={{ paddingVertical: 10, borderTopWidth: i ? P.hair : 0, borderTopColor: P.sep, opacity: r.paused ? 0.55 : 1 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: P.text, fontWeight: '700', flex: 1, fontSize: t.fs(15) }} numberOfLines={1}>{r.title}</Text>
              <Text style={{ color: P.text, fontWeight: '700', fontSize: t.fs(15) }}>{inr(r.amount)}</Text>
            </Row>
            <Small>{freqLabel(r.frequency)}{r.category ? ` · ${r.category}` : ''} · {r.paused ? tr('Paused') : `${tr('Next')} ${parseLocal(r.next).toLocaleDateString([], { day: 'numeric', month: 'short' })}`}</Small>
          </Pressable>
        ))}
        <Btn title="Add a repeating expense" kind="ghost" onPress={() => edit(null)} style={{ marginTop: recurring.length ? 10 : 12 }} />
      </Card>

      )}      <Sheet visible={open} onClose={() => setOpen(false)} title={d?.id ? 'Repeating expense' : 'New repeating expense'} full>
        {!!d && (
          <>
            <Field label="Title" value={d.title} onChangeText={(v) => setD({ ...d, title: v })} placeholder="Rent" />
            <Field label="Amount" keyboardType="numeric" value={d.amount} onChangeText={(v) => setD({ ...d, amount: v })} placeholder="15000" />
            <Small style={{ marginBottom: 6 }}>Category</Small>
            {t.ios ? <OptionChips options={categories} value={d.category} onChange={(c) => setD({ ...d, category: c })} /> : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              {categories.map((c) => (
                <Pressable key={c} accessibilityRole="button" accessibilityLabel={c} accessibilityState={{ selected: d.category === c }} onPress={() => setD({ ...d, category: c })}
                  style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: d.category === c ? P.text : t.surface, borderWidth: 1, borderColor: P.sep }}>
                  <Text style={{ color: d.category === c ? t.bg : P.text, fontWeight: '600', fontSize: t.fs(14) }}>{c}</Text>
                </Pressable>
              ))}
            </View>
            )}
            <IosSegmented accessibilityLabel="Repeat" style={{ marginBottom: 12 }} value={d.frequency} onChange={(v) => setD({ ...d, frequency: v })} options={FREQUENCIES.map(([key, label]) => ({ key, label }))} />
            <DateTimeField label="Next date" mode="date" value={d.next} onChange={(v) => setD({ ...d, next: v })} />
            <Small style={{ marginBottom: 10 }}>{d.frequency === 'monthly' ? 'It repeats on this day of every month (the last day in shorter months).' : 'It repeats on this weekday every week.'}</Small>
            <Small style={{ marginBottom: 10 }}>{tr('You get a reminder at 8 pm the evening before, so you can skip it if it is not due.')}</Small>
            <Btn title="Save" onPress={save} disabled={!d.title.trim() || !(parseAmountInput(d.amount) > 0)} />
            {!!d.id && !d.paused && <Btn title="Skip the next one" kind="ghost" style={{ marginTop: 8 }} onPress={() => {
              const cur = recurring.find((r) => r.id === d.id);
              if (!cur) return;
              const moved = skipNext(cur);
              alertTr(trf('Skip {title} on {date}?', { title: cur.title, date: parseLocal(cur.next).toLocaleDateString([], { day: 'numeric', month: 'short' }) }), trf('No entry is made for that date. The next one is {date}.', { date: parseLocal(moved.next).toLocaleDateString([], { day: 'numeric', month: 'short' }) }), [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Skip', onPress: () => { onSave(recurring.map((r) => (r.id === d.id ? moved : r))); setOpen(false); } },
              ]);
            }} />}
            {!!d.id && <Btn title={d.paused ? 'Resume' : 'Pause'} kind="ghost" style={{ marginTop: 8 }} onPress={() => { onSave(recurring.map((r) => (r.id === d.id ? { ...r, paused: !r.paused } : r))); setOpen(false); }} />}
            {!!d.id && <Btn title="Delete" kind="danger" style={{ marginTop: 8 }} onPress={remove} />}
          </>
        )}
      </Sheet>
    </>
  );
}

/** Who owes whom from bills shared with people (billSplit.js): one line per person, with "Settle up" to clear it. */
export function BalanceCard({ txns, settlements, onSettle }) {
  const t = useTheme();
  const P = usePal();
  const rows = useMemo(() => balances(txns, settlements), [txns, settlements]);
  if (!rows.length) return null;
  const tot = balanceTotals(rows);
  const settle = (r) => {
    const e = settleEntry(r, { id: uid() });
    if (!e) return;
    alertTr(r.net > 0 ? trf('{name} paid you {amt}?', { name: r.person, amt: inr(e.amount) }) : trf('You paid {name} {amt}?', { name: r.person, amt: inr(e.amount) }), 'This clears the balance with them. Your expenses do not change.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Settle up', onPress: () => onSettle(e) },
    ]);
  };
  return t.ios ? (
    <View style={{ marginBottom: 18 }}>
      <Text style={{ color: P.dim, fontSize: t.fs(t.iosTok.subText), marginHorizontal: t.iosTok.inset, marginBottom: 7 }}>{tr('You are owed')} {inr(tot.owedToYou)}  ·  {tr('You owe')} {inr(tot.youOwe)}</Text>
      <IosGroup>
        {rows.map((r) => (
          <IosRow key={r.person} icon="👤" title={r.person} subtitle={r.net > 0 ? trf('owes you {amt}', { amt: inr(r.net) }) : trf('you owe {amt}', { amt: inr(-r.net) })}
            subtitleColor={r.net > 0 ? P.green : P.red} value={tr('Settle up')} valueColor={P.blue} onPress={() => settle(r)} chevron={false}
            a11y={{ label: `${tr('Settle up')} ${r.person} ${inr(Math.abs(r.net))}` }} />
        ))}
      </IosGroup>
    </View>
  ) : (
    <Card style={{ marginBottom: 18 }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <Small>{tr('You are owed')} {inr(tot.owedToYou)}</Small>
        <Small>{tr('You owe')} {inr(tot.youOwe)}</Small>
      </Row>
      {rows.map((r, i) => (
        <Row key={r.person} style={{ justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderTopWidth: i ? P.hair : 0, borderTopColor: P.sep }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ color: P.text, fontWeight: '700', fontSize: t.fs(15) }} numberOfLines={1}>{r.person}</Text>
            <Text style={{ color: r.net > 0 ? P.ok : P.red, fontSize: t.fs(13) }}>
              {r.net > 0 ? trf('owes you {amt}', { amt: inr(r.net) }) : trf('you owe {amt}', { amt: inr(-r.net) })}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Settle up')} ${r.person} ${inr(Math.abs(r.net))}`} onPress={() => settle(r)} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}>
            <Text style={{ color: P.blue, fontWeight: '700', fontSize: t.fs(14) }}>{tr('Settle up')}</Text>
          </Pressable>
        </Row>
      ))}
    </Card>
  );
}

/** Who you paid most in the chosen month (or all months): payee, number of payments, amount. */
export function PayeesCard({ txns }) {
  const t = useTheme();
  const P = usePal();
  const rows = useMemo(() => topPayees(txns, 8), [txns]);
  if (!rows.length) return null;
  const max = rows[0].amount || 1;
  if (t.ios) {
    return (
      <View style={{ marginBottom: 18 }}>
        <IosGroup>
          {rows.map((p) => (
            <IosRow key={p.name} icon="🏪" title={p.name} value={inr(p.amount)} subtitle={p.count === 1 ? tr('1 payment') : trf('{n} payments', { n: p.count })}
              a11y={{ label: `${p.name}, ${inr(p.amount)}, ${trf('{n} payments', { n: p.count })}` }} />
          ))}
        </IosGroup>
      </View>
    );
  }
  return (
    <Card style={{ marginBottom: 18 }}>
      {rows.map((p, i) => (
        <View key={p.name} accessible accessibilityLabel={`${p.name}, ${inr(p.amount)}, ${trf('{n} payments', { n: p.count })}`} style={{ paddingVertical: 8, borderTopWidth: i ? P.hair : 0, borderTopColor: P.sep }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
            <Text style={{ color: P.text, fontWeight: '700', flex: 1, fontSize: t.fs(15) }} numberOfLines={1}>{p.name}</Text>
            <Text style={{ color: P.text, fontWeight: '700', fontSize: t.fs(15) }}>{inr(p.amount)}</Text>
          </Row>
          <ProgressBar value={p.amount} max={max} color={P.bar} height={5} />
          <Small style={{ marginTop: 3 }}>{p.count === 1 ? tr('1 payment') : trf('{n} payments', { n: p.count })}</Small>
        </View>
      ))}
    </Card>
  );
}
