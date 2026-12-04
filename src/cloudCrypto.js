import { pbkdf2Sha256, sha256, utf8, fromUtf8, toBase64, fromBase64, LEGACY_KDF_ITERATIONS as KDF_ITERATIONS, LEGACY_MIN_PASSPHRASE as MIN_PASSPHRASE, checkLegacyPassphrase as checkPassphrase } from './vaultCrypto';
import { quiet } from './errorLog';
import { splitBlobs, assemble, joinBlobs, PART_CHARS } from './blobSplit';
import { base64InSlices, breathe } from './sliceWork';

/**
 * Seals a whole backup for the cloud: gzip, then AES-256-GCM with a key made from the user's own passphrase
 * (PBKDF2-HMAC-SHA256, random salt). Whoever stores the file - including the app's owner, whose Google Drive it goes
 * to - sees only random-looking text. A wrong passphrase or any change fails the GCM check.
 * `deps`: { aes: { seal(key, plain, aad), open(key, combined, aad) }, randomBytes(n), gzip(bytes), gunzip(bytes), iterations?, now? }
 * so this file runs under node in the tests; src/cloudBackup.js passes the phone's.
 */
const CLOUD_KIND = 'cloud-backup';
const CLOUD_VERSION = 1;
const SALT_BYTES = 16;
const MIN_ITER = 10000;
const MAX_ITER = 2000000;
const aadFor = (iterations) => utf8(`MPT-CLOUD-V1|PBKDF2-SHA256|${iterations}`);
export { checkPassphrase, MIN_PASSPHRASE };

// A backup can be megabytes: the phone's own text encoder avoids building a million-item JS array (the vault's
// utf8() is fine for a short login list, not for this). Falls back where there is none.
const encode = (str) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(str) : utf8(str));
const decode = (bytes) => (typeof TextDecoder !== 'undefined' ? new TextDecoder().decode(bytes) : fromUtf8(bytes));

/**
 * The slow part of a backup is making the key from the passphrase (PBKDF2, 200,000 rounds in JavaScript). Each run used to make
 * it three times (the phone file, the cloud copy, and again to check the cloud copy). Keys are now remembered in memory for
 * a while (never written anywhere), keyed by a fingerprint of the passphrase, so the same salt and rounds are made once.
 * Sealing also reuses one random salt for that time: every part still has its own random IV and its place in its authenticated data.
 */
const KEY_MEMO_MS = 20 * 60 * 1000;
const memoKeys = new Map();      // `${passFp}|${saltB64}|${iterations}` -> { key, at }
let sealing = null;              // { fp, iterations, salt, at }
const fpOf = (passphrase) => toBase64(sha256(utf8(String(passphrase ?? ''))));
const fresh = (at) => Date.now() - at < KEY_MEMO_MS;
async function deriveKey(passphrase, salt, iterations, onProgress) {
  const id = `${fpOf(passphrase)}|${toBase64(salt)}|${iterations}`;
  const hit = memoKeys.get(id);
  if (hit && fresh(hit.at)) { onProgress?.(1); return hit.key; }
  const key = await pbkdf2Sha256(passphraseBytes(passphrase), salt, iterations, onProgress);
  for (const [k, v] of memoKeys) if (!fresh(v.at)) memoKeys.delete(k);
  if (memoKeys.size >= 4) memoKeys.delete(memoKeys.keys().next().value);
  memoKeys.set(id, { key, at: Date.now() });
  return key;
}

const passphraseBytes = (p) => { let s = String(p ?? ''); try { s = s.normalize('NFC'); } catch { /* as typed */ } return utf8(s); };

export async function sealBackup(backup, passphrase, deps, onProgress) {
  const problem = checkPassphrase(passphrase);
  if (problem) throw new Error(problem);
  const iterations = deps.iterations || KDF_ITERATIONS;
  const salt = deps.randomBytes(SALT_BYTES);
  const key = await pbkdf2Sha256(passphraseBytes(passphrase), salt, iterations, onProgress);
  const packed = await deps.gzip(encode(JSON.stringify(backup)));
  const sealed = await deps.aes.seal(key, packed, aadFor(iterations));
  return JSON.stringify({
    app: 'Monthly_Expenses', kind: CLOUD_KIND, version: CLOUD_VERSION,
    note: 'Encrypted with the owner\'s passphrase. Without it this file cannot be read.',
    kdf: { name: 'PBKDF2-HMAC-SHA256', iterations, salt: toBase64(salt) }, cipher: 'AES-256-GCM', compression: 'gzip',
    data: toBase64(sealed),
  });
}

/** `text` is the file's text, or the file already read (a part inside a backup file, below). */
export function readCloudHeader(text, versions = [CLOUD_VERSION]) {
  let file;
  try { file = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { quiet('cloudCrypto')(e); throw new Error('This is not a Monthly Expenses cloud backup'); }
  if (!file || file.app !== 'Monthly_Expenses' || file.kind !== CLOUD_KIND || !file.kdf || typeof file.data !== 'string') throw new Error('This is not a Monthly Expenses cloud backup');
  if (!versions.includes(file.version)) throw new Error('This backup was made by a newer version of the app. Update the app and try again');
  const iterations = Number(file.kdf.iterations);
  if (file.kdf.name !== 'PBKDF2-HMAC-SHA256' || file.cipher !== 'AES-256-GCM' || !Number.isInteger(iterations) || iterations < MIN_ITER || iterations > MAX_ITER) throw new Error('This backup uses settings this app does not support');
  return { file, iterations };
}

export async function openBackup(text, passphrase, deps, onProgress) {
  const { file, iterations } = readCloudHeader(text);
  const salt = fromBase64(file.kdf.salt || '');
  if (salt.length < 8) throw new Error('This is not a Monthly Expenses cloud backup');
  const key = await pbkdf2Sha256(passphraseBytes(passphrase), salt, iterations, onProgress);
  let packed;
  try { packed = await deps.aes.open(key, fromBase64(file.data), aadFor(iterations)); } catch (e) { quiet('cloudCrypto')(e); throw new Error('Wrong passphrase, or the backup is damaged'); }
  try { return JSON.parse(decode(deps.gunzip(packed))); } catch (e) { quiet('cloudCrypto')(e); throw new Error('The backup opened but its contents are unreadable'); }
}

/* ---------- a backup in several parts ---------- */

const CLOUD_PARTS_VERSION = 2;
const aadParts = (iterations, set, part, parts) => utf8(`MPT-CLOUD-V2|PBKDF2-SHA256|${iterations}|${set}|${part}|${parts}`);

/**
 * Seals a list of part objects (part 0 is the core, the rest carry the embedded files). One salt and one key for the
 * whole set (the slow key-making happens once), a fresh random IV for every part, and the part's place is
 * authenticated, so parts cannot be swapped, dropped or reordered unnoticed. Returns the text of each part.
 */
export async function sealParts(partObjs, passphrase, deps, set, onProgress) {
  const sealer = await partSealer(passphrase, deps, set, partObjs.length, (f) => onProgress?.(f * 0.3));
  const out = [];
  for (let i = 0; i < partObjs.length; i++) {
    out.push(await sealer.seal(i, partObjs[i]));
    onProgress?.(0.3 + (0.7 * (i + 1)) / partObjs.length);
  }
  return out;
}

/**
 * The key made once for a set of `parts` parts; seal(i, obj) then seals part i on its own (the gzip and AES buffers are
 * that one part's), so a caller can seal, send or write, and let go of each part in turn.
 */
async function partSealer(passphrase, deps, set, parts, onProgress) {
  const problem = checkPassphrase(passphrase);
  if (problem) throw new Error(problem);
  const iterations = deps.iterations || KDF_ITERATIONS;
  const fp = fpOf(passphrase);
  if (!(sealing && sealing.fp === fp && sealing.iterations === iterations && fresh(sealing.at))) sealing = { fp, iterations, salt: deps.randomBytes(SALT_BYTES), at: Date.now() };
  const salt = sealing.salt;
  const key = await deriveKey(passphrase, salt, iterations, onProgress);
  return {
    // deps.gzip may work in slices (the phone's does, src/sliceWork.js) and the base64 is made in slices, with a
    // breath between the steps: a 5 MB part no longer holds the screen frozen while the backup runs.
    async seal(i, obj) {
      const plain = encode(JSON.stringify(obj));
      await breathe();
      const packed = await deps.gzip(plain);
      const sealed = await deps.aes.seal(key, packed, aadParts(iterations, set, i, parts));
      const data = await base64InSlices(sealed);
      return JSON.stringify({
        app: 'Monthly_Expenses', kind: CLOUD_KIND, version: CLOUD_PARTS_VERSION, set, part: i, parts,
        note: 'Encrypted with the owner\'s passphrase. Without it this file cannot be read.',
        kdf: { name: 'PBKDF2-HMAC-SHA256', iterations, salt: toBase64(salt) }, cipher: 'AES-256-GCM', compression: 'gzip',
        data,
      });
    },
  };
}

/** Opens every part of a set (any order) with the passphrase; returns the part objects in order. Throws plain-English errors. */
export async function openParts(texts, passphrase, deps, onProgress) {
  const files = texts.map((t) => {
    const { file, iterations } = readCloudHeader(t, [CLOUD_PARTS_VERSION]);
    return { file, iterations };
  });
  const parts = files[0]?.file.parts;
  if (!files.length || files.some((f) => f.file.parts !== parts || f.file.set !== files[0].file.set) || files.length !== parts) throw new Error('The backup is incomplete');
  const keys = new Map();
  const out = new Array(parts);
  for (const { file, iterations } of files) {
    const salt = fromBase64(file.kdf.salt || '');
    if (salt.length < 8) throw new Error('This is not a Monthly Expenses cloud backup');
    const id = `${file.kdf.salt}|${iterations}`;
    if (!keys.has(id)) keys.set(id, await deriveKey(passphrase, salt, iterations, (f) => onProgress?.(f * 0.3)));
    let packed;
    try { packed = await deps.aes.open(keys.get(id), fromBase64(file.data), aadParts(iterations, file.set, file.part, file.parts)); }
    catch (e) { quiet('cloudCrypto')(e); throw new Error('Wrong passphrase, or the backup is damaged'); }
    try { out[file.part] = JSON.parse(decode(deps.gunzip(packed))); } catch (e) { quiet('cloudCrypto')(e); throw new Error('The backup opened but its contents are unreadable'); }
    onProgress?.(0.3 + (0.7 * (file.part + 1)) / parts);
  }
  for (let i = 0; i < parts; i++) if (!out[i]) throw new Error('The backup is incomplete');
  return out;
}

/**
 * The key for one attachment file in the backup files folder (src/backupFilesCore.js): made once per passphrase and salt and
 * remembered in memory like the backup's own, so a folder of many files costs one slow key-making, not one for each.
 */
export function fileKey(passphrase, salt, iterations, onProgress) {
  const problem = checkPassphrase(passphrase);
  if (problem) throw new Error(problem);
  return deriveKey(passphrase, salt, iterations, onProgress);
}

/** Opens ONE part of a set (for the check after an upload: part 0 holds all the records). Returns the part object. */
export async function openOnePart(text, passphrase, deps) {
  const { file, iterations } = readCloudHeader(text, [CLOUD_PARTS_VERSION]);
  const salt = fromBase64(file.kdf.salt || '');
  if (salt.length < 8) throw new Error('This is not a Monthly Expenses cloud backup');
  const key = await deriveKey(passphrase, salt, iterations);
  let packed;
  try { packed = await deps.aes.open(key, fromBase64(file.data), aadParts(iterations, file.set, file.part, file.parts)); }
  catch (e) { quiet('cloudCrypto')(e); throw new Error('Wrong passphrase, or the backup is damaged'); }
  return JSON.parse(decode(deps.gunzip(packed)));
}

/* ---------- a whole backup as ONE file, sealed part by part (the phone folder, Google Drive and Export) ---------- */

const CLOUD_FILE_KIND = 'cloud-backup-file';
const CLOUD_FILE_VERSION = 2;

/**
 * Where each part's pieces of the big files come from, without copying them yet: [[{ b, id, n, of, start, end }]], packed
 * exactly as blobSplit's planParts packs them. A part's pieces are cut only when that part is sealed.
 */
export function pieceRefs(blobs, limit = PART_CHARS) {
  const parts = [];
  let cur = [];
  let size = 0;
  blobs.forEach((bl, b) => {
    const len = bl.data.length;
    const of = Math.max(1, Math.ceil(len / limit));
    for (let n = 0; n < of; n++) {
      const start = n * limit, end = Math.min(len, (n + 1) * limit);
      if (size + (end - start) > limit && cur.length) { parts.push(cur); cur = []; size = 0; }
      cur.push({ b, id: bl.id, n, of, start, end });
      size += end - start;
    }
  });
  if (cur.length) parts.push(cur);
  return parts;
}

const hex = (bytes) => Array.from(bytes, (x) => (x & 0xff).toString(16).padStart(2, '0')).join('');

/** One backup file holds at most this much sealed text (1 GiB); a bigger backup continues in more files (volumes). */
export const VOLUME_BYTES = 1024 * 1024 * 1024;
const TAIL_ROOM = 80;      // room kept at the end of a volume for its closing text (`],"volume":n,"volumes":n}`)

/**
 * Seals a whole backup as one file of parts and hands its text to `write(chunk, volume)` in order, one sealed part at a time:
 * the records first, then the parts carrying the embedded photos, PDFs and scans. For a backup that fits in a volume the chunks
 * joined are one JSON file { app, kind: 'cloud-backup-file', version: 2, set, count, parts: [sealed part, ...] }, each part
 * sealed as for the cloud (its place in the set is authenticated). Memory used is about one part, not the whole backup.
 *
 * `opts.filesRef`: the backup lists its photos and PDFs by fingerprint (they are in the backup files folder, not in this file); the file's
 * head then says `"files":1` in plain sight, so the app can tell without opening it which backups refer to files.
 *
 * VOLUMES: when the next sealed part would take the file past `opts.volumeBytes` (default VOLUME_BYTES, 1 GiB), that file is
 * left as it is (parts are never split) and the next part starts volume 2, and so on; `volume` (1, 2, ...) is passed as the
 * second argument so the caller writes each volume to its own file. How many volumes there are is known only at the end, so
 * each volume's closing text - `],"volume":n,"volumes":V}` - is written last, in order (the caller appends it to the files it
 * already made). A one-volume backup ends `]}` and is byte-for-byte the file older versions made. Each volume is a valid JSON
 * file on its own; openBackupFiles puts them back together. Pass `volumeBytes: Infinity` to never split (Google Drive, Export).
 * Nothing readable is added: a volume carries only the random set id, the counts and its place.
 */
export async function sealBackupFile(backup, passphrase, deps, write, onProgress, opts = {}) {
  const limit = opts.volumeBytes || VOLUME_BYTES;
  const { core, blobs } = splitBlobs(backup);
  const plan = pieceRefs(blobs);
  const count = plan.length + 1;
  const set = hex(deps.randomBytes(8));
  const sealer = await partSealer(passphrase, deps, set, count, (f) => onProgress?.(f * 0.3));
  const head = (v) => `{"app":"Monthly_Expenses","kind":"${CLOUD_FILE_KIND}","version":${CLOUD_FILE_VERSION},"set":"${set}","count":${count},`
    + (opts.filesRef ? '"files":1,' : '') + (v > 1 ? `"volume":${v},` : '') + '"note":"Encrypted with the owner\'s passphrase. Without it this file cannot be read.","parts":[';
  let volume = 1;
  let size = 0;            // text written to the current volume
  let inVolume = 0;        // parts in the current volume
  const emit = async (sealed) => {
    const lead = inVolume ? ',' : '';
    if (inVolume && size + lead.length + sealed.length + TAIL_ROOM > limit) {   // would not fit: this volume is complete
      volume++; size = 0; inVolume = 0;
    }
    if (!inVolume) { const h = head(volume); await write(h, volume); size = h.length; }
    const chunk = `${inVolume ? ',' : ''}${sealed}`;
    await write(chunk, volume);
    size += chunk.length; inVolume++;
  };
  await emit(await sealer.seal(0, { kind: 'core', data: core }));
  for (let i = 0; i < plan.length; i++) {
    const pieces = plan[i].map((r) => ({ id: r.id, n: r.n, of: r.of, data: blobs[r.b].data.slice(r.start, r.end) }));
    await emit(await sealer.seal(i + 1, { kind: 'blobs', pieces }));
    onProgress?.(0.3 + (0.7 * (i + 2)) / count);
  }
  if (volume === 1) await write(']}', 1);
  else for (let v = 1; v <= volume; v++) await write(`],"volume":${v},"volumes":${volume}}`, v);
  onProgress?.(1);
}

/** Whether `file` (already read) is a backup file of parts. */
export const isBackupFile = (file) => !!file && typeof file === 'object' && file.app === 'Monthly_Expenses' && file.kind === CLOUD_FILE_KIND;

const volumeError = (message, extra) => Object.assign(new Error(message), extra || {});
const NOT_FILE = 'This is not a Monthly Expenses backup file';

/**
 * Opens a backup made of one file or of several volumes (each the text of a file, or already parsed), in any order, with the
 * passphrase; returns the whole backup. Checks the files before the slow key-making and says in plain English what is wrong:
 * not a backup file, files from different backups, the same volume twice, volumes missing (the error then has `missingVolumes`
 * [2, 3] and `volumes` so the screen can name the files to pick), a wrong passphrase, a damaged part.
 */
export async function openBackupFiles(texts, passphrase, deps, onProgress) {
  const list = (Array.isArray(texts) ? texts : [texts]).map((t) => {
    let file;
    try { file = typeof t === 'string' ? JSON.parse(t) : t; } catch (e) { quiet('cloudCrypto')(e); throw new Error(NOT_FILE); }
    if (!isBackupFile(file) || !Array.isArray(file.parts)) throw new Error(NOT_FILE);
    if (file.version !== CLOUD_FILE_VERSION) throw new Error('This backup was made by a newer version of the app. Update the app and try again');
    return file;
  });
  if (!list.length) throw new Error(NOT_FILE);
  const volumes = Number(list[0].volumes) || 1;
  if (list.some((f) => f.set !== list[0].set || f.count !== list[0].count || (Number(f.volumes) || 1) !== volumes)) throw volumeError('These files are from different backups. Pick only the files of one backup');
  const seen = new Set();
  for (const f of list) {
    const v = Number(f.volume) || 1;
    if (!Number.isInteger(v) || v < 1 || v > volumes) throw new Error('The backup is damaged');
    if (seen.has(v)) throw volumeError('The same backup file was picked twice. Pick each file of the backup once', { duplicateVolume: v });
    seen.add(v);
  }
  const missingVolumes = [];
  for (let v = 1; v <= volumes; v++) if (!seen.has(v)) missingVolumes.push(v);
  if (missingVolumes.length) throw volumeError(`This backup has ${volumes} files. Also pick file ${missingVolumes.join(' and ')}`, { missingVolumes, volumes });
  const ordered = list.sort((a, b) => (Number(a.volume) || 1) - (Number(b.volume) || 1));
  const parts = await openParts(ordered.flatMap((f) => f.parts), passphrase, deps, onProgress);
  if (parts[0]?.kind !== 'core') throw new Error('The backup is incomplete');
  return joinBlobs(parts[0].data, assemble(parts.slice(1).map((p) => p.pieces || [])));
}

/** Opens a backup file of parts (its text, or the file already read) with the passphrase; returns the whole backup. */
export const openBackupFile = (text, passphrase, deps, onProgress) => openBackupFiles([text], passphrase, deps, onProgress);
