/**
 * Password Manager safety rules with no storage, screens or network in them: old-password history,
 * Recently deleted, the "no screen lock" rule, password age and the export reminder.
 * src/vault.js keeps the data; src/screens/Passwords.js shows it. Every field added here is optional, so a
 * login saved before any of this existed reads and saves exactly as it did.
 */

const DAY = 86400000;

/* ---------- settings (all optional; a missing one means its default) ---------- */

export const HISTORY_COUNTS = [3, 5, 10];
export const HISTORY_DEFAULT = 5;
export const historyOn = (s) => s?.vaultHistoryOn !== false;                 // on unless switched off
export const historyLimit = (s) => (HISTORY_COUNTS.includes(Number(s?.vaultHistoryCount)) ? Number(s.vaultHistoryCount) : HISTORY_DEFAULT);
export const trashOn = (s) => s?.vaultTrashOn !== false;                      // on unless switched off
export const blockShots = (s) => s?.vaultBlockShots !== false;                // on unless switched off
export const historyInExport = (s) => s?.vaultHistoryInExport === true;       // off unless switched on
export const breachWeekly = (s) => s?.vaultBreachWeekly === true;             // off unless switched on

/* ---------- the phone has no screen lock ---------- */

export const UNPROTECTED_MESSAGE = 'Set a screen lock (PIN, pattern or fingerprint) on this phone first. Your passwords are not shown without one.';

/**
 * What an unlock result allows. A phone with no screen lock cannot ask anything, so the list stays hidden and
 * reveal / copy / export / edit are refused with a plain message.
 */
export function vaultAccess(result) {
  if (!result || !result.ok) return { allowed: false, message: '' };
  if (result.unprotected) return { allowed: false, message: UNPROTECTED_MESSAGE };
  return { allowed: true, message: '' };
}

/** The same rule for Cards: a phone with no screen lock shows no card (the lock is the only thing standing between a thief and the numbers). */
export const CARDS_UNPROTECTED_MESSAGE = 'Set a screen lock (PIN, pattern or fingerprint) on this phone first. Your cards are not shown without one.';
export function cardsAccess(result) {
  if (!result || !result.ok) return { allowed: false, message: '' };
  if (result.unprotected) return { allowed: false, message: CARDS_UNPROTECTED_MESSAGE };
  return { allowed: true, message: '' };
}

/**
 * A plain sentence for an unlock that did not open: why the phone's lock did not let the cards open (so the page never goes quiet).
 * '' when it was opened. The phone's own word is kept in brackets so it can be told to support.
 */
export function unlockNote(r) {
  if (!r || r.ok || r.waitMs) return '';
  const e = String(r.error || '').toLowerCase();
  const raw = r.error ? ` (${String(r.error).slice(0, 80)})` : '';
  if (!e) return 'The phone did not open its lock screen. Tap Unlock to try again.';
  if (/authentication_failed/.test(e)) return 'That did not match. Try again.';
  if (/user_cancel|user_fallback|system_cancel|app_cancel|cancel/.test(e)) return 'The lock screen was closed. Tap Unlock to try again.';
  if (/lockout/.test(e)) return `The phone's lock is waiting after too many tries. Wait a little, then tap Unlock.${raw}`;
  if (/not_enrolled|not_available|passcode_not_set/.test(e)) return `This phone has no screen lock set up for the app to use. Set one in the phone's Settings.${raw}`;
  if (/not_in_foreground|timeout|timed_out/.test(e)) return `The lock screen could not open just now. Tap Unlock again.${raw}`;
  return `The phone's lock screen did not open.${raw} Tap Unlock to try again.`;
}

/* ---------- saved logins that could not be read ---------- */

export const unreadableText = (n) => (n === 1 ? '1 saved login could not be read. Nothing was deleted.' : '{n} saved logins could not be read. Nothing was deleted.');

/* ---------- password history ---------- */

/** Stored size limit for one login (SecureStore warns above about 2 KB per item). */
export const ENTRY_MAX_BYTES = 1800;

/** UTF-8 length of a string, without TextEncoder. */
export function byteLen(str) {
  let n = 0;
  for (const ch of String(str)) {
    const c = ch.codePointAt(0);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

/** A history list from whatever was stored: only well-formed items, order kept. */
export function cleanHistory(h) {
  if (!Array.isArray(h)) return [];
  return h.filter((x) => x && typeof x.password === 'string' && x.password !== '')
    .map((x) => ({ password: x.password, from: typeof x.from === 'string' ? x.from : null, to: typeof x.to === 'string' ? x.to : null }));
}

/** Oldest items dropped until the whole stored login (`entry` with this history) fits `maxBytes`. */
export function trimHistoryToSize(entry, history, maxBytes = ENTRY_MAX_BYTES) {
  const h = [...history];
  const size = () => byteLen(JSON.stringify(h.length ? { ...entry, history: h } : { ...entry, history: undefined }));
  while (h.length && size() > maxBytes) h.pop();
  return h;
}

/**
 * The history a login gets when it is saved. `prev` is the saved login before this save (null for a new one),
 * `password` the one being saved. The old password is pushed (newest first) when it differs from the new one and
 * from the newest history item; copies of the new current password are taken out of the list; the list is cut to
 * `limit`. With `keep` off, nothing is added and what was kept stays as it is.
 */
export function nextHistory({ prev, password, now, keep = true, limit = HISTORY_DEFAULT }) {
  const old = cleanHistory(prev?.history);
  if (!keep || !prev || typeof prev.password !== 'string' || prev.password === '' || prev.password === password) return old;
  if (old[0] && old[0].password === prev.password) return old.filter((x) => x.password !== password);   // already the newest item
  const item = { password: prev.password, from: prev.updatedAt || prev.createdAt || null, to: now };
  const rest = old.filter((x) => x.password !== password && x.password !== prev.password);
  return [item, ...rest].slice(0, Math.max(1, Number(limit) || HISTORY_DEFAULT));
}

/** "Use an older one again": the older password becomes current; the one it replaces goes to history. Null when there is no such item. */
export function restoreOlder(entry, index, { now, limit = HISTORY_DEFAULT } = {}) {
  const hist = cleanHistory(entry?.history);
  const item = hist[index];
  if (!item) return null;
  const remaining = hist.filter((_, i) => i !== index);
  const history = nextHistory({ prev: { ...entry, history: remaining }, password: item.password, now, keep: true, limit });
  return { password: item.password, history };
}

/* ---------- Recently deleted ---------- */

export const TRASH_DAYS = 30;

/** A deleted login as kept in the trash. */
export const toTrash = (entry, now) => ({ ...entry, deletedAt: now });

/** Past its 30 days. A date that cannot be read is never "expired": nothing is lost on a doubt. */
export function trashExpired(item, now) {
  const t = Date.parse(item?.deletedAt);
  return Number.isFinite(t) && now - t > TRASH_DAYS * DAY;
}

/** { keep, expired } from the trash items, `now` in ms. */
export function splitTrash(items, now) {
  const keep = []; const expired = [];
  for (const x of items || []) (trashExpired(x, now) ? expired : keep).push(x);
  return { keep, expired };
}

/** Days left before a trash item is removed for good. */
export function trashDaysLeft(item, now) {
  const t = Date.parse(item?.deletedAt);
  return Number.isFinite(t) ? Math.max(0, Math.ceil((t + TRASH_DAYS * DAY - now) / DAY)) : TRASH_DAYS;
}

/** The id a restored login gets: its own, unless a saved login has taken it meanwhile. */
export const restoreId = (liveIds, id, fresh) => ((liveIds || []).includes(id) ? fresh : id);

/** A trash item back as an ordinary login (the deleted time is dropped). */
export function fromTrash(item, id) {
  const { deletedAt, ...rest } = item || {};
  return { ...rest, id };
}

/* ---------- age and the export reminder ---------- */

export const OLD_PASSWORD_DAYS = 365;
export const EXPORT_REMINDER_DAYS = 90;

/** Last changed more than a year ago (an entry with no readable date is not called old). */
export function isOldPassword(entry, now) {
  const t = Date.parse(entry?.updatedAt || entry?.createdAt);
  return Number.isFinite(t) && now - t > OLD_PASSWORD_DAYS * DAY;
}
export const oldIds = (entries, now) => new Set((entries || []).filter((e) => isOldPassword(e, now)).map((e) => e.id));

/** A login or more saved and no export in the last 90 days. */
export function shouldRemindExport(count, lastExportAt, now) {
  if (!(count > 0)) return false;
  const t = Date.parse(lastExportAt);
  return !Number.isFinite(t) || now - t > EXPORT_REMINDER_DAYS * DAY;
}

/** The weekly breach check is due: switched on and none in the last 7 days. */
export function breachDue(settings, now) {
  if (!breachWeekly(settings)) return false;
  const t = Date.parse(settings?.vaultBreachAt);
  return !Number.isFinite(t) || now - t > 7 * DAY;
}
