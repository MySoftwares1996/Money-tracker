/**
 * The phone side of src/backupMoreCore.js: reads the PDF bookmarks, the Most used counts and the widgets' look into a backup's `local`
 * part, and puts them back on a restore (each merged with what the phone has; nothing is deleted).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { quiet } from './errorLog';
import { packLocal, mergeBookmarks, mergeOpens, widgetLookToRestore, pendingSnoozes, snoozeWords } from './backupMoreCore';
import { WIDGET_STYLES, DEFAULT_WIDGET_STYLE, parseStyles } from './widgetStyles';

const BOOKMARKS_KEY = 'MPT_PDF_BOOKMARKS_V1';
const OPENS_KEY = 'MPT_TOOL_OPENS';
const STYLES_KEY = 'MPT_WIDGET_STYLES_V1';
const json = (raw) => { try { return JSON.parse(raw); } catch (e) { quiet('backupLocal')(e); return null; } };

/** The `local` part of a backup, or null when there is nothing to keep. */
export async function packLocalFromPhone() {
  try {
    const got = Object.fromEntries(await AsyncStorage.multiGet([BOOKMARKS_KEY, OPENS_KEY, STYLES_KEY]));
    const snoozes = pendingSnoozes(await require('./tracker').listFullScreenAlarms().catch(() => []));
    return packLocal({ bookmarks: json(got[BOOKMARKS_KEY]), opens: json(got[OPENS_KEY]), widgetLook: got[STYLES_KEY] ? parseStyles(json(got[STYLES_KEY])).all : null, snoozes });
  } catch (e) { quiet('backupLocal')(e); return null; }
}

/**
 * Puts a backup's `local` part on this phone. `db` is the restored data (for the words a snooze rings with).
 * Returns { n: how many kinds of things were restored, snoozes: how many waiting snoozes were set again }.
 */
export async function restoreLocalToPhone(local, db = {}) {
  if (!local || typeof local !== 'object') return { n: 0, snoozes: 0 };
  let n = 0; let snoozes = 0;
  try {
    if (local.pdfBookmarks) {
      const have = json(await AsyncStorage.getItem(BOOKMARKS_KEY));
      await AsyncStorage.setItem(BOOKMARKS_KEY, JSON.stringify(mergeBookmarks(have, local.pdfBookmarks))); n++;
    }
  } catch (e) { quiet('backupLocal')(e); }
  try {
    if (local.toolOpens) { await require('./mostUsedStore').mergeToolOpens((have) => mergeOpens(have, local.toolOpens)); n++; }
  } catch (e) { quiet('backupLocal')(e); }
  try {
    if (local.widgetLook) {
      const store = require('./widgetStyleStore');
      const have = await store.loadWidgetStyles();
      const key = widgetLookToRestore(have.all, DEFAULT_WIDGET_STYLE, local.widgetLook, WIDGET_STYLES.map((s) => s.key));
      if (key) { await store.setAllWidgetStyles(key); n++; }
    }
  } catch (e) { quiet('backupLocal')(e); }
  try {
    const { scheduleFullScreenAlarm, listFullScreenAlarms } = require('./tracker');
    const booked = new Set(await listFullScreenAlarms().catch(() => []));
    for (const x of Array.isArray(local.snoozes) ? local.snoozes : []) {
      if (!x?.id || !(Number(x.at) > Date.now() + 20000) || booked.has(x.id)) continue;
      const w = snoozeWords(db, x.id);
      if (await scheduleFullScreenAlarm(x.id, new Date(Number(x.at)), w.title, w.body)) snoozes++;
    }
  } catch (e) { quiet('backupLocal')(e); }
  return { n, snoozes };
}

/** What a fresh install still needs for reminders and alarms to ring: a list of 'notifications' and / or 'alarms' (empty = all allowed). */
export async function missingAlertPermissions() {
  const out = [];
  try { const p = await require('expo-notifications').getPermissionsAsync(); if (!p?.granted) out.push('notifications'); } catch (e) { quiet('backupLocal')(e); }
  try { if ((await require('./tracker').isExactAlarmAllowed()) === false) out.push('alarms'); } catch (e) { quiet('backupLocal')(e); }
  return out;
}
