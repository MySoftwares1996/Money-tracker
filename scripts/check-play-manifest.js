#!/usr/bin/env node
/**
 * Fails the Google Play build when a permission the Play build leaves out (app.config.js PLAY_LEAVES_OUT and
 * app.json's blockedPermissions) is still asked for in a manifest - in particular the MERGED manifest, which is what
 * goes into the bundle: a library's own manifest can add a permission back unless it is removed with
 * tools:node="remove".
 *
 *   APP_STORE=play node scripts/check-play-manifest.js <AndroidManifest.xml> [...more]
 */
const fs = require('fs');
const path = require('path');

/** The permissions in `perms` that `xml` asks for: a <uses-permission> (or -sdk-23) naming one, not marked remove. */
function askedFor(xml, perms) {
  const found = new Set();
  for (const m of String(xml).matchAll(/<uses-permission(?:-sdk-23)?\b([\s\S]*?)\/?>/g)) {
    const name = /android:name\s*=\s*"([^"]+)"/.exec(m[1])?.[1];
    if (name && perms.includes(name) && !/tools:node\s*=\s*"remove"/.test(m[1])) found.add(name);
  }
  return [...found];
}

/** What the Play build leaves out, worked out the same way the build does (APP_SMS=1 keeps READ_SMS in: the SMS opt-in). */
function leftOut(root = path.resolve(__dirname, '..')) {
  const before = process.env.APP_STORE;
  process.env.APP_STORE = 'play';
  try {
    const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
    return require(path.join(root, 'app.config.js'))({ config: app }).android.blockedPermissions || [];
  } finally {
    if (before === undefined) delete process.env.APP_STORE; else process.env.APP_STORE = before;
  }
}

/**
 * The SMS opt-in (APP_SMS=1): READ_SMS may be in the bundle, RECEIVE_SMS never. Returns the problems found in the SMS permissions of
 * `xml` ([] = fine): without the opt-in no SMS permission may be there at all (leftOut covers it); with it, only READ_SMS.
 */
function smsProblems(xml, optIn) {
  const asked = askedFor(xml, ['android.permission.READ_SMS', 'android.permission.RECEIVE_SMS']);
  if (!optIn) return asked.map((p) => `${p} is in the bundle but this Play build has no SMS opt-in (with_sms = no)`);
  return asked.filter((p) => p !== 'android.permission.READ_SMS').map((p) => `${p} must not be in a Play build (only READ_SMS is allowed with with_sms = yes)`);
}

module.exports = { askedFor, leftOut, smsProblems };

if (require.main === module) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('Give the manifest files to check.'); process.exit(2); }
  const perms = leftOut();
  const optIn = process.env.APP_SMS === '1';
  console.log(`Left out: ${perms.join(' ')}`);
  if (optIn) console.log('::notice::with_sms = yes: this bundle asks for READ_SMS. Google Play must have APPROVED your SMS permission declaration before you upload it, otherwise Play Console may refuse the release.');
  let bad = 0;
  for (const f of files) {
    const xml = fs.readFileSync(f, 'utf8');
    const hits = askedFor(xml, perms);
    for (const p of hits) { console.log(`::error::${p} is in ${f}: the Play build would ask for it`); bad = 1; }
    const sms = smsProblems(xml, optIn);
    for (const m of sms) { console.log(`::error::${m} (${f})`); bad = 1; }
    if (optIn && !askedFor(xml, ['android.permission.READ_SMS']).length && /merged/i.test(f)) console.log(`::warning::READ_SMS is not in ${f} although with_sms = yes`);
    if (!hits.length && !sms.length) console.log(`OK: ${f}`);
  }
  process.exit(bad);
}
