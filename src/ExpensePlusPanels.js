/**
 * Daily Expenses, QA round: the cards and sheets for expensePlus.js (the numbers are there, tested; this file only lays them out).
 * Overview: this month against last month at the same day, no-spend days, entries with no category (fixed in one list), the week's
 * budget, cash envelopes, and what is left of last month's budget for a goal. Insights: when you spend, trip / event budgets, the
 * money health score, category rules and the family's month. Also the swipe on a transaction row.
 */
import { softSpring } from './kit/softMotionCore';
import React, { useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, Animated, PanResponder } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Small, Row, Field, Sheet, P } from './ui';
import { AdaptCard as Card } from './iosDaily';
import { Btn, OptionChips, usePal } from './iosMoney';
import { IosGroup, IosRow } from './iosKit';
import { UiGlyph } from './uiIcons';
import { ProgressBar, BarChart } from './charts';
import { useTheme } from './theme';
import { useStore, inr } from './store';
import { tr, trf } from './i18n';
import { alertTr } from './alertTr';
import { quiet } from './errorLog';
import { uid } from './storeCore';
import { pickDocument } from './pickDocument';
import { parseAmountInput } from './expenseInsights';
import { scopeToMonth } from './expenseFilter';
import { cashAccountId } from './expenseSmart';
import { addMoney } from './goalsCore';
import { prevMonth } from './expenseMore';
import { iconFor } from './categoryIcons';
import {
  samePoint, noSpendDays, uncategorised, weekStatus, envelopeLines, leftoverOf, spendPattern, WEEKDAYS, DAY_PARTS, tagBudgetLines,
  healthScore, makeRule, makeShareSummary, parseShareSummary, householdMonth,
} from './expensePlus';

const NONE = [];

/** Category chips: one tap picks. */
function CategoryChips({ list, value, onPick }) {
  const t = useTheme();
  const K = usePal();
  if (t.ios) return <OptionChips options={list} value={value} onChange={onPick} />;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
      {list.map((c) => (
        <Pressable key={c} accessibilityRole="button" accessibilityLabel={c} accessibilityState={{ selected: value === c }} onPress={() => onPick(c)}
          style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: value === c ? K.text : t.surface, borderWidth: 1, borderColor: K.sep }}>
          <Text style={{ color: value === c ? t.bg : K.text, fontWeight: '600', fontSize: t.fs(14) }}>{c}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/* ---------- swipe on a transaction ---------- */

/**
 * A row that slides: to the left past a third of a thumb's width deletes (the list offers Undo), to the right copies it to
 * today. Only a clearly sideways drag moves it, so scrolling the list is untouched. A screen reader offers the same two as actions.
 */
export function SwipeRow({ onDelete, onCopy, children }) {
  const t = useTheme();
  const K = usePal();
  const dx = useRef(new Animated.Value(0)).current;
  const act = useRef({ onDelete, onCopy });
  act.current = { onDelete, onCopy };
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 2.5,
    onPanResponderMove: (_, g) => dx.setValue(Math.max(-140, Math.min(140, g.dx))),
    onPanResponderRelease: (_, g) => {
      const back = () => Animated.spring(dx, { toValue: 0, useNativeDriver: true, ...softSpring(12, 4) }).start();
      if (g.dx < -90) { back(); act.current.onDelete?.(); } else if (g.dx > 90) { back(); act.current.onCopy?.(); } else back();
    },
    onPanResponderTerminate: () => Animated.spring(dx, { toValue: 0, useNativeDriver: true }).start(),
  })).current;
  const leftOpacity = dx.interpolate({ inputRange: [0, 90], outputRange: [0, 1], extrapolate: 'clamp' });
  const rightOpacity = dx.interpolate({ inputRange: [-90, 0], outputRange: [1, 0], extrapolate: 'clamp' });
  return (
    <View accessibilityActions={[{ name: 'delete', label: tr('Delete') }, { name: 'copy', label: tr('Copy to today') }]}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'delete' ? act.current.onDelete?.() : act.current.onCopy?.())}>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, justifyContent: 'center', opacity: leftOpacity }}>
        <Text style={{ color: K.blue, fontWeight: '800', fontSize: t.fs(13) }}>{tr('Copy to today')}</Text>
      </Animated.View>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', right: 0, top: 0, bottom: 0, justifyContent: 'center', opacity: rightOpacity }}>
        <Text style={{ color: K.red, fontWeight: '800', fontSize: t.fs(13) }}>{tr('Delete')}</Text>
      </Animated.View>
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: dx }] }}>{children}</Animated.View>
    </View>
  );
}

/* ---------- Overview: pace, no-spend days, no category ---------- */

export function PaceCard({ mk, isCurrent }) {
  const t = useTheme();
  const K = usePal();
  const { data, update } = useStore();
  const ex = data.expenses;
  const txns = ex.txns || NONE;
  const now = new Date();
  const pace = useMemo(() => (isCurrent ? samePoint(txns, now) : null), [txns, isCurrent]); // eslint-disable-line react-hooks/exhaustive-deps
  const ns = useMemo(() => noSpendDays(txns, mk, now), [txns, mk]); // eslint-disable-line react-hooks/exhaustive-deps
  const uncat = useMemo(() => uncategorised(scopeToMonth(txns, mk).filter((x) => !x.needsReview)), [txns, mk]);
  const [fixOpen, setFixOpen] = useState(false);
  const setCat = (id, c) => update((db) => ({ ...db, expenses: { ...db.expenses, txns: db.expenses.txns.map((x) => (x.id === id ? { ...x, category: c } : x)) } }));
  if (!pace && !ns.of && !uncat.length) return null;
  const up = pace && pace.change != null && pace.change > 0;
  return (
    <>
      <Card style={{ marginBottom: 14, padding: 14 }}>
        {!!pace && (
          <View accessible accessibilityLabel={pace.change == null ? trf('By the {d}: {amt} spent', { d: pace.day, amt: inr(pace.now) }) : trf('By the {d}: {a} against {b} by the {d} last month', { d: pace.day, a: inr(pace.now), b: inr(pace.before) })}>
            <Small>{trf('By the {d} of the month', { d: pace.day })}</Small>
            <Row style={{ alignItems: 'baseline', gap: 8, marginTop: 2 }}>
              <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(20) }}>{inr(pace.now)}</Text>
              {pace.change != null && <Text style={{ color: up ? K.red : K.green, fontWeight: '700', fontSize: t.fs(13) }}>{up ? '▲' : '▼'} {Math.abs(Math.round(pace.change * 100))}% {trf('vs {amt} last month', { amt: inr(pace.before) })}</Text>}
            </Row>
          </View>
        )}
        {ns.of > 0 && (
          <Row style={{ justifyContent: 'space-between', marginTop: pace ? 10 : 0 }}>
            <Text style={{ color: K.text, fontSize: t.fs(14) }}>{trf('{n} no-spend days', { n: ns.days })}</Text>
            {isCurrent && ns.streak > 0 && <Text style={{ color: K.green, fontWeight: '700', fontSize: t.fs(14) }}>{trf('{n}-day streak', { n: ns.streak })}</Text>}
          </Row>
        )}
        {uncat.length > 0 && (
          <Pressable accessibilityRole="button" onPress={() => setFixOpen(true)} style={{ marginTop: 10, minHeight: 36, justifyContent: 'center' }}>
            <Text style={{ color: K.blue, fontWeight: '700', fontSize: t.fs(14) }}>{trf(uncat.length === 1 ? '{n} entry has no category · Fix ›' : '{n} entries have no category · Fix ›', { n: uncat.length })}</Text>
          </Pressable>
        )}
      </Card>
      <Sheet visible={fixOpen} onClose={() => setFixOpen(false)} title="Give a category" full>
        {!uncat.length && <P dim>{tr('All done. Every entry has a category.')}</P>}
        {uncat.slice(0, 30).map((x) => (
          <View key={x.id} style={{ paddingVertical: 10, borderTopWidth: K.hair, borderTopColor: K.sep }}>
            <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ color: K.text, fontWeight: '700', flex: 1, fontSize: t.fs(15) }} numberOfLines={1}>{x.party || tr('Unknown')}</Text>
              <Text style={{ color: K.text, fontWeight: '700', fontSize: t.fs(15) }}>{inr(x.amount)}</Text>
            </Row>
            <CategoryChips list={(ex.spendCategories || NONE).filter((c) => c !== 'Unknown')} value={null} onPick={(c) => setCat(x.id, c)} />
          </View>
        ))}
      </Sheet>
    </>
  );
}

/* ---------- Overview: the week ---------- */

export function WeekCard() {
  const t = useTheme();
  const K = usePal();
  const { data, update } = useStore();
  const ex = data.expenses;
  const wk = useMemo(() => weekStatus(ex.txns || NONE, ex.weeklyBudget, new Date()), [ex.txns, ex.weeklyBudget]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const save = () => { const v = parseAmountInput(draft); update((db) => ({ ...db, expenses: { ...db.expenses, weeklyBudget: v > 0 ? v : 0 } })); setOpen(false); };
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => { setDraft(wk.limit ? String(wk.limit) : ''); setOpen(true); }}>
        <Card style={{ marginBottom: 14, padding: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Small>{tr('This week')}</Small>
            {wk.limit > 0 ? <Small style={{ color: wk.over ? K.red : K.dim }}>{wk.over ? trf('{amt} over', { amt: inr(-wk.left) }) : trf('{amt} left', { amt: inr(wk.left) })}</Small> : <Small style={{ color: K.blue }}>{tr('Set a weekly budget')} ›</Small>}
          </Row>
          <Text style={{ color: wk.over ? K.red : K.text, fontWeight: '800', fontSize: t.fs(18), marginVertical: 4 }}>{inr(wk.spent)}{wk.limit > 0 ? ` / ${inr(wk.limit)}` : ''}</Text>
          {wk.limit > 0 && <ProgressBar value={wk.spent} max={wk.limit} color={wk.over ? K.danger : wk.pct >= 0.8 ? K.warn : K.ok} height={6} />}
        </Card>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Weekly budget">
        <P dim>{tr('What you mean to spend from Monday to Sunday. You get one notice when a week goes over it. Leave it empty for none.')}</P>
        <Field label="Per week (₹)" keyboardType="decimal-pad" value={draft} onChangeText={setDraft} placeholder="e.g. 5000" />
        <Btn title="Save" onPress={save} />
      </Sheet>
    </>
  );
}

/* ---------- Overview: cash envelopes ---------- */

export function EnvelopesCard({ mk }) {
  const t = useTheme();
  const K = usePal();
  const { data, update } = useStore();
  const ex = data.expenses;
  const cashId = cashAccountId(ex.accounts || NONE);
  const list = ex.envelopes || NONE;
  const lines = useMemo(() => envelopeLines(list, ex.txns || NONE, cashId, mk), [list, ex.txns, cashId, mk]);
  const [d, setD] = useState(null);
  if (!cashId) return null;
  const save = () => {
    const amount = parseAmountInput(d.amount) || 0;
    if (!d.name.trim() || !(amount > 0) || !d.category) return;
    const e = { id: d.id || uid(), name: d.name.trim(), category: d.category, amount };
    update((db) => ({ ...db, expenses: { ...db.expenses, envelopes: d.id ? (db.expenses.envelopes || []).map((x) => (x.id === d.id ? e : x)) : [...(db.expenses.envelopes || []), e] } }));
    setD(null);
  };
  const remove = () => { update((db) => ({ ...db, expenses: { ...db.expenses, envelopes: (db.expenses.envelopes || []).filter((x) => x.id !== d.id) } })); setD(null); };
  return (
    <>
      <Card style={{ marginBottom: 14, padding: 12 }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: lines.length ? 8 : 0 }}>
          <Small>{tr('Cash envelopes')}</Small>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('Add an envelope')} hitSlop={8} onPress={() => setD({ id: null, name: '', category: (ex.spendCategories || NONE)[0] || null, amount: '' })}>
            <Small style={{ color: K.blue, fontWeight: '700' }}>＋ {tr('Envelope')}</Small>
          </Pressable>
        </Row>
        {!lines.length && <Small>{tr('Split your cash into envelopes (Groceries, Fuel): each goes down as you pay cash in its category.')}</Small>}
        {lines.map((l) => (
          <Pressable key={l.id} accessibilityRole="button" accessibilityLabel={`${l.name} ${inr(l.spent)} / ${inr(l.amount)}`} onPress={() => setD({ ...l, amount: String(l.amount) })} style={{ marginTop: 6 }}>
            <Row style={{ justifyContent: 'space-between', marginBottom: 3 }}>
              <Text style={{ color: K.text, fontWeight: '600', fontSize: t.fs(14), flex: 1 }} numberOfLines={1}>{l.name} · {l.category}</Text>
              <Text style={{ color: l.over ? K.red : K.text, fontWeight: '700', fontSize: t.fs(14) }}>{l.over ? trf('{amt} over', { amt: inr(-l.left) }) : trf('{amt} left', { amt: inr(l.left) })}</Text>
            </Row>
            <ProgressBar value={l.spent} max={l.amount} color={l.over ? K.danger : K.ok} height={5} />
          </Pressable>
        ))}
      </Card>
      <Sheet visible={!!d} onClose={() => setD(null)} title={d?.id ? 'Envelope' : 'New envelope'} full>
        {!!d && (
          <>
            <Field label="Name" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} placeholder="Groceries" />
            <Field label="Cash for the month (₹)" keyboardType="decimal-pad" value={d.amount} onChangeText={(v) => setD({ ...d, amount: v })} placeholder="3000" />
            <Small style={{ marginBottom: 6 }}>{tr('Cash spends in this category come out of it')}</Small>
            <CategoryChips list={ex.spendCategories || NONE} value={d.category} onPick={(c) => setD({ ...d, category: c })} />
            <Btn title="Save" onPress={save} disabled={!d.name.trim() || !(parseAmountInput(d.amount) > 0) || !d.category} />
            {!!d.id && <Btn title="Delete" kind="danger" style={{ marginTop: 8 }} onPress={remove} />}
          </>
        )}
      </Sheet>
    </>
  );
}

/* ---------- Overview: last month's leftover to a goal ---------- */

export function LeftoverGoalCard({ isCurrent }) {
  const t = useTheme();
  const K = usePal();
  const { data, update } = useStore();
  const ex = data.expenses;
  const goals = (data.goals?.items || NONE).filter((g) => g && g.target > g.saved);
  const now = new Date();
  const last = prevMonth(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const left = useMemo(() => leftoverOf(ex, last), [ex.txns, ex.budgets, last]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!isCurrent || !(left > 0) || !goals.length || ex.leftoverMoved?.[last]) return null;
  const bank = (ex.accounts || NONE).find((a) => /bank/i.test(a.kind || ''))?.id || null;
  const move = (g) => alertTr(trf('Move {amt} to {goal}?', { amt: inr(left), goal: g.name }), bank ? 'It is taken from your bank account in Daily Expenses and added to the goal.' : 'It is added to the goal.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Move', onPress: () => update((db) => ({
      ...db,
      goals: { ...db.goals, items: (db.goals?.items || []).map((x) => (x.id === g.id ? addMoney(x, left, new Date(), bank) : x)) },
      expenses: { ...db.expenses, leftoverMoved: { ...(db.expenses.leftoverMoved || {}), [last]: true } },
    })) },
  ]);
  const skip = () => update((db) => ({ ...db, expenses: { ...db.expenses, leftoverMoved: { ...(db.expenses.leftoverMoved || {}), [last]: 'skipped' } } }));
  return (
    <Card style={{ marginBottom: 14, padding: 14 }}>
      <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(15) }}>{trf('{amt} left from last month\'s budget', { amt: inr(left) })}</Text>
      <Small style={{ marginTop: 2, marginBottom: 8 }}>{tr('Put it towards a savings goal:')}</Small>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {goals.slice(0, 4).map((g) => <Btn key={g.id} title={g.name} kind="soft" onPress={() => move(g)} />)}
        <Btn title="Not now" kind="ghost" onPress={skip} />
      </View>
    </Card>
  );
}

/* ---------- Insights: when you spend ---------- */

export function PatternCard({ rows }) {
  const t = useTheme();
  const K = usePal();
  const p = useMemo(() => spendPattern(rows || NONE), [rows]);
  if (!(p.total > 0)) return null;
  return (
    <Card style={{ marginBottom: 18 }}>
      <BarChart series={[{ label: 'Spend', points: p.week, color: K.blue }]} labels={WEEKDAYS.map((d) => tr(d))} height={130} />
      <Row style={{ justifyContent: 'space-between', marginTop: 10, flexWrap: 'wrap', gap: 6 }}>
        {DAY_PARTS.map(([name], i) => (
          <View key={name} style={{ minWidth: '22%' }}>
            <Small>{tr(name)}</Small>
            <Text style={{ color: K.text, fontWeight: '700', fontSize: t.fs(13.5) }}>{inr(p.parts[i])}</Text>
          </View>
        ))}
      </Row>
      <Small style={{ marginTop: 8 }}>
        {trf('Most on {day}. Weekends are {p}% of your spending', { day: tr(p.topDay), p: Math.round(p.weekendShare * 100) })}{p.wantsWeekendShare != null ? trf(' and {p}% of your Wants', { p: Math.round(p.wantsWeekendShare * 100) }) : ''}.
      </Small>
      <Small style={{ marginTop: 2 }}>{tr('Rent, bills and EMIs are left out: they say little about habits.')}</Small>
    </Card>
  );
}

/* ---------- Insights: trip and event budgets ---------- */

export function TagBudgetsCard() {
  const t = useTheme();
  const K = usePal();
  const { data, update } = useStore();
  const ex = data.expenses;
  const lines = useMemo(() => tagBudgetLines(ex.txns || NONE, ex.tagBudgets || {}), [ex.txns, ex.tagBudgets]);
  const [d, setD] = useState(null);
  const tags = ex.tags || NONE;
  const save = () => {
    const v = parseAmountInput(d.amount) || 0;
    if (!d.tag) return;
    update((db) => { const tb = { ...(db.expenses.tagBudgets || {}) }; if (v > 0) tb[d.tag] = v; else delete tb[d.tag]; return { ...db, expenses: { ...db.expenses, tagBudgets: tb } }; });
    setD(null);
  };
  return (
    <>
      <Card style={{ marginBottom: 18 }}>
        {!lines.length && <Small>{tr('Give a trip or an event (Goa trip, wedding) a tag and a budget: every spend with that tag counts towards it, in any month.')}</Small>}
        {lines.map((l, i) => (
          <Pressable key={l.tag} accessibilityRole="button" accessibilityLabel={`#${l.tag} ${inr(l.spent)} / ${inr(l.limit)}`} onPress={() => setD({ tag: l.tag, amount: String(l.limit) })} style={{ paddingVertical: 8, borderTopWidth: i ? K.hair : 0, borderTopColor: K.sep }}>
            <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <Text style={{ color: K.text, fontWeight: '700', fontSize: t.fs(15), flex: 1 }} numberOfLines={1}>#{l.tag}</Text>
              <Text style={{ color: l.over ? K.red : K.text, fontWeight: '700', fontSize: t.fs(14) }}>{inr(l.spent)} / {inr(l.limit)}</Text>
            </Row>
            <ProgressBar value={l.spent} max={l.limit} color={l.over ? K.danger : K.bar} height={6} />
            <Small style={{ marginTop: 3 }}>{l.over ? trf('{amt} over', { amt: inr(-l.left) }) : trf('{amt} left', { amt: inr(l.left) })} · {trf('{n} payments', { n: l.count })}</Small>
          </Pressable>
        ))}
        <Btn title="Budget for a tag" kind="ghost" style={{ marginTop: 10 }} onPress={() => (tags.length ? setD({ tag: tags[0], amount: '' }) : alertTr('No tags yet', 'Add a tag to a spend first (Tags, when adding a spend), then give it a budget here.'))} />
      </Card>
      <Sheet visible={!!d} onClose={() => setD(null)} title="Budget for a tag">
        {!!d && (
          <>
            <CategoryChips list={tags} value={d.tag} onPick={(tag) => setD({ ...d, tag, amount: ex.tagBudgets?.[tag] ? String(ex.tagBudgets[tag]) : d.amount })} />
            <Field label="Budget (₹)" keyboardType="decimal-pad" value={d.amount} onChangeText={(v) => setD({ ...d, amount: v })} placeholder="20000" />
            <Small style={{ marginBottom: 10 }}>{tr('Leave it empty to remove the budget.')}</Small>
            <Btn title="Save" onPress={save} />
          </>
        )}
      </Sheet>
    </>
  );
}

/* ---------- Insights: money health score ---------- */

export function HealthCard({ mk, isCurrent, budget, spent, income, monthRows }) {
  const t = useTheme();
  const K = usePal();
  const { data } = useStore();
  const now = new Date();
  const [y, m] = mk.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const daysSoFar = isCurrent ? now.getDate() : daysInMonth;
  const ns = useMemo(() => noSpendDays(data.expenses.txns || NONE, mk, now), [data.expenses.txns, mk]); // eslint-disable-line react-hooks/exhaustive-deps
  const counted = (monthRows || NONE).filter((x) => x.type === 'spend' && x.isExpense !== false && !x.needsReview);
  const h = healthScore({ budget, spent, income, uncategorisedCount: uncategorised(counted).length, entries: counted.length, noSpend: ns.days, daysSoFar, daysInMonth });
  const col = h.level === 'good' ? K.green : h.level === 'fair' ? (K.amber) : K.red;
  const names = { budget: 'Within budget', save: 'Saving', category: 'Categorised', noSpend: 'No-spend days' };
  return (
    <Card style={{ marginBottom: 18 }}>
      <Row style={{ alignItems: 'center', gap: 14 }}>
        <View accessible accessibilityLabel={trf('Money health {n} out of 100', { n: h.score })} style={{ width: 72, height: 72, borderRadius: 36, borderWidth: 6, borderColor: col, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: col, fontWeight: '800', fontSize: t.fs(24) }}>{h.score}</Text>
        </View>
        <View style={{ flex: 1 }}>
          {h.parts.map((p) => (
            <Row key={p.key} style={{ justifyContent: 'space-between' }}>
              <Small>{tr(names[p.key])}</Small>
              <Small style={{ color: K.text, fontWeight: '700' }}>{p.score}/25</Small>
            </Row>
          ))}
        </View>
      </Row>
      {!!h.tip && (t.ios
        ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}><UiGlyph name="bulb" size={t.fs(18)} color={K.blue} /><Text style={{ flex: 1, color: K.text, fontSize: t.fs(14) }}>{tr(h.tip)}</Text></View>
        : <Text style={{ color: K.text, marginTop: 10, fontSize: t.fs(14) }}>💡 {tr(h.tip)}</Text>)}
    </Card>
  );
}

/* ---------- category rules ---------- */

export function RulesCard() {
  const t = useTheme();
  const K = usePal();
  const { data, update } = useStore();
  const ex = data.expenses;
  const rules = ex.categoryRules || NONE;
  const [d, setD] = useState(null);
  const save = () => {
    const r = makeRule(d, d.id || undefined);
    if (!r) return;
    update((db) => ({ ...db, expenses: { ...db.expenses, categoryRules: d.id ? (db.expenses.categoryRules || []).map((x) => (x.id === d.id ? r : x)) : [...(db.expenses.categoryRules || []), r] } }));
    setD(null);
  };
  const remove = () => { update((db) => ({ ...db, expenses: { ...db.expenses, categoryRules: (db.expenses.categoryRules || []).filter((x) => x.id !== d.id) } })); setD(null); };
  return (
    <>
      {t.ios ? (
      <View style={{ marginBottom: 18 }}>
        <IosGroup footer={rules.length ? undefined : 'Teach the app: "if the payee or note has petrol, it is Fuel". Used when you add, paste or import an entry with no category.'}>
          {rules.map((r) => (
            <IosRow key={r.id} icon={iconFor(r.category)} title={`"${r.word}"`} value={r.category} onPress={() => setD({ ...r })} a11y={{ label: trf('{word} goes to {category}', { word: r.word, category: r.category }) }} />
          ))}
          <IosRow title="Add a rule" icon="plus" chevron={false} onPress={() => setD({ id: null, word: '', category: (ex.spendCategories || NONE)[0] || null, type: 'spend' })} />
        </IosGroup>
      </View>
      ) : (
      <Card style={{ marginBottom: 18 }}>
        {!rules.length && <Small>{tr('Teach the app: "if the payee or note has petrol, it is Fuel". Used when you add, paste or import an entry with no category.')}</Small>}
        {rules.map((r, i) => (
          <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={trf('{word} goes to {category}', { word: r.word, category: r.category })} onPress={() => setD({ ...r })} style={{ paddingVertical: 10, borderTopWidth: i ? K.hair : 0, borderTopColor: K.sep }}>
            <Text style={{ color: K.text, fontSize: t.fs(15) }}>"{r.word}" → <Text style={{ fontWeight: '700' }}>{r.category}</Text></Text>
          </Pressable>
        ))}
        <Btn title="Add a rule" kind="ghost" style={{ marginTop: 10 }} onPress={() => setD({ id: null, word: '', category: (ex.spendCategories || NONE)[0] || null, type: 'spend' })} />
      </Card>

      )}      <Sheet visible={!!d} onClose={() => setD(null)} title="Category rule" full>
        {!!d && (
          <>
            <Field label="If the payee or note has" value={d.word} onChangeText={(v) => setD({ ...d, word: v })} placeholder="petrol" />
            <Small style={{ marginBottom: 6 }}>{tr('then the category is')}</Small>
            <CategoryChips list={ex.spendCategories || NONE} value={d.category} onPick={(c) => setD({ ...d, category: c })} />
            <Btn title="Save" onPress={save} disabled={!makeRule(d)} />
            {!!d.id && <Btn title="Delete" kind="danger" style={{ marginTop: 8 }} onPress={remove} />}
          </>
        )}
      </Sheet>
    </>
  );
}

/* ---------- the family's month ---------- */

export function HouseholdCard({ mk, mine }) {
  const t = useTheme();
  const K = usePal();
  const { data, update } = useStore();
  const ex = data.expenses;
  const fam = useMemo(() => householdMonth(ex.household || NONE, mine, mk), [ex.household, mine, mk]);
  const [name, setName] = useState(ex.householdName || '');
  const [open, setOpen] = useState(false);
  const share = async () => {
    try {
      const nm = name.trim() || 'Me';
      update((db) => ({ ...db, expenses: { ...db.expenses, householdName: nm } }));
      const sum = makeShareSummary(ex, mk, nm);
      const uri = `${FileSystem.cacheDirectory}month-summary-${mk}.json`;
      await FileSystem.writeAsStringAsync(uri, JSON.stringify(sum));
      await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: tr('Share this month\'s summary') });
      setOpen(false);
    } catch (e) { quiet('HouseholdCard')(e); alertTr('Could not share', e?.message || 'Try again.'); }
  };
  const add = async () => {
    try {
      const res = await pickDocument({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
      const file = res && !res.canceled && res.assets?.[0];
      if (!file) return;
      const s = parseShareSummary(await FileSystem.readAsStringAsync(file.uri));
      if (!s) return alertTr('Not a summary', 'Pick the month summary file shared from another phone (Share my month).');
      update((db) => ({ ...db, expenses: { ...db.expenses, household: [...(db.expenses.household || []).filter((x) => !(x.mk === s.mk && String(x.name).toLowerCase() === s.name.toLowerCase())), s].slice(-60) } }));
      alertTr('Added', trf('{name}: {amt} in {month}.', { name: s.name, amt: inr(s.total), month: s.mk }));
    } catch (e) { quiet('HouseholdCard')(e); alertTr('Could not read the file', e?.message || 'Try again.'); }
  };
  return (
    <>
      {t.ios ? (
      <View style={{ marginBottom: 18 }}>
        <IosGroup footer="Only totals by category are shared: no entries, payees or notes. Nothing goes through a server.">
          <IosRow icon="🙋" title="You" value={inr(mine)} />
          {fam.members.map((m) => <IosRow key={m.name} icon="👤" title={m.name} value={inr(m.total)} />)}
          {fam.members.length > 0 && <IosRow icon="🏠" title="Household" value={inr(fam.total)} valueColor={K.text} />}
        </IosGroup>
        <Row gap={8}>
          <Btn title="Share my month" kind="soft" style={{ flex: 1 }} onPress={() => setOpen(true)} />
          <Btn title="Add a summary" kind="ghost" style={{ flex: 1 }} onPress={add} />
        </Row>
      </View>
      ) : (
      <Card style={{ marginBottom: 18 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: K.text, fontSize: t.fs(14) }}>{tr('You')}</Text>
          <Text style={{ color: K.text, fontWeight: '700', fontSize: t.fs(14) }}>{inr(mine)}</Text>
        </Row>
        {fam.members.map((m) => (
          <Row key={m.name} style={{ justifyContent: 'space-between', marginTop: 6 }}>
            <Text style={{ color: K.text, fontSize: t.fs(14) }}>{m.name}</Text>
            <Text style={{ color: K.text, fontWeight: '700', fontSize: t.fs(14) }}>{inr(m.total)}</Text>
          </Row>
        ))}
        {fam.members.length > 0 && (
          <Row style={{ justifyContent: 'space-between', marginTop: 8, paddingTop: 8, borderTopWidth: K.hair, borderTopColor: K.sep }}>
            <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(15) }}>{tr('Household')}</Text>
            <Text style={{ color: K.text, fontWeight: '800', fontSize: t.fs(15) }}>{inr(fam.total)}</Text>
          </Row>
        )}
        <Small style={{ marginTop: 8 }}>{tr('Only totals by category are shared: no entries, payees or notes. Nothing goes through a server.')}</Small>
        <Row gap={8} style={{ marginTop: 10 }}>
          <Btn title="Share my month" kind="soft" style={{ flex: 1 }} onPress={() => setOpen(true)} />
          <Btn title="Add a summary" kind="ghost" style={{ flex: 1 }} onPress={add} />
        </Row>
      </Card>

      )}      <Sheet visible={open} onClose={() => setOpen(false)} title="Share my month">
        <Field label="Your name (shown to your family)" value={name} onChangeText={setName} placeholder="Ravi" />
        <Btn title="Share" onPress={share} />
      </Sheet>
    </>
  );
}
