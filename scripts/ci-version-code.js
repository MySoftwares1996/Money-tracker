#!/usr/bin/env node
/**
 * Gives a GitHub build an Android versionCode higher than the app on your
 * phone. EAS keeps its build numbers on its own servers (appVersionSource:
 * "remote") and counts up from 1; a GitHub build would otherwise use 1, and
 * Android refuses to install a lower versionCode over a higher one.
 *
 * versionCode = 1000 + build number, where the workflow's build number is the GitHub run number minus 10 (a fresh series: run 11 is build 1, under the new signing key; before this, run + 200, because this repository's
 * runs restarted from 1 after phones already had builds in the 170s: a lower versionCode is refused by Android), so it is always higher than any
 * EAS build and rises by one with every GitHub build. The Google Play build
 * passes --play: 500000 + its run number, above every downloaded APK, so a
 * phone with the downloaded app can move to the Play one (same signing key).
 * Only the CI's temporary copy of app.json is changed - never your repo.
 */
const fs = require('fs');
const run = Number(process.argv[2]);
const base = process.argv.includes('--play') ? 500000 : 1000;
if (!Number.isInteger(run) || run < 1) {
  console.error('Usage: node scripts/ci-version-code.js <github.run_number> [--play]');
  process.exit(1);
}
const path = 'app.json';
const app = JSON.parse(fs.readFileSync(path, 'utf8'));
app.expo.android = app.expo.android || {};
app.expo.android.versionCode = base + run;
fs.writeFileSync(path, JSON.stringify(app, null, 2));
console.log(`versionCode set to ${app.expo.android.versionCode} (app version ${app.expo.version})`);
