/**
 * The Welcome screen (src/WelcomeScreen.js) shows once, on a fresh install: an app with nothing in it yet.
 * "Start fresh" or a restored backup closes it for good (settings.welcomeDone); an app that already has data never shows it.
 */
const len = (a) => (Array.isArray(a) ? a.length : 0);

/** Whether the app holds anything the person made: entries, loans, more than the one starting account, deliveries, goals. */
export function hasData(db) {
  if (!db) return false;
  const ex = db.expenses || {};
  return len(ex.txns) > 0 || len(db.loans?.items) > 0 || len(ex.loans) > 0 || len(ex.accounts) > 1
    || len(db.deliveries?.items) > 0 || len(db.goals?.items) > 0 || len(ex.budgets) > 0;
}

/** Show the Welcome screen: loaded, never closed, and nothing in the app yet. */
export function needsWelcome(db, ready = true) {
  if (!ready || !db) return false;
  if (db.settings?.welcomeDone) return false;
  return !hasData(db);
}

/** An app with data that has not been marked yet (an install from before the Welcome screen): marked so it never shows. */
export function shouldMarkWelcomeDone(db, ready = true) {
  return !!(ready && db && !db.settings?.welcomeDone && hasData(db));
}

/** "Backup from 4 Dec 2026: 1,204 entries, 7 accounts." for the confirm step. */
export function restoreLine(sum, locale) {
  const when = sum?.exportedAt ? new Date(sum.exportedAt).toLocaleDateString(locale || [], { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const n = Number(sum?.entries) || 0;
  const a = Number(sum?.accounts) || 0;
  return `${when ? `Backup from ${when}: ` : ''}${n.toLocaleString('en-IN')} ${n === 1 ? 'entry' : 'entries'}, ${a} ${a === 1 ? 'account' : 'accounts'}.`;
}
