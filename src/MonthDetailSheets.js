/**
 * The detail behind the Month screen: one category (CategoryDetailBody, inside the category sheet), the whole month (MonthDetailSheet) and
 * everything to pay (PayDetailSheet). The figures are src/monthDetail.js; the look is Ledger's (src/detailKit.js).
 */
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Sheet } from './ui';
import { Chip, ChipRow } from './kit/Chip';
import { useTheme } from './theme';
import { useExpensesLook } from './expensesLook';
import { tr, trf } from './i18n';
import { inr } from './store';
import { categoryDetail, monthDetail, payDetail, groupBySubSuper } from './monthDetail';
import { entrySymbol, withIcon } from './categoryIcons';
const sym = (x) => { const s = entrySymbol(x); return s ? `${s} ` : ''; };
import { Card, Head, Bars, Columns, Hero, Line, DueMark } from './detailKit';

const money = (n) => inr(n);
const when = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const vsText = (v, word) => (v.prev <= 0 ? tr('Nothing last month') : `${v.diff >= 0 ? '▲' : '▼'} ${money(Math.abs(v.diff))}${v.pct === null ? '' : ` (${Math.abs(v.pct)}%)`} ${tr(v.diff >= 0 ? 'more than last month' : 'less than last month')}`) + (word ? '' : '');

/** One category of the month, in two chips: Overview (share, per day, sub-categories, payees, days, against last month) and Entries. */
export function CategoryDetailBody({ txns, category, mk, accounts, onOpen, renderEntry, initialTab = 'groups' }) {
  const t = useTheme();
  const k = t.iosTok;
  const H = useExpensesLook().hero;
  const [tab, setTab] = useState(initialTab);
  const d = useMemo(() => categoryDetail(txns, category, mk, new Date()), [txns, category, mk]);
  const groups = useMemo(() => groupBySubSuper(d.rows), [d.rows]);
  const [shut, setShut] = useState({});   // sub-categories folded away, by name
  const entry = (x, i) => (
    <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`${x.party}, ${money(x.amount)}`} onPress={() => onOpen(x)}
      style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, borderTopWidth: i ? 1 : 0, borderTopColor: k.sep, paddingVertical: 6 }}>
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text numberOfLines={1} style={{ color: k.label, fontSize: t.fs(14), fontWeight: '600' }}>{`${sym(x)}${x.party || tr('Entry')}`}</Text>
        <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(11.5) }}>{`${when(x.at)}${x.account ? ` · ${acctName(x.account)}` : ''}${x.tags && x.tags.length ? ` · #${x.tags.slice(0, 2).join(' #')}` : ''}`}</Text>
      </View>
      <Text style={{ color: k.label, fontSize: t.fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(x.amount)}</Text>
    </Pressable>
  );
  const acctName = (id) => (accounts || []).find((a) => a.id === id)?.name || tr('No account');
  const days = d.daily.map((x) => ({ label: String(x.day), amount: x.amount }));
  return (
    <View>
      <Hero label={category} value={money(d.total)} sub={`${d.count} ${tr(d.count === 1 ? 'entry' : 'entries')} · ${d.share}% ${tr('of the month')}`}
        cells={[{ label: tr('Per day'), value: money(d.perDay) }, { label: tr('Average'), value: money(d.average) }, { label: tr('Biggest'), value: money(d.biggest[0] ? d.biggest[0].amount : 0) }]} />
      <ChipRow style={{ marginBottom: 8 }}>
        <Chip label="By sub-category" selected={tab === 'groups'} onPress={() => setTab('groups')} />
        <Chip label="Entries" selected={tab === 'entries'} onPress={() => setTab('entries')} />
        <Chip label="Overview" selected={tab === 'overview'} onPress={() => setTab('overview')} />
      </ChipRow>
      {tab === 'groups' ? (
        // The category's entries as they are filed: each sub-category with its total (tap to fold it), the super sub-categories inside it.
        <>
          {!groups.length && <Card><Text style={{ color: k.secondary, paddingVertical: 14 }}>{tr('Nothing recorded in this category.')}</Text></Card>}
          {groups.map((g) => {
            const name = g.sub || tr('No sub-category');
            const folded = !!shut[name];
            const named = g.supers.some((x) => x.superSub);
            return (
              <View key={name} style={{ marginBottom: 10 }}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: !folded }} accessibilityLabel={`${name}, ${g.count} ${tr(g.count === 1 ? 'entry' : 'entries')}, ${money(g.total)}`}
                  onPress={() => setShut((m) => ({ ...m, [name]: !m[name] }))} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingHorizontal: 4 }}>
                  <Text numberOfLines={1} style={{ flex: 1, color: k.label, fontSize: t.fs(15), fontWeight: '700' }}>{withIcon(name)}</Text>
                  <Text style={{ color: k.secondary, fontSize: t.fs(12), marginRight: 8 }}>{`${g.count} · ${d.total > 0 ? Math.round((g.total / d.total) * 100) : 0}%`}</Text>
                  <Text style={{ color: k.label, fontSize: t.fs(15), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(g.total)}</Text>
                  <Text style={{ color: k.secondary, fontSize: t.fs(12), marginLeft: 8, width: 12 }}>{folded ? '▸' : '▾'}</Text>
                </Pressable>
                {!folded && (
                  <Card>
                    {g.supers.map((sg, si) => (
                      <View key={sg.superSub || '_'}>
                        {named && (
                          <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: si ? 10 : 8, paddingBottom: 2, borderTopWidth: si ? 1 : 0, borderTopColor: k.sep }}>
                            <Text numberOfLines={1} style={{ flex: 1, color: k.blue, fontSize: t.fs(12.5), fontWeight: '700' }}>{sg.superSub || tr('No super sub-category')}</Text>
                            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), fontWeight: '700', fontVariant: ['tabular-nums'] }}>{`${sg.count} · ${money(sg.total)}`}</Text>
                          </View>
                        )}
                        {sg.rows.map((x, i) => entry(x, named ? i : si + i))}
                      </View>
                    ))}
                  </Card>
                )}
              </View>
            );
          })}
        </>
      ) : tab === 'overview' ? (
        <>
          <Head title="Against last month" />
          <Card><Line first label={vsText(d.vsLast)} value={money(d.vsLast.prev)} note={tr('Last month')} colour={d.vsLast.diff > 0 ? k.red : k.green} /></Card>
          <Head title="Day by day" right={d.busiest && d.busiest.amount > 0 ? `${tr('Busiest')} ${d.busiest.day} · ${money(d.busiest.amount)}` : ''} />
          <Card><View style={{ paddingVertical: 10 }}><Columns list={days} height={70} every={5} colour={H.bar} /></View></Card>
          {d.bySub.length > 0 && (<><Head title="Sub-categories" /><Card><Bars list={d.bySub.map((x) => ({ ...x, label: withIcon(x.label) }))} money={money} /></Card></>)}
          {d.byMain.length > 0 && d.byMain.some((x) => x.label !== 'No main category') && (<><Head title="Main category" /><Card><Bars list={d.byMain.map((x) => ({ ...x, label: withIcon(x.label) }))} money={money} /></Card></>)}
          <Head title="Where you paid" /><Card><Bars list={d.byParty.map((x) => ({ ...x, label: `${d.rows.find((r) => (r.party || 'Unknown') === x.label) ? sym(d.rows.find((r) => (r.party || 'Unknown') === x.label)) : ''}${x.label}`, note: `${x.count}×` }))} money={money} /></Card>
          {d.byAccount.length > 0 && (<><Head title="Paid from" /><Card><Bars list={d.byAccount.map((x) => ({ ...x, label: acctName(x.label) }))} money={money} /></Card></>)}
          {d.biggest.length > 0 && (<><Head title="Biggest entries" /><Card>{d.biggest.map((x, i) => <Line key={x.id} first={!i} label={`${sym(x)}${x.party || tr('Entry')}`} note={when(x.at)} value={money(x.amount)} />)}</Card></>)}
        </>
      ) : (
        <Card>
          {!d.rows.length && <Text style={{ color: k.secondary, paddingVertical: 14 }}>{tr('Nothing recorded in this category.')}</Text>}
          {d.rows.map((x, i) => (
            <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`${x.party}, ${money(x.amount)}`} onPress={() => onOpen(x)}
              style={{ flexDirection: 'row', alignItems: 'center', minHeight: 50, borderTopWidth: i ? 1 : 0, borderTopColor: k.sep, paddingVertical: 6 }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text numberOfLines={1} style={{ color: k.label, fontSize: t.fs(14), fontWeight: '600' }}>{`${sym(x)}${x.party}`}</Text>
                <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(11.5) }}>{`${when(x.at)}${x.main ? ` · ${x.main}` : ''}${x.sub ? ` · ${x.sub}` : ''}${x.mode ? ` · ${x.mode}` : ''}`}</Text>
              </View>
              <Text style={{ color: k.label, fontSize: t.fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(x.amount)}</Text>
            </Pressable>
          ))}
        </Card>
      )}
    </View>
  );
}

/** The whole month: money in and out, what was kept, weeks, weekdays, the biggest days and entries, the categories, and against last month. */
export function MonthDetailSheet({ visible, onClose, txns, mk, title, onOpenCategory, onOpenEntry }) {
  const t = useTheme();
  const k = t.iosTok;
  const H = useExpensesLook().hero;
  const d = useMemo(() => monthDetail(txns, mk, new Date()), [txns, mk]);
  return (
    <Sheet visible={visible} onClose={onClose} title={title} full>
      <View>
        <Hero label="Spent" value={money(d.spent)} sub={d.current ? `${trf('{amt} a day · on course for {total}', { amt: money(d.perDay), total: money(d.projected) })}` : trf('{amt} a day', { amt: money(d.perDay) })}
          cells={[{ label: tr('Money in'), value: money(d.earned), colour: H.live }, { label: tr(d.net >= 0 ? 'Kept' : 'Over'), value: money(Math.abs(d.net)), colour: d.net >= 0 ? H.live : H.over }, { label: tr('Kept %'), value: d.saveRate === null ? '—' : `${d.saveRate}%` }]} />
        <Head title="Against last month" />
        <Card>
          <Line first label={tr('Spent')} value={money(d.spent)} note={vsText(d.vsLastSpent)} colour={d.vsLastSpent.diff > 0 ? k.red : k.green} />
          <Line label={tr('Money in')} value={money(d.earned)} note={d.vsLastIncome.prev <= 0 ? tr('Nothing last month') : `${d.vsLastIncome.diff >= 0 ? '▲' : '▼'} ${money(Math.abs(d.vsLastIncome.diff))} ${tr(d.vsLastIncome.diff >= 0 ? 'more than last month' : 'less than last month')}`} />
        </Card>
        <Head title="Week by week" />
        <Card>
          <View style={{ paddingVertical: 10 }}><Columns list={d.weeks.map((w) => ({ label: w.label, amount: w.spent }))} colour={H.bar} height={80} /></View>
          {d.weeks.map((w, i) => <Line key={w.label} first={!i} label={`${tr('Days')} ${w.label}`} value={money(w.spent)} note={w.income ? `${tr('Money in')} ${money(w.income)}` : ''} />)}
        </Card>
        <Head title="Which weekday" right={tr('Average per day')} />
        <Card><View style={{ paddingVertical: 10 }}><Columns list={d.weekdays.map((x) => ({ label: tr(WD[x.wd]).slice(0, 1), amount: x.average }))} colour={H.bar} height={60} /></View></Card>
        <Head title="Biggest days" right={`${d.quietDays} ${tr('days with no spending')}`} />
        <Card>{d.topDays.map((x, i) => <Line key={x.day} first={!i} label={`${x.day} ${new Date(Number(mk.slice(0, 4)), Number(mk.slice(5)) - 1, x.day).toLocaleDateString('en-IN', { month: 'short', weekday: 'short' })}`} value={money(x.amount)} />)}</Card>
        <Head title="Categories" />
        <Card>
          {d.categories.map((c, i) => (
            <Pressable key={c.label} accessibilityRole="button" accessibilityLabel={`${c.label}, ${money(c.amount)}`} onPress={() => onOpenCategory(c.label)}>
              <Bars list={[{ label: withIcon(c.label), amount: c.amount, note: `${c.share}%` }]} money={money} max={d.categories[0].amount} colour={k.blue} />
            </Pressable>
          ))}
        </Card>
        <Head title="Biggest entries" />
        <Card>{d.biggest.map((x, i) => <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`${x.party}, ${money(x.amount)}`} onPress={() => onOpenEntry(x)}><Line first={!i} label={`${sym(x)}${x.party || tr('Entry')}`} note={`${when(x.at)} · ${x.category || ''}`} value={money(x.amount)} /></Pressable>)}</Card>
      </View>
    </Sheet>
  );
}

/** Everything still to pay in the order to pay it, with what is left in your bank and cash after paying it all. */
export function PayDetailSheet({ visible, onClose, data, onOpenLoans }) {
  const t = useTheme();
  const k = t.iosTok;
  const H = useExpensesLook().hero;
  const d = useMemo(() => payDetail(data, new Date()), [data.expenses, data.loans, data.deliveries]); // eslint-disable-line react-hooks/exhaustive-deps
  const KIND = { card: 'Credit card', bill: 'Bill', loan: 'Loan' };
  const dueWords = (x) => (x.daysToDue === null ? tr('No date') : x.daysToDue < 0 ? trf('Late by {n} days', { n: -x.daysToDue }) : x.daysToDue === 0 ? tr('Due today') : trf('Due in {n} days', { n: x.daysToDue }));
  return (
    <Sheet visible={visible} onClose={onClose} title="To pay" full>
      <View>
        <Hero label="Total to pay" value={money(d.totals.all)} colour={H.over} sub={d.shortfall ? trf('{amt} short of what you hold in bank and cash', { amt: money(-d.left) }) : trf('{amt} left after paying everything', { amt: money(d.left) })}
          cells={[{ label: tr('Cards'), value: money(d.totals.cards) }, { label: tr('Bills'), value: money(d.totals.bills) }, { label: tr('Loans'), value: money(d.totals.loans) }]} />
        <Head title="Your money" />
        <Card>
          <Line first label={tr('In bank and cash')} value={money(d.available)} />
          <Line label={tr('To pay')} value={`− ${money(d.totals.all)}`} colour={k.red} />
          <Line label={tr(d.shortfall ? 'Short by' : 'Left after paying')} value={money(Math.abs(d.left))} colour={d.shortfall ? k.red : k.green} />
        </Card>
        {d.urgent.length > 0 && (<><Head title="Pay first" right={`${money(d.urgentTotal)} ${tr('within 7 days')}`} />
          <Card>{d.urgent.map((x, i) => <Line key={x.id} lead={<DueMark name={x.name} kind={x.kind} />} first={!i} label={x.name} note={`${tr(KIND[x.kind])} · ${dueWords(x)}`} value={money(x.amount)} colour={x.daysToDue < 0 ? k.red : undefined} />)}</Card></>)}
        <Head title="Everything, in the order to pay it" />
        <Card>{d.items.map((x, i) => <Line key={x.id} lead={<DueMark name={x.name} kind={x.kind} />} first={!i} label={x.name} note={`${tr(KIND[x.kind])} · ${dueWords(x)}`} value={money(x.amount)} />)}</Card>
        {!d.items.length && <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 20 }}>{tr('Nothing to pay.')}</Text>}
        {!!onOpenLoans && <ChipRow wrap><Chip tone="blue" label="Open Loans" onPress={onOpenLoans} /></ChipRow>}
      </View>
    </Sheet>
  );
}
