/**
 * The saved cards in every app backup, the phone side (the rules are src/cardsBackupCore.js).
 *
 * The cards backup password is kept in SecureStore (the Android Keystore-backed store the cards themselves are in), so automatic
 * backups can seal the cards without asking. Cards from a restored backup that this phone's password does not open wait, still sealed,
 * in the app's own storage until the password is typed on the Cards page.
 */
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';
import { quiet } from './errorLog';
import { sealCards, openCards } from './vaultCrypto';
import { nativeAes } from './vaultAes';
import { getRandomBytes } from './secureRandom';
import { cardsEntry, cardsInBackup } from './cardsBackupCore';

const PASS_KEY = 'MPT_CARDS_BACKUP_PASS';
const PENDING = `${FileSystem.documentDirectory || ''}cards-from-backup.json`;
const cardStore = () => require('./cards');
const deps = () => ({ aes: nativeAes, randomBytes: getRandomBytes });

export const getCardsBackupPass = async () => { try { return (await SecureStore.getItemAsync(PASS_KEY)) || ''; } catch (e) { quiet('cardsBackup')(e); return ''; } };
export const setCardsBackupPass = (p) => SecureStore.setItemAsync(PASS_KEY, String(p));
export const clearCardsBackupPass = () => SecureStore.deleteItemAsync(PASS_KEY);

/** backup.local.cards for a backup being made now (see cardsBackupCore). */
export async function packCardsForBackup() {
  const cards = await cardStore().loadCards();
  return cardsEntry(cards, await getCardsBackupPass(), (list, pass) => sealCards(list, pass, deps()));
}

/** Adds the cards from a sealed text with `pass`: { added, skipped }. Throws 'Wrong passphrase…' on a wrong password. */
async function openAndAdd(sealed, pass) {
  const incoming = await openCards(sealed, pass, deps());
  const stats = { saved: 0, skipped: 0 };
  await cardStore().importCards(await cardStore().loadCards(), incoming, new Date(), stats);
  return { added: stats.saved, skipped: stats.skipped };
}

/**
 * The cards of a restored backup: opened with this phone's password when it fits (added; the ones already here are left as they are),
 * else kept waiting for the password. Returns { added, waiting, missing }.
 */
export async function restoreCardsFromBackup(local) {
  const state = cardsInBackup(local);
  if (state === 'missing') return { added: 0, waiting: 0, missing: Number(local.cards.count) || 0 };
  if (state !== 'sealed') return { added: 0, waiting: 0, missing: 0 };
  const pass = await getCardsBackupPass();
  if (pass) {
    try { const r = await openAndAdd(local.cards.sealed, pass); return { added: r.added, waiting: 0, missing: 0, skipped: r.skipped }; } catch (e) { quiet('cardsBackup')(e); }
  }
  await FileSystem.writeAsStringAsync(PENDING, JSON.stringify({ count: local.cards.count, sealed: local.cards.sealed }), { encoding: 'utf8' });
  return { added: 0, waiting: Number(local.cards.count) || 0, missing: 0 };
}

/** Cards from a backup waiting for the password: { count } or null. */
export async function pendingCards() {
  try {
    const info = await FileSystem.getInfoAsync(PENDING);
    if (!info.exists) return null;
    const p = JSON.parse(await FileSystem.readAsStringAsync(PENDING, { encoding: 'utf8' }));
    return p && typeof p.sealed === 'string' ? { count: Number(p.count) || 0 } : null;
  } catch (e) { quiet('cardsBackup')(e); return null; }
}

/** Opens the waiting cards with `pass`, adds them, and keeps `pass` as this phone's cards backup password. Throws on a wrong password. */
export async function openPendingCards(pass) {
  const p = JSON.parse(await FileSystem.readAsStringAsync(PENDING, { encoding: 'utf8' }));
  const r = await openAndAdd(p.sealed, pass);
  await setCardsBackupPass(pass);
  await FileSystem.deleteAsync(PENDING, { idempotent: true });
  return r;
}

/** Leaves the waiting cards (the person chose not to restore them). */
export const dropPendingCards = () => FileSystem.deleteAsync(PENDING, { idempotent: true });
