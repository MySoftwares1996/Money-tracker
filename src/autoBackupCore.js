/**
 * Automatic backups: how often, which files to keep, and what the Settings screen says. Pure logic;
 * the files, Drive and the schedule are in autoBackup.js.
 */
import { hasAnyData } from './storeCore';

export const FREQUENCIES = [
  { days: 1, label: 'Every day' },
  { days: 3, label: 'Every 3 days' },
  { days: 7, label: 'Every week' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 30, label: 'Every month' },
];
export const KEEP_OPTIONS = [3, 7, 14, 30];
const HOUR = 3600000;
const DAY = 24 * HOUR;

export const DEFAULT_AUTO = {
  enabled: true,                 // on from the start (the phone copy still waits for a folder)
  everyDays: 1,
  autoV2: true,                  // the on-by-default, every-day setting was applied once to this install's stored choice
  keep: 7,                       // copies kept in each place; older automatic copies are removed
  smallerPhotos: true,           // large camera photos are saved smaller INSIDE the backup (the originals on the phone are never touched)
  phone: { on: false, folderUri: '', folderName: '' },
  drive: { on: false, folderUri: '', folderName: '', files: [] },   // a folder in the person's own Google Drive; files = the copies this app made there (name + uri)
  lastAt: null,                  // the last run that saved to at least one place
  lastTryAt: null,               // the last attempt, so a failing place is not retried every minute
  last: { phone: null, drive: null },   // per place: { ok, at, error? }
};

const when = (v) => { const n = v ? new Date(v).getTime() : 0; return Number.isFinite(n) ? n : 0; };

const driveOf = (d) => {
  const folderUri = String(d?.folderUri || '');
  const files = (Array.isArray(d?.files) ? d.files : []).filter((f) => f && typeof f.name === 'string' && typeof f.uri === 'string').slice(-200).map((f) => ({ name: f.name, uri: f.uri }));
  return { on: d?.on === true && !!folderUri, folderUri, folderName: String(d?.folderName || ''), files };
};

/** A stored config made safe: every field present, numbers sane, nothing unknown kept. */
export function normaliseAuto(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  // A choice saved before the on-by-default setting existed is switched on and made daily once; after that it is the person's own.
  const own = r.autoV2 === true;
  const everyDays = own && FREQUENCIES.some((f) => f.days === Number(r.everyDays)) ? Number(r.everyDays) : DEFAULT_AUTO.everyDays;
  return {
    enabled: own ? r.enabled === true : true,
    everyDays,
    autoV2: true,
    keep: KEEP_OPTIONS.includes(Number(r.keep)) ? Number(r.keep) : DEFAULT_AUTO.keep,
    smallerPhotos: r.smallerPhotos !== false,
    phone: { on: r.phone?.on === true, folderUri: String(r.phone?.folderUri || ''), folderName: String(r.phone?.folderName || '') },
    drive: driveOf(r.drive),
    lastAt: r.lastAt || null,
    lastTryAt: r.lastTryAt || null,
    last: { phone: r.last?.phone || null, drive: r.last?.drive || null },
  };
}

/** The places that are switched on and set up: the folder on this phone and the person's own Google Drive folder. */
export function activePlaces(cfg) {
  const out = [];
  if (cfg.enabled && cfg.phone.on && cfg.phone.folderUri) out.push('phone');
  if (cfg.enabled && cfg.drive.on && cfg.drive.folderUri) out.push('drive');
  return out;
}

/**
 * Whether a backup is due. An hour of slack so "every day" does not slip a little later each day, and a failed
 * attempt waits RETRY_MS before the next try instead of hammering a broken place.
 */
/** A failed result keeps when this place last saved well (prevOkAt), so a failure never makes "last backup" look older than it is. */
export function withPrevOk(prev, result) {
  if (!result || result.ok) return result;
  const was = prev ? (prev.ok ? prev.at : prev.prevOkAt) : null;
  return was ? { ...result, prevOkAt: was } : result;
}
export const RETRY_MS = 3 * HOUR;
export function backupDue(cfg, now = Date.now()) {
  const places = activePlaces(cfg);
  if (!places.length) return false;
  const gapOf = () => cfg.everyDays * DAY - HOUR;
  // Each place has its own last good save; one that failed (or never ran) is due, even when another succeeded.
  const okAt = (p) => { const r = cfg.last?.[p]; return r ? (r.ok ? when(r.at) : 0) : when(cfg.lastAt); };
  const due = places.filter((p) => { const at = okAt(p); return !at || now - at >= gapOf(p); });
  if (!due.length) return false;
  const tried = when(cfg.lastTryAt);
  if (tried && now - tried < RETRY_MS && due.every((p) => tried > okAt(p))) return false;     // just tried and failed: wait before the next
  return true;
}

const p2 = (n) => String(n).padStart(2, '0');
const PREFIX = 'monthly-expenses-auto-';
// Old copies are named by the day only; newer ones carry the time too, so each run writes a file of its own.
const NAME_RE = /^monthly-expenses-auto-(\d{4})-(\d{2})-(\d{2})(?:-(\d{6}))?(?:-part(\d{1,3}))?\.json$/;

/**
 * Each run's file has a name of its own (the phone's own date and time): a new file is written in full and only then are
 * older ones removed, so a failed or cut-short write never spoils the last good copy.
 */
export const autoBackupName = (d = new Date()) => `${PREFIX}${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.json`;

/**
 * The file name of volume `v` of a backup whose first file is `name`: the first keeps the plain name, the next are
 * `...-part2.json`, `...-part3.json`. `name` may itself be a later volume's name (the plain name is found first). Holds no user data.
 */
export const volumeName = (name, v = 1) => {
  const base = String(name || '').replace(/-part\d+\.json$/, '.json');
  return v <= 1 ? base : base.replace(/\.json$/, `-part${v}.json`);
};

/** Whether a file name is one of this app's automatic backup files. */
export const isAutoBackupName = (n) => NAME_RE.test(String(n || ''));

/**
 * The backup files in a folder that may refer to the files folder: the automatic copies and a copy exported into the same folder. Only
 * the first file of a backup counts (the later volumes carry no records). Nothing else is ever read or counted.
 */
export const isBackupLikeName = (n) => (isAutoBackupName(n) || /^monthly-expenses-backup-[\w-]+\.json$/.test(String(n || ''))) && !/-part\d+\.json$/.test(String(n));

/**
 * The newest whole backup among a folder's files ([{ name, uri }]): an automatic copy (all its files, in order) or a backup
 * file saved by hand (monthly-expenses-backup-YYYY-MM-DD.json, also with a " (1)" a phone adds to a second copy). A copy with
 * a file missing is skipped. Returns { names, uris, day, time } or null when the folder holds none. Holds no user data.
 */
// For finding a backup to restore the ".json" ending is optional: Google Drive keeps a file's name as it was made, and the app
// makes the Drive copies without it, so a Drive folder's backups are named without ".json".
const FIND_AUTO_RE = /^monthly-expenses-auto-(\d{4})-(\d{2})-(\d{2})(?:-(\d{6}))?(?:-part(\d{1,3}))?(?:\.json)?$/;
const EXPORT_RE = /^monthly-expenses-backup-(\d{4})-(\d{2})-(\d{2})(?: ?\((\d+)\))?(?:\.json)?$/;
export function newestBackupSet(entries) {
  const sets = new Map();
  for (const e of entries || []) {
    const name = String(e?.name || '');
    const m = FIND_AUTO_RE.exec(name);
    const x = m ? null : EXPORT_RE.exec(name);
    if (!m && !x) continue;
    const day = m ? `${m[1]}-${m[2]}-${m[3]}` : `${x[1]}-${x[2]}-${x[3]}`;
    const time = m ? (m[4] || '000000') : '000000';
    const id = m ? `a|${day}|${m[4] || ''}` : `e|${name}`;
    if (!sets.has(id)) sets.set(id, { day, time, auto: !!m, files: [] });
    sets.get(id).files.push({ name, uri: e.uri, part: m && m[5] ? Number(m[5]) : 1 });
  }
  const whole = (g) => { const parts = g.files.map((f) => f.part).sort((a, b) => a - b); return parts.every((q, i) => q === i + 1); };
  const key = (g) => `${g.day}|${g.time}|${g.auto ? 1 : 0}`;
  const best = [...sets.values()].filter(whole).sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0))[0];
  if (!best) return null;
  const files = [...best.files].sort((a, b) => a.part - b.part);
  return { names: files.map((f) => f.name), uris: files.map((f) => f.uri), day: best.day, time: best.auto && best.time !== '000000' ? best.time : '' };
}

/**
 * Of the names in a folder, the automatic copies to remove (never touches any other file): on each day only the newest
 * copy is kept, and of the days, the newest `keep`. A copy bigger than one file is several files (`-part2`, `-part3`):
 * all the files of one backup are ONE copy, kept or removed together, so a lone part is never left behind. A set with a file
 * missing (no first file, or a gap) is no copy at all: it is removed whole and never counts as the newest.
 */
export function namesToRemove(names, keep) {
  const sets = new Map();     // `${day}|${time}` -> { day, time, files: [{ n, part }] }
  for (const n of new Set(names || [])) {
    const m = NAME_RE.exec(n);
    if (!m) continue;
    const id = `${m[1]}-${m[2]}-${m[3]}|${m[4] || ''}`;
    if (!sets.has(id)) sets.set(id, { day: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] || '', files: [] });
    sets.get(id).files.push({ n, part: m[5] ? Number(m[5]) : 1 });
  }
  const whole = (g) => { const parts = g.files.map((f) => f.part).sort((a, b) => a - b); return parts.every((p, i) => p === i + 1); };
  const all = [...sets.values()].sort((a, b) => (a.day === b.day ? (a.time < b.time ? -1 : a.time > b.time ? 1 : 0) : a.day < b.day ? -1 : 1));
  const good = all.filter(whole);
  const newestOfDay = new Map();
  good.forEach((g) => newestOfDay.set(g.day, g));        // sorted oldest first: the last complete one of each day wins
  const days = [...newestOfDay.keys()];
  const keptDays = new Set(days.slice(Math.max(0, days.length - Math.max(1, keep))));
  return all.filter((g) => !(whole(g) && keptDays.has(g.day) && newestOfDay.get(g.day) === g)).flatMap((g) => g.files.map((f) => f.n));
}

/** The line under the switch. */
export function autoSummary(cfg, now = Date.now()) {
  if (!cfg.enabled) return 'Off';
  const places = [cfg.phone.on && cfg.phone.folderUri ? 'phone' : null, cfg.drive.on && cfg.drive.folderUri ? 'Google Drive' : null].filter(Boolean);
  const every = (FREQUENCIES.find((f) => f.days === cfg.everyDays) || FREQUENCIES[2]).label.toLowerCase();
  return places.length ? `${every} · ${places.join(' + ')}` : 'On, but no place chosen yet';
}

/** What a run says when Android no longer lets the app into the chosen backup folder (removed, or access taken back). */
export const FOLDER_LOST = 'The backup folder is no longer available. Choose it again.';

/** The folder provider Android's folder picker lists Google Drive under (its legacy twin starts the same way). */
export const DRIVE_AUTHORITY = 'com.google.android.apps.docs.storage';

/** Where a picked folder lives, from the provider in its address: 'drive', 'phone', 'other' (another cloud app or provider) or 'none'. */
export function folderProvider(uri) {
  const m = /^content:\/\/([^/]+)\//.exec(String(uri || ''));
  if (!m) return 'none';
  const a = m[1].toLowerCase();
  if (a === DRIVE_AUTHORITY || a.startsWith(DRIVE_AUTHORITY + '.')) return 'drive';
  if (a === 'com.android.externalstorage.documents') return 'phone';
  return 'other';
}

/** A gentle note when the folder chosen for Google Drive is not in Drive (empty when it is, or none is chosen). */
export function driveFolderWarning(uri) {
  const p = folderProvider(uri);
  if (p === 'drive' || p === 'none') return '';
  return p === 'phone' ? DRIVE_FOLDER_ON_PHONE : DRIVE_FOLDER_ELSEWHERE;
}
/** A gentle note when the folder chosen for this phone is actually in Google Drive. */
export function phoneFolderWarning(uri) { return folderProvider(uri) === 'drive' ? PHONE_FOLDER_IN_DRIVE : ''; }
export const DRIVE_FOLDER_ON_PHONE = 'This folder is on this phone, not in Google Drive. The backup will be saved there, but it will not be in your Drive. To use Drive, open the menu in the folder picker, pick Drive and choose a folder in it.';
export const DRIVE_FOLDER_ELSEWHERE = 'This folder does not look like a Google Drive folder. The backup is saved there, but it may not be in your Drive. In the folder picker, open the menu and pick Drive.';
export const PHONE_FOLDER_IN_DRIVE = 'This folder is in Google Drive. Choose a folder on this phone here, and use the Google Drive row for Drive.';

/** Whether saving on this phone is on but its folder could not be opened on the last run: the person must choose it again. */
export const folderLost = (cfg) => !!(cfg?.phone?.on && cfg.phone.folderUri && cfg.last?.phone && !cfg.last.phone.ok && cfg.last.phone.error === FOLDER_LOST);

export function placeStatus(r, now = Date.now()) {
  if (!r) return 'Not run yet';
  const t = when(r.at);
  const ago = !t ? '' : now - t < HOUR ? 'just now' : now - t < DAY ? 'today' : `${Math.floor((now - t) / DAY)} day${Math.floor((now - t) / DAY) === 1 ? '' : 's'} ago`;
  return r.ok ? `Saved ${ago}${r.note ? ` · ${r.note}` : ''}` : `Failed ${ago}: ${r.error || 'unknown error'}`;
}

const count = (x) => (Array.isArray(x) ? x.length : x && typeof x === 'object' ? Object.keys(x).length : 0);

/**
 * Records the person made themselves. Steps and screen time are left out: the phone fills them by itself, so a new phone
 * has them within a day without anyone having typed anything.
 */
export function hasOwnData(data) {
  if (!data) return false;
  return hasAnyData({ ...data, steps: undefined, screenTime: undefined })
    || count(data.notes?.items) > 0 || count(data.expenses?.loans) > 0;
}

/** Besides the records, what a backup carries of the person's own: the saved passwords and cards and the Scanner's PDFs. */
const hasOwnExtras = (backup) => count(backup?.passwords) > 0 || count(backup?.cards) > 0 || !!backup?.vaultSealed || !!backup?.vaultSealed2 || !!backup?.cardsSealed || count(backup?.data?.scans?.files) > 0;

/**
 * Nothing worth keeping yet (a fresh install): the folders keep only the newest few copies, so an empty automatic one
 * would push a real backup out. `backup` is the whole backup (its data, the sealed passwords and the Scanner's PDFs).
 */
export const worthBackup = (backup) => !!backup?.data && (hasOwnData(backup.data) || hasOwnExtras(backup)
  || count(backup.data.steps?.daily) > 0 || count(backup.data.screenTime?.days) > 0);
