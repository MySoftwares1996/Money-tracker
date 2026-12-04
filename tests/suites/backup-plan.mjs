import { normalisePlan, nextBackupAt, planDue, planWords, dayWords, fullSections, countsOf, withIntegrity, checkIntegrity, RETRY_MS, DEFAULT_PLAN } from '../../src/backupSchedule.js';
import { restoreBackup } from '../../src/jsonBackupCore.js';
import { buildBackup } from '../../src/backup.js';
import { DEFAULT_DB } from '../../src/storeCore.js';
import { syncLinkedEntries } from '../../src/links.js';

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg) => rawCk(msg, cond);   // (condition, message); the runner takes (name, condition)
  section('Backup & restore: plan and zero loss');
  const now = new Date(2026, 11, 1, 9, 43);
  const folder = { folderUri: 'content://x/tree/y', folderName: 'Backups' };
  ck(normalisePlan(undefined).keep === 10 && normalisePlan(undefined).at === '18:00' && normalisePlan({ keep: 999, at: 'zz', everyDays: 4 }).keep === 10, 'defaults and repaired values');
  ck(nextBackupAt(DEFAULT_PLAN, now) === null, 'no folder: no next backup');
  const p0 = { ...DEFAULT_PLAN, ...folder };
  ck(nextBackupAt(p0, now).getHours() === 18 && nextBackupAt(p0, now).getDate() === 1, 'first one: today at the plan time');
  ck(!planDue(p0, now) && planDue(p0, new Date(2026, 11, 1, 18, 1)), 'due once the time has come');
  const done = { ...p0, lastOkAt: new Date(2026, 10, 30, 18, 0).toISOString() };
  ck(nextBackupAt(done, now).getDate() === 1 && nextBackupAt(done, now).getHours() === 18, 'every day: the day after the last, at the time');
  ck(nextBackupAt({ ...done, everyDays: 7 }, now).getDate() === 7, 'every week: seven days after');
  ck(!planDue({ ...p0, lastOkAt: new Date(2026, 11, 1, 9, 0).toISOString() }, new Date(2026, 11, 1, 18, 30)), 'done this morning: not due again at 6:30 pm');
  const failed = { ...p0, lastTryAt: new Date(2026, 11, 1, 18, 5).toISOString() };
  ck(!planDue(failed, new Date(2026, 11, 1, 18, 30)) && planDue(failed, new Date(2026, 11, 1, 21, 6)), 'a failed try waits three hours');
  ck(planDue({ ...p0, enabled: false }, new Date(2026, 11, 2)) === false, 'off: never due');
  ck(dayWords(new Date(2026, 11, 1, 18, 0), now) === 'Today, 6:00 pm' && dayWords(new Date(2026, 10, 30, 18, 0), now) === 'Yesterday, 6:00 pm', 'Today / Yesterday wording');
  ck(planWords(done, now).last === 'Yesterday, 6:00 pm' && planWords(DEFAULT_PLAN, now).next === 'Choose where to back up first', 'the screen words');

  const driveOnly = { ...DEFAULT_PLAN, driveFolderUri: 'content://com.google.android.apps.docs.storage/tree/x', phoneOn: false };
  const { placesOf } = await import('../../src/backupSchedule.js');
  ck(nextBackupAt(driveOnly, now) !== null && planDue(driveOnly, new Date(2026, 11, 1, 18, 1)), 'Google Drive alone is enough for the schedule');
  ck(placesOf({ ...p0, driveFolderUri: 'content://x/tree/y' }).phone && placesOf({ ...p0, driveFolderUri: 'content://x/tree/y' }).drive && !placesOf({ ...p0, phoneOn: false }).phone && !placesOf(DEFAULT_PLAN).drive, 'the places are chosen separately: phone, Drive, or both');
  ck(nextBackupAt({ ...p0, phoneOn: false }, now) === null && nextBackupAt({ ...p0, phoneOn: false, driveFolderUri: 'content://x/tree/y' }, now) !== null, 'with the phone off and Drive off nothing is scheduled');
  ck(planWords({ ...driveOnly, lastDrive: { ok: false, error: 'Drive is full' } }, now).driveStatus === 'Drive is full' && planWords({ ...driveOnly, lastDrive: { ok: true, name: 'f.json' } }, now).latestDrive === 'f.json', 'each place has its own result words');

  // Zero loss: the whole app goes into the file and comes back as it was.
  const e = (id, over) => ({ id, type: 'spend', isExpense: true, amount: 10, at: '2026-11-10T10:00:00.000Z', category: 'Food', party: 'x', account: 'a', needsReview: false, ...over });
  let db = JSON.parse(JSON.stringify(DEFAULT_DB));
  db.expenses = { ...db.expenses, accounts: [{ id: 'a', name: 'Bank', kind: 'bank', opening: 100 }], txns: [e('1'), e('2', { category: 'Fuel' })], settlements: [], budgets: { '2026-11': 5000 }, retired: { spendCategories: ['Old'] }, budgetCarryOff: true, dupKept: ['k'] };
  db.settings = { ...db.settings, language: 'te', dupKept: ['z'] };
  db.loans = { items: [{ id: 'l1', dir: 'lent', person: 'Ravi', principal: 500, rate: 0, unit: 'month', type: 'simple', start: '2026-11-01', due: '', closed: false, payments: [{ id: 'p', date: '2026-11-05', amount: 100, account: 'a' }], account: 'a' }] };
  db.deliveries = { items: [{ id: 'm', name: 'Milk', qty: 1, price: 45, unit: 'L', days: [0, 1, 2, 3, 4, 5, 6], every: 1, start: '2026-11-01', times: ['06:30'], time: '06:30', remind: true, autoCount: false, boosts: [], prices: [], remindDays: [0, 1, 2, 3, 4, 5, 6] }], marks: { '2026-11-02': { m: { qty: 1, at: 1 } } }, paid: {}, duesFrom: '2026-12' };
  db.profile = { ...db.profile, name: 'Test' };
  db = syncLinkedEntries(db, new Date(2026, 10, 30, 12));
  ck(fullSections(db).includes('expenses') && fullSections(db).includes('loans') && fullSections(db).includes('profile') && fullSections(db).includes('workTracker'), 'every section of the data is included, not only expenses');
  const file = JSON.parse(JSON.stringify(withIntegrity(buildBackup(db, fullSections(db)))));
  ck(file.full === true && file.integrity.txns === db.expenses.txns.length, 'the file lists what it holds');
  const back = restoreBackup(JSON.parse(JSON.stringify(DEFAULT_DB)), file, 'replace');
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const k of ['expenses', 'loans', 'deliveries', 'settings', 'profile']) ck(same(back[k], db[k]), `restored ${k} is exactly what was saved`);
  ck(back.expenses.txns.filter((x) => x.link).length === db.expenses.txns.filter((x) => x.link).length, 'tool links survive');
  const hurt = JSON.parse(JSON.stringify(file)); hurt.data.expenses.txns.pop();
  ck(!checkIntegrity(hurt).ok && (() => { try { restoreBackup(DEFAULT_DB, hurt, 'replace'); return false; } catch { return true; } })(), 'a file with an entry missing is refused');
  ck(checkIntegrity({ data: {} }).ok, 'an older file without a list is accepted');
  const merged = restoreBackup(back, file, 'merge');
  ck(merged.expenses.txns.length === back.expenses.txns.length, 'restoring the same file again adds nothing twice');
}

export async function runExtra({ ck, section }) {
  const { fileAttempts, folderNameOf, folderRefusal } = await import('../../src/backupSchedule.js');
  section('Folder names and file attempts');
  ck('three attempts, the last without a type that appends an extension', fileAttempts('a-b.json').length === 3 && fileAttempts('a-b.json')[0].name === 'a-b' && fileAttempts('a-b')[1].name === 'a-b.json' && fileAttempts('x')[2].mime === 'application/octet-stream');
  ck('a Google Drive folder is named as such', folderNameOf('content://com.google.android.apps.docs.storage/tree/acc%3D1%3Bdoc%3Dencoded%3DIlxyz') === 'Google Drive folder');
  ck('a phone folder shows its own name', folderNameOf('content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FBackups') === 'Backups');
  ck('an unreadable address gets a plain word', folderNameOf('content://x/tree/acc%3D1%3Bdoc%3Dq') === 'Chosen folder' && folderNameOf('') === 'Chosen folder');
  ck('a refusal names the folder kind and the reason', /Google Drive would not let the app add a new file/.test(folderRefusal('content://com.google.android.apps.docs.storage/tree/a', 'rejected')) && /Android would not/.test(folderRefusal('content://com.android.externalstorage.documents/tree/x')));
  const { isOurBackupName, NEED_FIRST_FILE } = await import('../../src/backupSchedule.js');
  ck('our backup files are recognised, with or without .json', isOurBackupName('monthly-expenses-auto-2026-12-01-093000.json') && isOurBackupName('monthly-expenses-backup-2026-12-01-093000') && isOurBackupName('monthly-expenses-copy-2026-12-01-0930') && !isOurBackupName('holiday-photo.json'));
  const { DRIVE_NOT_USABLE } = await import('../../src/backupSchedule.js');
  ck('the no-access note says what to do instead', /Documents > Backups/.test(DRIVE_NOT_USABLE) && /Share backup/.test(DRIVE_NOT_USABLE));
  const { namesToTrim, cleanKeep } = await import('../../src/backupSchedule.js');
  const files = ['monthly-expenses-auto-2026-12-03-060000.json', 'monthly-expenses-auto-2026-12-03-090000.json', 'monthly-expenses-auto-2026-12-03-210000.json', 'monthly-expenses-auto-2026-12-02-060000.json', 'monthly-expenses-auto-2026-12-01.json', 'holiday.json'];
  ck('several backups on one day are all kept while they are among the newest N', namesToTrim(files, 4).join() === 'monthly-expenses-auto-2026-12-01.json' && namesToTrim(files, 5).length === 0);
  ck('the oldest go first and other files are never touched', namesToTrim(files, 2).join() === 'monthly-expenses-auto-2026-12-03-060000.json,monthly-expenses-auto-2026-12-02-060000.json,monthly-expenses-auto-2026-12-01.json' && !namesToTrim(files, 1).includes('holiday.json'));
  ck('keep is any whole number from 1 to 100', cleanKeep('12') === 12 && cleanKeep(1) === 1 && cleanKeep(100) === 100 && cleanKeep(0) === null && cleanKeep(101) === null && cleanKeep('x') === null);
  ck('the first-file note says what to tap', /Save the first file to Drive/.test(NEED_FIRST_FILE));
}
