/** The file side of the JSON backup (src/jsonBackupCore.js has the rules): write and share a backup file, pick one, bring its receipt photos back. */
import * as FileSystem from 'expo-file-system/legacy';
import { pickDocument } from './pickDocument';
import { unpackBackup } from './backup';

/** The picked file's text, or null when the picker was cancelled. */
export async function pickJsonBackupText() {
  const res = await pickDocument({ type: ['application/json', '*/*'], copyToCacheDirectory: true });
  if (res.canceled) return null;
  return FileSystem.readAsStringAsync(res.assets[0].uri, { encoding: 'utf8' });
}

/** The backup with its receipt photos written back to this phone (their references point at the new files). */
export const withPhotosRestored = (backup) => unpackBackup(backup);
