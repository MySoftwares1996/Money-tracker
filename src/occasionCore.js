/**
 * Birthdays & anniversaries: people's yearly days, what is coming up, how old they are turning, a ready-made
 * wish, and when to remind. Pure, so it is tested; screens/Occasions.js draws it and occasionNotify.js books
 * the reminders.
 *
 * data.occasions = {
 *   items: [{ id, name, kind: 'birthday' | 'anniversary' | 'other', label, date: 'YYYY-MM-DD' | '0000-MM-DD',
 *             relation, phone, remindDayBefore, remindOnDay, note }],
 * }
 * A date of '0000-MM-DD' means the year is not known: the day still comes round, but no age is shown.
 */
export const KINDS = [
  { key: 'birthday', label: 'Birthday', icon: '🎂' },
  { key: 'anniversary', label: 'Anniversary', icon: '💍' },
  { key: 'other', label: 'Other', icon: '🎉' },
];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const NO_OCCASIONS = { items: [] };
export const REMIND_DAYS = 40;            // reminders are booked this far ahead and re-booked on every open
const UNKNOWN_YEAR = '0000';

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
/** A 'YYYY-MM-DD' key from a Date or a key. */
const toKey = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : dayKey(d || new Date()));
const keyToDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysInMonth = (y, m) => new Date(y, m, 0).getDate();     // m is 1-12; y 2000 stands in for "any leap year"

export const kindOf = (o) => KINDS.find((k) => k.key === o?.kind) || KINDS[0];
export const iconFor = (o) => kindOf(o).icon;

/** { year: number | null, month: 1-12, day } from a saved date, or null when it is not a real date. */
export function parseDate(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  if (!m) return null;
  const year = m[1] === UNKNOWN_YEAR ? null : Number(m[1]);
  const month = Number(m[2]), day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return null;
  if (day > daysInMonth(year ?? 2000, month)) return null;      // 29 Feb only in a leap year, or with no year
  return { year, month, day };
}

/** The saved form of a date: 'YYYY-MM-DD', or '0000-MM-DD' when the year is not known. */
export const composeDate = (year, month, day) => `${year ? String(year).padStart(4, '0') : UNKNOWN_YEAR}-${pad(month)}-${pad(day)}`;

/** The day it falls on in year `y`: 29 Feb is kept on 28 Feb in a year that has no 29th. */
function keyInYear(p, y) {
  const day = p.month === 2 && p.day === 29 && !isLeap(y) ? 28 : p.day;
  return `${y}-${pad(p.month)}-${pad(day)}`;
}

/** Only digits, keeping a leading +; what is saved as the phone number. */
export const cleanPhone = (phone) => { const s = String(phone || '').trim(); return (s.startsWith('+') ? '+' : '') + s.replace(/\D/g, ''); };

export const newId = () => `o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * A cleaned occasion, or an error. `id` keeps an existing one when editing. Reminders default to on.
 * `today` is only used to refuse a known year in the future.
 */
export function makeOccasion(input = {}, id = newId(), today = new Date()) {
  const name = String(input.name || '').trim();
  if (!name) return { error: 'Give a name, for example "Ravi".' };
  if (name.length > 60) return { error: 'Keep the name under 60 letters.' };
  const kind = KINDS.some((k) => k.key === input.kind) ? input.kind : 'birthday';
  const label = kind === 'other' ? String(input.label || '').trim() : '';
  if (kind === 'other' && !label) return { error: 'Say what the day is, for example "Work anniversary".' };
  const p = parseDate(input.date);
  if (!p) return { error: 'Pick the date.' };
  if (p.year != null && (p.year < 1900 || keyInYear(p, p.year) > toKey(today))) return { error: 'That year is not right - switch on "Year unknown" if you are not sure.' };
  return {
    occasion: {
      id: id || newId(), name, kind, label, date: composeDate(p.year, p.month, p.day),
      relation: String(input.relation || '').trim(), phone: cleanPhone(input.phone),
      remindDayBefore: input.remindDayBefore !== false, remindOnDay: input.remindOnDay !== false,
      note: String(input.note || '').trim(),
    },
  };
}

/** The next time it comes round, today included: a 'YYYY-MM-DD' key, or null for a broken date. */
export function nextDate(o, today = new Date()) {
  const p = parseDate(o?.date);
  if (!p) return null;
  const t = toKey(today);
  const y = Number(t.slice(0, 4));
  const k = keyInYear(p, y);
  return k >= t ? k : keyInYear(p, y + 1);
}

/** Whole days from today to the next time it comes round; 0 on the day. */
export function daysUntil(o, today = new Date()) {
  const k = nextDate(o, today);
  if (!k) return null;
  return Math.round((keyToDate(k) - keyToDate(toKey(today))) / 86400000);
}

/** The age (birthday) or the number of years (anniversary) reached by `onDate`; null when the year is not known. */
export function ageOrYears(o, onDate = new Date()) {
  const p = parseDate(o?.date);
  if (!p || p.year == null) return null;
  const k = toKey(onDate);
  const y = Number(k.slice(0, 4));
  const n = y - p.year - (k >= keyInYear(p, y) ? 0 : 1);
  return n >= 0 ? n : null;
}

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 102nd... */
export function ordinal(n) {
  const v = Math.abs(Math.trunc(Number(n) || 0));
  const s = v % 100 >= 11 && v % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][v % 10] || 'th';
  return `${Math.trunc(Number(n) || 0)}${s}`;
}

const items = (state) => (state?.items || []).filter((o) => o && parseDate(o.date));
const byDateThenName = (a, b) => a.days - b.days || String(a.occasion.name).localeCompare(String(b.occasion.name));

/** One row for a list: the occasion, its next date, the days to it and the age or years it brings. */
function entry(o, today) {
  const date = nextDate(o, today);
  return { occasion: o, date, days: daysUntil(o, today), years: ageOrYears(o, date) };
}

/** Everything in the next `days` days, today included, soonest first. */
export function upcoming(state, today = new Date(), days = 30) {
  return items(state).map((o) => entry(o, today)).filter((e) => e.days <= days).sort(byDateThenName);
}

/** Everything that falls today. */
export const todayList = (state, today = new Date()) => upcoming(state, today, 0);

/**
 * Every occasion grouped by month, from the current month round the year (empty months left out); each month
 * is in day order: [{ month: 1-12, label: 'October', items: [entry] }].
 */
export function monthGroups(state, today = new Date()) {
  const start = Number(toKey(today).slice(5, 7));
  const groups = [];
  for (let i = 0; i < 12; i++) {
    const month = ((start - 1 + i) % 12) + 1;
    const rows = items(state)
      .filter((o) => parseDate(o.date).month === month)
      .map((o) => ({ ...entry(o, today), day: parseDate(o.date).day }))
      .sort((a, b) => a.day - b.day || String(a.occasion.name).localeCompare(String(b.occasion.name)));
    if (rows.length) groups.push({ month, label: MONTHS[month - 1], items: rows });
  }
  return groups;
}

/** What the day is called: 'birthday', 'anniversary', or the person's own label. */
export const occasionLabel = (o) => (o?.kind === 'other' ? (o.label || 'special day') : kindOf(o).label.toLowerCase());

/** A short, friendly wish, e.g. "Happy 30th birthday, Ravi! 🎂". `years` is left out when not known or 0. */
export function wishText(o, years = null) {
  const name = String(o?.name || '').trim() || 'friend';
  const n = Number(years) > 0 ? `${ordinal(years)} ` : '';
  return `Happy ${n}${occasionLabel(o)}, ${name}! ${iconFor(o)}`;
}

/** "Sat 10 Oct" for a key. */
export const shortDate = (key) => keyToDate(key).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** "Today", "Tomorrow", "In 5 days". */
export const whenText = (days) => (days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`);

/** "turns 30" / "30 years" / '' for a list line. */
export function yearsText(o, years) {
  if (years == null || years <= 0) return '';
  return o?.kind === 'birthday' ? `turns ${years}` : `${years} year${years === 1 ? '' : 's'}`;
}

/** The notification for one reminder; `daysBefore` 0 on the day, 1 the day before. */
export function reminderMessage(o, daysBefore, years = null) {
  const what = o.kind === 'other' ? `${o.name}: ${occasionLabel(o)}` : `${o.name}'s ${occasionLabel(o)}`;
  const yt = yearsText(o, years);
  return {
    title: `${iconFor(o)} ${what} ${daysBefore ? 'tomorrow' : 'today'}`,
    body: daysBefore
      ? `${yt ? `${yt[0].toUpperCase()}${yt.slice(1)} tomorrow. ` : ''}Get a wish or a gift ready.`
      : `${yt ? `${yt[0].toUpperCase()}${yt.slice(1)} today. ` : ''}Open the app to call or send a wish.`,
  };
}

/**
 * Every reminder to book from `now` for the next `days` days: at `time` on the day (remindOnDay) and/or the day
 * before (remindDayBefore). Those already past are left out. [{ at: Date, daysBefore, occasionId, title, body }], soonest first.
 */
export function reminderTimes(state, now = new Date(), { time = '09:00', days = REMIND_DAYS } = {}) {
  const [hh, mm] = String(time).split(':').map(Number);
  const start = new Date(now);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + days + 1);
  const out = [];
  for (const o of items(state)) {
    const k = nextDate(o, start);
    const years = ageOrYears(o, k);
    const d = keyToDate(k);
    const slots = [];
    if (o.remindOnDay !== false) slots.push(0);
    if (o.remindDayBefore !== false) slots.push(1);
    for (const daysBefore of slots) {
      const at = new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysBefore, hh || 0, mm || 0, 0, 0);
      if (at > start && at < end) out.push({ at, daysBefore, occasionId: o.id, ...reminderMessage(o, daysBefore, years) });
    }
  }
  return out.sort((a, b) => a.at - b.at || String(a.occasionId).localeCompare(String(b.occasionId)));
}

/* ---------- calling and WhatsApp ---------- */

/** The number as WhatsApp wants it: digits with the country code; a 10-digit Indian number gets 91 in front. */
export function waDigits(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  return d.length >= 8 ? d : '';
}

/** tel: link, or null with no number. */
export const telUrl = (phone) => { const p = cleanPhone(phone); return p.replace('+', '').length >= 3 ? `tel:${p}` : null; };

/** https://wa.me link with the wish filled in, or null with no usable number. */
export function whatsappUrl(phone, text = '') {
  const d = waDigits(phone);
  if (!d) return null;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
