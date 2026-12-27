/**
 * Automatic backup, the phone side (the rules are src/backupSchedule.js): a folder you choose (Android's folder picker), a new file there on
 * schedule - made when the app opens or comes to the front, and by a background run when the phone allows it - the newest N kept, and nothing
 * older removed until the new file has been written AND read back whole. "Back up now", "Save a copy" and "Share backup" use the same file.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';
import { quiet } from './errorLog';
import { buildFullBackup } from './backup';
import { autoBackupName, namesToRemove, isAutoBackupName } from './autoBackupCore';
import { namesToTrim, placesOf, normalisePlan, planDue, fullSections, withIntegrity, countsOf, DEFAULT_PLAN, fileAttempts, folderNameOf, folderRefusal, isOurBackupName, isDriveFolder, NEED_FIRST_FILE, DRIVE_NOT_USABLE } from './backupSchedule';
import { loadAll, assemble } from './storeCore';
import { nativeTree, listFolder, createFile, readFile, writeFile, deleteFile, persistFolder } from './treeFiles';
import { peekDeliveryAnswers } from './deliveryAnswers';

const PLAN_KEY = 'MPT_BACKUP_PLAN_V1';
const TASK = 'MPT_AUTO_BACKUP_TASK';
const SAF = FileSystem.StorageAccessFramework;
let running = false;

export async function loadPlan() {
  try { return normalisePlan(JSON.parse((await AsyncStorage.getItem(PLAN_KEY)) || 'null')); } catch (e) { quiet('autoBackup')(e); return { ...DEFAULT_PLAN }; }
}
export async function savePlan(patch) {
  const next = normalisePlan({ ...(await loadPlan()), ...patch });
  await AsyncStorage.setItem(PLAN_KEY, JSON.stringify(next));
  return next;
}

/** The things the phone keeps outside the data: answers waiting from a Milk & Water notice, the Investments portfolio and the saved cards (sealed). */
export async function packPhoneLocal() {
  const out = {};
  try { const deliveryAnswers = await peekDeliveryAnswers(); if (deliveryAnswers.length) out.deliveryAnswers = deliveryAnswers; } catch (e) { quiet('autoBackup')(e); }
  try { const portfolio = await require('./portfolioBackup').portfolioForBackup(); if (portfolio) out.portfolio = portfolio; } catch (e) { quiet('autoBackup')(e); }   // the Investments portfolio rides along
  // The saved cards, sealed with the cards backup password (never readable in the file; src/cardsBackup.js).
  try { const cards = await require('./cardsBackup').packCardsForBackup(); if (cards) out.cards = cards; } catch (e) { quiet('autoBackup')(e); }
  return Object.keys(out).length ? out : null;
}

/** The whole-app backup as text, plus what it holds (for the read-back check). */
export async function buildBackupText(db) {
  const payload = await buildFullBackup(db, undefined, fullSections(db), { local: packPhoneLocal });
  const full = withIntegrity(payload);
  return { text: JSON.stringify(full), integrity: full.integrity };
}

const nameOfUri = (uri) => { try { return decodeURIComponent(String(uri)).split('/').pop().split(':').pop(); } catch { return String(uri); } };
const withJson = (n) => (/\.json$/i.test(n) ? n : `${n}.json`);

/** The folder's name for the screen, from its address. */
export const folderLabel = folderNameOf;

/** Creates the file (a name with .json, or without, or another type: providers differ), trying the ways in turn; throws one readable reason when none works. */
async function createInFolder(folderUri, name, text) {
  if (nativeTree()) {
    try { return await createFile(folderUri, name, text); } catch (e) { throw new Error(folderRefusal(folderUri, e && e.message)); }
  }
  let lastErr = null;
  for (const a of fileAttempts(name)) {
    let uri = null;
    try {
      uri = await SAF.createFileAsync(folderUri, a.name, a.mime);
      await SAF.writeAsStringAsync(uri, text, { encoding: 'utf8' });
      return uri;
    } catch (e) {
      lastErr = e;
      if (uri) await SAF.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
  throw new Error(folderRefusal(folderUri, lastErr && lastErr.message));
}

const LOCAL_COPY = `${FileSystem.documentDirectory || ''}last-backup.json`;

/**
 * When a folder will not take a NEW file: the file of this app already in it is written over instead. A copy of the same text is kept in the app's
 * own storage first, so a write cut short never leaves no good backup.
 */
async function updateExisting(folderUri, text) {
  const all = await listFolder(folderUri);
  const found = all.filter((f) => isOurBackupName(f.name)).sort((a, b) => (a.name < b.name ? 1 : -1))[0];
  if (!found) throw new Error(NEED_FIRST_FILE);
  await FileSystem.writeAsStringAsync(LOCAL_COPY, text, { encoding: 'utf8' }).catch(quiet('autoBackup'));
  await writeFile(found.uri, text);
  return found.uri;
}

/**
 * Asks Android for a folder (the system folder picker: a folder on the phone or in Google Drive); returns { folderUri, folderName } or null when
 * cancelled. Access is kept across restarts and tested by listing the folder; a Google Drive folder is refused on a build that cannot write into one.
 */
export async function pickFolder() {
  const res = await SAF.requestDirectoryPermissionsAsync();
  if (!res.granted) return null;
  await persistFolder(res.directoryUri);
  if (isDriveFolder(res.directoryUri) && !nativeTree()) throw new Error(DRIVE_NOT_USABLE);
  try { await listFolder(res.directoryUri); } catch (e) { throw new Error(`${isDriveFolder(res.directoryUri) ? 'The Google Drive folder could not be opened' : 'The folder could not be opened'}${e && e.message ? `: ${String(e.message).slice(0, 140)}` : ''}`); }
  return { folderUri: res.directoryUri, folderName: folderLabel(res.directoryUri) };
}

/**
 * Writes one backup into `folderUri`, reads it back and compares it with what was meant to be written, and only then removes the older
 * automatic copies beyond `keep`. Returns { ok, name, bytes, counts } or throws with the reason (the older copies are untouched).
 */
export async function writeBackupToFolder(folderUri, db, keep, builtText = null, builtIntegrity = null) {
  const { text, integrity } = builtText ? { text: builtText, integrity: builtIntegrity } : await buildBackupText(db);
  const name = autoBackupName(new Date());
  let uri; let updated = false;
  try { uri = await createInFolder(folderUri, name, text); } catch (createErr) {
    try { uri = await updateExisting(folderUri, text); updated = true; } catch (e) {
      if (e && e.message === NEED_FIRST_FILE) throw e;
      if (isDriveFolder(folderUri) && !nativeTree()) throw new Error(DRIVE_NOT_USABLE);
      throw new Error(`${createErr.message} ${e && e.message ? `(${String(e.message).slice(0, 120)})` : ''}`.trim());
    }
  }
  const back = await readFile(uri);
  let ok = back.length === text.length;
  if (ok) { try { const c = countsOf(JSON.parse(back).data); ok = Object.keys(integrity).every((k) => c[k] === integrity[k]); } catch { ok = false; } }
  if (!ok) { if (!updated) await deleteFile(uri).catch(() => {}); throw new Error(updated ? 'The file in the folder did not read back the same. A whole copy is kept in the app; tap Back up now to try again.' : 'The file written to the folder did not read back the same, so it was discarded. Your earlier backups are untouched.'); }
  // Older automatic copies beyond `keep` go only now.
  try {
    const all = await listFolder(folderUri);
    const byName = new Map(all.map((f) => [withJson(f.name), f.uri]));
    for (const n of namesToTrim([...byName.keys()], keep)) { const u = byName.get(n); if (u) await deleteFile(u).catch(quiet('autoBackup')); }
  } catch (e) { quiet('autoBackup')(e); }
  return { ok: true, name: updated ? nameOfUri(uri) : name, bytes: text.length, counts: integrity, updated };
}

/** Runs the backup now (Back up now) or when due, into every place that is on: the folder on this phone and Google Drive. Each place records its own result; one failing never stops the other. */
export async function backUpNow(db, { interactive = false } = {}) {
  if (running) return { ok: false, error: 'A backup is already running.', places: [] };
  running = true;
  const plan = await loadPlan();
  const pl = placesOf(plan);
  const at = new Date().toISOString();
  const result = { ok: false, error: '', counts: null, name: '', places: [], errors: {} };
  try {
    if (!pl.phone && !pl.drive) throw new Error('Choose where to back up first: this phone, Google Drive, or both.');
    await savePlan({ lastTryAt: at });
    const { text, integrity } = await buildBackupText(db);
    result.counts = integrity;
    if (pl.phone) {
      try {
        const r = await writeBackupToFolder(plan.folderUri, db, plan.keep, text, integrity);
        await savePlan({ lastOkAt: at, last: { ok: true, at, name: r.name, bytes: r.bytes, error: '' } });
        result.ok = true; result.name = r.name; result.places.push('phone');
      } catch (e) {
        const msg = /permission|denied|not found|no such/i.test(String(e?.message)) && !/^Google Drive|^Android would|^This Google Drive/.test(String(e?.message)) ? 'The backup folder is no longer available. Choose it again.' : String(e?.message || e);
        await savePlan({ last: { ok: false, at, name: '', bytes: 0, error: msg } });
        result.errors.phone = msg;
      }
    }
    if (pl.drive) {
      try {
        const r = await writeBackupToFolder(plan.driveFolderUri, db, plan.keep, text, integrity);
        await savePlan({ lastOkAt: at, lastDrive: { ok: true, at, name: r.name, bytes: r.bytes, error: '' } });
        result.ok = true; result.places.push('drive'); if (!result.name) result.name = r.name;
      } catch (e) {
        const msg = String((e && e.message) || e);
        await savePlan({ lastDrive: { ok: false, at, name: '', bytes: 0, error: msg } });
        result.errors.drive = msg;
      }
    }
    result.error = Object.values(result.errors).join(' ');
    return result;
  } catch (e) {
    return { ...result, ok: false, error: String((e && e.message) || e) };
  } finally { running = false; }
}

/** Backs up when the plan says so (called when the app opens or returns to the front, and by the background run). Never shows a Google screen. */
export async function backUpIfDue(db, now = new Date()) {
  const plan = await loadPlan();
  if (!planDue(plan, now)) return null;
  return backUpNow(db, { interactive: false });
}

/** One backup file saved into a folder picked just now, or shared: the same whole-app file. */
export async function saveCopyToFolder(db) {
  const f = await pickFolder();
  if (!f) return null;
  const { text } = await buildBackupText(db);
  const uri = await createInFolder(f.folderUri, autoBackupName(new Date()).replace(/^monthly-expenses-auto-/, 'monthly-expenses-copy-'), text);
  return { name: nameOfUri(uri), folder: f.folderName };
}
export async function shareBackup(db) {
  const { text } = await buildBackupText(db);
  const uri = (FileSystem.documentDirectory || FileSystem.cacheDirectory) + autoBackupName(new Date()).replace(/^monthly-expenses-auto-/, 'monthly-expenses-backup-');
  await FileSystem.writeAsStringAsync(uri, text, { encoding: 'utf8' });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Save Monthly Expenses backup' });
  return uri;
}

/** What the last restore did with the backup's cards ({ added, waiting, missing }), for the screen's message; null when it had none. */
let lastCardsRestore = null;
export const cardsRestoreResult = () => lastCardsRestore;

/** The phone-only things of a restored backup (answers waiting from a Milk & Water notice) put back, merged with what is waiting. */
export async function restorePhoneLocal(local, mode = 'merge') {
  let n = 0;
  // The saved cards: added (never replacing a card already here), or kept waiting for the cards backup password. Result in lastCardsRestore.
  lastCardsRestore = null;
  try { if (local && local.cards) lastCardsRestore = await require('./cardsBackup').restoreCardsFromBackup(local); } catch (e) { quiet('autoBackup')(e); }
  try {
    if (local && local.portfolio) await require('./portfolioBackup').restorePortfolio(local.portfolio, mode);   // the Investments portfolio
  } catch (e) { quiet('autoBackup')(e); }
  try {
    if (!local || !Array.isArray(local.deliveryAnswers) || !local.deliveryAnswers.length) return n;
    const { recordDeliveryAnswer } = require('./deliveryAnswers');
    for (const a of local.deliveryAnswers) await recordDeliveryAnswer({ itemId: a.itemId, key: a.key, qty: a.qty });
    n = local.deliveryAnswers.length;
  } catch (e) { quiet('autoBackup')(e); }
  return n;
}

// The background run: the phone calls it now and then, even with the app closed; it backs up only when the plan says it is due.
if (!TaskManager.isTaskDefined(TASK)) {
  TaskManager.defineTask(TASK, async () => {
    try {
      const { core, slices } = await loadAll();
      if (!core) return BackgroundFetch.BackgroundFetchResult.NoData;
      const r = await backUpIfDue(assemble(core, slices || {}));
      return r && r.ok ? BackgroundFetch.BackgroundFetchResult.NewData : BackgroundFetch.BackgroundFetchResult.NoData;
    } catch (e) { quiet('autoBackup')(e); return BackgroundFetch.BackgroundFetchResult.Failed; }
  });
}
/** Registers the background run once (it stays registered across restarts and reboots). */
export async function ensureBackgroundBackup() {
  try {
    if (await TaskManager.isTaskRegisteredAsync(TASK).catch(() => false)) return;
    await BackgroundFetch.registerTaskAsync(TASK, { minimumInterval: 60 * 60, stopOnTerminate: false, startOnBoot: true });
  } catch (e) { quiet('autoBackup')(e); }
}
