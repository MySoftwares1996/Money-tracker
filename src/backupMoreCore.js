/**
 * The small things a backup also carries (1.2.2, the owner's call: "include all to the daily backup"):
 *   - the Alarm Clock timers (the `timer` section of the app's data: saved quick timers, choices and finished timers);
 *   - `local`: the PDF bookmarks, the Most used counts and the widgets' look, which live in their own phone storage keys.
 * Pure, so it is tested (tests/suites/backup-more.mjs). The phone side is src/backupLocal.js.
 */
import { cleanCounts } from './mostUsedCore';

/** Marked pages per PDF: the union of both, at most 60 files (the newest kept, as the reader does). */
export function mergeBookmarks(have, incoming) {
  const out = {};
  const put = (m) => {
    for (const uri of Object.keys(m && typeof m === 'object' && !Array.isArray(m) ? m : {})) {
      const pages = (Array.isArray(m[uri]) ? m[uri] : []).filter((n) => Number.isInteger(n) && n > 0);
      if (!pages.length) continue;
      const cur = out[uri] || [];
      delete out[uri];
      out[uri] = [...new Set([...cur, ...pages])].sort((a, b) => a - b);
    }
  };
  put(incoming); put(have);
  const keys = Object.keys(out);
  for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete out[k];
  return out;
}

/** The Most used counter: for each tool the larger of the two counts. */
export function mergeOpens(have, incoming) {
  const a = cleanCounts(have); const b = cleanCounts(incoming);
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = Math.max(out[k] || 0, b[k]);
  return out;
}

/** What `local` carries: only what exists, or null when there is nothing. */
export function packLocal({ bookmarks, opens, widgetLook, snoozes }) {
  const out = {};
  const bm = mergeBookmarks({}, bookmarks);
  if (Object.keys(bm).length) out.pdfBookmarks = bm;
  const op = cleanCounts(opens);
  if (Object.keys(op).length) out.toolOpens = op;
  if (typeof widgetLook === 'string' && widgetLook) out.widgetLook = widgetLook;
  if (Array.isArray(snoozes) && snoozes.length) out.snoozes = snoozes;
  return Object.keys(out).length ? out : null;
}

/** The widgets' look to put on this phone: the backup's, only when this phone's is still the untouched default; otherwise null. */
export const widgetLookToRestore = (haveLook, defaultLook, incomingLook, known) => (
  typeof incomingLook === 'string' && known.includes(incomingLook) && haveLook === defaultLook && incomingLook !== defaultLook ? incomingLook : null
);

/* ---------- snoozes that wait in the phone's own alarm store (alarm clock, medicines, walking, notes, events, water) ---------- */

const SNOOZE_ID = /^(alarm|walk|note|event|water):([^:]+):snooze-(\d{12,14})/;
const NOT_SNOOZES = /^(alarm:med-timer-|alarm:test-)/;

/** The snoozes still waiting, from the ids the phone has booked: [{ id, at }] soonest first (timers and tests are not kept). */
export function pendingSnoozes(ids, now = Date.now()) {
  const out = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    const m = SNOOZE_ID.exec(String(id || ''));
    if (!m || NOT_SNOOZES.test(id)) continue;
    const at = Number(m[3]);
    if (at > now) out.push({ id: String(id), at });
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 60);
}

/** The words a re-booked snooze rings with, from the app's own data: { title, body }. */
export function snoozeWords(db, id) {
  const m = SNOOZE_ID.exec(String(id || '')) || [];
  const kind = m[1]; const owner = m[2] || '';
  const body = 'Snoozed';
  if (kind === 'alarm' && owner.startsWith('med-')) {
    const medId = owner.slice(4).split('@')[0];
    const med = (db?.medicines?.items || []).find((x) => String(x.id) === medId);
    return { title: `💊 ${med?.name || 'Medicine'}`, body };
  }
  if (kind === 'alarm') return { title: `⏰ ${(db?.alarms?.items || []).find((x) => String(x.id) === owner)?.label || 'Alarm'}`, body };
  if (kind === 'note') return { title: (db?.notes?.items || []).find((x) => String(x.id) === owner)?.title || 'Note reminder', body };
  if (kind === 'event') return { title: (db?.calendar?.items || []).find((x) => String(x.id) === owner)?.title || 'Event reminder', body };
  if (kind === 'water') return { title: '💧 Drink water', body };
  return { title: 'Time to walk', body };
}

/* ---------- the alarm history (which alarms rang, were snoozed, done or missed) ---------- */

const ringKey = (e) => `${e.at}|${e.alarmId}|${e.outcome}`;
const okRing = (e) => !!e && Number.isFinite(Number(e.at)) && !!e.outcome;

/** The history kept in the app's data: { 'at|alarmId|outcome': { at, alarmId, label, outcome } }, the newest 600. */
export function mergeRingLog(have, native, max = 600) {
  const out = { ...(have && typeof have === 'object' && !Array.isArray(have) ? have : {}) };
  for (const e of Array.isArray(native) ? native : []) if (okRing(e)) out[ringKey(e)] = { at: Number(e.at), alarmId: String(e.alarmId || ''), label: String(e.label || '').slice(0, 60), outcome: String(e.outcome) };
  const keys = Object.keys(out).sort((a, b) => out[a].at - out[b].at);
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) delete out[k];
  return out;
}

/** The alarms of a backup with the phone's history added (so it survives an uninstall). */
export function withRingLog(alarms, native) {
  const base = alarms && typeof alarms === 'object' ? alarms : { items: [] };
  const log = mergeRingLog(base.log, native);
  return Object.keys(log).length ? { ...base, log } : base;
}

/** The history to show: what the app kept (restored from a backup) and what the phone has now, each once, oldest first. */
export function ringLogList(log, native) {
  const all = mergeRingLog(log, native);
  return Object.keys(all).map((k) => all[k]).sort((a, b) => a.at - b.at);
}

/* ---------- what a restore on a NEW phone must not carry over ---------- */

/** "Already asked / already hidden" flags describe the phone they were set on: after a replace restore the new phone asks and shows again. */
export function settingsAfterReplace(settings) {
  return { ...(settings || {}), setupGuideDismissed: false, stepsAsked: false };
}
