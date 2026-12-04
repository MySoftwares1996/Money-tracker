import * as SecureStore from 'expo-secure-store';
import { quiet } from './errorLog';
import { makeSerial } from './serialQueue';
import { unlockVault } from './vault';
import { cleanCard, checkCard, newId, mergeCards } from './cardsCore';

/**
 * Debit and credit cards, kept in SecureStore - the Android Keystore-backed encrypted store the app PIN and the Password
 * Manager use - and never in the regular app data. Nothing else in the app reads them: there is no shared "public part", no
 * reminder, no link to Daily Expenses, Net worth or Search. They go into every backup file with the rest of the app (src/appExtras.js
 * packSecrets): the file is locked as a whole with the account key, and a restore puts them back. The encrypted export file is another way.
 *
 * Same shape as src/vault.js: one SecureStore item per card (MPT_CARDS_<id>), one item listing the ids, all writes through
 * one queue. Cards saved by older versions are tidied when they are read (fields that are not card details are dropped).
 * There is no card PIN anywhere.
 */
const INDEX_KEY = 'MPT_CARDS_INDEX';
const itemKey = (id) => `MPT_CARDS_${String(id).replace(/[^A-Za-z0-9_.-]/g, '_')}`;

const serial = makeSerial(15000, 'cards');

async function readIds(strict = false) {
  try {
    const ids = JSON.parse((await SecureStore.getItemAsync(INDEX_KEY)) || '[]');
    if (!Array.isArray(ids)) throw new Error('The card list is damaged.');
    return ids.filter((x) => typeof x === 'string');
  } catch (e) { if (strict) throw new Error('The saved cards could not be read just now. Nothing was changed; try again.'); return []; }
}
const writeIds = (ids) => SecureStore.setItemAsync(INDEX_KEY, JSON.stringify(ids));

const tidy = (x) => ({ id: x.id, ...cleanCard(x), createdAt: x.createdAt || null, updatedAt: x.updatedAt || null });

async function readAll() {
  const out = [];
  for (const id of await readIds()) {
    try {
      const x = JSON.parse((await SecureStore.getItemAsync(itemKey(id))) || 'null');
      if (!x || !x.id) continue;
      const card = tidy(x);
      // A card from an older version (bill days, balance, payments, reminders ...) is saved again with only the card's details.
      if (JSON.stringify(Object.keys(x).sort()) !== JSON.stringify(Object.keys(card).sort())) {
        try { await SecureStore.setItemAsync(itemKey(id), JSON.stringify(card)); } catch (e) { quiet('cards')(e); }
      }
      out.push(card);
    } catch { /* skip an unreadable item */ }
  }
  return out;
}

/** Every saved card, full details. Reading needs no fingerprint here: the screen asks for it (unlockCards) before it shows them. */
export function loadCards() {
  return serial(readAll);
}

/** Adds a card (no id) or replaces one (with its id). Returns the saved card; throws if something is wrong. */
export function saveCard(input, now = new Date(), opts = {}) {
  return serial(async () => {
    const ids = await readIds(true);
    const id = input.id && ids.includes(input.id) ? input.id : newId();
    let prev = null; let createdAt = now.toISOString();
    if (ids.includes(id)) {
      try { prev = JSON.parse((await SecureStore.getItemAsync(itemKey(id))) || 'null'); createdAt = prev?.createdAt || createdAt; } catch { /* keep now */ }
    }
    const problem = checkCard(input, now, prev || (opts.keepExpired ? { expiry: input.expiry } : null));   // an imported card that has expired since is still kept
    if (problem) throw new Error(problem);
    const card = { id, ...cleanCard(input), createdAt, updatedAt: now.toISOString() };
    await SecureStore.setItemAsync(itemKey(id), JSON.stringify(card));
    if (!ids.includes(id)) await writeIds([...ids, id]);
    return card;
  });
}

/**
 * Saves the cards of an opened export file that are not saved yet (same number = skipped). `stats` is filled as it goes
 * ({ saved, skipped }) so a failure part way still tells how many were added.
 */
export async function importCards(existing, incoming, now = new Date(), stats = { saved: 0, skipped: 0 }) {
  const m = mergeCards(existing, incoming);
  stats.skipped = m.skipped;
  for (const x of m.add) {
    await saveCard({ ...x, id: undefined }, now, { keepExpired: true });
    stats.saved += 1;
  }
  return stats;
}

export function deleteCard(id) {
  return serial(async () => {
    const ids = await readIds(true);
    await writeIds(ids.filter((x) => x !== id));
    try { await SecureStore.deleteItemAsync(itemKey(id)); } catch { /* the index no longer lists it */ }
  });
}

/** Fingerprint, face or the phone's screen PIN before the cards show; { ok, unprotected? } as unlockVault. */
export const unlockCards = () => unlockVault('Unlock your cards');
