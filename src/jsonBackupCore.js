/**
 * The plain JSON backup of Daily Expenses (Settings > Data > Save backup file / Restore from backup file). Pure, so it is tested;
 * src/jsonBackup.js does the file work. A backup holds the `expenses` section (entries, accounts with their types, opening
 * balances and card details, budgets, categories, rules) and `settings`, as { app, schema, exportedAt, data }, the shape of the
 * app's other backups, so a file from the older app opens here too (only its expenses and settings are read). A backup locked
 * with an account key (Google Drive backups) cannot be opened here: the message says so.
 */
import { normaliseBackupFile, isSealedBackup, applyBackup } from './backup';
import { withoutDuplicatesOf } from './dupEntries';
import { checkIntegrity } from './backupSchedule';
import { REMOVED_SECTIONS } from './storeCore';
import { withoutLink } from './links';
import { isInvestmentTrackerBackup, fromInvestmentTracker } from './portfolioCore';

export const JSON_BACKUP_SECTIONS = ['settings', 'expenses', 'deliveries', 'loans'];   // deliveries: Milk & Water (items, daily marks, payments); loans: the Loans tool

export const LOCKED_BACKUP = 'This backup is locked with an account key, so it cannot be opened here. Export it again from the older app as a plain file, or import its CSV and use Accounts > Set up accounts.';

/** A backup file's name: monthly-expenses-backup-2026-11-30.json (the local date). */
export function backupFileName(d = new Date()) {
  const p2 = (n) => String(n).padStart(2, '0');
  return `monthly-expenses-backup-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.json`;
}

/** The file's text as a backup holding expenses: { backup } or { error } with words for the person. Never throws. */
export function parseBackupText(text) {
  try {
    const raw = String(text ?? '');
    if (isSealedBackup(raw)) return { error: LOCKED_BACKUP };
    const json = JSON.parse(raw.replace(/^﻿/, ''));
    if (isInvestmentTrackerBackup(json)) return { backup: fromInvestmentTracker(json) };   // an old Investment Tracker file: its portfolio comes in, nothing else changes
    const backup = normaliseBackupFile(json);
    const ex = backup.data && backup.data.expenses;
    if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return { error: 'This backup has no Daily Expenses data in it.' };
    return { backup };
  } catch (e) {
    return { error: /Not a Monthly Expenses/.test(String(e && e.message)) ? 'This is not a Monthly Expenses backup file.' : 'This file could not be read as a backup.' };
  }
}

/** What a backup holds, for the question before restoring: { entries, accounts, exportedAt }. */
export function backupSummary(backup) {
  const ex = (backup && backup.data && backup.data.expenses) || {};
  return { entries: Array.isArray(ex.txns) ? ex.txns.length : 0, accounts: Array.isArray(ex.accounts) ? ex.accounts.length : 0, exportedAt: backup && backup.exportedAt || '' };
}

/**
 * What restoring would do to what is here: { mine (entries here), inBackup, lost (entries here that the backup does not have: "Replace everything" would
 * delete them), added (entries the backup has that are not here: "Add what is missing" would bring them) }.
 */
export function restoreImpact(db, backup) {
  const here = Array.isArray(db && db.expenses && db.expenses.txns) ? db.expenses.txns : [];
  const there = backup && backup.data && backup.data.expenses && Array.isArray(backup.data.expenses.txns) ? backup.data.expenses.txns : [];
  const hereIds = new Set(here.map((x) => x && x.id));
  const thereIds = new Set(there.map((x) => x && x.id));
  return { mine: here.length, inBackup: there.length, lost: here.filter((x) => x && !thereIds.has(x.id)).length, added: there.filter((x) => x && !hereIds.has(x.id)).length };
}

/** The backup cut down to what this app keeps (expenses, Milk & Water and settings only), then applied: 'merge' adds what is missing, 'replace' overwrites. */
export function restoreBackup(db, backup, mode = 'merge') {
  // A whole-app backup made by this app (backupSchedule.js): every section it holds is restored as it is, tool links included.
  if (backup && backup.full === true && backup.data && typeof backup.data === 'object') {
    const check = checkIntegrity(backup);
    if (!check.ok) throw new Error(`This backup file is damaged (${check.problem}). Nothing was changed.`);
    const all = { ...backup.data };
    for (const k of REMOVED_SECTIONS) delete all[k];
    if (mode !== 'replace' && all.expenses && Array.isArray(all.expenses.txns)) all.expenses = { ...all.expenses, txns: withoutDuplicatesOf(db, all.expenses.txns) };
    return applyBackup(db, { ...backup, data: all }, mode);
  }
  const data = {};
  for (const k of JSON_BACKUP_SECTIONS) if (backup.data && backup.data[k] !== undefined) data[k] = backup.data[k];
  // Entries the older app's tools made (a loan repayment, a goal) keep their amount, date and account; only the tool link goes, so they are ordinary
  // entries here. Milk & Water is a tool of this app: when the backup carries its data (items or payments), its entries keep their link and follow it.
  const d = data.deliveries;
  const milk = !!d && ((Array.isArray(d.items) && d.items.length > 0) || (d.paid && Object.keys(d.paid).length > 0));
  const loans = !!data.loans && Array.isArray(data.loans.items) && data.loans.items.length > 0;
  const settled = !!data.expenses && Array.isArray(data.expenses.settlements) && data.expenses.settlements.length > 0;
  const keeps = (src) => (src === 'delivery' ? milk : src === 'loan' ? loans : src === 'split' ? settled : false);
  if (data.expenses && Array.isArray(data.expenses.txns)) {
    data.expenses = { ...data.expenses, txns: data.expenses.txns.map((x) => (x && x.link && keeps(x.link.src) ? x : withoutLink(x))) };
  }
  // "Add what is missing" must not bring back what is already here under another id (a CSV import, then this file: the same payments twice).
  if (mode !== 'replace' && data.expenses && Array.isArray(data.expenses.txns)) data.expenses = { ...data.expenses, txns: withoutDuplicatesOf(db, data.expenses.txns) };
  return applyBackup(db, { ...backup, data }, mode);
}
