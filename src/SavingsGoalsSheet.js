/**
 * Settings > Money > Savings goals: a gold purchase, an emergency fund, an annuity plan (a fixed saving every month for some years) or any
 * other goal. Money added to a goal can leave one of your accounts (it is then an entry there, src/links.js). The sums are
 * src/goalsCore.js and src/savingsPlans.js. A removed goal can be brought back with Undo.
 */
import React, { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { Sheet, Field } from './ui';
import { IosGroup, IosRow, IosButton } from './iosKit';
import { Chip, ChipRow } from './kit/Chip';
import { useUndo, UndoRow } from './kit/Undo';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { inr, uid } from './store';
import { Hero } from './detailKit';
import { makeGoal, goalProblem, goalPlan, addMoney, sortGoals, goalTotals } from './goalsCore';
import { GOAL_KINDS, kindOf, HORIZONS, ANNUITY_YEARS, EMERGENCY_MONTHS, dateAfterMonths, annuityValue, annuityContributions, emergencyTarget, monthlySpend } from './savingsPlans';
import { alertTr } from './alertTr';

const monthYear = (ymd) => { const m = /^(\d{4})-(\d{2})/.exec(String(ymd || '')); return m ? new Date(+m[1], +m[2] - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : ''; };
const when = (months) => (months % 12 === 0 ? trf('{n} years', { n: months / 12 }) : trf('{n} months', { n: months })).replace('1 years', '1 year');

function Bar({ pct }) {
  const k = useTheme().iosTok;
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: k.fill, overflow: 'hidden', marginTop: 6 }}>
      <View style={{ width: `${Math.round(Math.min(1, Math.max(0, pct)) * 100)}%`, height: '100%', backgroundColor: k.green }} />
    </View>
  );
}

/** One goal in the list: its symbol, name, how far it is and what to save a month. */
function GoalRow({ goal, recurring, onPress }) {
  const kind = kindOf(goal);
  const plan = goalPlan(goal, recurring);
  const line = plan.done ? tr('Reached') : plan.late ? tr('The date has passed') : trf('{amt} a month to reach it by {date}', { amt: inr(plan.perMonth), date: monthYear(goal.date) });
  return (
    <IosRow icon={kind.icon} title={goal.name} subtitle={`${inr(goal.saved)} ${tr('of')} ${inr(goal.target)} · ${line}`} value={`${Math.round(plan.pct * 100)}%`} onPress={onPress}
      a11y={{ label: `${goal.name}, ${inr(goal.saved)} ${tr('of')} ${inr(goal.target)}, ${Math.round(plan.pct * 100)}%` }} />
  );
}

export default function SavingsGoalsSheet({ visible, onClose, data, update }) {
  const t = useTheme();
  const k = t.iosTok;
  const undo = useUndo();
  const now = new Date();
  const items = data.goals?.items || [];
  const recurring = data.expenses?.recurring || [];
  const accounts = (data.expenses?.accounts || []).filter((a) => a.kind !== 'payable' && a.kind !== 'credit card');
  const txns = data.expenses?.txns;
  const [form, setForm] = useState(null);      // a goal being made or edited (text fields), or null
  const [openId, setOpenId] = useState(null);  // the goal whose page is open
  const [amount, setAmount] = useState('');
  const [from, setFrom] = useState(null);      // the account the money leaves, or null for none
  const goal = openId ? items.find((g) => g.id === openId) : null;
  const sorted = useMemo(() => sortGoals(items), [items]);
  const totals = goalTotals(items);
  const spend = useMemo(() => monthlySpend(txns, now), [txns]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (fn) => update((db) => ({ ...db, goals: { ...db.goals, items: fn(db.goals?.items || []) } }));
  const startForm = (kindKey, g) => {
    if (g) return setForm({ id: g.id, kind: g.kind || 'other', name: g.name, target: String(g.target || ''), date: g.date, saved: String(g.saved || ''), monthly: String(g.monthly || ''), years: g.years || 10, rate: String(g.rate || ''), months: 6, adds: g.adds, recurringId: g.recurringId });
    const kind = GOAL_KINDS.find((x) => x.key === kindKey) || GOAL_KINDS[3];
    setForm({ id: null, kind: kind.key, name: kind.key === 'other' ? '' : kind.label, target: '', date: dateAfterMonths(kind.key === 'annuity' ? 120 : 12, now), saved: '', monthly: '', years: 10, rate: '8', months: 6 });
  };
  // The goal as the form describes it: an annuity's target is what it puts in over the years; an emergency fund's is months of spending.
  const built = form ? (() => {
    const base = { ...form };
    if (form.kind === 'annuity') { base.target = annuityContributions(form.monthly, form.years); base.date = dateAfterMonths(Number(form.years) * 12, now); }
    return makeGoal(base, form.id || undefined);
  })() : null;
  const saveForm = () => {
    const g = built;
    const problem = form.kind === 'annuity' && !(g.monthly > 0) ? 'Enter the amount you save each month.' : goalProblem(g);
    if (problem) return alertTr('Cannot save', problem);
    save((list) => (form.id ? list.map((x) => (x.id === form.id ? { ...x, ...g, adds: x.adds, saved: g.saved } : x)) : [...list, g]));
    setForm(null);
  };
  const addNow = (amt) => {
    const a = Number(String(amt).replace(/[, ₹]/g, ''));
    if (!goal || !Number.isFinite(a) || a === 0) return;
    save((list) => list.map((g) => (g.id === goal.id ? addMoney(g, a, new Date(), from, from ? uid() : null) : g)));
    setAmount('');
  };
  const removeGoal = () => {
    const prev = { goals: data.goals };
    const name = goal.name;
    save((list) => list.filter((g) => g.id !== goal.id));
    setOpenId(null);
    undo.show(trf('Deleted {name}', { name }), { undo: () => update((db) => ({ ...db, goals: prev.goals })) });
  };
  const plan = goal ? goalPlan(goal, recurring) : null;
  const goalKind = goal ? kindOf(goal) : null;
  const annuityFv = goal && goal.kind === 'annuity' ? annuityValue(goal.monthly, goal.years, goal.rate) : 0;

  return (
    <>
      <Sheet visible={visible} onClose={onClose} title="Savings goals" full>
        <View>
          <UndoRow undo={undo} />
          {!!items.length && <Hero label="Saved so far" value={inr(totals.saved)} sub={trf('of {amt} across {n} goals', { amt: inr(totals.target), n: items.length })} />}
          {!!items.length && (
            <IosGroup>
              {sorted.map((g) => <GoalRow key={g.id} goal={g} recurring={recurring} onPress={() => { setOpenId(g.id); setAmount(''); setFrom(null); }} />)}
            </IosGroup>
          )}
          {!items.length && <Text style={{ color: k.secondary, fontSize: t.fs(14), marginBottom: 10 }}>{tr('Save towards something: gold, an emergency fund, a yearly plan. Pick one to start.')}</Text>}
          <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr(items.length ? 'Add a goal' : 'Start with')}</Text>
          <ChipRow wrap>{GOAL_KINDS.map((x) => <Chip key={x.key} label={`${x.icon} ${x.label}`} tone="blue" onPress={() => startForm(x.key)} />)}</ChipRow>
        </View>
      </Sheet>

      <Sheet visible={!!goal} onClose={() => setOpenId(null)} title={goal ? goal.name : ''} full>
        {!!goal && !!plan && (
          <View>
            <Hero label={goalKind.label} value={inr(goal.saved)} sub={`${tr('of')} ${inr(goal.target)} · ${Math.round(plan.pct * 100)}%`}
              cells={[{ label: tr('Still to save'), value: inr(plan.left) }, { label: tr('A month'), value: plan.done ? '—' : inr(plan.perMonth) }, { label: tr('By'), value: monthYear(goal.date) }]} />
            <Bar pct={plan.pct} />
            {goal.kind === 'annuity' && <Text style={{ color: k.secondary, fontSize: t.fs(13), marginTop: 10 }}>{trf('{monthly} a month for {years} years at {rate}% a year grows to about {fv}.', { monthly: inr(goal.monthly), years: goal.years, rate: goal.rate, fv: inr(annuityFv) })}</Text>}
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginTop: 14, marginBottom: 6 }}>{tr('Add money')}</Text>
            <Field label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" />
            {!!accounts.length && (
              <>
                <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Take it from')}</Text>
                <ChipRow wrap style={{ marginBottom: 10 }}>
                  <Chip label="No account" selected={!from} onPress={() => setFrom(null)} />
                  {accounts.map((a) => <Chip key={a.id} label={a.name} selected={from === a.id} onPress={() => setFrom(a.id)} />)}
                </ChipRow>
              </>
            )}
            <IosButton title="Add money" disabled={!(Number(String(amount).replace(/[, ₹]/g, '')) > 0)} onPress={() => addNow(amount)} />
            <ChipRow wrap style={{ marginTop: 8 }}>
              {goal.kind === 'annuity' && goal.monthly > 0 && <Chip tone="blue" label={`+ ${inr(goal.monthly)} ${tr('this month')}`} onPress={() => addNow(goal.monthly)} />}
              <Chip label="Take money out" onPress={() => addNow(-Number(String(amount).replace(/[, ₹]/g, '')))} />
              <Chip label="Edit" onPress={() => startForm(null, goal)} />
              <Chip tone="bad" label="Delete" onPress={removeGoal} />
            </ChipRow>
            {!!(goal.adds || []).length && (
              <IosGroup title="Added so far" style={{ marginTop: 10 }}>
                {[...goal.adds].reverse().slice(0, 8).map((a, i) => <IosRow key={`${a.at}-${i}`} compact title={`${a.amount < 0 ? '−' : '+'}${inr(Math.abs(a.amount))}`} subtitle={`${a.at}${a.account ? ` · ${(accounts.find((x) => x.id === a.account) || {}).name || ''}` : ''}`} chevron={false} />)}
              </IosGroup>
            )}
          </View>
        )}
      </Sheet>

      <Sheet visible={!!form} onClose={() => setForm(null)} title={form && form.id ? 'Edit goal' : 'New goal'} full>
        {!!form && !!built && (
          <View>
            {!form.id && <ChipRow wrap style={{ marginBottom: 10 }}>{GOAL_KINDS.map((x) => <Chip key={x.key} label={`${x.icon} ${x.label}`} selected={form.kind === x.key} onPress={() => setForm({ ...form, kind: x.key, name: x.key === 'other' ? '' : x.label, date: dateAfterMonths(x.key === 'annuity' ? 120 : 12, now), rate: x.key === 'annuity' && !form.rate ? '8' : form.rate })} />)}</ChipRow>}
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 8 }}>{tr(kindOf(form).hint)}</Text>
            <Field label="Name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} placeholder="Name" autoCapitalize="words" />

            {form.kind === 'emergency' && (
              <>
                <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Months of spending to keep aside')}</Text>
                <ChipRow wrap style={{ marginBottom: 8 }}>{EMERGENCY_MONTHS.map((m) => <Chip key={m} label={`${m}`} selected={form.months === m} onPress={() => { const tgt = emergencyTarget(txns, m, now); setForm({ ...form, months: m, target: tgt ? String(tgt) : form.target }); }} />)}</ChipRow>
                <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 8 }}>{spend ? trf('You spend about {amt} a month, so {n} months is {target}.', { amt: inr(spend), n: form.months, target: inr(emergencyTarget(txns, form.months, now)) }) : tr('Save some entries first and the app works out your usual month.')}</Text>
              </>
            )}

            {form.kind === 'annuity' ? (
              <>
                <Field label="Saved each month" value={form.monthly} onChangeText={(v) => setForm({ ...form, monthly: v })} keyboardType="decimal-pad" placeholder="0" />
                <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('For how many years')}</Text>
                <ChipRow wrap style={{ marginBottom: 8 }}>{ANNUITY_YEARS.map((y) => <Chip key={y} label={`${y}`} selected={Number(form.years) === y} onPress={() => setForm({ ...form, years: y })} />)}</ChipRow>
                <Field label="Yearly return, % (0 if you are not sure)" value={form.rate} onChangeText={(v) => setForm({ ...form, rate: v })} keyboardType="decimal-pad" placeholder="8" />
                <Text style={{ color: k.secondary, fontSize: t.fs(13), marginBottom: 8 }}>{trf('You put in {put}. At {rate}% a year it grows to about {fv}.', { put: inr(annuityContributions(form.monthly, form.years)), rate: built.rate, fv: inr(annuityValue(form.monthly, form.years, built.rate)) })}</Text>
              </>
            ) : (
              <>
                <Field label="Target amount" value={form.target} onChangeText={(v) => setForm({ ...form, target: v })} keyboardType="decimal-pad" placeholder="0" />
                <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{`${tr('Reach it in')} · ${tr('by')} ${monthYear(form.date)}`}</Text>
                <ChipRow wrap style={{ marginBottom: 8 }}>{HORIZONS.map((m) => <Chip key={m} label={when(m)} selected={form.date === dateAfterMonths(m, now)} onPress={() => setForm({ ...form, date: dateAfterMonths(m, now) })} />)}</ChipRow>
              </>
            )}
            {!form.id && <Field label="Already saved" value={form.saved} onChangeText={(v) => setForm({ ...form, saved: v })} keyboardType="decimal-pad" placeholder="0" />}
            <IosButton title="Save goal" onPress={saveForm} />
          </View>
        )}
      </Sheet>
    </>
  );
}
