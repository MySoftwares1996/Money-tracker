import { utf8 } from './vaultCrypto';

/**
 * Backup attachments (photos, PDFs, scans) live in ONE shared folder next to the backup files instead of inside each
 * backup. Pure logic only, so it is tested (tests/suites/backup-files-folder.mjs); the phone, Google Drive and the
 * network are in src/backupFiles.js and src/backupFilesSync.js.
 *
 *  - A backup file lists each attachment by the SHA-256 of its bytes ({ fileHash, fileSize } next to name and ext).
 *  - Each attachment is stored ONCE in the files folder as <hash>.mptf, locked with the account key (AES-256-GCM, like backups).
 *  - A small locked index (index-<time>.mptx) and a plain DO-NOT-EDIT-README.txt sit beside them.
 *  - Only this app writes or deletes there; only files with the app's own names are ever touched.
 */

export const FILES_FOLDER = 'MonthlyExpenses-Files';
export const README_NAME = 'DO-NOT-EDIT-README.txt';
export const README_TEXT = [
  'This folder belongs to the Monthly Expenses app.',
  'It holds the photos and PDFs of your backups, each one locked with your account key, stored once.',
  '',
  'Only the app manages this folder.',
  'Please do not rename, move or delete files inside it, or some photos and PDFs may not restore.',
  'The app removes the files it no longer needs by itself.',
  '',
].join('\n');

/** A provider may add a type ending to a name it was given (Google Drive can); the app's own names still match. */
const ENDING = '(?:\\.(?:bin|txt|json))?';
const BLOB_RE = new RegExp(`^([0-9a-f]{64})\\.mptf${ENDING}$`);
const INDEX_RE = new RegExp(`^index-(\\d{13})\\.mptx${ENDING}$`);

export const isHash = (h) => /^[0-9a-f]{64}$/.test(String(h || ''));
export const blobName = (hash) => `${hash}.mptf`;
export const blobHashOf = (name) => BLOB_RE.exec(String(name || ''))?.[1] || '';
export const isBlobName = (name) => !!blobHashOf(name);
export const indexName = (now = Date.now()) => `index-${String(Math.floor(now)).padStart(13, '0')}.mptx`;
export const indexTimeOf = (name) => { const m = INDEX_RE.exec(String(name || '')); return m ? Number(m[1]) : 0; };
export const isIndexName = (name) => indexTimeOf(name) > 0;
/** Whether the app made a file of this name: nothing else in the folder is ever changed or deleted. */
export const isOurName = (name) => isBlobName(name) || isIndexName(name) || name === README_NAME;

/** What a run says when some files could not go into the files folder (shown beside "Saved"). */
export const NOTE_GONE = 'Some files were no longer on the phone';
export const NOTE_TOO_BIG = 'Files over 100 MB were left out';
export const NOTE_CHANGED = 'Some files changed while the backup was made';
export const NOTE_CLEANUP = 'Clean-up skipped';

export const DAY_MS = 24 * 3600 * 1000;
export const YOUNG_MS = DAY_MS;                    // a file newer than this may belong to a backup still being written
export const GIB = 1024 * 1024 * 1024;
/** One attachment is read whole into memory (as text, then bytes, then locked): 100 MB keeps that well inside what a phone can hold. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const OLD_UNREADABLE_MS = 60 * DAY_MS;      // an unreadable kept backup this old no longer stops the clean-up (see planGc)

/** When a backup file made by this app was written (the phone's own time in its name), or 0 when the name does not say. */
export function backupNameTime(name) {
  const m = /^monthly-expenses-auto-(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})(\d{2})(\d{2}))?/.exec(String(name || ''));
  if (!m) return 0;
  const t = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
  return Number.isFinite(t) ? t : 0;
}

/* ---------- smaller photos (inside the backup only) ---------- */

export const SHRINK_SIDE = 1600;
export const SHRINK_QUALITY = 0.8;
const SHRINK_EXT = /^(jpe?g|heic|heif|webp)$/i;
/** A kind of file that can be a camera photo (PNG screenshots and PDFs are never re-saved). */
export const isShrinkType = (ext) => SHRINK_EXT.test(String(ext || ''));
/** A camera photo longer than 1600 px on its long side is kept smaller in the backup (never the original on the phone). */
export const wantsShrink = ({ on, ext, width, height }) => !!on && SHRINK_EXT.test(String(ext || '')) && Math.max(Number(width) || 0, Number(height) || 0) > SHRINK_SIDE;
/** Keep the smaller picture only when it really is smaller. */
export const keepShrunk = (originalBytes, newBytes) => newBytes > 0 && newBytes < originalBytes * 0.95;

const ALREADY_PACKED = /^(jpe?g|png|webp|heic|heif|gif|zip|mp4|mov|mp3|m4a|aac|docx|xlsx|pptx|7z|rar|gz)$/i;
/** gzip only when it helps: not for pictures and zipped formats; for the rest a 64 KB sample must shrink by 10%. */
export async function chooseGzip(bytes, ext, gzip) {
  if (!gzip || ALREADY_PACKED.test(String(ext || '')) || bytes.length < 1024) return false;
  const sample = bytes.subarray(0, 64 * 1024);
  return (await gzip(sample)).length < sample.length * 0.9;
}

/* ---------- references inside a backup ---------- */

export const REF_PREFIX = '@@file:';
export const refToken = (hash, size) => `${REF_PREFIX}${hash}:${Number(size) || 0}`;
export function parseToken(s) {
  if (typeof s !== 'string' || !s.startsWith(REF_PREFIX)) return null;
  const [hash, size] = s.slice(REF_PREFIX.length).split(':');
  return isHash(hash) ? { hash, size: Number(size) || 0 } : null;
}
/** What a restore puts where the attachment's own base64 used to be, until the file is fetched. */
export const MISSING_URI = '@@missing';

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** After packing: every { base64: '@@file:<hash>:<size>' } becomes { fileHash, fileSize } (no bytes in the backup). */
export function tokensToRefs(value) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (isObj(v)) {
      const t = parseToken(v.base64);
      if (t) { const { base64: _b, ...rest } = v; return { ...rest, fileHash: t.hash, fileSize: t.size }; }
      const o = {};
      for (const k of Object.keys(v)) o[k] = walk(v[k]);
      return o;
    }
    return v;
  };
  return walk(value);
}

/** Before unpacking: every { fileHash, fileSize } gets a placeholder base64 the unpack code already understands. */
export function refsToTokens(value) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (isObj(v)) {
      if (isHash(v.fileHash) && v.base64 === undefined) { const { fileHash, fileSize, ...rest } = v; return { ...rest, base64: refToken(fileHash, fileSize) }; }
      const o = {};
      for (const k of Object.keys(v)) o[k] = walk(v[k]);
      return o;
    }
    return v;
  };
  return walk(value);
}

/** Every attachment a backup refers to: Map hash -> { size, count }. */
export function collectRefs(value) {
  const out = new Map();
  const walk = (v) => {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (!isObj(v)) return;
    if (isHash(v.fileHash)) { const e = out.get(v.fileHash) || { size: Number(v.fileSize) || 0, count: 0 }; e.count++; out.set(v.fileHash, e); }
    for (const k of Object.keys(v)) walk(v[k]);
  };
  walk(value);
  return out;
}

/** The list a backup carries about its files: { v: 1, folder, list: [{ hash, size }] }, or null when it refers to none. */
export function filesSection(refs) {
  const list = [...refs.entries()].map(([hash, e]) => ({ hash, size: e.size }));
  return list.length ? { v: 1, folder: FILES_FOLDER, list } : null;
}

/** The hashes a backup (as opened) refers to: its own list plus any reference found in its records. */
export function hashesOf(backup) {
  const set = new Set(collectRefs(backup?.data || {}).keys());
  for (const f of backup?.files?.list || backup?.data?.files?.list || []) if (isHash(f?.hash)) set.add(f.hash);
  return set;
}

/**
 * From the first few hundred characters of a backup file: does it refer to the files folder? true = yes, false = a backup from
 * before this folder (it holds its own photos and refers to none), null = this does not look like a backup file at all.
 */
export function headRefersToFiles(head) {
  const h = String(head || '').slice(0, 600);
  if (/"kind"\s*:\s*"cloud-backup-file"/.test(h)) return /"files"\s*:\s*1\b/.test(h);
  if (/"kind"\s*:\s*"cloud-backup"/.test(h)) return false;
  if (/^\s*\{\s*"app"\s*:\s*"Monthly_Expenses"/.test(h)) return false;       // a plain (unlocked) backup of long ago
  return null;
}

/** Walks restored records and drops every attachment whose file could not be restored. */
export function dropMissing(value) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.filter((x) => !(isObj(x) && x.uri === MISSING_URI)).map(walk);
    if (isObj(v)) {
      const o = {};
      for (const k of Object.keys(v)) o[k] = isObj(v[k]) && v[k].uri === MISSING_URI ? null : walk(v[k]);
      return o;
    }
    return v;
  };
  return walk(value);
}

/* ---------- what the folder holds, and what to do about it ---------- */

/**
 * Needed attachments against the folder. `present`: Map hash -> { size } (what the folder listing shows); `state.blobs[hash].bytes` is
 * the size the app wrote. { have, missing, damaged }: a file whose size is not the one the app wrote is damaged and is written again.
 */
export function diffNeeded(items, present, state) {
  const have = [], missing = [], damaged = [];
  for (const it of items) {
    const p = present.get(it.hash);
    if (!p) { missing.push(it); continue; }
    const want = state?.blobs?.[it.hash]?.bytes;
    // A size of 0 or none is "not known yet" (Google Drive says 0 for a while after a write), never damage.
    if (want && typeof p.size === 'number' && p.size > 0 && p.size !== want) damaged.push(it);
    else have.push(it);
  }
  return { have, missing, damaged };
}

/**
 * Which files in the folder to delete after a backup. NEVER on uncertainty:
 *  - every kept backup must have been read (`hashes` a Set; null = could not be read), and there must be at least one;
 *  - only the app's own blob names are looked at;
 *  - a file younger than a day is kept (a backup may be writing it); when its age is unknown it is noted now (markSeen) and is
 *    deleted only on a run more than a day later.
 * Returns { remove: [{ hash, name, uri }], markSeen: [hash], clearSeen: [hash], skipped: '' | reason }.
 */
export function planGc({ present, kept, inFlight = new Set(), state, now = Date.now(), minAgeMs = YOUNG_MS }) {
  const none = { remove: [], markSeen: [], clearSeen: [] };
  if (!kept || !kept.length) return { ...none, skipped: 'There is no backup file to compare with.' };
  // An unreadable backup stops the clean-up, unless it is wrongly locked (no key we have opens it: `ignorable`) AND older than 60 days
  // AND at least one other kept backup was read: its files are then judged by the backups we CAN read, and a file any of those refers
  // to is never removed.
  const readable = kept.filter((k) => k.hashes instanceof Set);
  const unreadable = kept.filter((k) => !(k.hashes instanceof Set) && !(k.ignorable && now - (Number(k.at) || now) >= OLD_UNREADABLE_MS));
  if (unreadable.length) return { ...none, skipped: `A backup file could not be read (${unreadable.map((k) => k.name).join(', ').slice(0, 120)}).` };
  if (!readable.length) return { ...none, skipped: 'No kept backup file could be read.' };
  const referenced = new Set(inFlight);
  for (const k of readable) for (const h of k.hashes) referenced.add(h);
  const remove = [], markSeen = [], clearSeen = [];
  for (const [hash, f] of present) {
    if (referenced.has(hash)) { if (state?.seen?.[hash]) clearSeen.push(hash); continue; }
    const at = Math.max(Number(state?.blobs?.[hash]?.at) || 0, Number(f.at) || 0, Number(state?.seen?.[hash]) || 0);
    if (!at) { markSeen.push(hash); continue; }
    if (now - at >= minAgeMs) remove.push({ hash, name: f.name, uri: f.uri });
  }
  return { remove, markSeen, clearSeen, skipped: '' };
}

/** The locked index's contents, made safe. */
export function cleanIndex(raw) {
  const r = isObj(raw) ? raw : {};
  const blobs = {}, seen = {};
  for (const [h, b] of Object.entries(isObj(r.blobs) ? r.blobs : {})) if (isHash(h) && isObj(b)) blobs[h] = { bytes: Number(b.bytes) || 0, at: Number(b.at) || 0 };
  for (const [h, t] of Object.entries(isObj(r.seen) ? r.seen : {})) if (isHash(h) && Number(t) > 0) seen[h] = Number(t);
  return { kind: 'files-index', v: 1, salt: typeof r.salt === 'string' ? r.salt : '', blobs, seen };
}

/* ---------- restore: what could not come back, in plain words ---------- */

export const REASONS = ['missing', 'damaged'];
/** Tally of a restore: { total, restored, missing, damaged }. `problems` = [{ hash, reason }]. */
export function restoreSummary(total, restored, problems) {
  const n = (r) => problems.filter((p) => p.reason === r).length;
  return { total, restored, missing: n('missing'), damaged: n('damaged') };
}

/* ---------- the locked file ---------- */

const MAGIC = utf8('MPTFILE1');
const HEAD = 8 + 1 + 16 + 4 + 32;
const MIN_ITER = 10000;
const MAX_ITER = 2000000;
const aadOf = (hash, flags, stored, iterations) => utf8(`MPT-FILES-V1|${hash}|${flags}|${stored}|${iterations}`);

const hexToBytes = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)));
const bytesToHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/**
 * One attachment as a locked file: header (magic, flags, salt, rounds, hash of the stored bytes) then AES-256-GCM of the (maybe gzipped)
 * bytes, with the name hash, flags and stored hash authenticated - so a file cannot be swapped for another, or changed, unnoticed.
 * `deps`: { aes, randomBytes, gzip, sha256Hex(bytes) -> hex, key(passphrase, salt, iterations), iterations }.
 * `o`: { bytes, hash (the file's identity, of the ORIGINAL bytes), ext, shrunk, salt, passphrase }.
 */
export async function sealBlob(o, deps) {
  const { bytes, hash, ext = '', shrunk = false, salt, passphrase } = o;
  const stored = await deps.sha256Hex(bytes);
  if (!shrunk && stored !== hash) throw new BlobError('changed', 'The file changed while the backup was being made. Try again.');
  let body = bytes;
  let flags = shrunk ? 2 : 0;
  if (await chooseGzip(bytes, ext, deps.gzip)) {
    const z = await deps.gzip(bytes);
    if (z.length < bytes.length * 0.95) { body = z; flags |= 1; }
  }
  const iterations = deps.iterations || 200000;
  const key = await deps.key(passphrase, salt, iterations);
  const sealed = await deps.aes.seal(key, body, aadOf(hash, flags, stored, iterations));
  if (HEAD + sealed.length > GIB) throw new Error('This file is larger than 1 GB once locked, so it cannot be kept in the backup files folder.');
  const out = new Uint8Array(HEAD + sealed.length);
  out.set(MAGIC, 0);
  out[8] = flags;
  out.set(salt, 9);
  new DataView(out.buffer).setUint32(25, iterations);
  out.set(hexToBytes(stored), 29);
  out.set(sealed, HEAD);
  return out;
}

export class BlobError extends Error {
  constructor(reason, message) { super(message); this.reason = reason; }
}

/**
 * Opens a locked file made by sealBlob and CHECKS it: the lock (a changed file fails it), the name hash, and the hash of the bytes.
 * Returns { bytes, shrunk }. Throws BlobError('damaged', ...) when the file was changed, cut short or locked with another key.
 */
export async function openBlob(file, hash, passphrases, deps) {
  if (!file || file.length < HEAD + 28 || !MAGIC.every((b, i) => file[i] === b)) throw new BlobError('damaged', 'not a files-folder file, or cut short');
  const flags = file[8];
  const salt = file.subarray(9, 25);
  const iterations = new DataView(file.buffer, file.byteOffset, file.byteLength).getUint32(25);
  if (iterations < MIN_ITER || iterations > MAX_ITER) throw new BlobError('damaged', 'unreadable header');
  const stored = bytesToHex(file.subarray(29, HEAD));
  const shrunk = (flags & 2) !== 0;
  if (!shrunk && stored !== hash) throw new BlobError('damaged', 'the name and the contents do not match');
  const aad = aadOf(hash, flags, stored, iterations);
  let plain = null;
  for (const p of [...new Set((passphrases || []).filter(Boolean))]) {
    try { plain = await deps.aes.open(await deps.key(p, salt, iterations), file.subarray(HEAD), aad); break; } catch { /* the next key */ }
  }
  if (!plain) throw new BlobError('damaged', 'changed, or locked with another key');
  const bytes = flags & 1 ? deps.gunzip(plain) : plain;
  if ((await deps.sha256Hex(bytes)) !== stored) throw new BlobError('damaged', 'the contents do not match their fingerprint');
  return { bytes, shrunk };
}
