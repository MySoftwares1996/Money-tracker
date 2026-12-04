#!/usr/bin/env node
/**
 * Switches on over-the-air updates for this app: `node scripts/set-expo-project.mjs <expo project id>`.
 * Writes updates.url, the production channel header and extra.eas.projectId into app.json (the project is made on expo.dev, or with
 * `npx eas-cli init`, and its id is a UUID). An APK built after this carries them; an APK built before never receives updates.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = String(process.argv[2] || '').trim();
if (!UUID.test(id)) { console.error('Usage: node scripts/set-expo-project.mjs <expo project id>  (a UUID such as 1b2c3d4e-....)'); process.exit(1); }

const file = new URL('../app.json', import.meta.url);
const json = JSON.parse(readFileSync(file, 'utf8'));
json.expo.updates = {
  url: `https://u.expo.dev/${id}`,
  requestHeaders: { 'expo-channel-name': 'production' },
  checkAutomatically: 'ON_LOAD',
  fallbackToCacheTimeout: 0,
};
json.expo.extra = { ...(json.expo.extra || {}), eas: { projectId: id } };
writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
console.log(`Over-the-air updates point at project ${id}.`);
