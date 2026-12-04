import * as FileSystem from 'expo-file-system/legacy';
import { quiet } from './errorLog';
import { sealLogins, openLogins, mergeLogins, sealBackup, openBackup, KDF_ITERATIONS } from './vaultCrypto';
import { backupSecret, validRecoveryKey } from './securityCore';
import { refToken, parseToken } from './backupFilesCore';

// The phone-only modules are loaded when first needed, so this file also loads (and is tested) without a phone.
const vaultStore = () => require('./vault');
const getPassphrase = () => require('./cloudBackup').getPassphrase();

/**
 * What a backup carries besides the app's records and attached files, so EVERY backup (the phone folder, Google
 * Drive, a file you share) is the whole app:
 *   - the Scanner's PDFs (the "scans" folder), embedded as base64;
 *   - the saved logins (Password Manager) and the saved cards (Cards), as part of the backup itself (packSecrets). Every backup
 *     file is locked as a whole with the account key (cloudBackup sealWhole), so they are never written in the clear, and a new
 *     phone that verifies the same email gets them back with the rest: no separate passphrase or recovery key.
 * The Fs / vault parameters let the tests run without a phone.
 */
export const SCAN_DIR = (FileSystem.documentDirectory || FileSystem.cacheDirectory) + 'scans/';
const isPdf = (n) => /\.pdf$/i.test(n);
/** A folder that was never made (no scans or photos yet) is normal, not a problem to log. */
export const missingFolder = (e) => /doesn't exist|does not exist|isn't a directory|not a directory|ENOENT/i.test(String(e?.message || e));

/**
 * The Scanner PDFs as { files: [{ name, base64 }] }, or null when there are none. With `stage` ({ stage(uri) -> { hash, size } | null })
 * a PDF is not read here: it is named by its fingerprint (the backup files folder keeps the file).
 */
export async function packScans(fs = FileSystem, dir = SCAN_DIR, stage = null) {
  let names = [];
  try { names = (await fs.readDirectoryAsync(dir)).filter(isPdf); } catch (e) { if (!missingFolder(e)) quiet('appExtras')(e); return null; }
  const files = [];
  for (const name of names) {
    try {
      if (stage) { const r = await stage.stage(dir + name); if (r) files.push({ name, base64: refToken(r.hash, r.size) }); }
      else files.push({ name, base64: await fs.readAsStringAsync(dir + name, { encoding: 'base64' }) });
    } catch { /* an unreadable file is left out, not the whole backup */ }
  }
  return files.length ? { files } : null;
}

/**
 * Writes the backup's scans back. A scan with the same name as one already here is kept as it is. Returns { written, kept, missing }.
 * A scan named by its fingerprint is fetched with `resolve(hash)` -> { base64 } or null (counted in `missing`).
 */
export async function unpackScans(scans, fs = FileSystem, dir = SCAN_DIR, resolve = null) {
  const list = Array.isArray(scans?.files) ? scans.files : [];
  if (!list.length) return { written: 0, kept: 0, missing: 0 };
  try { await fs.makeDirectoryAsync(dir, { intermediates: true }); } catch { /* already there */ }
  let have = [];
  try { have = await fs.readDirectoryAsync(dir); } catch (e) { if (!missingFolder(e)) quiet('appExtras')(e); have = []; }
  const taken = new Set(have);
  let written = 0; let kept = 0; let missing = 0;
  for (const f of list) {
    const name = String(f?.name || '').replace(/[\\/]/g, '_');
    if (!isPdf(name) || typeof f.base64 !== 'string') continue;
    if (taken.has(name)) { kept++; continue; }
    let b64 = f.base64;
    const t = parseToken(b64);
    if (t) { const r = resolve ? await resolve(t.hash) : null; if (!r) { missing++; continue; } b64 = r.base64; }
    await fs.writeAsStringAsync(dir + name, b64, { encoding: 'base64' });
    taken.add(name); written++;
  }
  return { written, kept, missing };
}

const deps = () => ({ aes: require('./vaultAes').nativeAes, randomBytes: require('./secureRandom').getRandomBytes });

/** The saved logins sealed with the passphrase (text), or null (none saved, or no passphrase yet). */
export async function packVault(passphrase, entries, sealer = (e, p) => sealLogins(e, p, { ...deps(), iterations: KDF_ITERATIONS })) {   // 600,000 rounds now (it was 200,000); files made earlier still open: the count is written in each file
  if (!passphrase || String(passphrase).length < 8) return null;
  const list = entries || (await vaultStore().loadEntries());
  if (!list.length) return null;
  return sealer(list, passphrase);
}

/** Opens sealed logins and adds the ones not already saved. Returns how many were added; throws on a wrong passphrase. */
export async function unpackVault(sealed, passphrase, { open = (t, p) => openLogins(t, p, deps()), existing = () => vaultStore().loadEntries(), save = (e) => vaultStore().saveEntry(e) } = {}) {
  const incoming = await open(sealed, passphrase);
  const { add } = mergeLogins(await existing(), incoming);
  for (const e of add) await save({ portal: e.portal, username: e.username, password: e.password });
  return add.length;
}

/**
 * The cards and the saved logins inside a backup: sealed with the backup passphrase AND the recovery key together (src/backupKey.js),
 * never in the clear. Left out (with a plain note on the Security page) while the "include" switch is off, or while there is no
 * passphrase of 12 or more characters or no recovery key yet. `cardStore` / `keys` let the tests run without a phone.
 */
const keyStore = () => require('./backupKey');
const cardStore = () => require('./cards');
const secretDeps = () => ({ ...deps(), iterations: KDF_ITERATIONS });

/** { passphrase, recoveryKey } when both exist and the passphrase is strong enough, else null. */
export async function backupSecrets({ pass = getPassphrase, keys = keyStore } = {}) {
  const k = keys();
  if (!(await k.includeInBackup())) return null;
  const passphrase = await pass();
  const recoveryKey = await k.getRecoveryKey();
  if (!passphrase || String(passphrase).length < 12 || !validRecoveryKey(recoveryKey)) return null;
  return { passphrase, recoveryKey };
}

/** The cards, sealed (text), or null (none, or no passphrase and recovery key yet). */
export async function packCards(secrets, cards, sealer = (c, sec) => sealBackup('cards', c, backupSecret(sec.passphrase, sec.recoveryKey), secretDeps())) {
  if (!secrets) return null;
  const list = cards || (await cardStore().loadCards());
  if (!list.length) return null;
  return sealer(list, secrets);
}
/** The saved logins, sealed with the passphrase and the recovery key (text), or null. */
export async function packVaultSecure(secrets, entries, sealer = (e, sec) => sealBackup('vault', e, backupSecret(sec.passphrase, sec.recoveryKey), secretDeps())) {
  if (!secrets) return null;
  const list = entries || (await vaultStore().loadEntries());
  if (!list.length) return null;
  return sealer(list, secrets);
}
/** Opens sealed cards and adds the ones not already saved (same number). Returns how many were added; throws on a wrong passphrase or key, before anything is changed. */
export async function unpackCards(sealed, passphrase, recoveryKey, { open = (t, sec) => openBackup('cards', t, sec, deps()), existing = () => cardStore().loadCards(), importer = (have, inc, stats) => cardStore().importCards(have, inc, new Date(), stats) } = {}) {
  const incoming = await open(sealed, backupSecret(passphrase, recoveryKey));
  const stats = { saved: 0, skipped: 0 };
  await importer(await existing(), incoming, stats);
  return stats.saved;
}
/** Opens sealed logins (the newer, key-locked kind) and adds the ones not already saved. */
export async function unpackVaultSecure(sealed, passphrase, recoveryKey, { open = (t, sec) => openBackup('vault', t, sec, deps()), existing = () => vaultStore().loadEntries(), save = (e) => vaultStore().saveEntry(e) } = {}) {
  const incoming = await open(sealed, backupSecret(passphrase, recoveryKey));
  const { add } = mergeLogins(await existing(), incoming);
  for (const e of add) await save({ portal: e.portal, username: e.username, password: e.password });
  return add.length;
}

/**
 * The saved logins and cards for the backup: { passwords, cards } (each left out when empty), or null when there are none.
 * They go into the backup as they are; the backup file as a whole is locked with the account key (sealWhole), like the records.
 * A store that cannot be read just now is left out rather than failing the backup.
 */
export async function packSecrets({ logins = () => vaultStore().loadEntries(), cards = () => cardStore().loadCards() } = {}) {
  const out = {};
  try { const l = await logins(); if (Array.isArray(l) && l.length) out.passwords = l; } catch (e) { quiet('appExtras')(e); }
  try { const c = await cards(); if (Array.isArray(c) && c.length) out.cards = c; } catch (e) { quiet('appExtras')(e); }
  return out.passwords || out.cards ? out : null;
}

/**
 * Puts a backup's logins and cards back: each one not already on this phone is added (same portal and user name for a login,
 * same number for a card), nothing here is changed or deleted. Returns { passwords, cards }: how many were added.
 */
export async function restoreSecrets(passwords, cards, {
  existingLogins = () => vaultStore().loadEntries(), saveLogin = (e) => vaultStore().saveEntry(e),
  existingCards = () => cardStore().loadCards(), importer = (have, inc, stats) => cardStore().importCards(have, inc, new Date(), stats),
} = {}) {
  const res = { passwords: 0, cards: 0 };
  if (Array.isArray(passwords) && passwords.length) {
    const { add } = mergeLogins(await existingLogins(), passwords);
    for (const e of add) { await saveLogin({ portal: e.portal, username: e.username, password: e.password, link: e.link }); res.passwords++; }
  }
  if (Array.isArray(cards) && cards.length) {
    const stats = { saved: 0, skipped: 0 };
    await importer(await existingCards(), cards, stats);
    res.cards = stats.saved;
  }
  return res;
}

/** What buildFullBackup is given by the app's own backups. */
export const appExtras = {
  scans: (opts) => packScans(undefined, undefined, opts?.stage || null),
  // Saved logins and cards, inside the backup itself (the backup file is locked as a whole). The older sealed copies
  // (vaultSealed, vaultSealed2, cardsSealed) are no longer made; backups that have them still restore (Settings).
  secrets: () => packSecrets(),
  local: () => require('./backupLocal').packLocalFromPhone(),
  restoreScans: (s, resolve) => unpackScans(s, undefined, undefined, resolve),
};
