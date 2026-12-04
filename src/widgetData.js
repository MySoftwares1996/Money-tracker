/**
 * What each home-screen widget shows, worked out from the saved data. Pure,
 * so it is tested; src/widgets.js only turns these into widget layouts.
 */
import { todayKey, monthKey, inr } from './storeCore';
import { savingsLedger, countsAsSpent } from './expenseInsights';
import { ownAmount } from './ownShare';
import { withDefaults as waterDefaults, totalOn as waterOn, streak as waterStreak, goalOn as waterGoalOn, mergeQueued as waterMerge } from './water';
import { upcoming as upcomingOccasions, todayList as occasionsToday, whenText, kindOf as occasionKind } from './occasionCore';
import { nextRing, untilText } from './alarmCore';
import { normalize as medNormalize, todayStatus as medToday, dayKey as medDayKey, lowStock } from './medicineCore';
import { todaySummary as habitToday, dayKey as habitDayKey } from './habitCore';
import { withDefaults as screenDefaults, dayKeyOf as screenDayKey, goalStatus as screenGoal, duration as screenDuration } from './screenTimeCore';
import { withDefaults as docDefaults, status as docStatus, daysLeft as docDaysLeft, summary as docSummary } from './documentCore';
import { totals as loanTotals, rupees as loanRupees, sortLoans, stateOf as loanState } from './loanCore';

export const WIDGET_NAMES = ['ExpensesWidget', 'StepsWidget', 'WaterWidget', 'OccasionsWidget', 'AlarmWidget', 'MedicinesWidget', 'HabitsWidget', 'ScreenTimeWidget', 'DocumentsWidget', 'LoansWidget'];

/** This month's spend against the budget, and today's spend. */
export function expensesWidgetData(db, now = new Date()) {
  const mk = monthKey(now);
  const tk = todayKey(now);
  const spends = (db?.expenses?.txns || []).filter((x) => countsAsSpent(x, db?.settings?.ringCfg));
  const sum = (rows) => rows.reduce((s, x) => s + ownAmount(x), 0);
  const month = sum(spends.filter((x) => monthKey(new Date(x.at)) === mk));
  const today = sum(spends.filter((x) => todayKey(new Date(x.at)) === tk));
  const budget = Number(db?.expenses?.budgets?.[mk]) || 0;
  // As the Expenses page measures it: with a Savings share, against what can be spent (budget less savings), and
  // with spends filed under Savings left out - not against the whole budget.
  const saving = budget ? savingsLedger(db?.expenses?.txns || [], db?.expenses?.budgets || {}, db?.expenses?.mainCategoryBudgets || {}, mk).months.find((x) => x.mk === mk) : null;
  const shared = !!saving && saving.target > 0;
  const cap = shared ? Math.max(0, budget - saving.target) : budget;
  const base = shared ? saving.spent : month;
  const pct = cap ? Math.min(1, base / cap) : 0;
  return {
    title: new Date(now).toLocaleDateString([], { month: 'long' }),
    spent: inr(Math.round(month)),
    today: `Today ${inr(Math.round(today))}`,
    budgetLine: budget ? `${cap ? Math.round((base / cap) * 100) : 100}% of ${inr(cap)}${shared ? ' to spend' : ''}` : 'No budget set',
    pct,
    over: !!budget && base > cap,
  };
}

/**
 * Where the step reader (src/stepCounter.js, PENDING_KEY) queues the steps it has taken from the counter until the
 * app saves them: [{ dayKey, steps, hour }]. The background task drains the always-on counter into it with the app
 * closed, so the Steps widget counts these too - peekSteps alone no longer holds them.
 */
export const STEP_PENDING_KEY = 'MPT_STEP_PENDING';

/** Steps in that queue (an array, or its JSON as stored) for one day; 0 for anything unreadable. */
export function queuedStepsOn(queue, dayKey) {
  let rows = queue;
  if (typeof rows === 'string') { try { rows = JSON.parse(rows); } catch (e) { rows = null; /* a damaged queue counts as none */ } }
  if (!Array.isArray(rows)) return 0;
  return rows.reduce((n, r) => {
    const v = Number(r?.steps);
    return r?.dayKey === dayKey && Number.isFinite(v) && v > 0 ? n + v : n;
  }, 0);
}

/** Today's steps against the goal. */
export function stepsWidgetData(db, now = new Date(), pending = 0) {
  // `pending`: steps the background counter has taken that the app has not saved yet (the widget adds them, so it is not behind).
  const steps = (Number(db?.steps?.daily?.[todayKey(now)]) || 0) + Math.max(0, Math.round(Number(pending) || 0));
  const goal = Number(db?.steps?.goal) || 0;
  return {
    steps: steps.toLocaleString(),
    goalLine: goal ? `of ${goal.toLocaleString()} steps` : 'steps today',
    pct: goal ? Math.min(1, steps / goal) : 0,
    reached: !!goal && steps >= goal,
  };
}

/* ---------- more tools ---------- */

const ml = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 2 : 0).replace(/0$/, '')} L` : `${n} ml`);

/**
 * Water drunk today against that day's goal, with the drinks the widget's buttons queued (src/waterQueue.js) that the app
 * has not added yet. The buttons add a glass, 500 ml, or take the last queued one back, all without opening the app.
 */
export function waterWidgetData(db, now = new Date(), queued = []) {
  const w = waterMerge(waterDefaults(db?.water), queued);
  const drunk = waterOn(w, now);
  const st = waterStreak(w, now);
  const goal = waterGoalOn(w, now);
  return {
    drunk: ml(drunk),
    goalLine: `of ${ml(goal)} today`,
    pct: goal ? Math.min(1, drunk / goal) : 0,
    reached: drunk >= goal,
    glass: `＋ ${w.glassMl} ml`,
    glassMl: w.glassMl,
    big: w.glassMl === 500 ? 750 : 500,
    canUndo: (queued || []).length > 0,
    line: st > 1 ? `🔥 ${st} days in a row at goal` : drunk >= goal ? 'Goal reached' : `${ml(Math.max(0, goal - drunk))} to go`,
  };
}

/** Today's birthdays and anniversaries, else the next ones. */
export function occasionsWidgetData(db, now = new Date()) {
  const today = occasionsToday(db?.occasions, now);
  const next = upcomingOccasions(db?.occasions, now, 60);
  if (!next.length) return { head: 'No dates yet', rows: [], today: false };
  const shown = today.length ? today : next.slice(0, 3);
  return {
    head: today.length ? `🎉 Today · ${today.length}` : '🎂 Coming up',
    today: today.length > 0,
    rows: shown.slice(0, 3).map((e) => ({ name: e.occasion.name || e.occasion.person || 'Someone', icon: occasionKind(e.occasion).icon, when: whenText(e.days) })),
  };
}

/** The next alarm that will ring. */
export function alarmWidgetData(db, now = new Date()) {
  const n = nextRing(db?.alarms, now);
  if (!n) return { time: '--:--', label: 'No alarm set', until: 'Tap to add one', on: false };
  return {
    time: n.at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    label: n.alarm.label || 'Alarm', until: `Rings ${untilText(n.at, now)}`, on: true,
  };
}

/** Today's medicine doses: taken, skipped and what is next. */
export function medicinesWidgetData(db, now = new Date()) {
  const state = medNormalize(db?.medicines);
  const key = medDayKey(now);
  const s = medToday(state, key);
  if (!s.total) return { head: 'No doses today', sub: state.items.length ? 'Enjoy the day' : 'Add medicines in the tool', pct: 0, done: false, next: '', low: 0 };
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const pend = s.doses.filter((d) => !d.status);
  const nxt = pend.find((d) => d.time >= hm) || pend[0];
  return {
    head: `${s.taken} of ${s.total} taken`,
    sub: s.pending ? `${s.pending} to go` : 'All doses done ✓',
    pct: s.total ? s.taken / s.total : 0, done: s.pending === 0,
    next: nxt ? `Next: ${nxt.item.name} · ${nxt.time}` : '',
    low: lowStock(state, key).length,
  };
}

/** Habits ticked today. */
export function habitsWidgetData(db, now = new Date()) {
  const s = habitToday(db?.habits || {}, habitDayKey(now));
  if (!s) return { head: 'No habits yet', sub: 'Add one in Habit Tracker', pct: 0, done: false };
  return { head: `${s.done} of ${s.total} done`, sub: s.slipped ? `${s.slipped} slipped today` : s.done === s.total ? 'Perfect day ✓' : `${s.total - s.done} to check in`, pct: s.total ? s.done / s.total : 0, done: s.done === s.total };
}

/** Phone time today against the screen-time goal. */
export function screenTimeWidgetData(db, now = new Date()) {
  const st = screenDefaults(db?.screenTime);
  const d = st.days[screenDayKey(now)];
  if (!d) return { time: '--', sub: 'No data yet today', pct: 0, state: 'under', goalLine: `Goal ${screenDuration(st.goalMin * 60000)}` };
  const g = screenGoal(d.screenMs, st.goalMin);
  return {
    time: screenDuration(d.screenMs),
    sub: g.state === 'over' ? `${screenDuration(g.over)} over your goal` : `${screenDuration(g.left)} left`,
    pct: Math.min(1, g.pct), state: g.state, goalLine: `Goal ${screenDuration(st.goalMin * 60000)}`,
  };
}

/** Documents that have expired or expire soon. */
export function documentsWidgetData(db, now = new Date()) {
  const items = docDefaults(db?.documents).items;
  if (!items.length) return { head: 'No documents yet', sub: 'Track passport, licence…', rows: [], bad: false };
  const sm = docSummary(items, now);
  const rows = items.map((d) => ({ d, n: docDaysLeft(d, now), st: docStatus(d, now) })).filter((x) => x.st === 'expired' || x.st === 'soon')
    .sort((a, b) => a.n - b.n).slice(0, 3)
    .map((x) => ({ title: x.d.title || x.d.type, when: x.n < 0 ? `Expired ${-x.n}d ago` : x.n === 0 ? 'Expires today' : `${x.n} days`, late: x.n < 0 }));
  return { head: sm.expired ? `${sm.expired} expired` : sm.soon ? `${sm.soon} expiring soon` : 'All valid ✓', sub: `${sm.total} document${sm.total === 1 ? '' : 's'}`, rows, bad: sm.expired > 0 };
}

/** Money lent and borrowed, and what is overdue. */
export function loansWidgetData(db, now = new Date()) {
  const loans = db?.loans?.items || [];
  if (!loans.length) return { head: 'No loans yet', lent: '', borrowed: '', line: 'Track money lent or borrowed' };
  const t = loanTotals(loans, now);
  const first = sortLoans(loans, now).find((l) => loanState(l, now) === 'overdue' || loanState(l, now) === 'due-soon');
  return {
    head: 'Loans', lent: t.lent ? `They owe you ${loanRupees(t.lent)}` : '', borrowed: t.borrowed ? `You owe ${loanRupees(t.borrowed)}` : '',
    line: t.overdue ? `${t.overdue} overdue${first ? ` · ${first.person}` : ''}` : first ? `Due soon: ${first.person}` : (t.lent || t.borrowed) ? 'None overdue ✓' : 'All settled ✓',
    late: t.overdue > 0,
  };
}
