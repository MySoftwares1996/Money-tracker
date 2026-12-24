/**
 * Pure store logic: defaults, merging, and the split-key persistence layout.
 *
 * Kept free of React and JSX on purpose, so this can be imported and tested
 * under plain node. store.js re-exports everything here, so callers are
 * unaffected and keep importing from '../store'.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { formatMoney } from './currency';

export const KEY = 'MPT_DB_V1';

/**
 * Single source of truth for fallback values.
 *
 * Screens must read from here rather than inlining their own `|| 60`, because
 * a scattered fallback silently disagrees with DEFAULT_DB the moment either
 * one is edited.
 */
export const DEFAULTS = {
  stepGoal: 8000,
  heightCm: 170,
  weightKg: 70,
  firstNagAfterMin: 5,
  wtSlotMinutes: 10,
  taskRepeatMinutes: 60,
};

export const DEFAULT_DB = {
  schema: 2,
  // Personal details (Settings > profile). Height and weight are steps.heightCm / steps.weightKg.
  profile: {
    displayName: '', photo: '', createdAt: null, dob: null, gender: '', bloodGroup: '', phone: '', email: '',
    emergencyName: '', emergencyPhone: '', allergies: '', conditions: '',
    // The email proved with a code sent to it, and when (src/userSheetCore.js).
    emailVerified: '', emailVerifiedAt: null,
  },
  settings: {
    // 'en', 'te' (Telugu) or 'hi' (Hindi): the app's own words (src/i18n.js).
    language: 'en',
    // The Welcome screen (src/WelcomeScreen.js) was closed: Start fresh, a restore, or an app that already had data.
    welcomeDone: false,
    recapHidden: '',   // the month whose recap card was hidden on the Dashboard ('YYYY-MM')
    payday: { day: null, scope: 'all' },   // Money until payday: the salary day (null: learnt from your entries) and which accounts count
    unusual: 'big',      // unusual charge alerts: 'off' | 'big' | 'all'
    unusualNotify: false, // also notify (once per alert)
    unusualOk: [],       // alerts answered (It's fine / Keep both)
    unusualNotified: [], // alerts already notified
    fontLevel: 1,              // Small; theme.js reads it through fontLevelOf (Small until a size is picked)
    fontChosen: false,
    // Set by the user in Work Tracker > Config. Empty means the built-in view.
    workTrackerUrl: '',
    // Default ringtone per alert group; individual tasks can override theirs.
    ringtones: { task: 'default', attendance: 'default' },   // 'attendance' is the name the saved choice has always had: it is the default alert sound for water, alarms and the rest
    // The daily "review today's expenses" alert (src/expenseReview.js).
    expenseReview: { enabled: true, time: '21:00' },
    // Gold & Silver: the Indian price adjustment in percent (0-20) and the person's own rate per gram of pure metal (null = off) (src/goldCore.js).
    metalAdjust: { gold: 6, silver: 6 },
    metalOwn: { gold: null, silver: null },
    metalOwnAt: { gold: null, silver: null },   // when each own rate was set (ISO), for the "check Google again" line
    // Settings > Arrange Home: the Home cards in order, [{ key, on }]; null = the default order (src/homeCardsCore.js).
    homeCards: null,
    // Settings > Tools & layout: the bottom tab Home opens on ('home', 'work', 'money', 'health', 'tools') and the Most used row on Home (src/mostUsedCore.js).
    startTab: 'home',
    mostUsed: true,
    dailySummary: { enabled: false, hour: 21 },
    // The morning brief: the day ahead and yesterday in one notification (src/morningBriefCore.js).
    morningBrief: { enabled: false, time: '07:30' },
    // Sunday-evening look at the week ahead (src/weeklyDigestCore.js).
    weeklyDigest: { enabled: false, hour: 19 },
    // Settings > Look > Appearance: 'light' (default), 'dark' or 'system' (follow the phone's dark mode). src/nightModeCore.js.
    appearance: 'system',     // follow the phone's light / dark mode (Material You)
    lookStyle: 'ledger',       // Style: 'ledger' (Ledger, the default), 'material' (Material 3), 'ios', 'glass', 'clean' or 'bento' (src/nightModeCore.js)
    lookStyleChosen: false,    // true once the person picks a style, so a saved 'clean' is a choice and not the old default
    // Settings > Look > Reduce transparency: solid panels and a plain background instead of the glass look (src/glass.js).
    reduceTransparency: false,
    // Smooth and soft mode is retired (src/smoothMode.js): the live motion always plays in full.
    smoothMode: false,
    // Settings > Look > Animations: 'always' (the app's own live motion, the default) or 'follow' (the phone's Remove animations switch).
    motionMode: 'always',
    glassBlur: true,           // Settings > Look and feel > Glass blur: real blur behind the iOS look's floating bar (src/blurSafe.js); off = the see-through bar
    // The drawn signature (a small PNG) kept for signing PDFs in the editor; empty until one is drawn.
    signature: '',
    // The newest release the person has been told about (src/releaseNotes.js).
    whatsNewSeen: '',
    // Asking to let the app keep running in the background on Xiaomi-type phones: times asked, last time, and when they went through it.
    bgSetup: { count: 0, at: null, doneAt: null },
    // Set by the person (Settings > Backup > Link your account) to verify once more and receive the account key backups are locked with.
    cloudRelink: false,
    // Minutes the Password Manager stays open after you leave the app (0: it locks at once).
    vaultGraceMin: 1,    // 1 for a new install; a saved choice (the old default, 2, included) is kept as it is
  },
  expenses: {
    txns: [],
    mainCategories: ['Needs', 'Wants', 'Savings'],
    // Kept for anything that still reads a single flat list (filters, search);
    // always kept as the union of spendCategories + incomeCategories.
    categories: ['Food', 'Travel', 'Bills', 'Health', 'Shopping', 'Unknown', 'Salary', 'Refund', 'Cashback', 'Interest'],
    // Spend and income use their own category lists, so picking a category on
    // a Spend never offers Salary/Refund/Cashback and vice versa.
    spendCategories: ['Food', 'Travel', 'Bills', 'Health', 'Shopping', 'Unknown'],
    incomeCategories: ['Salary', 'Refund', 'Cashback', 'Interest', 'Other'],
    paymentModes: ['UPI', 'Cash', 'Debit Card', 'Credit Card', 'Bank Transfer', 'Wallet'],
    subCategoryList: [],
    tags: [],                // none until you create one
    accounts: [
      { id: 'cash', name: 'Cash', kind: 'cash', opening: 0 },
    ],
    budgets: {},
    categoryBudgets: {},
    // Budgets per Main category (Needs/Wants/Savings), keyed the same way as
    // categoryBudgets: { [monthKey]: { [mainCategory]: amount } }.
    mainCategoryBudgets: {},
    // One-tap entries: [{ id, label, amount, party, main, category, sub, tags, account }].
    favourites: [],
    // Money lent and borrowed: [{ id, person, direction: 'lent'|'borrowed', amount, at, dueAt, note, repayments }].
    loans: [],
    // Spending per day before the one "limit crossed" notification (0 = no limit), and the day it was last given.
    dailyLimit: 0,
    dailyLimitAlerted: null,
  },
  screenTime: { goalMin: 240, days: {}, limits: [] },
  water: { goalMl: 2500, glassMl: 250, log: {}, remind: { enabled: true, everyMin: 60, from: '08:00', to: '21:00', stopAtGoal: true } },
  steps: { daily: {}, hourly: {}, goal: DEFAULTS.stepGoal, useHardware: true, heightCm: DEFAULTS.heightCm, weightKg: DEFAULTS.weightKg },

  investments: {
    txns: [],
    sips: [],
    sipSkips: {},               // "sipId:2026-10": true - a month whose SIP the user chose to skip (src/investmentPlans.js)
    brokerStatements: {},       // the holdings statement last imported through Match, per kind (src/BrokerCheck.js)
    marketData: {},
    plDaily: {},                // 'YYYY-MM-DD' -> that day's saved figures (value, invested, realised, unrealised, XIRR, the day's move): src/investPlCore.js
    goals: [],
    assetTypes: ['Mutual Fund', 'Stock', 'ETF', 'Gold', 'Fixed Deposit', 'PPF', 'EPF'],
    assetNames: [],
  },

  calculator: { history: [] },

  /** Habit tracker (src/habitCore.js): habits, the places that warn about them, and the daily check-ins. */
  habits: { items: [], places: [], log: {} },
  // Medicines with dose times; log: { day: { medicineId: { 'HH:MM': { status, at, used } } } } (src/medicineCore.js).
  medicines: { items: [], log: {} },
  // Birthdays and anniversaries (src/occasionCore.js).
  occasions: { items: [] },
  // Passport, licence, RC, PUC... with expiry reminders (src/documentCore.js).
  documents: { items: [] },
  // Warranty Vault (src/warrantyCore.js) and the Emergency card (src/emergencyCore.js).
  warranties: { items: [] },
  emergency: {},
  // Milk, water can, newspaper...: what comes each day, the days skipped and the month-end amount (src/deliveryCore.js).
  deliveries: { items: [], marks: {} },
  // Money lent or borrowed, with part-payments (src/loanCore.js).
  loans: { items: [] },
  // Interest Calculator calculations saved to look at again, newest first (src/interestSaved.js).
  interestCalcs: [],
  // Net worth page (src/netWorthCore.js): one { id: 'YYYY-MM', month, value } a month, saved when the page opens.
  netWorth: { history: [] },
  // Savings goals (src/goalsCore.js).
  goals: { items: [] },
  // The Calendar's own events, and the sources hidden with its filter chips (src/calendarExtras.js).
  calendar: { items: [], hidden: [], deleted: [] },   // deleted: [{ id, at }] marks kept 90 days so a restore or sync does not bring a deleted event back
  // Gold and silver holdings (src/goldCore.js). The rates are not kept here: they have their own storage key (src/goldRates.js).
  gold: { items: [] },

  // Vehicles with their fuel and service logs (src/vehicleCore.js).
  vehicles: { items: [], fuel: [], services: [] },
  // Shopkeeper: customer and supplier ledger (src/shopCore.js). Its entries live under their own key (see SLICES).
  shop: { parties: [], entries: [], accounts: [], settings: { shopName: '', upi: '', lang: '' } },
  // Alarm clock (src/alarmCore.js).
  alarms: { items: [] },
  // Timer: the saved quick timers and sequences, the screen's choices (prefs) and finished timers (history); running timers stay in MPT_TIMERS (src/timerPlus.js).
  timer: { quick: [], prefs: {}, history: [] },
  // Walking reminders and the sitting alert (src/walkCore.js).
  walk: { reminders: [], sitting: { enabled: false, afterMin: 60, from: '09:00', to: '18:00', days: [1, 2, 3, 4, 5], repeatEveryMin: 30, maxRepeats: 3, mode: 'alarm' } },

  /** Note Pad (src/notesCore.js): every note, under its own storage key (see SLICES). */
  notes: { items: [] },

  /**
   * Transactions merge across every statement uploaded, deduped by date +
   * wage-month + type + amounts, so uploading a later period's passbook adds
   * to the running ledger instead of replacing it. `imports` is just the
   * upload history for transparency; `snapshots` is kept only so an old
   * install's already-saved data isn't dropped by the merge.
   */
  epfo: { member: {}, establishment: {}, transactions: [], closingBalance: null, imports: [], snapshots: [] },

  /**
   * Patient-wise hospital records: Patient -> Doctor -> {prescriptions,
   * reports, vaccinations}. Attachments are soft copies only, kept as local
   * files (see src/attachments.js), not base64 in this JSON - the single app
   * backup in Settings embeds them as base64 only inside the export file.
   */
  healthRecords: {
    patients: [], // { id, name, relation, dob, bloodGroup, doctors: [...] }
  },

  /** Insurance tool (src/insuranceCore.js): policies with their document files, the person's needs, and saved web research. */
  insurance: { policies: [], needs: {}, research: [] },

  // Vital readings judged against age-based ranges (src/healthMeasures.js). "You" are implied, not in people.
  healthMeasures: { people: [], readings: [] },

  workTracker: {
    tasks: [],
    categories: ['Payments', 'Reconciliation', 'Compliance', 'Documentation', 'Query'],
    statuses: ['Pending', 'With bank', 'In progress', 'Blocked'],
    assignees: ['Me', 'Bank', 'Accounts'],
    holidays: [],
    config: { scriptUrl: '', profileName: '', autoSync: true, slotMinutes: 10 },
    nudges: { walk: { on: false, everyMin: 60 }, water: { on: false, everyMin: 60 }, from: '10:00', to: '19:00' },
    lastSyncAt: null,
    syncState: 'idle',
  },
  meta: { lastBackupAt: null },

  /**
   * The Working Dashboard was removed from the app. Its saved data is kept
   * as it is (loaded, written and backed up unchanged) so nothing is lost.
   *
   * It was a work-item register: Dashboard/Register/Done/Holidays/Bin, ported from
   * the user's own existing web app. `entries` is a high-volume collection
   * (hundreds to thousands of rows over time) - see SLICES below. Separate
   * from the older, unused `workTracker` above rather than repurposing it,
   * since that one's categories/statuses/assignees are a different shape
   * from an earlier design and may still be sitting in an old backup file.
   */
  workingDashboard: {
    entries: [],
    categories: [],
    priorities: ['High', 'Medium', 'Low'],
    statuses: ['Not Yet Started', 'In-Progress', 'Pending'],
    assignees: ['Self'],
    holidays: [],
    leaveDays: [],
    fixedActivities: [],
    activityLog: [],
    timeSlotHoldMin: 10,
    alarmRingtone: 'default',
    // When Working Dashboard alerts ring (workingDashboard.js entryAlertPlan): warnings before the due
    // time, a full-screen alarm at it, warnings before the deadline, and the times a date-only entry
    // is announced (the evening before, the morning of).
    alerts: { dueLeadMin: [60, 15], deadline: true, fullScreen: true, followUps: true, warningsRing: false, morning: '09:30', evening: '18:00' },
    reminders: {
      walk: { enabled: false, start: '11:00', end: '19:30', everyMin: 90 },
      water: { enabled: false, start: '10:00', end: '19:30', everyMin: 60 },
    },
    // The same Apps Script deployment the user's existing web app talks to
    // (Cloud Sync, Gmail Fetch Mail, and the AI Daily Report all go through
    // this one URL). Empty until Config > Cloud Sync is filled in.
    cloudSyncUrl: '',
    paymentIntro: null, // null = use workingDashboardReport.js's DEFAULT_PAYMENT_INTRO
    // Bumped whenever categories/priorities/statuses/assignees or
    // holidays/leaveDays change locally, so firebaseSync.js's push() knows
    // the meta docs need writing - the same "newest timestamp wins" rule
    // the Apps Script sync already uses for its own lists/calendar bundle.
    listsUpdatedAt: 0,
    calendarUpdatedAt: 0,
    // Entries deleted forever on this phone, waiting to be deleted in Firestore too. Without them
    // the cloud copy came straight back on the next sync.
    deletedIds: [],
    // Every entry ever deleted forever here, kept so a Cloud Sync (sheet) pull does not re-add it.
    purgedIds: [],
  },
};

function deepMerge(base, patch) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return patch === undefined ? base : patch;
  const out = { ...base };
  for (const k of Object.keys(patch || {})) {
    const v = patch[k];
    if (v === null && base[k] !== null && typeof base[k] === 'object') continue;     // a saved null must not wipe a whole section (screens read its fields)
    out[k] = (v && typeof v === 'object' && !Array.isArray(v)) ? deepMerge(base[k] ?? {}, v) : v;
  }
  return out;
}
export { deepMerge };

/**
 * High-volume collections live under their own storage keys.
 *
 * Everything used to sit in one JSON blob that was re-serialised on every
 * write, so typing a single character into an amount field rewrote the whole
 * transaction history. These collections are the ones that actually grow
 * (roughly 1.2 MB a year between them); the remaining "core" is a few KB of
 * settings, categories and config, which is cheap to write every time.
 *
 * read()  pulls a slice out of the full object
 * write() puts one back
 */
export const SLICES = [
  { key: 'MPT_TXNS_V1',     label: 'Transactions',       empty: [], read: (d) => d.expenses?.txns,     write: (d, v) => ({ ...d, expenses: { ...d.expenses, txns: v } }) },
  { key: 'MPT_STEPS_HR_V1', label: 'Step history',       empty: {}, read: (d) => d.steps?.hourly,      write: (d, v) => ({ ...d, steps: { ...d.steps, hourly: v } }) },
  { key: 'MPT_WT_TASKS_V1', label: 'Work tracker tasks', empty: [], read: (d) => d.workTracker?.tasks, write: (d, v) => ({ ...d, workTracker: { ...d.workTracker, tasks: v } }) },
  { key: 'MPT_NOTES_V1',   label: 'Notes',              empty: [], read: (d) => d.notes?.items,        write: (d, v) => ({ ...d, notes: { ...d.notes, items: v } }) },
  { key: 'MPT_SHOP_ENTRIES_V1', label: 'Shopkeeper entries', empty: [], read: (d) => d.shop?.entries, write: (d, v) => ({ ...d, shop: { ...d.shop, entries: v } }) },
  { key: 'MPT_WD_ENTRIES_V1', label: 'Working Dashboard entries', empty: [], read: (d) => d.workingDashboard?.entries, write: (d, v) => ({ ...d, workingDashboard: { ...d.workingDashboard, entries: v } }) },
];

/** The object minus every slice - what gets written on an ordinary edit. */
export function coreOf(data) {
  let core = data;
  for (const s of SLICES) core = s.write(core, s.empty);
  return core;
}

/**
 * Saves snapshots of the app's data. Only what changed is written (a collection by reference, the small core
 * by its JSON), one write at a time and in the order asked for - a big collection is stored in several steps,
 * and two overlapping writes could leave the older snapshot on disk last - and a write that fails is forgotten
 * as saved, so the next save writes it again instead of treating the disk as up to date for ever.
 * `isBlocked` stops all writing (data that could not be read must not be overwritten with empty defaults).
 */
export function createSaver({ slices = SLICES, core = coreOf, write = (w) => writeStored(w), isBlocked = () => false, onError = () => {}, onSaved = () => {} } = {}) {
  const last = {};
  let lastCore = '';
  let chain = Promise.resolve();

  async function doWrite(snapshot) {
    if (isBlocked()) return;
    const writes = [];
    for (const s of slices) {
      const cur = s.read(snapshot);
      if (cur !== last[s.key]) {
        writes.push([s.key, JSON.stringify(cur ?? s.empty)]);
        last[s.key] = cur;
      }
    }
    const coreJson = JSON.stringify(core(snapshot));
    if (coreJson !== lastCore) {
      writes.push([KEY, coreJson]);
      lastCore = coreJson;
    }
    if (!writes.length) return;
    try {
      await write(writes);
      onSaved();
    } catch (e) {
      onError(e);
      for (const [key] of writes) {
        if (key === KEY) lastCore = '';
        else last[key] = undefined;
      }
    }
  }

  return {
    /** Writes what changed in `snapshot`; resolves once it (and every save before it) has finished. */
    save(snapshot) {
      const run = chain.then(() => doWrite(snapshot));
      chain = run.catch(() => {});
      return run;
    },
    /** The data just read from disk is what is stored: nothing needs writing until it changes. */
    loaded(assembled) {
      for (const s of slices) last[s.key] = s.read(assembled);
    },
    /** Treat everything as unsaved (a restore replaced the data). */
    forgetAll() {
      lastCore = '';
      for (const s of slices) last[s.key] = undefined;
    },
  };
}

/**
 * Tools that were removed from the app. Their data is dropped on load and on
 * restore, so an old install or an old backup file cannot bring them back.
 * (Tasks and EPFO both came back in later versions.)
 * Formats still found in older backup files, for anyone recovering them by hand:
 *   hydration: { log: { 'YYYY-MM-DD': { total, ... } } }
 *   journal:   { days: { 'YYYY-MM-DD': { mood (1-5), note, tags, sleepHours, at } }, remind: { enabled, time } }
 *   bills:     the removed Bills tool: { items: [{ id, name, kind, repeat, day, amount, paid: {...}, link }], ignoredSubs }
 *   subscriptions: the removed Subscriptions tool's choices { cancelled, confirmed, dismissed, remind }
 *   attendance: the removed Attendance tool: { shiftStart, shiftEnd, breakMinutes, holidays, days, leaves, salary ... }; erased on the first start after it went (its days key MPT_ATT_DAYS_V1 and the office place settings.office with it)
 *   chats:     the removed Messages tool's copy of the chats: { items: { [chatId]: { name, messages: [{ id, text, by, at, att }] } },
 *              seen, prefs, stars, upi, unread }
 */
export const REMOVED_SECTIONS = ['hydration', 'journal', 'chats', 'bills', 'subscriptions', 'attendance', 'tasks', 'taskTypes', 'todos'];   // the last three: the removed To-Do and Work To-Do tools (the list, its categories, and the copy a backup carried); the to-dos themselves lived under MPT_TODOS_V1
/** Storage keys that belonged to removed tools, deleted on the next load (MPT_CHATS_V1: the Messages tool's chats). */
const REMOVED_KEYS = ['MPT_HYD_LOG_V1', 'MPT_CHATS_V1', 'MPT_ATT_DAYS_V1', 'MPT_PENDING_PUNCHES', 'MPT_TODOS_V1'];
/**
 * Settings of removed tools, left out of the next save: the removed Famous places tool's on/off switch, the removed
 * Messages tool's message alerts, Messages lock and read receipts, and the removed automatic bank-SMS reading's switch
 * and timers (smsAuto; the newer smsCapture is a live setting), and the removed app lock: its on/off and fingerprint choice (appLock), the widgets' "show while locked"
 * (widgets) and the PIN-locked tools (toolLock). (expenses.deletedSms, the list of deleted bank messages, is live again.)
 */
const REMOVED_SETTINGS = ['landmarks', 'messageAlerts', 'messagesLock', 'readReceipts', 'smsAuto', 'appLock', 'widgets', 'toolLock', 'office'];   // removed Famous places tool, Messages, bank-SMS reading, the app lock, then the Attendance tool's office place
const REMOVED_EXPENSES = [];

export function withoutRemoved(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = { ...obj };
  for (const k of REMOVED_SECTIONS) delete out[k];
  if (out.settings && typeof out.settings === 'object' && REMOVED_SETTINGS.some((k) => k in out.settings)) {
    out.settings = { ...out.settings };
    for (const k of REMOVED_SETTINGS) delete out.settings[k];
  }
  if (out.expenses && typeof out.expenses === 'object' && REMOVED_EXPENSES.some((k) => k in out.expenses)) {
    out.expenses = { ...out.expenses };
    for (const k of REMOVED_EXPENSES) delete out.expenses[k];
  }
  return out;
}

/** Stitches the core and the slice keys back into one object for the UI. */
export function assemble(core, slices) {
  let out = deepMerge(DEFAULT_DB, withoutRemoved(core) || {});
  for (const s of SLICES) {
    const v = slices[s.key];
    if (v !== undefined && v !== null) out = s.write(out, v);
  }
  return out;
}

/**
 * JSON.parse that cannot take the whole app down. A damaged value is kept
 * aside (`corrupt`) instead of being thrown away, because the next ordinary
 * edit would otherwise overwrite it with an empty default and lose whatever
 * could still have been recovered by hand.
 */
function safeParse(raw, key, corrupt) {
  if (raw == null) return null;
  try { return JSON.parse(raw); } catch { corrupt[key] = raw; return null; }
}

/** The core must be a plain object; anything else (a string, a number, an array) is kept aside as damaged. */
function parseCore(raw, corrupt) {
  const v = safeParse(raw, KEY, corrupt);
  if (v === null || (typeof v === 'object' && !Array.isArray(v))) return v;
  corrupt[KEY] = raw;
  return null;
}

/* ---------- large values, stored in pieces ---------- */

/**
 * Android's AsyncStorage reads each value through a 2 MB cursor window, so a
 * collection that grew past that (a few years of transactions or register
 * entries) could no longer be read at all - the app opened on "Your data
 * couldn't be opened". A value longer than this is written as numbered
 * pieces, with a small manifest under its own key naming them. Characters,
 * not bytes: 400k characters stay under 2 MB even at 4 bytes each.
 */
export const CHUNK_CHARS = 400000;
const CHUNK_MARK = '{"__chunks":';
const chunkKey = (key, gen, i) => `${key}__${gen}_${i}`;
const isChunkOf = (key) => (k) => k.startsWith(`${key}__`);
// Keys known to have pieces in storage, so an ordinary save of short values skips the stale-piece sweep.
const pieced = new Set();
const readManifest = (raw) => {
  if (typeof raw !== 'string' || !raw.startsWith(CHUNK_MARK)) return null;
  try { const m = JSON.parse(raw); return Number(m.__chunks) > 0 && m.gen ? m : null; } catch { return null; }
};

/** Pairs for one value: as it is when short, else the pieces and then the manifest (written last). */
export function chunkPairs(key, json, gen = Date.now().toString(36)) {
  if (typeof json !== 'string' || json.length <= CHUNK_CHARS) return [[key, json]];
  const pairs = [];
  for (let i = 0, n = 0; i < json.length; i += CHUNK_CHARS, n++) pairs.push([chunkKey(key, gen, n), json.slice(i, i + CHUNK_CHARS)]);
  pairs.push([key, JSON.stringify({ __chunks: pairs.length, gen, length: json.length })]);
  return pairs;
}

/**
 * multiGet that puts pieced values back together. Each piece is read on its
 * own, so no single read comes near the limit. A piece that is missing
 * leaves the value as an unreadable string, kept aside like any damaged one.
 */
export async function readStored(keys) {
  const pairs = await AsyncStorage.multiGet(keys);
  const out = [];
  for (const [k, raw] of pairs) {
    const m = readManifest(raw);
    if (!m) { out.push([k, raw]); continue; }
    pieced.add(k);
    const parts = [];
    for (let i = 0; i < m.__chunks; i++) parts.push(await AsyncStorage.getItem(chunkKey(k, m.gen, i)));
    out.push([k, parts.every((p) => typeof p === 'string') ? parts.join('') : `${raw} (pieces missing)`]);
  }
  return out;
}

/**
 * multiSet for values that may be long. New pieces go in before the manifest
 * that names them, and older pieces are removed only after, so a write cut
 * short leaves the previous copy readable.
 */
let writeQueue = Promise.resolve();
/** A phone's storage that stalls must not hold every later save behind it for ever: a write that has not finished in this long is given up (and saved again with the next change). */
export const WRITE_LIMIT_MS = 60000;
const limited = (promise, ms = WRITE_LIMIT_MS) => new Promise((resolve, reject) => {
  const id = setTimeout(() => reject(new Error('Saving took too long and was given up; it is tried again with the next change.')), ms);
  promise.then((v) => { clearTimeout(id); resolve(v); }, (e) => { clearTimeout(id); reject(e); });
});

export function writeStored(pairs) {
  // One write at a time: a save's sweep must never see - and remove - another save's new pieces.
  const run = writeQueue.then(() => limited(writeStoredNow(pairs)));
  writeQueue = run.catch(() => {});
  return run;
}

async function writeStoredNow(pairs) {
  const gen = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const pieces = [];
  const heads = [];
  const keep = new Set();
  for (const [k, v] of pairs) {
    const ps = chunkPairs(k, v, gen);
    ps.slice(0, -1).forEach((p) => { pieces.push(p); keep.add(p[0]); });
    heads.push(ps[ps.length - 1]);
  }
  for (const p of pieces) await AsyncStorage.setItem(p[0], p[1]);   // one piece per write, each under the limit
  await AsyncStorage.multiSet(heads);
  const swept = pairs.map(([k]) => k).filter((k) => pieced.has(k) || heads.some(([h, v]) => h === k && readManifest(v)));
  if (!swept.length) return;
  const all = AsyncStorage.getAllKeys ? await AsyncStorage.getAllKeys().catch(() => []) : [];
  const stale = all.filter((k) => swept.some((key) => isChunkOf(key)(k)) && !keep.has(k));
  if (stale.length) await AsyncStorage.multiRemove(stale).catch(() => {});
  swept.forEach((k) => (heads.some(([h, v]) => h === k && readManifest(v)) ? pieced.add(k) : pieced.delete(k)));
}

/** Every storage key belonging to these keys, pieces included - for clearing them. */
export async function storedKeysOf(keys) {
  const all = AsyncStorage.getAllKeys ? await AsyncStorage.getAllKeys().catch(() => []) : [];
  return [...keys, ...all.filter((k) => keys.some((key) => isChunkOf(key)(k)))];
}

export async function loadAll() {
  const pairs = await readStored([KEY, ...SLICES.map((s) => s.key), ...REMOVED_KEYS]);
  const map = Object.fromEntries(pairs);
  const corrupt = {};
  const core = map[KEY] ? parseCore(map[KEY], corrupt) : null;

  const slices = {};
  let migrated = false;
  // Rewriting the core (migrated) is what drops a removed tool's data from it.
  if (core && REMOVED_SECTIONS.some((k) => k in core)) migrated = true;
  // The removed To-Do tool's own storage key (and any damaged copy kept beside it) goes at the first start after it went.
  const todoLeft = AsyncStorage.getAllKeys ? (await AsyncStorage.getAllKeys().catch(() => [])).filter((k) => String(k).startsWith('MPT_TODOS_V1')) : [];
  if (REMOVED_KEYS.some((k) => map[k] != null) || todoLeft.length) {
    await AsyncStorage.multiRemove([...(await storedKeysOf(REMOVED_KEYS)), ...todoLeft]).catch(() => {});
  }
  for (const s of SLICES) {
    const parsed = map[s.key] ? safeParse(map[s.key], s.key, corrupt) : null;
    if (parsed !== null) {
      slices[s.key] = parsed;
    } else if (map[s.key]) {
      continue;                       // present but damaged: never "migrate" the core's empty placeholder over it
    } else if (core) {
      // Older install: the slice is still inside the main blob. Lift it out.
      const inline = s.read(core);
      if (inline !== undefined && inline !== null) { slices[s.key] = inline; migrated = true; }
    }
  }
  return { core, slices, migrated, corrupt };
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const todayKey = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
export const monthKey = (d = new Date()) => todayKey(d).slice(0, 7);
export const addMonths = (mk, n) => {
  const [y, m] = mk.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return monthKey(d);
};
export const monthLabel = (mk) => {
  const [y, m] = mk.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString([], { month: 'long', year: 'numeric' });
};
/** 8537 -> "8.5k", 12400 -> "12k", 1250000 -> "1.3M": short enough to sit above a narrow bar. */
export function compactNumber(n) {
  const v = Math.round(Number(n) || 0);
  const trim = (x) => x.replace(/\.0$/, '');
  if (Math.abs(v) >= 1e6) return `${trim((v / 1e6).toFixed(1))}M`;
  if (Math.abs(v) >= 1e4) return `${Math.round(v / 1e3)}k`;
  if (Math.abs(v) >= 1e3) return `${trim((v / 1e3).toFixed(1))}k`;
  return String(v);
}

/** "₹1,749", and "−₹1,749" for negatives rather than "₹-1,749". */
export const inr = (n) => {
  const v = Number(n) || 0;
  const body = formatMoney(v);
  return v < 0 ? '\u2212' + body : body;
};

/**
 * A quantity (fund units, shares) exactly as it was entered or imported -
 * never forced to a fixed number of decimals the way a currency figure is.
 * A holding total is a running sum of many rows, so it is rounded to 6
 * places first purely to drop binary floating-point noise (0.1 + 0.2
 * territory), then trailing zeros are trimmed - it never rounds away a real
 * digit the source (a manual entry or an imported file) actually had.
 */
export const fmtUnits = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return '-';
  return Number(Number(n).toFixed(6)).toString();
};

/**
 * True once the app holds anything actually worth not losing. Gates the
 * backup reminder below so a fresh install with nothing entered yet is never
 * nagged to back up an empty database.
 */
export function hasAnyData(db) {
  return (
    (db.expenses?.txns?.length || 0) > 0 ||
    (db.investments?.txns?.length || 0) > 0 ||
    (db.workingDashboard?.entries?.length || 0) > 0 ||
    (db.epfo?.transactions?.length || 0) > 0 ||
    (db.healthRecords?.patients?.length || 0) > 0 ||
    (db.healthMeasures?.readings?.length || 0) > 0 ||
    (db.healthMeasures?.reports?.length || 0) > 0 ||
    Object.keys(db.water?.log || {}).length > 0 ||
    Object.keys(db.steps?.daily || {}).length > 0 ||
    (db.habits?.items?.length || 0) > 0 ||
    (db.insurance?.policies?.length || 0) > 0 ||
    (db.medicines?.items?.length || 0) > 0 ||
    (db.occasions?.items?.length || 0) > 0 ||
    (db.documents?.items?.length || 0) > 0 ||
    (db.warranties?.items?.length || 0) > 0 ||
    (db.vehicles?.items?.length || 0) > 0 ||
    (db.deliveries?.items?.length || 0) > 0 ||
    (db.loans?.items?.length || 0) > 0 ||
    (db.shop?.parties?.length || 0) > 0 ||
    (db.alarms?.items?.length || 0) > 0 ||
    (db.walk?.reminders?.length || 0) > 0
  );
}


/** How long to wait before trying a failed save again: 2, 4, 8 and 15 s for the 1st to 4th failure in a row, then null (stop). Pure. */
export function saveRetryDelay(failures = 0) {
  const steps = [2000, 4000, 8000, 15000];
  return failures >= 0 && failures < steps.length ? steps[failures] : null;
}
