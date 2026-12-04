/**
 * Documents: the papers that expire (passport, driving licence, vehicle RC, PUC, vehicle insurance, visa...) and the
 * ones that do not (Aadhaar, PAN, voter ID), each with its number, holder, dates, a scan, and reminders before it
 * runs out. Pure, so it is tested; screens/Documents.js draws it and documentNotify.js books the reminders.
 *
 * data.documents = {
 *   items: [{ id, type, title, number, holder, issuedOn, expiresOn: 'YYYY-MM-DD' | null, remindDays: [30, 7, 1],
 *             scan: { uri, name, kind } | null, note, history: [{ expiresOn, renewedOn }] }],
 * }
 */

/** years: the usual validity in India, used to suggest an expiry date (null: it does not expire). */
export const TYPES = [
  { key: 'Passport', icon: '🛂', years: 10 },
  { key: 'Driving licence', icon: '🪪', years: 20 },
  { key: 'Vehicle RC', icon: '🚗', years: 15 },
  { key: 'PUC', icon: '💨', years: 1 },
  { key: 'Vehicle insurance', icon: '🛡️', years: 1 },
  { key: 'Aadhaar', icon: '🆔', years: null },
  { key: 'PAN', icon: '💳', years: null },
  { key: 'Voter ID', icon: '🗳️', years: null },
  { key: 'Visa', icon: '✈️', years: null },
  { key: 'Other', icon: '📄', years: null },
];
export const typeOf = (key) => TYPES.find((x) => x.key === key) || TYPES[TYPES.length - 1];

export const REMIND_CHOICES = [90, 60, 30, 15, 7, 3, 1];
const DEFAULT_REMIND = [30, 7, 1];
export const SOON_DAYS = 30;
export const REMIND_HOUR = 9;
export const MAX_REMINDERS = 60;          // Android keeps at most 500 alarms for an app, shared with every other tool
export const NO_DOCUMENTS = { items: [] };

export const withDefaults = (state) => ({ ...NO_DOCUMENTS, ...(state || {}), items: Array.isArray(state?.items) ? state.items : [] });

/* ---------- days ---------- */

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };

/** 'YYYY-MM-DD' as a local Date at midnight, or null if it is not a real day. */
export function parseDay(s) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const x = new Date(y, mo - 1, d);
  return x.getFullYear() === y && x.getMonth() === mo - 1 && x.getDate() === d ? x : null;
}
/** A typed or picked day, cleaned to 'YYYY-MM-DD'; '' when blank or not a real day. Accepts 31-03-2026 and 31/3/2026 too. */
export function normaliseDay(s) {
  const v = String(s || '').trim();
  if (!v) return '';
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(v);
  const d = dmy ? parseDay(`${dmy[3]}-${dmy[2]}-${dmy[1]}`) : parseDay(v);
  return d ? dayKey(d) : '';
}
const toDay = (today) => (typeof today === 'string' ? parseDay(today) : (() => { const x = new Date(today); return new Date(x.getFullYear(), x.getMonth(), x.getDate()); })());
const diffDays = (a, b) => Math.round((a - b) / 86400000);       // rounding absorbs a daylight-saving hour

/** The day `years` after `from`, less one day (a 10-year passport issued 2020-05-01 runs to 2030-04-30). */
export function addYears(from, years) {
  const d = parseDay(from);
  if (!d || !years) return '';
  return dayKey(new Date(d.getFullYear() + years, d.getMonth(), d.getDate() - 1));
}
export const suggestExpiry = (type, issuedOn) => addYears(issuedOn, typeOf(type).years);

/* ---------- making ---------- */

export const newId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const blankDocument = (type = 'Passport') => ({ id: '', type, title: '', number: '', holder: '', issuedOn: '', expiresOn: '', remindDays: [...DEFAULT_REMIND], scan: null, note: '', history: [] });

export function cleanRemindDays(days) {
  if (!Array.isArray(days)) return [...DEFAULT_REMIND];
  return [...new Set(days.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 365))].sort((a, b) => b - a);
}

/** A cleaned document (new or edited), or an error. Keeps the id and history of the one being edited. */
export function makeDocument(input = {}) {
  const type = typeOf(input.type).key;
  const title = String(input.title || '').trim() || type;
  if (title.length > 60) return { error: 'Keep the name under 60 letters.' };
  const issuedRaw = String(input.issuedOn || '').trim();
  const expiresRaw = String(input.expiresOn || '').trim();
  const issuedOn = normaliseDay(issuedRaw);
  const expiresOn = normaliseDay(expiresRaw);
  if (issuedRaw && !issuedOn) return { error: 'The issue date is not a real date.' };
  if (expiresRaw && !expiresOn) return { error: 'The expiry date is not a real date.' };
  if (issuedOn && expiresOn && expiresOn <= issuedOn) return { error: 'The expiry date must be after the issue date.' };
  const scan = input.scan?.uri ? { uri: input.scan.uri, name: input.scan.name || 'scan', kind: input.scan.kind || (/\.pdf$/i.test(input.scan.uri) ? 'pdf' : 'file') } : null;
  return {
    doc: {
      id: input.id || newId(),
      type,
      title,
      number: String(input.number || '').trim(),
      holder: String(input.holder || '').trim(),
      issuedOn: issuedOn || '',
      expiresOn: expiresOn || null,
      remindDays: cleanRemindDays(input.remindDays),
      scan,
      note: String(input.note || '').trim(),
      history: Array.isArray(input.history) ? input.history : [],
    },
  };
}

/* ---------- state ---------- */

/** Days from today to the expiry day (0 = today, negative = gone), or null when it does not expire. */
export function daysLeft(doc, today = new Date()) {
  const e = parseDay(doc?.expiresOn);
  const t = toDay(today);
  return e && t ? diffDays(e, t) : null;
}

/** 'expired' | 'soon' (within 30 days) | 'ok' | 'none' (no expiry date). */
export function status(doc, today = new Date()) {
  const n = daysLeft(doc, today);
  if (n === null) return 'none';
  if (n < 0) return 'expired';
  return n <= SOON_DAYS ? 'soon' : 'ok';
}

const fmtDay = (key) => { const d = parseDay(key); return d ? `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]} ${d.getFullYear()}` : ''; };
export { fmtDay };

export function statusWords(doc, today = new Date()) {
  const n = daysLeft(doc, today);
  if (n === null) return 'Does not expire';
  if (n < -1) return `Expired ${-n} days ago`;
  if (n === -1) return 'Expired yesterday';
  if (n === 0) return 'Expires today';
  if (n === 1) return 'Expires tomorrow';
  if (n <= SOON_DAYS) return `Expires in ${n} days`;
  return `Valid till ${fmtDay(doc.expiresOn)}`;
}

/** Expired first (longest gone first), then the soonest to expire, then those with no expiry, by name. */
export function sortForList(items = [], today = new Date()) {
  return [...items].sort((a, b) => {
    const x = daysLeft(a, today), y = daysLeft(b, today);
    if (x === null && y !== null) return 1;
    if (y === null && x !== null) return -1;
    if (x !== null && x !== y) return x - y;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });
}

export const holderOf = (doc) => String(doc?.holder || '').trim() || 'Me';

/** [{ holder, items }] each group sorted for the list; the group with the most urgent paper comes first. */
export function groupByHolder(items = [], today = new Date()) {
  const groups = [];
  for (const d of sortForList(items, today)) {
    const h = holderOf(d);
    const g = groups.find((x) => x.holder.toLowerCase() === h.toLowerCase());
    if (g) g.items.push(d); else groups.push({ holder: h, items: [d] });
  }
  return groups;
}

export function summary(items = [], today = new Date()) {
  let expired = 0, soon = 0;
  for (const d of items) { const s = status(d, today); if (s === 'expired') expired += 1; else if (s === 'soon') soon += 1; }
  return { total: items.length, expired, soon };
}

/* ---------- renewing ---------- */

/** The expiry a renewal most likely gets: the usual validity from the old expiry (or today, if long gone). */
export function suggestRenewal(doc, today = new Date()) {
  const years = typeOf(doc?.type).years || 1;
  const t = dayKey(toDay(today));
  const from = doc?.expiresOn && doc.expiresOn > t ? doc.expiresOn : t;
  const d = parseDay(from);
  return dayKey(new Date(d.getFullYear() + years, d.getMonth(), d.getDate()));
}

/** The renewed document (old expiry kept in history, issued today), or an error. */
export function renew(doc, newExpiry, today = new Date()) {
  const e = normaliseDay(newExpiry);
  const t = dayKey(toDay(today));
  if (!e) return { error: 'Pick the new expiry date.' };
  if (e <= t) return { error: 'The new expiry date must be in the future.' };
  if (doc.expiresOn && e <= doc.expiresOn) return { error: 'The new expiry date must be after the old one.' };
  const history = doc.expiresOn ? [...(doc.history || []), { expiresOn: doc.expiresOn, renewedOn: t }] : (doc.history || []);
  return { doc: { ...doc, issuedOn: t, expiresOn: e, history } };
}

/* ---------- reminders ---------- */

/**
 * Every reminder still to come, soonest first: 09:00 on each of the document's remindDays before expiry, and on the
 * expiry day itself. [{ at: Date, docId, daysBefore }], at most MAX_REMINDERS.
 */
export function reminderTimes(state, now = new Date()) {
  const out = [];
  const nowMs = new Date(now).getTime();
  for (const doc of withDefaults(state).items) {
    const e = parseDay(doc.expiresOn);
    if (!e) continue;
    for (const daysBefore of [...cleanRemindDays(doc.remindDays ?? DEFAULT_REMIND), 0]) {
      const at = new Date(e.getFullYear(), e.getMonth(), e.getDate() - daysBefore, REMIND_HOUR, 0, 0, 0);
      if (at.getTime() > nowMs) out.push({ at, docId: doc.id, daysBefore });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, MAX_REMINDERS);
}

export function reminderText(doc, daysBefore) {
  const name = doc.title || doc.type;
  const when = daysBefore === 0 ? 'expires today' : daysBefore === 1 ? 'expires tomorrow' : `expires in ${daysBefore} days`;
  const who = doc.holder ? ` (${doc.holder})` : '';
  const num = doc.number ? ` · ${maskNumber(doc.number)}` : '';
  return {
    title: `${typeOf(doc.type).icon} ${name} ${when}`,
    body: `${name}${who}${num} runs out on ${fmtDay(doc.expiresOn)}. Start the renewal now, then mark it renewed in Documents.`,
  };
}

/** Only the last 4 characters shown: 'A1234567' -> '••••4567'. Spaces and dashes are ignored. */
export function maskNumber(number) {
  const s = String(number || '').replace(/[\s-]/g, '');
  if (s.length <= 4) return s;
  return '•'.repeat(Math.min(s.length - 4, 8)) + s.slice(-4);
}

/* ---------- backup (the scan files) ---------- */

export const allDocumentScans = (state) => withDefaults(state).items.map((d) => d.scan).filter((s) => s?.uri);
const extOf = (uri = '') => (uri.split('?')[0].split('.').pop() || '').toLowerCase();

/** For export: each scan's file goes into the JSON as base64. A file missing on disk is dropped, not fatal. */
export async function packDocumentScans(state, readBase64) {
  const items = [];
  for (const d of withDefaults(state).items) {
    if (!d.scan?.uri) { items.push(d); continue; }
    try {
      const base64 = await readBase64(d.scan.uri);
      if (!base64) { items.push(d); continue; }   // files left out of this backup: keep the reference, so a restore here keeps the file
      items.push({ ...d, scan: { name: d.scan.name, kind: d.scan.kind, ext: extOf(d.scan.uri) || 'pdf', base64 } });
    } catch { items.push({ ...d, scan: null }); }
  }
  return { ...withDefaults(state), items };
}

/** For restore: embedded scans are written back to files; a scan that already points at a file is kept. */
export async function unpackDocumentScans(state, writeBase64, exists = null) {
  const items = [];
  for (const d of withDefaults(state).items) {
    const s = d.scan;
    if (!s) { items.push(d); continue; }
    if (s.uri && !s.base64) { items.push(!exists || await exists(s.uri) ? d : { ...d, scan: null }); continue; }   // a reference: kept when the file is on this phone
    if (!s.base64) { items.push({ ...d, scan: null }); continue; }
    const uri = await writeBase64(s.base64, s.ext || 'pdf');
    items.push({ ...d, scan: { uri, name: s.name || 'scan', kind: s.kind || (s.ext === 'pdf' ? 'pdf' : 'file') } });
  }
  return { ...withDefaults(state), items };
}

/** The Documents search box: every word must appear in the type, name, number, holder or note. */
export function searchDocuments(items = [], query = '') {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((d) => {
    const text = [d.type, d.title, d.number, holderOf(d), d.note].filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
