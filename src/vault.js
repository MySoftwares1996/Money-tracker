import * as SecureStore from 'expo-secure-store';
import { quiet } from './errorLog';
import * as LocalAuthentication from 'expo-local-authentication';
import { makeSerial } from './serialQueue';
import { cleanEntry, checkEntry } from './vaultCore';
import { cleanHistory, nextHistory, trimHistoryToSize, toTrash, splitTrash, restoreId, fromTrash } from './vaultSafetyCore';
import { uid } from './storeCore';

/**
 * Saved logins (portal, user name, password), kept in SecureStore - the Android Keystore-backed encrypted
 * store the app PIN uses - and not in the regular app data. They go into every backup file with the rest of the app
 * (src/appExtras.js packSecrets): the file is locked as a whole with the account key, and a restore puts them back.
 *
 * One SecureStore item per login (a single JSON blob would hit the per-item size limit as it grows),
 * plus one item listing their ids. All writes go through one queue so two quick saves cannot overwrite each other.
 *
 * Added later, all optional so a login saved before them reads and saves as it always did: `history` (old passwords, newest
 * first, trimmed to fit the item) and Recently deleted (MPT_VAULT_TRASH_<id> items plus MPT_VAULT_TRASH_INDEX). Existing items
 * are never rewritten by a load; only a save, a delete or an explicit "Clear all history" writes them.
 *
 * Deliberately NOT done yet (a data-migration risk for little gain): a biometric-bound Keystore key per item, and loading
 * passwords lazily (list first, the password only on reveal). Both would change how every saved login is stored or read.
 */
const INDEX_KEY = 'MPT_VAULT_INDEX';
const itemKey = (id) => `MPT_VAULT_${String(id).replace(/[^A-Za-z0-9_.-]/g, '_')}`;

const serial = makeSerial(15000, 'password vault');

/** The saved ids. With `strict`, a failed read or a damaged index throws instead of looking empty, so a save or delete never rewrites the index from nothing. */
async function readIds(strict = false) {
  try {
    const ids = JSON.parse((await SecureStore.getItemAsync(INDEX_KEY)) || '[]');
    if (!Array.isArray(ids)) throw new Error('The password list is damaged.');
    return ids.filter((x) => typeof x === 'string');
  } catch (e) { if (strict) throw new Error('The saved passwords could not be read just now. Nothing was changed; try again.'); return []; }
}
const writeIds = (ids) => SecureStore.setItemAsync(INDEX_KEY, JSON.stringify(ids));

/**
 * Every saved login, and how many saved ids could not be read (a missing or damaged item). Nothing is deleted or changed for
 * those: they stay in the index, so a later try (after the Keystore wakes up, say) can read them. With `strict`, an index that
 * cannot be read throws (the screen then says so) instead of looking like an empty list.
 */
export function loadEntriesReport(strict = false) {
  return serial(async () => {
    const entries = [];
    let unreadable = 0;
    for (const id of await readIds(strict)) {
      try {
        const x = JSON.parse((await SecureStore.getItemAsync(itemKey(id))) || 'null');
        if (x && x.id) entries.push(x); else unreadable++;
      } catch (e) { quiet('vault')(e); unreadable++; /* skip an unreadable item */ }
    }
    return { entries, unreadable };
  });
}

/** Every saved login. One that cannot be read is skipped rather than failing the whole list. */
export const loadEntries = () => loadEntriesReport().then((r) => r.entries);

/**
 * Adds a login (no id) or replaces one (with its id). Returns the saved entry; throws if something is missing.
 * `opts`: { keepHistory (default true), historyLimit, history (an explicit list, for a restore or an import) }.
 * When the password changes, the old one is pushed onto the login's history (vaultSafetyCore.nextHistory).
 */
export function saveEntry(input, opts = {}) {
  const problem = checkEntry(input);
  if (problem) return Promise.reject(new Error(problem));
  return serial(async () => {
    const now = new Date().toISOString();
    const ids = await readIds(true);
    const id = input.id && ids.includes(input.id) ? input.id : uid();
    let createdAt = now;
    let prev = null;
    if (ids.includes(id)) {
      try {
        prev = JSON.parse((await SecureStore.getItemAsync(itemKey(id))) || 'null');
        if (!prev || typeof prev !== 'object') prev = null;
        createdAt = (prev && prev.createdAt) || now;
      } catch (e) { quiet('vault')(e); prev = null; /* keep now */ }
    }
    const entry = { id, ...cleanEntry(input), createdAt, updatedAt: now };
    const history = Array.isArray(opts.history) ? cleanHistory(opts.history)
      : nextHistory({ prev, password: entry.password, now, keep: opts.keepHistory !== false, limit: opts.historyLimit });
    const fitted = trimHistoryToSize(entry, history);
    if (fitted.length) entry.history = fitted;
    await SecureStore.setItemAsync(itemKey(id), JSON.stringify(entry));
    if (!ids.includes(id)) await writeIds([...ids, id]);
    return entry;
  });
}

/* ---------- Recently deleted ---------- */

const TRASH_INDEX_KEY = 'MPT_VAULT_TRASH_INDEX';
const trashKey = (id) => `MPT_VAULT_TRASH_${String(id).replace(/[^A-Za-z0-9_.-]/g, '_')}`;
async function readTrashIds(strict = false) {
  try {
    const ids = JSON.parse((await SecureStore.getItemAsync(TRASH_INDEX_KEY)) || '[]');
    if (!Array.isArray(ids)) throw new Error('The deleted list is damaged.');
    return ids.filter((x) => typeof x === 'string');
  } catch (e) { if (strict) throw new Error('Recently deleted could not be read just now. Nothing was changed; try again.'); return []; }
}
const writeTrashIds = (ids) => SecureStore.setItemAsync(TRASH_INDEX_KEY, JSON.stringify(ids));

/**
 * Deletes a login. With `opts.trash` the login is first copied to Recently deleted, and the delete stops with nothing
 * changed if that copy cannot be written. A login that cannot be read is deleted as before.
 */
export function deleteEntry(id, opts = {}) {
  return serial(async () => {
    const ids = await readIds(true);
    if (opts.trash) {
      let x = null;
      try { x = JSON.parse((await SecureStore.getItemAsync(itemKey(id))) || 'null'); } catch (e) { quiet('vault')(e); x = null; }
      if (x && x.id) {
        try {
          const tids = await readTrashIds(true);
          const item = toTrash(x, opts.now || new Date().toISOString());
          const hist = trimHistoryToSize({ ...item, history: undefined }, cleanHistory(item.history));
          if (hist.length) item.history = hist; else delete item.history;
          await SecureStore.setItemAsync(trashKey(id), JSON.stringify(item));
          if (!tids.includes(id)) await writeTrashIds([...tids, id]);
        } catch (e) { quiet('vault')(e); throw new Error('It could not be moved to Recently deleted, so nothing was deleted. Try again.'); }
      }
    }
    await writeIds(ids.filter((x) => x !== id));
    try { await SecureStore.deleteItemAsync(itemKey(id)); } catch { /* the index no longer lists it */ }
  });
}

/** The logins in Recently deleted, newest first. Those past 30 days are removed first (an item whose date cannot be read stays). */
export function loadTrash(now = Date.now()) {
  return serial(async () => {
    const items = [];
    for (const id of await readTrashIds()) {
      try {
        const x = JSON.parse((await SecureStore.getItemAsync(trashKey(id))) || 'null');
        if (x && x.id) items.push(x);
      } catch { /* left as it is */ }
    }
    const { keep, expired } = splitTrash(items, now);
    if (expired.length) {
      try {
        const tids = await readTrashIds(true);
        const gone = new Set(expired.map((x) => x.id));
        await writeTrashIds(tids.filter((i) => !gone.has(i)));
        for (const x of expired) { try { await SecureStore.deleteItemAsync(trashKey(x.id)); } catch { /* no longer listed */ } }
      } catch (e) { quiet('vault')(e); /* tried again next time */ }
    }
    return keep.sort((a, b) => String(b.deletedAt || '').localeCompare(String(a.deletedAt || '')));
  });
}

/** Puts a deleted login back (same id unless another login has taken it). The trash copy goes only after the login is saved. */
export function restoreFromTrash(id) {
  return serial(async () => {
    const x = JSON.parse((await SecureStore.getItemAsync(trashKey(id))) || 'null');
    if (!x || !x.id) throw new Error('That login is no longer in Recently deleted.');
    const ids = await readIds(true);
    const tids = await readTrashIds(true);
    const newId = restoreId(ids, x.id, uid());
    const entry = fromTrash(x, newId);
    await SecureStore.setItemAsync(itemKey(newId), JSON.stringify(entry));
    await writeIds([...ids, newId]);
    try { await writeTrashIds(tids.filter((i) => i !== id)); await SecureStore.deleteItemAsync(trashKey(id)); } catch (e) { quiet('vault')(e); }
    return entry;
  });
}

/** Removes one login from Recently deleted for good. */
export function deleteForGood(id) {
  return serial(async () => {
    const tids = await readTrashIds(true);
    await writeTrashIds(tids.filter((i) => i !== id));
    try { await SecureStore.deleteItemAsync(trashKey(id)); } catch { /* no longer listed */ }
  });
}

/** Takes the old passwords off every login and every deleted one. Each item is written back as it was, minus `history`. Returns how many had any. */
export function clearAllHistory() {
  return serial(async () => {
    let n = 0;
    const wipe = async (key) => {
      try {
        const x = JSON.parse((await SecureStore.getItemAsync(key)) || 'null');
        if (x && x.id && x.history !== undefined) { delete x.history; await SecureStore.setItemAsync(key, JSON.stringify(x)); n++; }
      } catch (e) { quiet('vault')(e); }
    };
    for (const id of await readIds(true)) await wipe(itemKey(id));
    for (const id of await readTrashIds()) await wipe(trashKey(id));
    return n;
  });
}

/**
 * Asks for the phone's own lock (fingerprint, face, or screen PIN/pattern) before the passwords show.
 * { ok: true } when passed - or when the phone has no screen lock at all, in which case nothing can be
 * asked and `unprotected` says so (the Password Manager then refuses to show anything: vaultSafetyCore.vaultAccess).
 * { ok: false } when cancelled or failed.
 */
export async function unlockVault(promptMessage = 'Unlock your passwords') {
  try {
    // Asking which lock the phone has can itself fail on some phones; then the prompt is asked for directly and answers for itself.
    let level = 1;
    try { level = await LocalAuthentication.getEnrolledLevelAsync(); } catch (e) { quiet('vault')(e); }
    if (!level) return { ok: true, unprotected: true };   // 0 = nothing enrolled
    const ask = () => LocalAuthentication.authenticateAsync({
      promptMessage,
      disableDeviceFallback: false,   // the phone's screen PIN / pattern is allowed too
      requireConfirmation: false,
    });
    let res = await ask();
    // The prompt is turned away when the app is not in front yet (right after a file picker closes): ask once more a moment later.
    if (!res.success && /not_in_foreground|system_cancel|app_cancel/i.test(String(res.error || ''))) {
      await new Promise((ok) => setTimeout(ok, 700));
      res = await ask();
    }
    // Only a real wrong finger, face or PIN counts towards the wait after wrong unlocks. Closing the prompt, a prompt the phone could not show,
    // a time-out or any other system error is not a wrong try (it used to be, which locked the Cards out for minutes without one wrong try).
    const err = String(res.error || '');
    if (!res.success && /not_enrolled|passcode_not_set/i.test(err)) return { ok: true, unprotected: true };
    return { ok: !!res.success, cancelled: !res.success && !!err && !/authentication_failed/i.test(err), error: err || undefined };
  } catch (e) { quiet('vault')(e);
    return { ok: false, cancelled: true, error: `exception: ${String(e?.message || e || 'unknown')}`.slice(0, 160) };
  }
}
