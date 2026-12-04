#!/usr/bin/env node
/**
 * Bumps app.json for a release: `node scripts/version.mjs apk` (1.0.0 -> 1.1.0, new runtime version and versionCode) or
 * `node scripts/version.mjs ota` (1.1.0 -> 1.1.1). Prints the new version.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { bumpExpo } from '../src/versionCore.js';

const kind = process.argv[2];
const file = new URL('../app.json', import.meta.url);
const json = JSON.parse(readFileSync(file, 'utf8'));
json.expo = bumpExpo(json.expo, kind);
writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
console.log(json.expo.version);
