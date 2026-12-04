/**
 * Savings goals, pure: a name, a target amount, a target date and what is saved so far (data.goals.items). Money is added
 * to a goal in steps; the plan says how much to save a month to reach it by the date. A goal may be linked to a repeating
 * expense (expenses.recurring, src/moneyBudget.js) that is the monthly saving, so the page can say when that reaches it.
 */
const num = (v) => { const n = Number(String(v ?? '').replace(/[, ₹]/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };
const r2 = (n) => Math.round(n * 100) / 100;
const DAYS_PER_MONTH = 30.4375;
const parseDate = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null; };
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** A clean goal from form text. `adds` is the log of money added: [{ at (YYYY-MM-DD), amount }], kept to the last 60. */
export function makeGoal(f = {}, id = f.id || `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`) {
  return {
    id, name: String(f.name || '').trim(), target: r2(num(f.target)), date: parseDate(f.date) ? f.date : '',
    saved: r2(num(f.saved)), adds: Array.isArray(f.adds) ? f.adds.slice(-60) : [], recurringId: f.recurringId || null,
    // The kind (src/savingsPlans.js) and what an annuity plan needs: the monthly saving, the years and the yearly return in %.
    kind: ['gold', 'emergency', 'annuity', 'other'].includes(f.kind) ? f.kind : 'other',
    monthly: r2(num(f.monthly)), years: num(f.years), rate: Math.min(30, num(f.rate)),
  };
}

/** Why a goal cannot be saved yet, or null. */
export function goalProblem(g) {
  if (!g.name) return 'Give the goal a name, e.g. "New phone".';
  if (!(g.target > 0)) return 'Enter the amount you want to reach.';
  if (!g.date) return 'Pick the date you want to reach it by.';
  return null;
}

/** The goal with `amount` added (a negative amount takes it back out, never below 0). */
export function addMoney(goal, amount, at = new Date(), account = null, id = null) {
  const a = Number(amount);
  if (!Number.isFinite(a) || a === 0) return goal;
  const saved = r2(Math.max(0, goal.saved + a));
  // With an account (Daily Expenses), the money leaves it there (src/links.js); the id keeps that entry when older adds drop off.
  const row = { at: ymd(at), amount: r2(a), ...(account ? { account, id: id || `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}` } : {}) };
  return { ...goal, saved, adds: [...(goal.adds || []), row].slice(-60) };
}

/** The monthly saving of a repeating expense linked to a goal (a weekly one counts 52/12 weeks a month), 0 when none. */
export function linkedMonthly(goal, recurring = []) {
  const r = (recurring || []).find((x) => x && x.id === goal.recurringId);
  if (!r || r.paused || !(Number(r.amount) > 0)) return 0;
  return r.frequency === 'weekly' ? r2(Number(r.amount) * 52 / 12) : Number(r.amount);
}

/** Whole months (at least 1) from `now` to the goal's date; 0 once the date has passed. */
export function monthsLeft(goal, now = new Date()) {
  const d = parseDate(goal.date); if (!d) return 0;
  const days = (d.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime()) / 86400000;
  return days < 0 ? 0 : Math.max(1, Math.ceil(days / DAYS_PER_MONTH - 0.05));
}

/**
 * Where a goal stands: { pct (0-1), left, done, late (date passed, not reached), months, perMonth (whole rupees to save a
 * month), linked (monthly saving of the linked repeat), reachBy ('YYYY-MM-DD' that linked saving gets there, or null), onTrack }.
 */
export function goalPlan(goal, recurring = [], now = new Date()) {
  const target = num(goal.target); const saved = num(goal.saved);
  const left = r2(Math.max(0, target - saved));
  const done = target > 0 && saved >= target;
  const months = monthsLeft(goal, now);
  const late = !done && months === 0;
  const perMonth = done ? 0 : Math.ceil(left / Math.max(1, months));
  const linked = linkedMonthly(goal, recurring);
  let reachBy = null;
  if (!done && linked > 0) { const n = Math.ceil(left / linked); const d = new Date(now.getFullYear(), now.getMonth() + n, Math.min(now.getDate(), 28), 12); reachBy = ymd(d); }
  const onTrack = done || (linked > 0 && months > 0 && linked >= perMonth);
  return { pct: target > 0 ? Math.min(1, saved / target) : 0, left, done, late, months, perMonth, linked, reachBy, onTrack };
}

/** All goals: open ones soonest date first, then the reached ones. */
export function sortGoals(items = []) {
  return [...items].sort((a, b) => {
    const da = a.saved >= a.target ? 1 : 0; const db = b.saved >= b.target ? 1 : 0;
    return da - db || String(a.date).localeCompare(String(b.date));
  });
}

/** Totals across goals: saved so far, target, share. */
export function goalTotals(items = []) {
  const saved = items.reduce((s, g) => s + Math.min(num(g.saved), num(g.target) || num(g.saved)), 0);
  const target = items.reduce((s, g) => s + num(g.target), 0);
  return { saved: r2(saved), target: r2(target), pct: target > 0 ? Math.min(1, saved / target) : 0, open: items.filter((g) => !(num(g.saved) >= num(g.target))).length };
}
