import fs from 'node:fs';
import { hasData, needsWelcome, shouldMarkWelcomeDone, restoreLine } from '../../src/welcomeCore.js';
import { DEFAULT_DB } from '../../src/storeCore.js';
const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

export async function run({ ck, section }) {
  section('Welcome screen: Start fresh / Restore from backup on a fresh install');
  const fresh = JSON.parse(JSON.stringify(DEFAULT_DB));
  ck('a fresh install has no data and shows Welcome', !hasData(fresh) && needsWelcome(fresh, true));
  ck('not before the data has loaded', !needsWelcome(fresh, false));
  ck('closed once (Start fresh or a restore): never again', !needsWelcome({ ...fresh, settings: { ...fresh.settings, welcomeDone: true } }));
  const withTxn = { ...fresh, expenses: { ...fresh.expenses, txns: [{ id: 'a', amount: 5 }] } };
  ck('an app with entries never shows it, and is marked done', !needsWelcome(withTxn) && shouldMarkWelcomeDone(withTxn, true));
  ck('loans or a second account count as data too', hasData({ ...fresh, loans: { items: [{ id: 'l' }] } }) && hasData({ ...fresh, expenses: { ...fresh.expenses, accounts: [{}, {}] } }));
  ck('a marked app is not marked again', !shouldMarkWelcomeDone({ ...withTxn, settings: { ...withTxn.settings, welcomeDone: true } }, true));
  ck('the default settings say not done yet', DEFAULT_DB.settings.welcomeDone === false);
  const line = restoreLine({ exportedAt: '2026-12-04T10:00:00Z', entries: 1204, accounts: 7 }, 'en-GB');
  ck('the confirm line names the date, entries and accounts', /Backup from 4 Dec 2026: 1,204 entries, 7 accounts\./.test(line), line);
  ck('one entry, one account read naturally', restoreLine({ entries: 1, accounts: 1 }) === '1 entry, 1 account.');
  const w = src('src/WelcomeScreen.js');
  ck('restore checks the file, asks, replaces, brings back Investments and closes Welcome', /parseBackupText\(text\)/.test(w) && /checkIntegrity\(parsed\.backup\)/.test(w) && /restoreBackup\(db, restored, 'replace'\)/.test(w) && /restorePhoneLocal\(restored\.local, 'replace'\)/.test(w) && /done\(\);/.test(w));
  ck('an Investment Tracker file restores only Investments', /portfolioOnly/.test(w));
  const m = src('src/shell/MainTabs.js');
  ck('the shell shows Welcome over everything on a fresh install', /\{welcome \? <WelcomeScreen \/> : null\}/.test(m) && /needsWelcome\(data, ready\)/.test(m));
}
