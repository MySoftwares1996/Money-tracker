/**
 * Bank-SMS capture for Daily Expenses: the downloaded app (APK), and a Google Play build made on purpose with the SMS opt-in
 * (workflow with_sms = yes, APP_SMS=1; needs Google's approved declaration). The default Play build has no SMS permission and never reads
 * a message (app.config.js leaves READ_SMS out; src/storeFlavor.js smsInBuild() hides the settings); "Paste a message" works everywhere.
 *
 * What is read: only messages that look like money moved (the native filter SmsFilter.kt, then the tested parser src/sms.js).
 * Everything stays on the phone. The pieces here:
 *   - smsCaptureAllowed / smsReaderAvailable: whether this copy may read SMS at all.
 *   - requestSmsPermission: the system dialog (the explanation sheet is shown by the screen before it).
 *   - capturedRows (pure): messages -> new, de-duplicated entry rows, always waiting for a check (needsReview): nothing is saved without the person looking.
 *   - applyCaptured (pure): the same on a whole db.
 *   - captureNow: reads the phone and applies it to the store with the app's update().
 * Tested in tests/suites/sms-capture.mjs.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import NativeTools from '../modules/native-tools';
import { quiet } from './errorLog';
import { playCopy, playCopyNow, smsInBuild } from './storeFlavor';
import { parseFinancialSms, isAlreadyImported, wasDeleted, isDuplicate } from './sms';
import { prepareSmsRow, learnPayeeRules, learnVpaNames, fillKnownNames, linkRefunds, syncRefundCategories } from './expenseSmart';
import { reconcile, tidyReview } from './smsPairing';

/**
 * Pure, for the tests: may this copy read SMS? Only with the native reader built in, and never a Google Play copy unless that Play
 * build was made with the SMS opt-in (`declared`: the build asks for READ_SMS, see storeFlavor.js smsInBuildFrom).
 */
export const smsCaptureAllowed = ({ play, native, declared }) => !!native && (!play || declared === true);

export const smsReaderAvailable = () => Platform.OS === 'android' && smsCaptureAllowed({ play: playCopy(), native: !!NativeTools?.getRecentSms, declared: smsInBuild() });

/** The same, waiting for the store check the first time. */
export async function smsReaderAvailableNow() {
  await playCopyNow();
  return smsReaderAvailable();
}

export async function hasSmsPermission() {
  if (!smsReaderAvailable() || !NativeTools.hasSmsPermission) return false;
  try { return !!(await NativeTools.hasSmsPermission()); } catch (e) { quiet('smsCapture')(e); return false; }
}

/**
 * The system permission dialog. Returns { granted, blocked }. On Android 13+ a downloaded APK is under "restricted settings":
 * the dialog never appears and the answer comes back at once, so the caller can tell the person to allow it in the app's info screen.
 */
export async function requestSmsPermission() {
  if (!smsReaderAvailable()) return { granted: false, blocked: false };
  if (await hasSmsPermission()) return { granted: true, blocked: false };
  try {
    const started = Date.now();
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_SMS, {
      title: 'Read bank SMS',
      message: 'Monthly Expenses reads bank and card messages on this phone to add your expenses. They are never uploaded.',
      buttonPositive: 'Allow',
    });
    if (res === PermissionsAndroid.RESULTS.GRANTED) return { granted: true, blocked: false };
    return { granted: false, blocked: res === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN || Date.now() - started < 400 };
  } catch (e) { quiet('smsCapture')(e); return { granted: false, blocked: true }; }
}

/** The account (id) whose last four digits or name match the card / account number named in a message, when exactly one does. */
export function accountOfLast4(accounts = [], last4 = '') {
  const l4 = String(last4 || '').trim();
  if (l4.length < 3) return null;
  const hits = (accounts || []).filter((a) => a && (String(a.last4 || a.number || '').endsWith(l4) || String(a.name || '').includes(l4)));
  return hits.length === 1 ? hits[0].id : null;
}

/**
 * Messages [{ id, body, sender, receivedAt }] -> the plan: { rows, patches, drops }. Each message is read once (by id), parsed by src/sms.js
 * (one-time codes, promotions, dues and failed payments are dropped there; a card issuer's "payment received" becomes a card payment, not
 * a spend), skipped when it was deleted before or is already among the entries, filled in like a pasted message (payee memory, ATM,
 * refunds) and matched to an account by its last digits. Then one real-world event is kept as ONE entry (src/smsPairing.js): a purchase
 * the issuer and the bank both told about, a card payment seen from the bank and from the card. Rows always wait for a check (needsReview).
 */
export function capturedPlan(messages, existing = [], { accounts = [], deleted = [], accountMap = {}, now = Date.now(), from = null } = {}) {
  const seen = new Set();
  const candidates = [];
  const stats = { looked: 0, notMoney: 0, deleted: 0, already: 0, tooOld: 0 };      // what became of every message, so "Nothing new" can say why
  const rules = learnPayeeRules(existing);
  const names = learnVpaNames(existing);
  for (const m of messages || []) {
    if (!m || !m.body) continue;
    if (from != null && m.receivedAt && Number(m.receivedAt) < from) { stats.tooOld += 1; continue; }            // dated before the start date: never read
    if (m.id != null) { if (seen.has(String(m.id))) continue; seen.add(String(m.id)); }
    stats.looked += 1;
    const row = parseFinancialSms(m.body, m.sender || '', m.receivedAt ? new Date(Number(m.receivedAt)) : new Date(now));
    if (!row) { stats.notMoney += 1; continue; }
    if (wasDeleted(deleted, row)) { stats.deleted += 1; continue; }
    if (isAlreadyImported([...(existing || []), ...candidates], row) || isDuplicate(candidates, row)) { stats.already += 1; continue; }
    // Refunds are linked to a SAVED payment here; one still waiting (or in this batch) is linked after the batch is merged, below.
    const out = prepareSmsRow(row, { txns: [...(existing || []), ...candidates], accounts, rules, names, accountMap, refundWaiting: false });
    candidates.push({ ...out, needsReview: true });
  }
  const plan = reconcile(candidates, existing, { accounts });
  plan.stats = { ...stats, new: candidates.length, merged: Math.max(0, candidates.length - plan.rows.length) };
  // A refund read before its purchase, or whose purchase is still waiting for review: linked now that the batch is merged.
  const pool = [...plan.rows, ...(existing || []).filter((x) => !plan.drops.has(x.id)).map((x) => (plan.patches[x.id] ? { ...x, ...plan.patches[x.id] } : x))];
  const linked = linkRefunds(pool);
  if (linked !== pool) {
    const ids = new Set(plan.rows.map((r) => r.id));
    plan.rows = linked.filter((r) => ids.has(r.id));
  }
  return plan;
}

/** Just the new rows of the plan (what the older callers and tests use). */
export function capturedRows(messages, existing = [], opts = {}) {
  return capturedPlan(messages, existing, opts).rows;
}

/** db with the plan applied: new rows added, waiting rows that absorbed a message updated (the same db object when nothing changes). */
export function applyCaptured(db, messages, now = Date.now()) {
  const ex = db.expenses || {};
  const plan = capturedPlan(messages, ex.txns || [], { accounts: ex.accounts || [], deleted: ex.deletedSms || [], accountMap: db.settings?.smsAccountMap || {}, now, from: smsFromMs(smsFromOf(db.settings)) });
  lastStats = plan.stats;
  const ids = Object.keys(plan.patches);
  if (!plan.rows.length && !ids.length && !plan.drops.size) return db;
  const kept = (ex.txns || []).filter((x) => !plan.drops.has(x.id)).map((x) => (plan.patches[x.id] ? { ...x, ...plan.patches[x.id] } : x));
  return { ...db, expenses: { ...ex, txns: [...plan.rows, ...kept] } };
}

/** db with the rows already waiting for review tidied: pairs added before these rules existed are merged (the same db object when none). */
export function tidyReviewDb(db) {
  const ex = db?.expenses;
  if (!ex) return db;
  const res = tidyReview(ex.txns || [], ex.accounts || []);
  // Then refunds waiting alone are linked to their payment, and linked refunds take their payment's category once it has one.
  const named = fillKnownNames(res.txns);          // a waiting row that is only a UPI id gets the name you gave that id since
  const txns = syncRefundCategories(linkRefunds(named));
  return res.changed || txns !== res.txns ? { ...db, expenses: { ...ex, txns } } : db;
}

/** The day bank messages are read from (settings.smsFrom, YYYY-MM-DD). Anything else saved there falls back to the default. */
export const SMS_FROM_DEFAULT = '2026-11-01';
export function cleanSmsFrom(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim());
  if (!m) return SMS_FROM_DEFAULT;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const ok = d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
  return ok ? `${m[1]}-${m[2]}-${m[3]}` : SMS_FROM_DEFAULT;
}
export const smsFromOf = (settings) => cleanSmsFrom(settings && settings.smsFrom);
/** Local midnight at the start of that day (a message at 00:00:01 on the day is read; one a second before is not), whatever the time zone. */
export function smsFromMs(ymd) {
  const [y, m, d] = cleanSmsFrom(ymd).split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}
/** How far back the phone is asked to look to reach that day: the days between plus one, between a day and 400 days. */
export function smsWindowSeconds(ymd, now = Date.now()) {
  const secs = Math.ceil((now - smsFromMs(ymd)) / 1000) + 24 * 60 * 60;
  return Math.min(400 * 24 * 60 * 60, Math.max(24 * 60 * 60, secs));
}
/** YYYY-MM-DD for a Date (local). */
export const ymdOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The settings, with defaults: capture is off until the person allows it. */
export const smsSettingsOf = (settings) => ({ capture: settings?.smsCapture === true });

/** Reads what the phone has (the messages the background service kept, and a look back over `seconds`). [] when it cannot read. */
export async function readMessages(seconds = 24 * 60 * 60) {
  if (!(await hasSmsPermission())) return [];
  const out = [];
  try { if (NativeTools.drainSmsQueue) out.push(...((await NativeTools.drainSmsQueue()) || [])); } catch (e) { quiet('smsCapture')(e); }
  // seconds = 0: only what the service kept (the quick check made every few seconds while the app is open); no look back over the inbox.
  if (seconds > 0) { try { out.push(...((await NativeTools.getRecentSms(seconds)) || [])); } catch (e) { quiet('smsCapture')(e); } }
  return out;
}

let current = null;          // the read in progress, so a second caller can wait for it instead of being told "nothing new"
let lastStats = null;
/** What became of the messages the last read looked at: { looked, notMoney, deleted, already, tooOld, new, merged }, or null before any read. */
export const captureStats = () => lastStats;
/** While the app is open, how often the messages the service has seen are picked up (a new bank message becomes an entry to check within this). */
export const SMS_POLL_MS = 4000;

/**
 * The store's update() runs its function on the next render, not at once: the count (and the stats) are read when it has run.
 * If it never runs (the screen went away) the count is 0 after `ms`, so a read can never stay "in progress" for good.
 */
export function appliedCount(update, messages, ms = 3000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(0), ms);
    update((db) => {
      const next = applyCaptured(db, messages);
      clearTimeout(timer);
      resolve(Math.max(0, (next.expenses?.txns?.length || 0) - (db.expenses?.txns?.length || 0)));       // a merged message adds nothing
      return next;
    });
  });
}

/**
 * Reads and adds in one step; returns how many entries were added. `update` is the store's update(). Safe to call often.
 * `wait`: when another read is running (the few-seconds check), wait for it and then read, instead of skipping. A tap on
 * "Read messages now" uses it, and `interactive` also lets the error through so the person is told what went wrong.
 */
export async function captureNow(update, seconds = 24 * 60 * 60, { timeoutMs = 25000, wait = false, interactive = false } = {}) {
  while (current) {
    if (!wait && !interactive) return 0;
    await current.catch(() => {});
  }
  const run = (async () => {
    // A phone that never answers the inbox read must not leave the read "in progress" for good (every later read was skipped until the app was restarted).
    let timer;
    const messages = await Promise.race([readMessages(seconds), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('Reading the messages took too long')), timeoutMs); })]).finally(() => clearTimeout(timer));
    if (!messages.length) { lastStats = { looked: 0, notMoney: 0, deleted: 0, already: 0, tooOld: 0, new: 0, merged: 0 }; return 0; }
    return appliedCount(update, messages);
  })();
  current = run;
  try { return await run; } catch (e) { quiet('smsCapture')(e); if (interactive) throw e; return 0; } finally { if (current === run) current = null; }
}
