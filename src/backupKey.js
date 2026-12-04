import * as SecureStore from 'expo-secure-store';
import { getRandomBytes } from './secureRandom';
import { makeRecoveryKey, normalizeRecoveryKey, validRecoveryKey } from './securityCore';
import { quiet } from './errorLog';

/**
 * The recovery key that, with the backup passphrase, locks the cards and the saved logins inside every backup. It is kept in the phone's
 * encrypted store (so the automatic backups can lock their copies without asking) and shown to you once, to keep somewhere else: a new
 * phone needs it, together with the passphrase, to open them. It is never put in a backup, a log or a notification.
 */
const KEY = 'MPT_BACKUP_RECOVERY_KEY';
const SAVED = 'MPT_BACKUP_RECOVERY_SAVED';
const INCLUDE = 'MPT_BACKUP_INCLUDE';

export async function getRecoveryKey() {
  try { const k = await SecureStore.getItemAsync(KEY); return validRecoveryKey(k) ? normalizeRecoveryKey(k) : null; } catch (e) { quiet('backupKey')(e); return null; }
}
/** { has, saved }: whether a key exists and whether you confirmed that you kept it. */
export async function recoveryStatus() {
  const has = !!(await getRecoveryKey());
  let saved = false;
  try { saved = has && (await SecureStore.getItemAsync(SAVED)) === '1'; } catch (e) { quiet('backupKey')(e); }
  return { has, saved };
}
/** Makes (and keeps) a new key. Backups made with an older key still open with that older key; new ones use this one. */
export async function createRecoveryKey() {
  const k = makeRecoveryKey(getRandomBytes);
  await SecureStore.setItemAsync(KEY, k);
  await SecureStore.setItemAsync(SAVED, '0');
  return k;
}
export const confirmRecoverySaved = () => SecureStore.setItemAsync(SAVED, '1');

/** Cards and passwords go into backups unless this is switched off (Security page). */
export async function includeInBackup() {
  try { return (await SecureStore.getItemAsync(INCLUDE)) !== '0'; } catch (e) { quiet('backupKey')(e); return true; }
}
export const setIncludeInBackup = (on) => SecureStore.setItemAsync(INCLUDE, on ? '1' : '0');
