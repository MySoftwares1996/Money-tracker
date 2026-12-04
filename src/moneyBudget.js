/**
 * Money upgrades for Daily Expenses, all pure: what is left per day of a budget, repeating expenses that turn into
 * entries on their day, and the year at a glance. Nothing here touches storage or the screen.
 *
 * Budgets keep their existing shape (expenses.budgets[mk] and expenses.categoryBudgets[mk][category]); this file only
 * reads them. Repeating expenses live in expenses.recurring (an optional list, so old data and backups are unchanged).
 */
const pad = (n) => String(n).padStart(2, '0');
const round2 = (n) => Math.round(n * 100) / 100;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** "2026-10-24" in local time. */
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0); };
const daysIn = (y, m0) => new Date(y, m0 + 1, 0).getDate();

/* ---------- budgets: left, left per day ---------- */

/** Days still to spend in, today included, for the month `mk` ("2026-10"): 0 for a past month, the whole month for a future one. */
export function daysLeftIn(mk, now = new Date()) {
  const [y, m] = mk.split('-').map(Number);
  const total = daysIn(y, m - 1);
  const cur = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  if (mk < cur) return 0;
  if (mk > cur) return total;
  return total - now.getDate() + 1;
}

/** 'ok', 'amber' (80% or more used) or 'red' (100% or more) for money spent against a limit. */
export const budgetLevel = (spent, limit) => {
  if (!(limit > 0)) return 'ok';
  const p = spent / limit;
  return p >= 1 ? 'red' : p >= 0.8 ? 'amber' : 'ok';
};

/** One budget line: used, left (negative when over), share used, level, and what is left per day for the rest of the month. */
export function budgetLine(name, limit, spent, mk, now = new Date()) {
  const lim = num(limit), sp = round2(num(spent));
  const left = round2(lim - sp);
  const days = daysLeftIn(mk, now);
  return {
    name, limit: lim, spent: sp, left, pct: lim > 0 ? sp / lim : 0, level: budgetLevel(sp, lim),
    days, perDay: days > 0 && left > 0 ? Math.floor(left / days) : 0,
  };
}

/** The month's whole budget as a line, then every category with a budget; spends are the month's counted spend entries. */
export function budgetLines({ spends = [], budget = 0, catBudgets = {}, mk, now = new Date() } = {}) {
  const total = spends.reduce((s, x) => s + num(x.amount), 0);
  const byCat = {};
  for (const x of spends) { const c = x.category || 'Uncategorised'; byCat[c] = (byCat[c] || 0) + num(x.amount); }
  const month = num(budget) > 0 ? budgetLine('Month', budget, total, mk, now) : null;
  const cats = Object.entries(catBudgets || {}).filter(([, v]) => num(v) > 0)
    .map(([c, v]) => budgetLine(c, v, byCat[c] || 0, mk, now)).sort((a, b) => b.pct - a.pct);
  return { month, cats };
}

/* ---------- repeating expenses ---------- */

export const FREQUENCIES = [['monthly', 'Every month'], ['weekly', 'Every week']];

/** A clean repeating expense, or null when it has no title or no amount above zero. `day` is the day of the month (1-31) or weekday (0 Sunday - 6). */
export function makeRecurring(input = {}, id = input.id) {
  const title = String(input.title || '').trim();
  const amount = round2(num(input.amount));
  if (!title || !(amount > 0)) return null;
  const frequency = input.frequency === 'weekly' ? 'weekly' : 'monthly';
  const next = /^\d{4}-\d{2}-\d{2}$/.test(String(input.next || '')) ? input.next : null;
  if (!next) return null;
  const d = parseYmd(next);
  const day = frequency === 'weekly' ? d.getDay() : Math.min(31, Math.max(1, Math.round(num(input.day)) || d.getDate()));
  return { id: id || `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, title, amount, category: input.category || null, main: input.main || null, frequency, day, next, paused: !!input.paused, account: input.account || null, mode: input.mode || null };
}

/** The date after `on` for this repeat: a week later, or the same day of the next month (a 31st becomes the month's last day). */
export function advance(rec, on) {
  const d = parseYmd(on);
  if (rec.frequency === 'weekly') { d.setDate(d.getDate() + 7); return ymd(d); }
  const y = d.getFullYear(), m = d.getMonth() + 1;
  const ny = m > 11 ? y + 1 : y, nm = m % 12;
  return ymd(new Date(ny, nm, Math.min(rec.day || d.getDate(), daysIn(ny, nm)), 12));
}

const MAX_CATCH_UP = 12;

/**
 * The entries due by `now` and the repeats moved on. Each entry carries recurringId and recurringOn (its date); a date
 * that already has an entry for that repeat is skipped, so opening the app twice (or restoring a backup) never adds it
 * twice. A paused repeat generates nothing and keeps its date. At most 12 missed dates are caught up per call.
 */
export function generateRecurring(recurring = [], txns = [], now = new Date(), makeId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`) {
  const today = ymd(now);
  const have = new Set(txns.filter((x) => x.recurringId).map((x) => `${x.recurringId}@${x.recurringOn}`));
  const added = [];
  const missed = [];               // dates passed over after the catch-up cap: { id, title, count }, so the app can say so
  const next = recurring.map((r) => {
    if (!r || r.paused || !r.next) return r;
    let cur = r.next, n = 0;
    while (cur <= today && n < MAX_CATCH_UP) {
      const key = `${r.id}@${cur}`;
      if (!have.has(key)) {
        have.add(key);
        added.push({
          id: makeId(), type: 'spend', amount: r.amount, at: parseYmd(cur).toISOString(), party: r.title, mode: r.mode || 'UPI', account: r.account || null,
          isExpense: true, main: r.main || null, sub: null, tags: [], repeats: false, category: r.category || null, note: '', attachments: [],
          source: 'recurring', needsReview: false, recurringId: r.id, recurringOn: cur,
        });
      }
      cur = advance(r, cur); n++;
    }
    // Still behind after the cap (a long gap): jump to the first date after today rather than flood the list.
    let skipped = 0;
    while (cur <= today) { cur = advance(r, cur); skipped++; }
    if (skipped) missed.push({ id: r.id, title: r.title, count: skipped });
    return cur === r.next ? r : { ...r, next: cur };
  });
  return { added, recurring: next, missed };
}

/* ---------- the year ---------- */

/** Spend per month of `year`, total, average per month (over months up to now for this year), top 5 categories with shares, best and worst month. */
export function yearSummary(txns = [], year, now = new Date()) {
  const months = Array.from({ length: 12 }, (_, i) => ({ mk: `${year}-${pad(i + 1)}`, spent: 0, income: 0 }));
  const cats = {};
  for (const x of txns) {
    if (x.type === 'income' && !x.needsReview) {             // money in, for the bars beside the spending
      const di = new Date(x.at);
      if (di.getFullYear() === year) months[di.getMonth()].income += num(x.amount);
      continue;
    }
    if (x.type !== 'spend' || x.isExpense === false || x.needsReview) continue;
    const d = new Date(x.at);
    if (!(d.getFullYear() === year)) continue;
    const a = num(x.amount);
    months[d.getMonth()].spent += a;
    const c = x.category || 'Uncategorised';
    cats[c] = (cats[c] || 0) + a;
  }
  months.forEach((m) => { m.spent = round2(m.spent); m.income = round2(m.income); });
  const total = round2(months.reduce((s, m) => s + m.spent, 0));
  const upto = year === now.getFullYear() ? now.getMonth() + 1 : year < now.getFullYear() ? 12 : 0;
  const counted = months.slice(0, upto);
  const withSpend = counted.filter((m) => m.spent > 0);
  const avg = upto > 0 ? round2(counted.reduce((s, m) => s + m.spent, 0) / upto) : 0;
  const top = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([name, amount]) => ({ name, amount: round2(amount), share: total > 0 ? amount / total : 0 }));
  const best = withSpend.length ? withSpend.reduce((a, b) => (b.spent < a.spent ? b : a)) : null;
  const worst = withSpend.length ? withSpend.reduce((a, b) => (b.spent > a.spent ? b : a)) : null;
  const income = round2(months.reduce((s, m) => s + m.income, 0));
  return { year, months, total, avg, top, best, worst, income, saved: round2(income - total) };
}
