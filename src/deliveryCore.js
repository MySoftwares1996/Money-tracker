/**
 * Daily deliveries: the milk from the local vendor, the water can, the newspaper - anything that comes on a pattern and is
 * paid for by the month. The person sets what comes (quantity, price per unit, how often); each day only the exceptions
 * are marked (skipped, a different amount); the month-end figures - quantity, amount, days skipped - are worked out here.
 * Pure, so it is tested; src/screens/Deliveries.js is the screen and src/deliveryNotify.js the morning reminders.
 *
 * Stored at db.deliveries: { items: [item], marks: { 'YYYY-MM-DD': { [itemId]: { qty } } } }.
 * item: { id, name, emoji, unit, qty (usual amount a delivery), alt (the other amount offered on the reminder),
 *   price (per unit), prices: [{ from, price }] (price changes), days: [0-6] (Sunday 0), every (1 = each of those days, 2 =
 *   every other one...), start, end, time ('HH:MM' reminder; the first of times), times (['HH:MM'], up to MAX_TIMES: several reminders a day),
 *   remindDays (the weekdays reminders come on, of the delivery days; all when unset), remind, autoCount (days not marked count as received),
 *   boosts: [{ from, to, qty, label }] (a period with another amount, e.g. exams; 0 = paused while away) }.
 * db.deliveries.quiet: { enabled, from, to } - reminders inside that window wait until it ends (toolQuietCore.js).
 * A mark of qty 0 is a skip; a mark on a day nothing is due is an extra delivery.
 */
import { uid } from './storeCore';
import { toolQuietOf, quietActive, shiftOutOfQuiet } from './toolQuietCore';

export const UNITS = ['L', 'can', 'packet', 'bottle', 'copy', 'kg', 'piece'];
export const PRESETS = [
  { key: 'milk', name: 'Milk', emoji: '🥛', unit: 'L', qty: 1, alt: 2, time: '10:00' },       // time: when its reminder is asked by default (10 am)
  { key: 'water', name: 'Water can', emoji: '🚰', unit: 'can', qty: 1, alt: 2, time: '11:00' },   // 11 am
  { key: 'paper', name: 'Newspaper', emoji: '📰', unit: 'copy', qty: 1, alt: 2 },
  { key: 'curd', name: 'Curd', emoji: '🥣', unit: 'packet', qty: 1, alt: 2 },
  { key: 'other', name: '', emoji: '📦', unit: 'piece', qty: 1, alt: 2 },
];
export const EVERY_CHOICES = [1, 2, 3, 7];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DEFAULT_TIME = '06:30';
export const MAX_TIMES = 6;
const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

/** Tidy reminder times: real 'HH:MM' only, no repeats, in order, at most MAX_TIMES. Empty when none is valid. */
export const cleanTimes = (list) => [...new Set((Array.isArray(list) ? list : []).map((x) => String(x || '').trim()).filter((x) => TIME_RE.test(x)).map((x) => x.padStart(5, '0')))].sort().slice(0, MAX_TIMES);
/** The times an item reminds at: its times, else its one time, else the default. */
export const timesOf = (item) => { const t = cleanTimes(item?.times); if (t.length) return t; const one = cleanTimes([item?.time]); return one.length ? one : [DEFAULT_TIME]; };
/** The weekdays an item's reminders come on (all seven when unset or empty). */
export const remindDaysOf = (item) => { const d = [...new Set((item?.remindDays || []).map(Number).filter((x) => x >= 0 && x <= 6))].sort(); return d.length ? d : ALL_DAYS; };
/** An item with a reminder time added / removed (the last one cannot be removed). */
export const addTime = (item, hhmm) => { const times = cleanTimes([...timesOf(item), hhmm]); return { ...item, times, time: times[0] }; };
export const removeTime = (item, hhmm) => { const left = timesOf(item).filter((x) => x !== hhmm); const times = left.length ? left : timesOf(item); return { ...item, times, time: times[0] }; };
/** An item with a reminder weekday switched on / off (the last one cannot be switched off). */
export const toggleRemindDay = (item, day) => { const cur = remindDaysOf(item); const next = cur.includes(day) ? cur.filter((x) => x !== day) : [...cur, day].sort(); return next.length ? { ...item, remindDays: next } : item; };

const pad = (n) => String(n).padStart(2, '0');
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isKey = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
/** A local date at noon (so daylight-saving changes never move the day). */
export const parseKey = (key) => { const [y, m, d] = String(key).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0); };
const addDays = (key, n) => { const d = parseKey(key); d.setDate(d.getDate() + n); return dayKey(d); };
const daysBetween = (a, b) => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86400000);
export const monthKeyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const shiftMonth = (mk, n) => { const [y, m] = mk.split('-').map(Number); return monthKeyOf(new Date(y, m - 1 + n, 1)); };
export const monthLabel = (mk) => { const [y, m] = mk.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); };
/** Every day key of a month, in order. */
export function monthDays(mk) {
  const [y, m] = mk.split('-').map(Number);
  const n = new Date(y, m, 0).getDate();
  return Array.from({ length: n }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
}

/** "1", "0.5", "2.25" - no trailing zeros. */
export const fmtQty = (n) => String(round2(n));
/** "₹1,568", "₹56.50". */
export const money = (n) => { const v = round2(n); return `₹${v.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`; };

const num = (v, min, max, dflt) => { if (v === '' || v == null) return dflt; const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : dflt; };

/** A cleaned item or { error }. */
export function makeItem(input = {}, now = new Date(), id = input.id) {
  const name = String(input.name || '').trim().slice(0, 40);
  if (!name) return { error: 'Give it a name, like Milk' };
  const qty = num(input.qty, 0.01, 1000, NaN);
  if (!Number.isFinite(qty) || qty <= 0) return { error: 'Set how much comes each time' };
  const price = num(input.price, 0, 100000, NaN);
  if (!Number.isFinite(price)) return { error: 'Set the price for one unit' };
  const days = [...new Set((input.days || ALL_DAYS).map(Number).filter((d) => d >= 0 && d <= 6))].sort();
  if (!days.length) return { error: 'Pick at least one day' };
  const every = EVERY_CHOICES.includes(Number(input.every)) ? Number(input.every) : 1;
  const start = isKey(input.start) ? input.start : dayKey(now);
  const end = isKey(input.end) && input.end >= start ? input.end : null;
  const times = cleanTimes([...(Array.isArray(input.times) ? input.times : []), ...(Array.isArray(input.times) && input.times.length ? [] : [input.time])]);
  const time = times[0] || DEFAULT_TIME;
  if (!times.length) times.push(DEFAULT_TIME);
  const remindDays = remindDaysOf({ remindDays: input.remindDays });
  const prices = (Array.isArray(input.prices) ? input.prices : []).filter((p) => p && isKey(p.from) && Number.isFinite(Number(p.price)) && Number(p.price) >= 0)
    .map((p) => ({ from: p.from, price: round2(p.price) })).sort((a, b) => a.from.localeCompare(b.from));
  const boosts = (Array.isArray(input.boosts) ? input.boosts : []).filter((b) => b && isKey(b.from) && isKey(b.to) && b.to >= b.from && Number.isFinite(Number(b.qty)) && Number(b.qty) >= 0 && Number(b.qty) <= 1000)
    .map((b) => ({ from: b.from, to: b.to, qty: round2(b.qty), label: String(b.label || '').trim().slice(0, 30) })).sort((a, b) => a.from.localeCompare(b.from));
  return {
    item: {
      id: id || uid(), name, emoji: String(input.emoji || '📦').slice(0, 4), unit: String(input.unit || 'piece').trim().slice(0, 12) || 'piece',
      qty: round2(qty), alt: round2(num(input.alt, 0, 1000, qty * 2)), price: round2(price), prices, days, every, start, end, time, times, remindDays,
      remind: input.remind !== false, autoCount: input.autoCount !== false, boosts,
    },
  };
}

/** The usual item for a preset key, ready to edit. */
export function presetItem(key, now = new Date()) {
  const p = PRESETS.find((x) => x.key === key) || PRESETS[PRESETS.length - 1];
  return { name: p.name, emoji: p.emoji, unit: p.unit, qty: p.qty, alt: p.alt, price: '', days: ALL_DAYS, every: 1, start: dayKey(now), time: p.time || DEFAULT_TIME, times: [p.time || DEFAULT_TIME], remindDays: ALL_DAYS, remind: true, autoCount: true, boosts: [], prices: [] };
}

/** True when `key` is a day this item is due (inside its dates, on its weekdays, on its every-N-days rhythm). */
export function isDeliveryDay(item, key) {
  if (!item || !isKey(key) || key < item.start || (item.end && key > item.end)) return false;
  if (!(item.days || ALL_DAYS).includes(parseKey(key).getDay())) return false;
  return daysBetween(item.start, key) % (item.every || 1) === 0;
}

/** The period with another amount that covers `key`, or null. */
const boostFor = (item, key) => (item?.boosts || []).find((b) => key >= b.from && key <= b.to) || null;

/** How much is due on `key`: 0 on a day nothing comes, the period's amount inside a special period (0 = paused), else the usual. */
export function plannedQty(item, key) {
  if (!isDeliveryDay(item, key)) return 0;
  const b = boostFor(item, key);
  return b ? b.qty : item.qty;
}

/** The price of one unit on `key`: the latest price change on or before it, else the first price. */
export function priceOn(item, key) {
  let price = Number(item?.price) || 0;
  for (const p of item?.prices || []) if (p.from <= key) price = Number(p.price) || 0;
  return price;
}

/** What the person marked for that day: { qty } or null. */
const markOf = (deliveries, itemId, key) => deliveries?.marks?.[key]?.[itemId] || null;

/**
 * The state of one day of one item: { planned, qty (counted), state, price }.
 * state: 'off' (nothing due, nothing marked), 'future', 'delivered', 'extra' (marked on a day nothing is due), 'skipped',
 * 'auto' (due, not marked, counted as received) or 'unmarked' (due, not marked, and the item counts only marked days).
 */
export function dayState(item, deliveries, key, todayKey) {
  const planned = plannedQty(item, key);
  const mark = markOf(deliveries, item.id, key);
  const price = priceOn(item, key);
  if (mark) {
    const q = Math.max(0, Number(mark.qty) || 0);
    if (q === 0) return { planned, qty: 0, state: planned > 0 ? 'skipped' : 'off', price };
    return { planned, qty: q, state: planned > 0 ? 'delivered' : 'extra', price };
  }
  if (planned <= 0) return { planned, qty: 0, state: 'off', price };
  if (key > todayKey) return { planned, qty: 0, state: 'future', price };
  return item.autoCount === false ? { planned, qty: 0, state: 'unmarked', price } : { planned, qty: planned, state: 'auto', price };
}

/**
 * One item's month: counted quantity and amount, the days by state, and the projection to month end for the current month.
 * `days` lists every day with its state for the calendar.
 */
export function itemMonth(item, deliveries, mk, todayKey) {
  const out = { item, days: [], qty: 0, amount: 0, delivered: 0, extra: 0, skipped: 0, auto: 0, unmarked: 0, special: 0, projectedQty: 0, projectedAmount: 0, remaining: 0 };
  for (const key of monthDays(mk)) {
    const d = dayState(item, deliveries, key, todayKey);
    out.days.push({ key, ...d });
    out.qty += d.qty;
    out.amount += d.qty * d.price;
    if (d.state === 'delivered') out.delivered++;
    else if (d.state === 'extra') out.extra++;
    else if (d.state === 'skipped') out.skipped++;
    else if (d.state === 'auto') out.auto++;
    else if (d.state === 'unmarked') out.unmarked++;
    if (d.qty > 0 && boostFor(item, key)) out.special++;
    if (d.state === 'future') { out.remaining++; out.projectedQty += d.planned; out.projectedAmount += d.planned * d.price; }
  }
  out.qty = round2(out.qty); out.amount = round2(out.amount);
  out.projectedQty = round2(out.qty + out.projectedQty); out.projectedAmount = round2(out.amount + out.projectedAmount);
  return out;
}

/** The whole month for every item: { monthKey, items: [itemMonth], totalAmount, totalProjected, isCurrent, isFuture }. */
export function monthSummary(deliveries, mk, todayKey) {
  const items = (deliveries?.items || []).map((it) => itemMonth(it, deliveries, mk, todayKey));
  const todayMk = todayKey.slice(0, 7);
  return {
    monthKey: mk, items, isCurrent: mk === todayMk, isFuture: mk > todayMk,
    totalAmount: round2(items.reduce((s, x) => s + x.amount, 0)), totalProjected: round2(items.reduce((s, x) => s + x.projectedAmount, 0)),
  };
}

/** One line for an item's month: "28 L × ₹56 = ₹1,568 · 2 days skipped" (the "× price" only when one price applied all month). */
export function itemLine(m) {
  const { item } = m;
  const prices = [...new Set(m.days.filter((d) => d.qty > 0).map((d) => d.price))];
  const parts = [`${fmtQty(m.qty)} ${item.unit}${prices.length === 1 ? ` × ${money(prices[0])}` : ''} = ${money(m.amount)}`];
  if (m.skipped) parts.push(`${m.skipped} day${m.skipped === 1 ? '' : 's'} skipped`);
  if (m.special) parts.push(`${m.special} day${m.special === 1 ? '' : 's'} at a special amount`);
  if (m.extra) parts.push(`${m.extra} extra`);
  if (m.unmarked) parts.push(`${m.unmarked} not marked`);
  return parts.join(' · ');
}

/** The bill as text to share with the vendor or keep: each item's month and the total. */
export function billText(summary, label = monthLabel(summary.monthKey)) {
  const lines = [`Delivery bill - ${label}`];
  for (const m of summary.items) {
    if (!m.qty && !m.skipped && !m.extra) continue;
    lines.push(`${m.item.emoji} ${m.item.name}: ${itemLine(m)}`);
    const skipped = m.days.filter((d) => d.state === 'skipped').map((d) => Number(d.key.slice(8)));
    if (skipped.length) lines.push(`   Not received: ${skipped.join(', ')} ${label.split(' ')[0].slice(0, 3)}`);
  }
  lines.push(`Total: ${money(summary.totalAmount)}`);
  return lines.join('\n');
}

/* ---------- marks ---------- */

/** deliveries with that day's mark set (qty 0 = skipped). */
export function setMark(deliveries, itemId, key, qty, at = Date.now()) {
  const d = deliveries || { items: [], marks: {} };
  const q = Math.max(0, round2(qty));
  return { ...d, marks: { ...(d.marks || {}), [key]: { ...(d.marks?.[key] || {}), [itemId]: { qty: q, at } } } };
}

/** deliveries with that day's mark removed (the day goes back to counting as planned). */
export function clearMark(deliveries, itemId, key) {
  const d = deliveries || { items: [], marks: {} };
  const day = { ...(d.marks?.[key] || {}) };
  delete day[itemId];
  const marks = { ...(d.marks || {}) };
  if (Object.keys(day).length) marks[key] = day; else delete marks[key];
  return { ...d, marks };
}

/** Skip every due day in a range (away on holiday): one tap. Days already marked keep their mark. Returns deliveries. */
export function skipRange(deliveries, itemId, from, to) {
  const item = (deliveries?.items || []).find((x) => x.id === itemId);
  let out = deliveries;
  if (!item || !isKey(from) || !isKey(to) || to < from) return out;
  for (let key = from, n = 0; key <= to && n < 400; key = addDays(key, 1), n++) {
    if (plannedQty(item, key) > 0 && !markOf(out, itemId, key)) out = setMark(out, itemId, key, 0);
  }
  return out;
}

/** Answers given on the morning notification ([{ itemId, key, qty, at }]) put into the marks; the newest answer for a day wins. */
export function applyAnswers(deliveries, answers = []) {
  let out = deliveries || { items: [], marks: {} };
  const known = new Set((out.items || []).map((x) => x.id));
  for (const a of [...answers].filter((x) => x && known.has(x.itemId) && isKey(x.key) && Number.isFinite(Number(x.qty))).sort((p, q) => (p.at || 0) - (q.at || 0))) {
    out = setMark(out, a.itemId, a.key, a.qty, a.at || Date.now());
  }
  return out;
}

/* ---------- the morning reminders ---------- */

/**
 * The other amount offered on a reminder: the item's own "other", or the usual one when the other is what is due.
 */
export function altQty(item, planned) {
  const alt = Number(item.alt) > 0 ? Number(item.alt) : item.qty * 2;
  return round2(alt === planned ? item.qty : alt);
}

/** The three buttons for a reminder of `planned`: received, the other amount, skip. (Another amount: tap the notification.) */
export function reminderActions(item, planned) {
  return [
    { identifier: 'DELIVERED', title: `✓ ${fmtQty(planned)} ${item.unit}` },
    { identifier: 'ALT', title: `${fmtQty(altQty(item, planned))} ${item.unit}` },
    { identifier: 'SKIP', title: 'Skip' },
  ];
}

/** The id of the notification category (the buttons) for an item and an amount. */
export const categoryId = (itemId, planned) => `PT_DEL_${itemId}_${String(planned).replace('.', '_')}`;

/**
 * What to book: a reminder for each due, unmarked day in the next `days` days, at each of the item's times (on the weekdays
 * it reminds on). Inside the deliveries' quiet hours a reminder moves to the end of the window; two times of one day that land on the same moment are kept once; a later day
 * whose reminder lands on an earlier one's moment is kept too, a minute later.
 */
export function reminderPlan(deliveries, now = new Date(), days = 14) {
  const out = [];
  const today = dayKey(now);
  const q = toolQuietOf(deliveries?.quiet);
  for (const item of deliveries?.items || []) {
    if (item.remind === false) continue;
    const onDays = remindDaysOf(item);
    const seen = new Set();      // `${day}|${shifted instant}`: the same day's times that collapse into one
    const taken = new Set();     // instants already used by this item, across days
    for (let i = 0; i <= days; i++) {
      const key = addDays(today, i);
      const planned = plannedQty(item, key);
      if (planned <= 0 || markOf(deliveries, item.id, key)) continue;
      const day = parseKey(key);
      if (!onDays.includes(day.getDay())) continue;
      const b = boostFor(item, key);
      for (const hm of timesOf(item)) {
        const [h, m] = hm.split(':').map(Number);
        let at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0);
        if (at.getTime() <= now.getTime() + 1000) continue;
        if (quietActive(q)) at = shiftOutOfQuiet(q, at);
        const dk = `${key}|${at.getTime()}`;
        if (seen.has(dk)) continue;
        seen.add(dk);
        while (taken.has(at.getTime())) at = new Date(at.getTime() + 60000);   // another day's reminder is not dropped: it follows a minute later
        taken.add(at.getTime());
        out.push({
          itemId: item.id, key, at, planned, alt: altQty(item, planned), category: categoryId(item.id, planned), item,
          title: `${item.emoji} ${item.name} today?`,
          body: `${fmtQty(planned)} ${item.unit}${b?.label ? ` (${b.label})` : ''} expected. Tap a button, or open to enter another amount.`,
        });
      }
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The month-end notice: on the last day of the month at 20:00 (while it is ahead), with what the month came to. */
export function monthEndPlan(deliveries, now = new Date()) {
  if (!(deliveries?.items || []).length) return null;
  const mk = monthKeyOf(now);
  const days = monthDays(mk);
  const last = days[days.length - 1];
  const at = new Date(parseKey(last).getFullYear(), parseKey(last).getMonth(), parseKey(last).getDate(), 20, 0, 0, 0);
  if (at.getTime() <= now.getTime() + 1000) return null;
  const s = monthSummary(deliveries, mk, dayKey(now));       // what is counted so far plus what is still due
  const lines = s.items.filter((m) => m.projectedQty > 0).map((m) => `${m.item.emoji} ${m.item.name}: ${fmtQty(m.projectedQty)} ${m.item.unit} = ${money(m.projectedAmount)}${m.skipped ? ` (${m.skipped} skipped)` : ''}`);
  if (!lines.length) return null;
  return { at, monthKey: mk, title: `🧾 ${monthLabel(mk)}: deliveries`, body: `${lines.join('\n')}\nTotal ${money(s.totalProjected)}` };
}
