/**
 * The Dashboard's "Next 7 days": what is coming, in date order, from every part of the app: card bills (with Pay), loans overdue or due,
 * subscriptions renewing, and the Milk & Water bill at month end. Pure and tested; the Dashboard only draws it.
 */
import { dueSoonCards } from './dashboardCore';
import { loansView } from '../loansView';
import { findSubscriptions } from '../subscriptions';
import { monthSummary, dayKey, monthKeyOf, monthDays, parseKey } from '../deliveryCore';

const DAY = 86400000;
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysFromKey = (key, now) => Math.round((midnight(parseKey(key)) - midnight(now)) / DAY);

/** [{ key, kind: 'card'|'loan'|'sub'|'milk', title, sub, amount, days, tone, pay? }] sorted by days then amount; at most `max`. */
export function weekAhead(data, now = new Date(), max = 6) {
  const out = [];
  for (const c of dueSoonCards(data, now)) {
    if (c.days <= 7) out.push({ key: `card:${c.id}`, kind: 'card', title: `${c.name} card bill`, amount: c.amount, days: c.days, tone: c.days <= 1 ? 'red' : 'blue', pay: { id: c.id, name: c.name, amount: c.amount } });
  }
  const v = loansView(data || {}, now);
  for (const r of v.dueSoon || []) {
    if (r.daysToDue == null || r.daysToDue > 7) continue;
    out.push({ key: `loan:${r.id}`, kind: 'loan', title: r.dir === 'borrowed' ? `You owe ${r.person}` : `${r.person} owes you`, amount: r.amount, days: r.daysToDue, tone: r.daysToDue < 0 ? 'orange' : 'blue' });
  }
  const txns = (data && data.expenses && data.expenses.txns) || [];
  const recurring = (data && data.expenses && data.expenses.recurring) || [];
  const hidden = (data && data.settings && data.settings.subsHidden) || [];
  for (const s of findSubscriptions(txns, { recurring, hidden, now })) {
    if (!s.next) continue;
    const d = daysFromKey(s.next, now);
    if (d >= 0 && d <= 7) out.push({ key: `sub:${s.key}`, kind: 'sub', title: `${s.name} renews`, amount: s.amount, days: d, tone: 'purple' });
  }
  const del = data && data.deliveries;
  if (del && (del.items || []).length) {
    const mk = monthKeyOf(now);
    const last = monthDays(mk).slice(-1)[0];
    const d = daysFromKey(last, now);
    if (d >= 0 && d <= 7) {
      const s = monthSummary(del, mk, dayKey(now));
      if (s.totalProjected > 0) out.push({ key: 'milk', kind: 'milk', title: 'Milk & Water bill', amount: s.totalProjected, days: d, tone: 'green' });
    }
  }
  out.sort((a, b) => a.days - b.days || (b.amount || 0) - (a.amount || 0));
  return out.slice(0, max);
}

/** "Overdue 14 days", "Today", "Tomorrow", "Sun 13 Dec". */
export function whenText(days, now = new Date()) {
  if (days < 0) return `Overdue ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}
