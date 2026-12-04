import * as FileSystem from 'expo-file-system/legacy';
import { File as NewFile } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { pickDocument } from './pickDocument';
import { quiet } from './errorLog';
import { withoutRemoved, REMOVED_SECTIONS } from './storeCore';
import { mergeShop } from './shopCore';
import { mergeCalendar } from './calendarExtras';
import { packHealthRecords, unpackHealthRecords, mergeHealthRecords, isLegacyHealthBackup, allAttachments } from './healthRecordsCore';
import { packExpenseAttachments, unpackExpenseAttachments, allExpenseAttachments, packShopBills, unpackShopBills, allShopBills } from './expenseAttachments';
import { packDocumentScans, unpackDocumentScans, allDocumentScans } from './documentCore';
import { readAttachmentAsBase64, writeAttachmentFromBase64, pruneAttachments } from './attachments';
import { refToken, parseToken, tokensToRefs, refsToTokens, collectRefs, filesSection, dropMissing, MISSING_URI } from './backupFilesCore';

/**
 * One backup for the whole app. Health Records and expense receipt photos
 * ride along with their files embedded as base64, so this single file is all
 * a new phone needs. The Work Tracker is left out: it round-trips through
 * its own Apps Script sheet.
 */
export const BACKUP_SECTIONS = ['profile', 'settings', 'expenses', 'steps', 'water', 'screenTime', 'investments', 'epfo', 'calculator', 'notes', 'healthRecords', 'healthMeasures', 'habits', 'insurance', 'workingDashboard', 'medicines', 'occasions', 'documents', 'warranties', 'emergency', 'vehicles', 'alarms', 'bills', 'deliveries', 'loans', 'interestCalcs', 'netWorth', 'goals', 'gold', 'subscriptions', 'shop', 'calendar', 'walk', 'timer'].filter((k) => !REMOVED_SECTIONS.includes(k));

export function buildBackup(db, sections = BACKUP_SECTIONS) {
  const payload = { app: 'Monthly_Expenses', schema: db.schema || 1, exportedAt: new Date().toISOString(), data: {} };
  for (const s of sections) if (db[s] !== undefined) payload.data[s] = db[s];
  return payload;
}

/**
 * buildBackup plus the attachment files themselves, read through `readBase64` and embedded as base64 (what Export uses: one
 * file that holds everything). With `opts.stage` ({ stage(uri) -> { hash, size } | null }, src/backupFilesSync.js makeStager) no
 * bytes are embedded: each attachment is listed by the SHA-256 of its bytes ({ fileHash, fileSize }) and the file goes to the
 * backup files folder instead (src/backupFiles.js). `payload.files` then lists them all.
 */
export async function buildFullBackup(db, readAttachment = readAttachmentAsBase64, sections = BACKUP_SECTIONS, extras = null, opts = null) {
  const stage = opts?.stage || null;
  // A staged file is read as a short placeholder naming its fingerprint; null (not staged) keeps the reference, as for "files left out".
  const readBase64 = stage ? async (uri) => { const r = await stage.stage(uri); return r ? refToken(r.hash, r.size) : null; } : readAttachment;
  let payload = buildBackup(db, sections);
  if (payload.data.healthRecords) payload.data.healthRecords = await packHealthRecords(payload.data.healthRecords, readBase64);
  if (payload.data.expenses?.txns?.length) {
    payload.data.expenses = { ...payload.data.expenses, txns: await packExpenseAttachments(payload.data.expenses.txns, readBase64) };
  }
  if (payload.data.insurance?.policies?.length) {
    payload.data.insurance = { ...payload.data.insurance, policies: await packExpenseAttachments(payload.data.insurance.policies, readBase64) };   // same file-embedding as receipts
  }
  if (payload.data.notes?.items?.some((n) => n?.attachments?.length)) {
    payload.data.notes = { ...payload.data.notes, items: await packExpenseAttachments(payload.data.notes.items, readBase64) };   // a note's photos and files, like receipts
  }
  if (payload.data.documents?.items?.length) payload.data.documents = await packDocumentScans(payload.data.documents, readBase64);
  if (payload.data.warranties?.items?.some((w) => w?.attachments?.length)) {
    payload.data.warranties = { ...payload.data.warranties, items: await packExpenseAttachments(payload.data.warranties.items, readBase64) };   // a warranty's receipts, like a note's files
  }
  if (payload.data.shop?.entries?.length) payload.data.shop = await packShopBills(payload.data.shop, readBase64);   // the Shopkeeper's bills
  // The rest of the app, so a backup is all of it: the Scanner's PDFs and the saved logins (sealed with the backup passphrase).
  if (extras?.scans) { try { const s = await extras.scans(stage ? { stage: { stage: (uri) => stage.stage(uri) } } : undefined); if (s) payload.data.scans = s; } catch { /* the records still back up */ } }
  if (extras?.vault) { try { const v = await extras.vault(); if (v) payload.vaultSealed = v; } catch { /* left out; the records still back up */ } }
  // The newer, stronger copies: locked with the backup passphrase AND the recovery key together (src/backupKey.js). Never in the clear.
  if (extras?.vault2) { try { const v = await extras.vault2(); if (v) payload.vaultSealed2 = v; } catch { /* left out; the records still back up */ } }
  if (extras?.cards) { try { const v = await extras.cards(); if (v) payload.cardsSealed = v; } catch { /* left out; the records still back up */ } }
  // Saved logins and cards, as part of the backup itself: the whole file is locked with the account key (sealWhole), so a
  // restore brings them back with everything else, with no separate passphrase or recovery key.
  if (extras?.secrets) {
    try {
      const sec = await extras.secrets();
      if (sec?.passwords?.length) payload.passwords = sec.passwords;
      if (sec?.cards?.length) payload.cards = sec.cards;
    } catch { /* left out; the records still back up */ }
  }
  // The small phone-only things (PDF bookmarks, Most used counts, the widgets' look).
  if (extras?.local) { try { const l = await extras.local(); if (l) payload.local = l; } catch { /* left out; the records still back up */ } }
  if (stage) {
    payload = tokensToRefs(payload);
    const files = filesSection(collectRefs(payload.data));
    if (files) payload.files = files;
  }
  return payload;
}

/**
 * Backup files (the phone folder, Google Drive, Export) are sealed with the backup passphrase (the account key): the
 * file holds health records, money and documents, and a folder in the phone's shared storage or a Drive can be read by
 * others. Only files from before this change are plain, and they still restore.
 */
export const NEED_PASSPHRASE = 'Link your account first (Settings > Backup > Link your account). Backups are locked with its key so only you can open them.';
// A file sealed in one piece ("cloud-backup"), or part by part in one file ("cloud-backup-file", this version).
export const isSealedBackup = (text) => /"kind"\s*:\s*"cloud-backup(-file)?"/.test(String(text || '').slice(0, 300));

/**
 * A backup file's text as a backup: a sealed one is opened with the first of `passphrases` that fits (`open(text, pass)`).
 * Throws an error with needPassphrase = true when none does, so the screen can ask for it.
 */
export async function readBackupText(text, passphrases, open) {
  // `text` may be a list: the files (volumes) of one backup, which `open` puts together.
  if (!isSealedBackup(Array.isArray(text) ? text[0] : text)) return normaliseBackupFile(JSON.parse(Array.isArray(text) ? text[0] : text));
  for (const p of [...new Set((passphrases || []).filter(Boolean))]) {
    try { return normaliseBackupFile(await open(text, p)); } catch (e) { if (!/Wrong passphrase/.test(String(e?.message))) throw e; }
  }
  const err = new Error('This backup is locked with a passphrase');
  err.needPassphrase = true;
  throw err;
}

/**
 * `seal(payload, write)` locks it (src/cloudBackup.js sealWhole): it hands the locked text to `write` part by part, so the
 * file is written in pieces and a big backup is never one huge text in memory. A `seal` that returns the text instead is
 * written in one go.
 */
export async function exportBackup(db, sections, extras = null, seal = null) {
  if (!seal) throw new Error(NEED_PASSPHRASE);
  const payload = await buildFullBackup(db, readAttachmentAsBase64, sections, extras);
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  // Local date: toISOString() is UTC and names yesterday before 5:30 am in India.
  const name = `monthly-expenses-backup-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.json`;
  const dir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
  const uri = dir + name;
  let first = true;
  const write = async (chunk) => { await FileSystem.writeAsStringAsync(uri, chunk, { encoding: 'utf8', append: !first }); first = false; };
  const text = await seal(payload, write, undefined, { volumeBytes: Infinity });   // Export is always one file
  if (typeof text === 'string') await FileSystem.writeAsStringAsync(uri, text, { encoding: 'utf8' });
  const shared = await Sharing.isAvailableAsync();
  if (shared) await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Save Monthly Expenses backup' });
  return { uri, shared };
}

/**
 * Accepts the app backup, and also the old separate Health Records backup
 * file (so anything saved before the two were merged can still be restored).
 */
export function normaliseBackupFile(parsed) {
  if (isLegacyHealthBackup(parsed)) {
    return { app: 'Monthly_Expenses', exportedAt: parsed.exportedAt, data: { healthRecords: { patients: parsed.patients } } };
  }
  if (!parsed?.data) throw new Error('Not a Monthly Expenses backup file');
  return parsed;
}

/** Said when Android's file picker is still busy with an earlier pick whose answer was lost (it stays so until the app restarts). */
export const STUCK_FILE_PICKER = 'The phone is still busy with an earlier file choice. Close the app fully (swipe it away from Recent apps), open it again and try once more.';

/**
 * Backup files the person picks: { texts, names } (null when cancelled). The newer picker first (one file): the older one
 * could stay busy after one lost answer and then ignored every later tap - "Restore" seemed to do nothing. The file type goes
 * as a list: the picker takes a list, and a plain text made it fail every time, so the older picker was used. The older one,
 * which can pick all the files of a big backup at once, is used where the newer one is missing.
 */
export async function pickBackupTexts({ pickOne = () => NewFile.pickFileAsync(undefined, ['*/*']), pickMany = (o) => pickDocument(o), read = (uri) => FileSystem.readAsStringAsync(uri, { encoding: 'utf8' }) } = {}) {
  let assets = null;
  try {
    const f = await pickOne();
    const one = Array.isArray(f) ? f[0] : f;
    if (one?.uri) assets = [{ uri: one.uri, name: one.name || decodeURIComponent(String(one.uri)).split(/[/:]/).pop() }];
  } catch (e) {
    if (/cancel/i.test(String(e?.message || e))) return null;
    quiet('backup')(e);
  }
  if (!assets) {
    const res = await pickMany({ type: '*/*', copyToCacheDirectory: true, multiple: true });
    if (res?.busy) throw new Error(STUCK_FILE_PICKER);
    if (res.canceled || !res.assets?.length) return null;
    assets = res.assets;
  }
  const texts = [];
  for (const a of assets) texts.push(await read(a.uri));
  return { texts, names: assets.map((a) => a.name || '') };
}

/** The texts of the files of one backup, in order (the newest one found in a backup folder). */
export async function readBackupFiles(uris, read = (uri) => FileSystem.readAsStringAsync(uri, { encoding: 'utf8' })) {
  const texts = [];
  for (const u of uris) texts.push(await read(u));
  return texts;
}

/**
 * Whether a file is on this phone. A check that cannot be made counts as there: a reference is dropped only when the
 * phone says for certain that the file is missing.
 */
export async function fileExists(uri) {
  try { const info = await FileSystem.getInfoAsync(uri); return info?.exists !== false; } catch (e) { quiet('backup')(e); return true; }
}

/**
 * Writes the embedded Health Records and receipt-photo files back to disk; returns the backup pointing at them. A file
 * reference without the file (a backup made with the files left out) is kept only when `exists` finds the file here:
 * restored on another phone it would point at nothing.
 *
 * A backup that lists its files by fingerprint ({ fileHash }, the backup files folder) gets each one from `files.resolve(hash)`
 * (src/backupFilesSync.js restoreResolver: -> { base64, ext } or null), one at a time. One that cannot be had (not in the folder,
 * damaged, or restoring without attachments) is left out and counted by the resolver; everything else is restored.
 */
export async function unpackBackup(backup, writeBase64 = writeAttachmentFromBase64, extras = null, exists = fileExists, files = null) {
  const refs = collectRefs(backup?.data || {});
  if (refs.size) {
    const resolve = files ? (h) => files.resolve(h) : async () => null;
    const write = async (b64, ext) => {
      const t = parseToken(b64);
      if (!t) return writeBase64(b64, ext);
      const r = await resolve(t.hash);
      return r ? writeBase64(r.base64, r.ext || ext) : MISSING_URI;
    };
    const out = await unpackInline({ ...backup, data: refsToTokens(backup.data) }, write, extras ? { ...extras, restoreScans: extras.restoreScans && ((s) => extras.restoreScans(s, resolve)) } : extras, exists);
    return { ...out, data: dropMissing(out.data) };
  }
  return unpackInline(backup, writeBase64, extras, exists);
}

async function unpackInline(backup, writeBase64, extras, exists) {
  let out = backup;
  const hr = backup?.data?.healthRecords;
  if (hr) out = { ...out, data: { ...out.data, healthRecords: await unpackHealthRecords(hr, writeBase64, exists) } };
  const txns = backup?.data?.expenses?.txns;
  if (txns?.length) out = { ...out, data: { ...out.data, expenses: { ...out.data.expenses, txns: await unpackExpenseAttachments(txns, writeBase64, exists) } } };
  const pol = backup?.data?.insurance?.policies;
  if (pol?.length) out = { ...out, data: { ...out.data, insurance: { ...out.data.insurance, policies: await unpackExpenseAttachments(pol, writeBase64, exists) } } };
  const noteItems = backup?.data?.notes?.items;
  if (noteItems?.some((n) => n?.attachments?.length)) out = { ...out, data: { ...out.data, notes: { ...out.data.notes, items: await unpackExpenseAttachments(noteItems, writeBase64, exists) } } };
  const warrantyItems = backup?.data?.warranties?.items;
  if (warrantyItems?.some((w) => w?.attachments?.length)) out = { ...out, data: { ...out.data, warranties: { ...out.data.warranties, items: await unpackExpenseAttachments(warrantyItems, writeBase64, exists) } } };
  if (backup?.data?.documents?.items?.length) out = { ...out, data: { ...out.data, documents: await unpackDocumentScans(backup.data.documents, writeBase64, exists) } };
  if (backup?.data?.shop?.entries?.length) out = { ...out, data: { ...out.data, shop: await unpackShopBills(backup.data.shop, writeBase64, exists) } };
  // The Scanner's PDFs go back to their folder; neither they nor the sealed logins are records for applyBackup to merge.
  if (out?.data?.scans) {
    const { scans, ...rest } = out.data;
    let scansResult = null;
    if (extras?.restoreScans) scansResult = await extras.restoreScans(scans);
    out = { ...out, data: rest, scansResult };
  }
  return out;
}

/** After a restore: delete attachment files no record refers to any more. */
export async function cleanupAfterRestore(db) {
  const keep = [
    ...allAttachments(db?.healthRecords?.patients).map((a) => a.uri),
    ...allExpenseAttachments(db?.expenses?.txns).map((a) => a.uri),
    ...allExpenseAttachments(db?.insurance?.policies).map((a) => a.uri),
    ...allExpenseAttachments(db?.notes?.items).map((a) => a.uri),
    ...allExpenseAttachments(db?.warranties?.items).map((a) => a.uri),
    ...allDocumentScans(db?.documents).map((s) => s.uri),
    ...allShopBills(db?.shop).map((b) => b.uri),
  ];
  await pruneAttachments(keep);
}

/**
 * mode 'replace' overwrites each section outright.
 * mode 'merge' keeps everything you already have and only adds what is missing:
 *   - arrays of records are merged by id (existing row wins)
 *   - date-keyed maps (steps.daily) merge per
 *     key, existing day wins
 *   - plain scalars and config objects are left alone
 *
 * The old version shallow-spread nested objects, which silently replaced
 * steps.daily and investments.txns with whatever was in
 * the file.
 *
 * Data for removed tools (EPFO, Hydration) in an old backup file is ignored
 * in both modes.
 */
const ID_ARRAYS = new Set(['txns', 'snapshots', 'sips', 'goals', 'entries', 'tasks', 'accounts', 'items', 'places', 'policies', 'research']);
const DATE_MAPS = new Set(['days', 'log', 'daily', 'hourly', 'marketData', 'plDaily', 'budgets', 'categoryBudgets', 'subCategories']);

function mergeArrayById(cur = [], add = []) {
  if (!cur.length) return [...add];
  const hasIds = cur.every((x) => x && x.id !== undefined);
  if (hasIds) {
    const seen = new Set(cur.map((x) => x.id));
    return [...cur, ...add.filter((x) => x && !seen.has(x.id))];
  }
  // No id field: a plain string list (categories, tags), or a row with no id
  // of its own (an EPFO ledger entry - the passbook prints none). Dedupe by
  // structural equality instead of by reference/Set, which only happens to
  // work for primitive strings - two equal plain objects from different
  // files are never the same reference, so a reference-based Set would just
  // concatenate them again on every restore.
  const seen = new Set(cur.map((x) => JSON.stringify(x)));
  return [...cur, ...add.filter((x) => !seen.has(JSON.stringify(x)))];
}

function mergeSection(cur, add, keyName = '') {
  if (add === undefined) return cur;
  if (cur === undefined || cur === null) return add;

  if (Array.isArray(cur) && Array.isArray(add)) return mergeArrayById(cur, add);

  if (cur && typeof cur === 'object' && add && typeof add === 'object') {
    const out = { ...cur };
    for (const k of Object.keys(add)) {
      if (BAD_KEYS.has(k)) continue;
      const a = add[k];
      const c = cur[k];
      if (DATE_MAPS.has(k) && c && typeof c === 'object' && !Array.isArray(c)) {
        out[k] = { ...a, ...c };                 // existing day/key wins
      } else if (ID_ARRAYS.has(k) && Array.isArray(c) && Array.isArray(a)) {
        out[k] = mergeArrayById(c, a);
      } else if (Array.isArray(c) && Array.isArray(a)) {
        out[k] = mergeArrayById(c, a);
      } else if (c && typeof c === 'object' && a && typeof a === 'object') {
        out[k] = mergeSection(c, a, k);
      } else if (c === undefined || c === null || c === '') {
        out[k] = a;                              // fill a genuine gap
      }
      // otherwise keep the current value
    }
    return out;
  }
  return cur;
}

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * The addresses this phone sends data to (the work sheet, the dashboard's cloud sync) never come from a file: a backup
 * from someone else could otherwise point later syncs at their own server.
 */
function keepAddresses(next, db) {
  let out = next;
  if (out.settings && out.settings !== db.settings) {
    const settings = { ...out.settings };
    settings.workTrackerUrl = db.settings?.workTrackerUrl || '';
    out = { ...out, settings };
  }
  if (out.workingDashboard && out.workingDashboard !== db.workingDashboard) out = { ...out, workingDashboard: { ...out.workingDashboard, cloudSyncUrl: db.workingDashboard?.cloudSyncUrl || '' } };
  return out;
}

const kind = (v) => (Array.isArray(v) ? 'array' : v === null || v === undefined ? 'none' : typeof v);
/**
 * Only sections of the shape this phone keeps: a damaged or made-up file with, say, a text where the expenses are, is
 * left out section by section instead of being saved and crashing the app at every start.
 */
function sameShape(incoming, db) {
  const out = {};
  for (const k of Object.keys(incoming)) {
    if (BAD_KEYS.has(k)) continue;
    const want = kind(db?.[k]), got = kind(incoming[k]);
    if (got === 'none') continue;
    if (want !== 'none' && want !== got) continue;
    if (want === 'none' && got !== 'object' && got !== 'array') continue;
    out[k] = incoming[k];
  }
  return out;
}

export function applyBackup(db, backup, mode = 'merge') {
  const incoming = sameShape(withoutRemoved(backup?.data || {}), db);
  if (mode === 'replace') return keepAddresses({ ...db, ...incoming }, db);

  const next = { ...db };
  for (const key of Object.keys(incoming)) {
    next[key] = key === 'healthRecords'
      ? mergeHealthRecords(db[key], incoming[key])
      : key === 'shop'
        ? mergeShop(db[key], incoming[key])        // a crossed-out entry or a newer edit survives the merge either way round
        : key === 'calendar'
          ? mergeCalendar(db[key], incoming[key])  // a deleted event stays deleted unless it was edited after; the newer edit wins
          : mergeSection(db[key], incoming[key], key);
  }
  return keepAddresses(next, db);
}
