/**
 * Milk & Water (Daily Expenses > Settings / Accounts): the daily deliveries kept as a bill to pay. Set what comes (milk, a water can, the
 * paper): the usual amount, the price, the days. Each day only the exceptions are marked (skipped, a different amount); at month end the
 * quantity and the bill are worked out, and "Mark {month} paid" moves the money from an account into "Milk & Water (to pay)", which is a bill
 * payable (Accounts > Bills to pay) until it is paid. The numbers are src/deliveryCore.js and src/deliveryActions.js; the entries are src/links.js.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, Share } from 'react-native';
import { Sheet, Field, DateTimeField } from './ui';
import { IosButton } from './iosKit';
import { Chip, ChipRow } from './kit/Chip';
import { useTheme, blend } from './theme';
import { useExpensesLook } from './expensesLook';
import { alertTr } from './alertTr';
import { tr, trf } from './i18n';
import { inr } from './store';
import { accountSummaries, ALL_MONTHS } from './expenseFilter';
import { DUES_ACCOUNT } from './links';
import {
  PRESETS, UNITS, DAY_LETTERS, DAY_NAMES, dayKey, monthKeyOf, shiftMonth, monthLabel, monthSummary, itemLine, billText, fmtQty, money, setMark, clearMark, skipRange, plannedQty, presetItem, parseKey,
} from './deliveryCore';
import { addItem, updateItem, removeItem, markPaid, unmarkPaid, paymentOf, startFor, dayBefore, withOutstandingAsOf, recordPayment } from './deliveryActions';
import { duesBreakdown } from './duesBreakdown';

const toStr = (v) => (v === undefined || v === null ? '' : String(v));

export default function DeliveriesSheet({ visible, onClose, data, update }) {
  const t = useTheme();
  const L = useExpensesLook();
  const k = t.iosTok;
  const H = L.hero;
  const today = new Date();
  const todayKey = dayKey(today);
  const [mk, setMk] = useState(monthKeyOf(today));
  const [form, setForm] = useState(null);          // the item being added or edited (all fields as text), or null
  const [dayFor, setDayFor] = useState(null);      // { item, key }: one day's choices
  const [other, setOther] = useState('');          // "Other..." amount typed for a day
  const [awayFor, setAwayFor] = useState(null);    // { item, from, to }
  const [payFor, setPayFor] = useState(null);      // { item, amount, account }
  const [oweFor, setOweFor] = useState(null);      // { asOf, amount }: "Outstanding as on ..." typed on its own
  const d = data.deliveries || { items: [], marks: {} };
  const accounts = data.expenses?.accounts || [];
  const summary = useMemo(() => monthSummary(d, mk, todayKey), [d, mk, todayKey]);
  const owed = useMemo(() => {
    const a = accountSummaries(accounts, data.expenses?.txns || [], ALL_MONTHS).find((x) => x.id === DUES_ACCOUNT.id);
    return a ? Math.max(0, -a.balance) : 0;
  }, [accounts, data.expenses?.txns]);
  const breakdown = useMemo(() => duesBreakdown(data), [data.expenses, data.deliveries]);   // eslint-disable-line react-hooks/exhaustive-deps
  const isCurrent = mk === monthKeyOf(today);
  const label = monthLabel(mk);
  const payFrom = accounts.filter((a) => a.id !== DUES_ACCOUNT.id && a.kind !== 'payable');
  const fromMonth = /^\d{4}-\d{2}$/.test(String(d.duesFrom || '')) ? d.duesFrom : null;

  const save = (fn) => update((db) => ({ ...db, deliveries: fn(db.deliveries || { items: [], marks: {} }) }));
  const mark = (item, key, qty) => save((x) => setMark(x, item.id, key, qty));
  const unmark = (item, key) => save((x) => clearMark(x, item.id, key));

  const openAdd = (presetKey) => {
    const p = presetItem(presetKey, today);
    const st = startFor(data, today);
    setForm({ id: null, name: p.name, emoji: p.emoji, unit: p.unit, qty: toStr(p.qty), alt: toStr(p.alt), price: '', days: p.days, start: st.start, carried: st.carried, remind: true, time: p.time || '06:30', autoCount: false, owe: '', oweDate: dayBefore(st.start) });
  };
  const openEdit = (item) => setForm({ id: item.id, name: item.name, emoji: item.emoji, unit: item.unit, qty: toStr(item.qty), alt: toStr(item.alt), price: toStr(item.price), days: item.days, start: item.start, carried: false, remind: item.remind !== false, time: (item.times && item.times[0]) || item.time || '06:30', autoCount: item.autoCount !== false });
  const saveForm = () => {
    const input = { name: form.name, emoji: form.emoji, unit: form.unit, qty: form.qty, alt: form.alt, price: form.price, days: form.days, start: form.start, remind: form.remind, time: form.time, times: [form.time], autoCount: form.autoCount };
    const res = form.id ? updateItem(d, form.id, input, today) : addItem(d, input, today);
    if (res.error) return alertTr('Cannot save', res.error);
    const oweOn = !form.id && String(form.owe).trim() !== '';
    if (oweOn && !(Number(form.owe) >= 0)) return alertTr('Cannot save', 'Enter the amount you owe as a number.');
    update((db) => {
      const next = { ...db, deliveries: (form.id ? updateItem(db.deliveries, form.id, input, today) : addItem(db.deliveries, input, today)).deliveries };
      return oweOn ? (withOutstandingAsOf(next, form.oweDate, Number(form.owe), today).db || next) : next;
    });
    setForm(null);
  };
  const deleteItem = () => alertTr(trf('Remove {name}?', { name: form.name }), 'Its days and payments go with it, and so do the entries it made.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => { update((db) => ({ ...db, deliveries: removeItem(db.deliveries, form.id) })); setForm(null); } },
  ]);
  const share = () => Share.share({ message: billText(summary, label) }).catch(() => {});

  const cellColour = (st) => (st === 'skipped' ? blend(k.red, 0.16, k.group) : st === 'extra' ? blend(k.blue, 0.16, k.group) : st === 'delivered' || st === 'auto' ? blend(k.green, 0.16, k.group) : st === 'unmarked' ? blend(k.icons.orange, 0.16, k.group) : k.fill);
  const cellInk = (st) => (st === 'skipped' ? k.red : st === 'extra' ? k.blue : st === 'delivered' || st === 'auto' ? k.green : st === 'unmarked' ? k.icons.orange : k.secondary);

  return (
    <>
    <Sheet visible={visible} onClose={onClose} title="Milk & Water" full>
      {/* Month */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 6 }}>
        <Chip label="‹" accessibilityLabel={tr('Previous month')} onPress={() => setMk(shiftMonth(mk, -1))} />
        <Text accessibilityRole="header" style={{ minWidth: 150, textAlign: 'center', color: k.label, fontSize: t.fs(16), fontWeight: '800' }}>{label}</Text>
        <Chip label="›" accessibilityLabel={tr('Next month')} onPress={() => setMk(shiftMonth(mk, 1))} />
      </View>

      {!d.items.length ? (
        <View style={{ backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep, padding: 14 }}>
          <Text style={{ color: k.label, fontSize: t.fs(15), fontWeight: '800' }}>{tr('Set up what comes every day')}</Text>
          <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginTop: 4, marginBottom: 10 }}>{tr('Milk, a water can, the paper. Mark only the days it did not come or came different; at month end you get the quantity and the bill, and it waits under Accounts > Bills to pay until you pay it.')}</Text>
          <ChipRow wrap>{PRESETS.map((p) => <Chip key={p.key} tone="blue" label={`${p.emoji} ${p.name || 'Other'}`} onPress={() => openAdd(p.key)} />)}</ChipRow>
        </View>
      ) : (
        <>
          {/* Summary */}
          <View style={{ backgroundColor: H.bg, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 8 }}>
            <Text style={{ color: H.dim, fontSize: t.fs(10.5), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase' }}>{tr(isCurrent ? 'This month so far' : summary.isFuture ? 'Expected this month' : 'This month')}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: H.ink, fontSize: t.fs(30), fontWeight: '800', letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}>{inr(summary.isFuture ? summary.totalProjected : summary.totalAmount)}</Text>
            <View style={{ flexDirection: 'row', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: H.hair }}>
              <View style={{ flex: 1 }}><Text style={{ color: H.dim, fontSize: t.fs(10.5) }}>{tr(isCurrent ? 'By month end' : 'Month total')}</Text><Text style={{ color: H.ink, fontSize: t.fs(15), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{inr(summary.totalProjected)}</Text></View>
              <View style={{ flex: 1, paddingLeft: 10, borderLeftWidth: 1, borderLeftColor: H.hair }}><Text style={{ color: H.dim, fontSize: t.fs(10.5) }}>{tr('To pay (all months)')}</Text><Text style={{ color: owed > 0 ? H.over : H.ink, fontSize: t.fs(15), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{inr(owed)}</Text></View>
            </View>
          </View>
          {!!breakdown && (
            <View style={{ backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8 }}>
              <Text accessibilityRole="header" style={{ color: k.secondary, fontSize: t.fs(11), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', marginBottom: 4 }}>{tr('Where the amount to pay comes from')}</Text>
              {[
                [tr('Carried in'), breakdown.opening ? -breakdown.opening : 0],
                [tr('Milk & Water days'), breakdown.milk],
                [tr('Other bills booked on this account'), breakdown.other],
                [tr('Paid so far'), -breakdown.paid],
              ].map(([label, v], i) => (
                <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderTopWidth: i ? 1 : 0, borderTopColor: k.sep }}>
                  <Text style={{ color: k.label, fontSize: t.fs(13) }}>{label}</Text>
                  <Text style={{ color: k.label, fontSize: t.fs(13), fontWeight: '700', fontVariant: ['tabular-nums'] }}>{`${v < 0 ? '−' : ''}${inr(Math.abs(v))}`}</Text>
                </View>
              ))}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: 1, borderTopColor: k.sep }}>
                <Text style={{ color: k.label, fontSize: t.fs(13.5), fontWeight: '800' }}>{tr('To pay')}</Text>
                <Text style={{ color: k.label, fontSize: t.fs(13.5), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{inr(breakdown.owed)}</Text>
              </View>
              {breakdown.months.slice(0, 4).map((m) => (
                <Text key={m.mk} style={{ color: k.secondary, fontSize: t.fs(11.5), marginTop: 2 }}>{`${monthLabel(m.mk)}: ${tr('days')} ${inr(m.milk)}${m.other ? ` · ${tr('other')} ${inr(m.other)}` : ''}${m.paid ? ` · ${tr('paid')} ${inr(m.paid)}` : ''}`}</Text>
              ))}
            </View>
          )}
          {!!fromMonth && mk < fromMonth && <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 8 }}>{trf('Before {month} Milk & Water came in from your old app as ordinary entries, so days here do not add to the bill.', { month: monthLabel(fromMonth) })}</Text>}

          {summary.items.map((m) => {
            const item = m.item;
            const pay = paymentOf(d, mk, item.id);
            const planned = plannedQty(item, todayKey);
            const todayState = m.days.find((x) => x.key === todayKey);
            const marked = !!(d.marks?.[todayKey] || {})[item.id];
            const before = !!fromMonth && mk < fromMonth;       // a month the tool did not count: its payment is an ordinary transfer
            return (
              <View key={item.id} style={{ backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep, padding: 12, marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={{ fontSize: t.fs(24) }}>{item.emoji}</Text>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: k.label, fontSize: t.fs(16), fontWeight: '800' }}>{item.name}</Text>
                    <Text style={{ color: k.secondary, fontSize: t.fs(11.5) }}>{`${money(item.price)} per ${item.unit} · ${fmtQty(item.qty)} ${item.unit} a day`}</Text>
                  </View>
                  <Chip label="Edit" onPress={() => openEdit(item)} />
                </View>

                {isCurrent && planned > 0 && (
                  <View style={{ marginTop: 10, backgroundColor: k.fill, borderRadius: 12, padding: 10 }}>
                    <Text style={{ color: k.label, fontSize: t.fs(13.5), fontWeight: '700' }}>{`${tr('Today')}: ${todayState && todayState.qty > 0 ? `${tr('Received')} ${fmtQty(todayState.qty)} ${item.unit}${marked ? ` · ${tr('you marked it')}` : ''}` : todayState && todayState.state === 'skipped' ? tr('Skipped') : `${tr('Planned')} ${fmtQty(planned)} ${item.unit}`}`}</Text>
                    <ChipRow wrap style={{ marginTop: 6 }}>
                      <Chip label={`${marked && todayState.qty === planned ? '✓ ' : ''}${fmtQty(planned)} ${item.unit}`} selected={marked && todayState.qty === planned} onPress={() => mark(item, todayKey, planned)} />
                      <Chip tone="blue" label={`${fmtQty(item.alt === planned ? item.qty : item.alt)} ${item.unit}`} onPress={() => mark(item, todayKey, item.alt === planned ? item.qty : item.alt)} />
                      <Chip tone="blue" label="Other…" onPress={() => { setOther(''); setDayFor({ item, key: todayKey }); }} />
                      <Chip tone="bad" label="Skip" onPress={() => mark(item, todayKey, 0)} />
                      {marked && <Chip label="Undo" onPress={() => unmark(item, todayKey)} />}
                    </ChipRow>
                  </View>
                )}

                <Text style={{ color: k.label, fontSize: t.fs(13.5), fontWeight: '600', marginTop: 10 }}>{itemLine(m)}</Text>
                <View style={{ flexDirection: 'row', marginTop: 8 }}>{DAY_LETTERS.map((l, i) => <Text key={`${l}${i}`} style={{ flex: 1, textAlign: 'center', color: k.secondary, fontSize: t.fs(10.5), fontWeight: '600' }}>{l}</Text>)}</View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 2 }}>
                  {Array.from({ length: parseKey(`${mk}-01`).getDay() }, (_, i) => <View key={`b${i}`} style={{ width: `${100 / 7}%`, height: 40 }} />)}
                  {m.days.map((x) => (
                    <Pressable key={x.key} accessibilityRole="button" accessibilityLabel={`${Number(x.key.slice(8))} ${label}: ${x.state === 'skipped' ? tr('skipped') : x.qty > 0 ? `${fmtQty(x.qty)} ${item.unit}` : tr('nothing')}`} onPress={() => { setOther(''); setDayFor({ item, key: x.key }); }}
                      style={{ width: `${100 / 7}%`, height: 40, padding: 2 }}>
                      <View style={{ flex: 1, borderRadius: 8, backgroundColor: cellColour(x.state), alignItems: 'center', justifyContent: 'center', borderWidth: x.key === todayKey ? 1.5 : 0, borderColor: k.blue }}>
                        <Text style={{ color: k.secondary, fontSize: t.fs(9.5), lineHeight: t.fs(11) }}>{Number(x.key.slice(8))}</Text>
                        <Text style={{ color: cellInk(x.state), fontSize: t.fs(12), fontWeight: '800', lineHeight: t.fs(14) }}>{x.state === 'skipped' ? '✗' : x.state === 'future' || x.state === 'off' ? '' : fmtQty(x.qty)}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>

                <ChipRow wrap style={{ marginTop: 8 }}>
                  <Chip tone="blue" label="Away: skip several days" onPress={() => setAwayFor({ item, from: todayKey, to: todayKey })} />
                  {pay
                    ? <Chip tone="good" label={`✓ ${trf('Paid {amt} on {date}', { amt: inr(pay.amount), date: new Date(pay.at).toLocaleDateString([], { day: 'numeric', month: 'short' }) })}`} onPress={() => alertTr('Take this payment back?', 'The money goes back to the account it came from and the month is owed again.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Take back', style: 'destructive', onPress: () => save((x) => unmarkPaid(x, mk, item.id)) }])} />
                    : <Chip selected label={before ? `Record a payment for ${label}` : `Mark ${label} paid`} onPress={() => setPayFor({ item, amount: toStr(before ? owed || '' : m.amount || m.projectedAmount), account: payFrom[0] ? payFrom[0].id : null, plain: before })} />}
                </ChipRow>
              </View>
            );
          })}

          <ChipRow wrap style={{ marginBottom: 6 }}>
            <Chip tone="blue" label="＋ Add another" onPress={() => openAdd('other')} />
            <Chip tone="blue" label="Share the bill" onPress={share} />
            <Chip tone="blue" label="Outstanding as on…" onPress={() => { const o = d.outstanding; setOweFor({ asOf: o ? o.asOf : dayKey(new Date(today.getFullYear(), today.getMonth(), 0, 12)), amount: o ? String(o.amount) : '' }); }} />
          </ChipRow>
          <Text style={{ color: k.secondary, fontSize: t.fs(12), lineHeight: t.fs(16), marginBottom: 8 }}>{tr('Days you do not mark count as received at the usual amount, so only skips and different amounts need a tap. After month end, mark the month paid: the money moves from the account you pay from, and the bill under Accounts > Bills to pay clears.')}</Text>
        </>
      )}

    </Sheet>

      {/* One day */}
      <Sheet visible={!!dayFor} onClose={() => setDayFor(null)} title={dayFor ? `${dayFor.item.name} · ${parseKey(dayFor.key).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}>
        {!!dayFor && (
          <View>
            <ChipRow wrap>
              <Chip label={`${fmtQty(dayFor.item.qty)} ${dayFor.item.unit}`} onPress={() => { mark(dayFor.item, dayFor.key, dayFor.item.qty); setDayFor(null); }} />
              <Chip label={`${fmtQty(dayFor.item.alt)} ${dayFor.item.unit}`} onPress={() => { mark(dayFor.item, dayFor.key, dayFor.item.alt); setDayFor(null); }} />
              <Chip tone="bad" label="Skip" onPress={() => { mark(dayFor.item, dayFor.key, 0); setDayFor(null); }} />
              <Chip tone="blue" label="Back to usual" onPress={() => { unmark(dayFor.item, dayFor.key); setDayFor(null); }} />
            </ChipRow>
            <Field label={`${tr('Another amount')} (${dayFor.item.unit})`} keyboardType="decimal-pad" value={other} onChangeText={(v) => setOther(v.replace(/[^0-9.]/g, ''))} placeholder="3" />
            <IosButton title="Save amount" disabled={!(Number(other) >= 0 && other !== '')} onPress={() => { mark(dayFor.item, dayFor.key, Number(other)); setDayFor(null); }} />
          </View>
        )}
      </Sheet>

      {/* Away */}
      <Sheet visible={!!awayFor} onClose={() => setAwayFor(null)} title="Away: skip several days">
        {!!awayFor && (
          <View>
            <DateTimeField label="From" mode="date" value={new Date(`${awayFor.from}T12:00:00`).toISOString()} onChange={(v) => v && setAwayFor({ ...awayFor, from: dayKey(new Date(v)), to: awayFor.to < dayKey(new Date(v)) ? dayKey(new Date(v)) : awayFor.to })} />
            <DateTimeField label="To" mode="date" value={new Date(`${awayFor.to}T12:00:00`).toISOString()} onChange={(v) => v && setAwayFor({ ...awayFor, to: dayKey(new Date(v)) })} />
            <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 10 }}>{tr('Every day it would have come in this period is marked skipped. Days you already marked keep their mark.')}</Text>
            <IosButton title="Skip these days" onPress={() => { save((x) => skipRange(x, awayFor.item.id, awayFor.from, awayFor.to)); setAwayFor(null); }} />
          </View>
        )}
      </Sheet>

      {/* Pay the month */}
      <Sheet visible={!!payFor} onClose={() => setPayFor(null)} title={payFor ? (payFor.plain ? `Payment for ${label}` : `Mark ${label} paid`) : ''}>
        {!!payFor && (
          <View>
            <Field label={`${tr('Amount paid')} (₹)`} keyboardType="decimal-pad" value={payFor.amount} onChangeText={(v) => setPayFor({ ...payFor, amount: v.replace(/[^0-9.]/g, '') })} />
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Paid from')}</Text>
            <ChipRow wrap style={{ marginBottom: 10 }}>
              {payFrom.map((a) => <Chip key={a.id} label={a.name} selected={payFor.account === a.id} onPress={() => setPayFor({ ...payFor, account: a.id })} />)}
              <Chip label="Outside the app" selected={!payFor.account} onPress={() => setPayFor({ ...payFor, account: null })} />
            </ChipRow>
            <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 10 }}>{tr('The money moves from that account into Milk & Water (to pay), and what you owed is cleared.')}</Text>
            <IosButton title={payFor.plain ? 'Record payment' : 'Mark paid'} disabled={!(Number(payFor.amount) > 0)} onPress={() => {
              if (payFor.plain) {
                const pr = recordPayment(data, payFor.amount, payFor.account, new Date(), `Milk & Water · ${label}`);
                if (pr.error) return alertTr('Cannot save', pr.error);
                update((db) => recordPayment(db, payFor.amount, payFor.account, new Date(), `Milk & Water · ${label}`).db || db);
                setPayFor(null);
                return undefined;
              }
              const r = markPaid(d, mk, payFor.item.id, payFor.amount, payFor.account, new Date());
              if (r.error) return alertTr('Cannot save', r.error);
              save((x) => markPaid(x, mk, payFor.item.id, payFor.amount, payFor.account, new Date()).deliveries);
              setPayFor(null);
              return undefined;
            }} />
          </View>
        )}
      </Sheet>

      {/* Outstanding as on a date, typed on its own */}
      <Sheet visible={!!oweFor} onClose={() => setOweFor(null)} title="Outstanding as on…">
        {!!oweFor && (
          <View>
            <Field label={`${tr('Amount you owe')} (₹)`} keyboardType="decimal-pad" value={oweFor.amount} onChangeText={(v) => setOweFor({ ...oweFor, amount: v.replace(/[^0-9.]/g, '') })} placeholder="0" />
            <DateTimeField label="As on" mode="date" value={new Date(`${oweFor.asOf}T12:00:00`).toISOString()} onChange={(v) => v && setOweFor({ ...oweFor, asOf: dayKey(new Date(v)) })} />
            <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 10 }}>{tr('What you still owe for Milk & Water up to that date. Entries after it add to it and payments take it off; the entries themselves stay as they are.')}</Text>
            <IosButton title="Save" disabled={!(Number(oweFor.amount) >= 0 && oweFor.amount !== '')} onPress={() => {
              const r = withOutstandingAsOf(data, oweFor.asOf, Number(oweFor.amount), new Date());
              if (r.error) return alertTr('Cannot save', r.error);
              update((db) => withOutstandingAsOf(db, oweFor.asOf, Number(oweFor.amount), new Date()).db || db);
              setOweFor(null);
            }} />
          </View>
        )}
      </Sheet>

      {/* Add / edit an item */}
      <Sheet visible={!!form} onClose={() => setForm(null)} title={form && form.id ? 'Edit' : 'Add to Milk & Water'} full>
        {!!form && (
          <View>
            <Field label="Name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} placeholder="Milk" />
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Unit')}</Text>
            <ChipRow wrap style={{ marginBottom: 10 }}>{UNITS.map((u) => <Chip key={u} label={u} selected={form.unit === u} onPress={() => setForm({ ...form, unit: u })} />)}</ChipRow>
            <Field label={`${tr('How much comes each time')} (${form.unit})`} keyboardType="decimal-pad" value={form.qty} onChangeText={(v) => setForm({ ...form, qty: v.replace(/[^0-9.]/g, '') })} />
            <Field label={`${tr('The other amount offered')} (${form.unit})`} keyboardType="decimal-pad" value={form.alt} onChangeText={(v) => setForm({ ...form, alt: v.replace(/[^0-9.]/g, '') })} />
            <Field label={`${tr('Price for one')} ${form.unit} (₹)`} keyboardType="decimal-pad" value={form.price} onChangeText={(v) => setForm({ ...form, price: v.replace(/[^0-9.]/g, '') })} placeholder="45" />
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Days it comes')}</Text>
            <ChipRow wrap style={{ marginBottom: 10 }}>
              {DAY_NAMES.map((n, i) => <Chip key={n} label={n} selected={form.days.includes(i)} onPress={() => setForm({ ...form, days: form.days.includes(i) ? form.days.filter((x) => x !== i) : [...form.days, i].sort() })} />)}
            </ChipRow>
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('A day counts as a bill')}</Text>
            <ChipRow wrap style={{ marginBottom: 10 }}>
              <Chip label="When I mark it received" selected={!form.autoCount} onPress={() => setForm({ ...form, autoCount: false })} />
              <Chip label="Every day it is due" selected={!!form.autoCount} onPress={() => setForm({ ...form, autoCount: true })} />
            </ChipRow>
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Daily reminder: received or not?')}</Text>
            <ChipRow wrap style={{ marginBottom: 10 }}>
              <Chip label="Off" selected={!form.remind} onPress={() => setForm({ ...form, remind: false })} />
              {['06:00', '06:30', '07:00', '08:00', '09:00'].map((h) => <Chip key={h} label={h} selected={form.remind && form.time === h} onPress={() => setForm({ ...form, remind: true, time: h })} />)}
            </ChipRow>
            <DateTimeField label="Counting from" mode="date" value={new Date(`${form.start}T12:00:00`).toISOString()} onChange={(v) => v && setForm({ ...form, start: dayKey(new Date(v)) })} />
            {!form.id && (
              <>
                <Field label={`${tr('Outstanding as on')} ${parseKey(form.oweDate || form.start).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })} (₹, ${tr('optional')})`} keyboardType="decimal-pad" value={form.owe} onChangeText={(v) => setForm({ ...form, owe: v.replace(/[^0-9.]/g, '') })} placeholder="0" />
                <DateTimeField label="Outstanding as on (date)" mode="date" value={new Date(`${form.oweDate || form.start}T12:00:00`).toISOString()} onChange={(v) => v && setForm({ ...form, oweDate: dayKey(new Date(v)) })} />
                <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 10 }}>{tr('What you still owe for Milk & Water up to that date, this month\'s included. It becomes the amount under Accounts > Bills to pay; days from the counting date add to it, and a payment takes it off.')}</Text>
              </>
            )}
            {form.carried && <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 10 }}>{tr('This month\'s Milk & Water is already in your accounts (it came from your old app), so counting starts next month and nothing is doubled.')}</Text>}
            <IosButton title="Save" onPress={saveForm} />
            {!!form.id && <Pressable accessibilityRole="button" onPress={deleteItem} style={{ paddingVertical: 14, alignItems: 'center' }}><Text style={{ color: k.red, fontSize: t.fs(15), fontWeight: '600' }}>{tr('Remove this item')}</Text></Pressable>}
          </View>
        )}
      </Sheet>
    </>
  );
}
