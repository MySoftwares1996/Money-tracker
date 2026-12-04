import * as FileSystem from 'expo-file-system/legacy';
import { quiet } from './errorLog';
import * as Sharing from 'expo-sharing';
import { pickDocument } from './pickDocument';
import { sealCards, openCards, readCardsHeader } from './vaultCrypto';
import { nativeAes } from './vaultAes';
import { getRandomBytes } from './secureRandom';

/** Writes the encrypted cards file to a temporary file and opens the share sheet (as the password export does in vaultFile.js). */
export async function exportCards(cards, passphrase, onProgress) {
  const text = await sealCards(cards, passphrase, { aes: nativeAes, randomBytes: getRandomBytes }, onProgress);
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  // Time of day in the name: the cleanup timer below deletes only this export's own file, never a later one made the same day.
  const name = `personal-tracker-cards-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.encrypted.json`;
  const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  const uri = dir + name;
  await removeOldExports(dir);
  await FileSystem.writeAsStringAsync(uri, text, { encoding: 'utf8' });
  if (!(await Sharing.isAvailableAsync())) {
    FileSystem.deleteAsync(uri, { idempotent: true }).catch(quiet('cardsFile'));
    throw new Error('Sharing is not available on this phone');
  }
  await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Save your encrypted cards file' });
  // Encrypted; removed after a while (a cloud app may still be reading it), or at the next export.
  setTimeout(() => { FileSystem.deleteAsync(uri, { idempotent: true }).catch(quiet('cardsFile')); }, 10 * 60 * 1000);
}

async function removeOldExports(dir) {
  try {
    for (const n of await FileSystem.readDirectoryAsync(dir)) if (/^personal-tracker-cards-.*\.encrypted\.json$/.test(n)) await FileSystem.deleteAsync(dir + n, { idempotent: true }).catch(quiet('cardsFile'));
  } catch { /* nothing to tidy */ }
}

/** Lets the user pick a file; returns its text, or null when cancelled. Throws if it is not a cards export. */
export async function pickCardsFile() {
  const res = await pickDocument({ type: '*/*', copyToCacheDirectory: true });
  if (res.canceled) return null;
  const uri = res.assets[0].uri;
  const text = await FileSystem.readAsStringAsync(uri, { encoding: 'utf8' });
  FileSystem.deleteAsync(uri, { idempotent: true }).catch(quiet('cardsFile'));
  readCardsHeader(text);   // throws a plain message when this is some other file
  return text;
}

export const openCardsFile = (text, passphrase, onProgress) => openCards(text, passphrase, { aes: nativeAes }, onProgress);
