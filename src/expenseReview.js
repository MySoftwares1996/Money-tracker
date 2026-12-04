/**
 * The daily "review today's expenses" alert. Booked a week ahead at the chosen
 * time, so it keeps coming with the app closed; today's one says what was spent
 * so far and is refreshed whenever transactions change, the app comes back, or
 * the background refresh runs.
 */
import * as Notifications from 'expo-notifications';
import { quiet } from './errorLog';
import { scheduleAt } from './notify';
import { makeSerial } from './serialQueue';
import { inr } from './storeCore';

export const REVIEW_KIND = 'expense-review';
const DEFAULT_REVIEW = { enabled: true, time: '21:00' };
const DAYS_AHEAD = 7;

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** What was spent on `day`: counted spends only, plus how many bank messages still wait for review. */
export function daySummary(txns = [], day = new Date()) {
  let spent = 0; let count = 0; let toReview = 0; let uncategorised = 0;
  for (const x of txns) {
    if (!x || !x.at || !sameDay(new Date(x.at), day)) continue;
    if (x.needsReview) { toReview++; continue; }
    if (x.type !== 'spend' || x.isExpense === false) continue;
    spent += Number(x.amount) || 0;
    count++;
    if (!x.category) uncategorised++;
  }
  return { spent, count, toReview, uncategorised };
}

/** The alert's words for one day. */
export function reviewMessage(s) {
  if (!s) return { title: "Review today's expenses", body: 'Check what you spent today and add anything missing.' };
  const parts = [];
  parts.push(s.count ? `${inr(s.spent)} across ${s.count} ${s.count === 1 ? 'entry' : 'entries'} today.` : 'Nothing recorded today yet - add anything you paid in cash.');
  if (s.toReview) parts.push(`${s.toReview} bank message${s.toReview === 1 ? '' : 's'} to review.`);
  if (s.uncategorised) parts.push(`${s.uncategorised} without a category.`);
  return { title: "Review today's expenses", body: parts.join(' ') };
}

/** The next `days` alert times at "HH:MM", today's included only if still ahead. */
export function reviewTimes(time = DEFAULT_REVIEW.time, now = new Date(), days = DAYS_AHEAD) {
  const [h, m] = String(time || DEFAULT_REVIEW.time).split(':').map(Number);
  const out = [];
  for (let d = 0; out.length < days && d <= days; d++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, Number.isFinite(h) ? h : 21, Number.isFinite(m) ? m : 0, 0, 0);
    // Under a second away is too late to book (scheduleAt skips it), so it does not count toward the week.
    if (at.getTime() > now.getTime() + 1000) out.push(at);
  }
  return out;
}

const serial = makeSerial(60000, 'expense review');
/** Cancels and re-books the week of review alerts. `review` is settings.expenseReview. */
export function syncExpenseReview(txns = [], review = DEFAULT_REVIEW, ringtone = 'default', now = new Date()) {
  return serial(async () => {
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    await Promise.all(all.filter((n) => n.content?.data?.kind === REVIEW_KIND).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('expenseReview'))));
    const cfg = { ...DEFAULT_REVIEW, ...(review || {}) };
    if (!cfg.enabled) return 0;
    const times = reviewTimes(cfg.time, now);
    for (const at of times) {
      const msg = reviewMessage(sameDay(at, now) ? daySummary(txns, now) : null);
      await scheduleAt(at, { ...msg, group: 'digests', ringtone, data: { kind: REVIEW_KIND } });
    }
    return times.length;
  });
}
