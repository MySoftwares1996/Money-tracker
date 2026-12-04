/**
 * Backup & restore: the plan for the automatic backup (a folder you choose, how many to keep, how often, at what time), when the next one is
 * due, what the screen says, and the checks that make a backup lose nothing. Pure, tested in tests/suites/backup-plan.mjs. The files, the
 * folder and the schedule are in src/autoBackup.js.
 *
 * A backup is the WHOLE app: every section of the data (not only expenses), the receipt photos inside the file, and the small things the
 * phone keeps outside the data. Its `integrity` lists what it holds; a written file is read back and compared with it before an older
 * copy is removed, and a restore refuses a file that does not match its own list.
 */
import { REMOVED_SECTIONS } from './storeCore';
import { BACKUP_SECTIONS } from './backup';
import { isAutoBackupName } from './autoBackupCore';

export const KEEP_CHOICES = [3, 5, 10, 20, 30];
/** How many backups to keep: any whole number from 1 to 100 (the chips are quick picks). */
export const cleanKeep = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 1 && n <= 100 ? n : null; };
export const EVERY_CHOICES = [{ days: 1, label: 'Every day' }, { days: 3, label: 'Every 3 days' }, { days: 7, label: 'Every week' }, { days: 14, label: 'Every 2 weeks' }, { days: 30, label: 'Every month' }];
export const TIME_CHOICES = ['06:00', '09:00', '12:00', '18:00', '21:00', '23:00'];
export const RETRY_MS = 3 * 3600000;

export const DEFAULT_PLAN = { enabled: true, phoneOn: true, driveOn: true, folderUri: '', folderName: '', driveFolderUri: '', driveFolderName: '', keep: 10, everyDays: 1, at: '18:00', lastOkAt: null, lastTryAt: null, last: null, lastDrive: null };
/** The places a backup goes: this phone (a folder you chose, when that is on) and your own Google Drive (when connected and on). */
export const placesOf = (p) => ({ phone: !!(p && p.phoneOn !== false && p.folderUri), drive: !!(p && p.driveOn !== false && p.driveFolderUri) });

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ms = (v) => { const n = v ? new Date(v).getTime() : NaN; return Number.isFinite(n) ? n : 0; };

/** A stored plan made safe: every field present, sane values only. */
const placeResult = (v) => (v && typeof v === 'object' ? { ok: v.ok === true, at: v.at || null, name: String(v.name || ''), bytes: Number(v.bytes) || 0, error: v.error ? String(v.error) : '' } : null);
export function normalisePlan(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: r.enabled !== false,
    phoneOn: r.phoneOn !== false, driveOn: r.driveOn !== false,
    folderUri: String(r.folderUri || ''), folderName: String(r.folderName || ''),
    driveFolderUri: String(r.driveFolderUri || ''), driveFolderName: String(r.driveFolderName || ''),
    keep: cleanKeep(r.keep) || DEFAULT_PLAN.keep,
    everyDays: EVERY_CHOICES.some((f) => f.days === Number(r.everyDays)) ? Number(r.everyDays) : 1,
    at: TIME_RE.test(String(r.at || '')) ? String(r.at) : DEFAULT_PLAN.at,
    lastOkAt: r.lastOkAt || null, lastTryAt: r.lastTryAt || null,
    last: placeResult(r.last), lastDrive: placeResult(r.lastDrive),
  };
}

const atOn = (day, hhmm) => { const [h, m] = hhmm.split(':').map(Number); return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0); };

/** When the next backup is due: the plan's time, `everyDays` after the last good one (today at that time when there is none yet). null when off or no folder. */
export function nextBackupAt(plan, now = new Date()) {
  const p = normalisePlan(plan);
  const pl = placesOf(p);
  if (!p.enabled || !(pl.phone || pl.drive)) return null;
  const last = ms(p.lastOkAt);
  if (!last) return atOn(now, p.at);
  const d = new Date(last);
  return atOn(new Date(d.getFullYear(), d.getMonth(), d.getDate() + p.everyDays), p.at);
}

/** Whether to back up now: the next time has come, and a failed try is not repeated within RETRY_MS. */
export function planDue(plan, now = new Date()) {
  const next = nextBackupAt(plan, now);
  if (!next || now.getTime() < next.getTime()) return false;
  const tried = ms(plan.lastTryAt);
  const okAt = ms(plan.lastOkAt);
  return !(tried > okAt && now.getTime() - tried < RETRY_MS);
}

const clock = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\bam\b/i, 'am').replace(/\bpm\b/i, 'pm');
/** "Today, 6:00 pm" / "Yesterday, 6:00 pm" / "Tomorrow, ..." / "2 Dec, 6:00 pm". */
export function dayWords(date, now = new Date()) {
  if (!date) return '';
  const a = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diff = Math.round((a - b) / 86400000);
  const w = diff === 0 ? 'Today' : diff === -1 ? 'Yesterday' : diff === 1 ? 'Tomorrow' : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${w}, ${clock(date)}`;
}
/** What the Backup & restore screen says: { next, last, latest, status }. */
export function planWords(plan, now = new Date()) {
  const p = normalisePlan(plan);
  const pl = placesOf(p);
  const next = nextBackupAt(p, now);
  const lastOk = ms(p.lastOkAt);
  const latestPhone = p.last && p.last.ok ? p.last.name : '';
  const latestDrive = p.lastDrive && p.lastDrive.ok ? p.lastDrive.name : '';
  return {
    next: !(pl.phone || pl.drive) ? 'Choose where to back up first' : !p.enabled ? 'Off' : dayWords(next, now),
    last: lastOk ? dayWords(new Date(lastOk), now) : 'Never',
    latest: latestPhone || (lastOk ? '' : 'None yet'),
    latestDrive: latestDrive || 'None yet',
    status: p.last && !p.last.ok ? p.last.error || 'The last backup failed' : '',
    driveStatus: p.lastDrive && !p.lastDrive.ok ? p.lastDrive.error || 'The last Google Drive backup failed' : '',
  };
}

/* ---------- the whole app, and proof that nothing was lost ---------- */

/** Every section of the data to back up: the known ones, plus anything else the data holds (never a removed tool's). */
export function fullSections(db) {
  const extra = Object.keys(db || {}).filter((k) => k !== 'schema' && db[k] !== undefined && !REMOVED_SECTIONS.includes(k) && !BACKUP_SECTIONS.includes(k));
  return [...BACKUP_SECTIONS.filter((k) => db && db[k] !== undefined), ...extra];
}

const len = (v) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0);
/** What a backup's data holds, counted: the list that goes in `integrity` and is checked again after writing and before restoring. */
export function countsOf(data) {
  const d = data || {};
  const ex = d.expenses || {};
  return {
    sections: Object.keys(d).sort().join(','),
    txns: len(ex.txns), accounts: len(ex.accounts), budgets: len(ex.budgets), settlements: len(ex.settlements), recurring: len(ex.recurring),
    loans: len(d.loans && d.loans.items), deliveryItems: len(d.deliveries && d.deliveries.items), deliveryMarks: len(d.deliveries && d.deliveries.marks), deliveryPaid: len(d.deliveries && d.deliveries.paid),
    dataLength: JSON.stringify(d).length,
  };
}
export const withIntegrity = (payload) => ({ ...payload, full: true, integrity: countsOf(payload.data) });

/** Whether a backup file's data matches its own list. { ok, problem } - a file without a list (an older one) is accepted. */
export function checkIntegrity(backup) {
  if (!backup || !backup.integrity) return { ok: true, problem: '' };
  const now = countsOf(backup.data);
  const want = backup.integrity;
  for (const k of Object.keys(want)) {
    if (now[k] !== want[k]) return { ok: false, problem: `${k}: the file lists ${want[k]} but holds ${now[k]}` };
  }
  return { ok: true, problem: '' };
}

/** The ways to ask Android for a new backup file in the chosen folder, in order: providers differ in what they accept (a name with or without .json, a type). */
export const fileAttempts = (base) => {
  const b = String(base || '').replace(/\.json$/i, '');
  return [{ name: b, mime: 'application/json' }, { name: `${b}.json`, mime: 'application/json' }, { name: `${b}.json`, mime: 'application/octet-stream' }];
};

/** A readable name for a folder address: its own name on the phone's storage, "Google Drive" for a Drive folder, else a plain word. */
export function folderNameOf(uri) {
  const raw = String(uri || '');
  let d = raw; try { d = decodeURIComponent(raw); } catch { d = raw; }
  if (/com\.google\.android\.apps\.docs/i.test(raw)) return 'Google Drive folder';
  const tree = /\/tree\/(.+)$/.exec(d);
  const last = tree ? tree[1].split('/').pop().split(':').pop() : '';
  return last && !/[=;]/.test(last) ? last : 'Chosen folder';
}

/** Whether a folder lives in Google Drive's folder provider. */
export const isDriveFolder = (uri) => /^content:\/\/com\.google\.android\.apps\.docs/i.test(String(uri || ''));

/** A backup file of this app by its name (the automatic ones, saved copies and shared ones; Google Drive may show the name without .json). */
export const isOurBackupName = (n) => /^monthly-expenses-(auto|backup|copy)-[\w-]*(\.json)?$/i.test(String(n || ''));
/** What to say when Android gives the app no access to a Google Drive folder at all (it cannot even list it, let alone add a file). */
export const DRIVE_NOT_USABLE = 'This build cannot save into a Google Drive folder. Install the newest app build, or choose a folder on this phone (for example Documents > Backups). To put a copy in Drive now, tap Share backup… and choose Drive.';
export const NEED_FIRST_FILE = 'This Google Drive folder does not let the app create new files, but it can update a file that is already there. Tap "Save the first file to Drive", choose this folder in the Drive screen and Save. Then tap Back up now.';

/** What to tell when Android refuses to create the file. */
export const folderRefusal = (uri, detail) => {
  const where = /com\.google\.android\.apps\.docs/i.test(String(uri || '')) ? 'Google Drive would not let the app add a new file to this folder' : 'Android would not let the app add a file to this folder';
  return `${where}.${detail ? ` (${String(detail).slice(0, 160)})` : ''}`;
};

/** What to say when this app build cannot write into a Google Drive folder (a build made before the native folder calls). */
export const NEEDS_NEW_BUILD = 'Saving into a Google Drive folder needs the newest app build (an APK update). Until then pick a folder on this phone.';

/**
 * The backup files to remove so only the newest `keep` remain: every automatic backup counts on its own (several in one day are all kept until they are
 * older than the newest `keep`), oldest first. Other files in the folder are never touched.
 */
export function namesToTrim(names, keep) {
  const n = cleanKeep(keep) || DEFAULT_PLAN.keep;
  const stamp = (name) => { const m = /^monthly-expenses-auto-(\d{4}-\d{2}-\d{2})(?:-(\d{6}))?/.exec(name); return m ? `${m[1]}-${m[2] || '000000'}` : ''; };
  const mine = [...new Set(names || [])].filter(isAutoBackupName).sort((a, b) => (stamp(a) < stamp(b) ? 1 : stamp(a) > stamp(b) ? -1 : 0));
  return mine.slice(n);
}
