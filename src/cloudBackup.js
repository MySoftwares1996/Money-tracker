import * as SecureStore from 'expo-secure-store';
import { quiet } from './errorLog';
import { ungzip } from 'pako';
import { gzipInSlices } from './sliceWork';
import { nativeAes } from './vaultAes';
import { getRandomBytes } from './secureRandom';
import { openParts, openBackup, sealBackupFile, openBackupFiles, isBackupFile, VOLUME_BYTES } from './cloudCrypto';
import { NEED_PASSPHRASE, isSealedBackup } from './backup';

/** Said when a backup file starts right but stops before its end. */
export const BACKUP_CUT_SHORT = 'This backup is incomplete: it stops before its end (the download or copy was cut short). Try again, or choose an older backup.';
import { assemble, joinBlobs } from './blobSplit';
import { post, accountsEnabled } from './userSheet';

/**
 * The account key and secret, and the opening of backups. Backups are saved only in folders the person chooses (on the phone,
 * or in their own Google Drive); the app no longer uploads backups to the app owner's cloud. What stays is READ-ONLY: listing,
 * downloading and opening the cloud backups made by earlier versions, so none is stranded. The account secret (given by the
 * owner's script after the email check) and the key live only in the phone's secure store; neither is ever part of a backup file.
 */
const SECRET_KEY = 'MPT_ACCT_SECRET';
const PASS_KEY = 'MPT_CLOUD_PASS';

const deps = () => ({
  aes: nativeAes, randomBytes: getRandomBytes,
  gzip: (bytes) => gzipInSlices(bytes), gunzip: (bytes) => ungzip(bytes),   // in slices: a big backup never freezes the screen
});

const get = async (k) => { try { return (await SecureStore.getItemAsync(k)) || ''; } catch (e) { quiet('cloudBackup')(e); return ''; } };
const set = (k, v) => SecureStore.setItemAsync(k, String(v));

export const getSecret = () => get(SECRET_KEY);
/** A new account secret (handed out at every email check). */
export async function saveSecret(s) {
  if (!s) return;
  await set(SECRET_KEY, s);
}
/**
 * The key backups are locked with. There is no passphrase to remember: it is the account's key (msgKey), which the
 * owner's script hands to this phone after the email check, the same one every time, so a new phone that verifies the same
 * email can open the backups. A passphrase set in an earlier version still opens the backups made with it (getPassphrases).
 */
export const getPassphrase = async () => (await get(MSG_KEY)) || (await get(PASS_KEY));
/** Every key an existing backup may be locked with, newest first: the account key, then an older passphrase kept on this phone. */
export const getPassphrases = async () => [await get(MSG_KEY), await get(PASS_KEY)].filter((p, i, a) => p && a.indexOf(p) === i);
export const hasPassphrase = async () => !!(await getPassphrase());
export const hasSecret = async () => !!(await getSecret());
/**
 * The account's key (the script's "msgKey", kept under its old name MPT_MSG_KEY: it was first made for Messages): it stays
 * the same when the account secret is renewed, so backups locked with it open on any phone that verifies the same email.
 */
const MSG_KEY = 'MPT_MSG_KEY';
const OLD_MSG_KEY = 'MPT_MSG_KEY_OLD';      // the removed Messages tool's previous key: only ever deleted now
export async function saveMsgKey(k) {
  if (!k) return;
  await set(MSG_KEY, k);
}

/**
 * One whole backup as a single file locked with the passphrase (the phone folder, Google Drive and Export), and opening one.
 * No passphrase: refused, so no readable copy of the data is ever written. The file is sealed part by part
 * (cloudCrypto sealBackupFile): with `write(chunk)` each sealed part is handed over as soon as it is made and nothing is
 * returned, so a big backup is never held as one sealed text; without it the text is returned whole (Google Drive needs it so).
 */
export async function sealWhole(backup, write, onProgress, opts = {}) {
  const pass = await getPassphrase();
  if (!pass) throw new Error(NEED_PASSPHRASE);
  // `write(chunk, volume)`: a backup past opts.volumeBytes (VOLUME_BYTES, 1 GiB) goes on in the next volume; the caller makes one
  // file per volume. Without `write` the text is one piece (never split).
  if (write) { await sealBackupFile(backup, pass, deps(), write, onProgress, opts); return null; }
  const chunks = [];
  await sealBackupFile(backup, pass, deps(), (c) => { chunks.push(c); }, undefined, { volumeBytes: Infinity });
  return chunks.join('');
}
export { VOLUME_BYTES };
/**
 * Opens a backup file: one sealed in parts (this version), or in one piece (before it). `text` may be an array of texts: the
 * files of a backup made of several volumes (a one-file array is the same as the file).
 */
export async function openWhole(text, passphrase) {
  const texts = Array.isArray(text) ? text : [text];
  let file = null;
  try { file = JSON.parse(texts[0]); } catch {
    // It starts like a backup but does not read to the end: cut short (a download stopped part-way, or a copy still being made).
    if (isSealedBackup(texts[0])) { const e = new Error(BACKUP_CUT_SHORT); e.cutShort = true; quiet('cloudBackup')(e); throw e; }
  }
  if (isBackupFile(file)) return openBackupFiles(texts, passphrase, deps());
  return openBackup(texts[0], passphrase, deps());
}


/**
 * Delete my account: the account on the owner's script first (details, backups, keys, tool settings) - when that fails
 * nothing has changed and it can simply be tried again; then this phone's account keys and its saved tool access. The
 * backup passphrase stays: it still opens backup files kept on the phone or in Google Drive.
 * Returns { ok: true }. Throws a plain-English error when the account itself was not deleted.
 */
export async function deleteAccount(profile) {
  const email = String(profile?.email || '').trim().toLowerCase();
  const secret = await getSecret();
  if (!accountsEnabled() || !email || !secret) throw new Error('This phone is not signed in to an account.');
  const r = await post(await asking(email, { action: 'deleteAccount' }));
  if (!r.ok) throw new Error(r.error === 'Unauthorised' ? 'This phone is no longer signed in to the account.' : r.error === 'Unknown action' ? 'The app owner has not updated the Google script yet.' : 'Check your connection and try again.');
  for (const k of [SECRET_KEY, MSG_KEY, OLD_MSG_KEY]) await SecureStore.deleteItemAsync(k).catch(quiet('cloudBackup'));
  try { await require('./accessStore').clearAccess(); } catch (e) { quiet('cloudBackup')(e); }
  return { ok: true };
}

/** The request body with who is asking: the verified email and the account secret. */
async function asking(email, extra) {
  return { email: String(email || '').trim().toLowerCase(), secret: await getSecret(), ...extra };
}

/** Sends a problem report or suggestion to the owner's sheet (signed in with the account secret). */
export async function sendReport(email, kind, text) {
  const r = await post(await asking(email, { action: 'report', kind, text }));
  if (!r.ok) throw new Error(friendly(r.error));
  return true;
}

/** The backups saved for this account, newest first: [{ name (the set), parts, size, at }]. */
export async function listCloud(email) {
  const r = await post(await asking(email, { action: 'backupList' }));
  if (!r.ok) throw new Error(friendly(r.error));
  return Array.isArray(r.files) ? r.files : [];
}

/** Downloads every part of one backup and opens it with the passphrase; returns the whole backup object. */
export async function downloadCloud(email, file, passphrases, onProgress) {
  const set = typeof file === 'string' ? file : file.name;
  const total = (typeof file === 'object' && file.parts) || 1;
  const texts = [];
  for (let i = 0; i < total; i++) {
    const r = await post(await asking(email, { action: 'backupGet', set, part: i }));
    if (!r.ok) throw new Error(friendly(r.error));
    texts.push(r.data);
    onProgress?.(0.4 * ((i + 1) / total));
  }
  // An older backup is a single file in the first format.
  let first;
  try { first = JSON.parse(texts[0]); } catch (e) { quiet('cloudBackup')(e); throw new Error('This is not a Monthly Expenses cloud backup'); }
  const keys = (Array.isArray(passphrases) ? passphrases : [passphrases]).filter(Boolean);
  let parts = null;
  for (let k = 0; k < keys.length && !parts; k++) {
    try {
      if (first?.version === 1) return await openBackup(texts[0], keys[k], deps());
      parts = await openParts(texts, keys[k], deps(), (f) => onProgress?.(0.4 + f * 0.6));
    } catch (e) { if (!/Wrong passphrase/.test(String(e?.message)) || k === keys.length - 1) throw e; }
  }
  if (!parts) throw new Error('Wrong passphrase, or the backup is damaged');
  const map = assemble(parts.slice(1).map((p) => p.pieces || []));
  return joinBlobs(parts[0].data, map);
}

const friendly = (e) => ({
  Unauthorised: 'This phone is not signed in to your account. Verify your email again in the app.',
    'Empty report': 'There is nothing to send yet.',
  'Backup not found': 'That backup is no longer in the cloud.',
}[e] || e || 'Could not reach the saved cloud backups. Try again.');
