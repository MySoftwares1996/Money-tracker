#!/usr/bin/env node
/**
 * Uploads the Play build's .aab to Google Play's Internal testing track and rolls it out, with its release name and notes,
 * so nothing has to be downloaded and uploaded by hand. Run by .github/workflows/play-bundle.yml after the bundle is built.
 *
 *   node scripts/play-upload.mjs <file.aab> <package> <release name> <notes>
 *
 * The Google Cloud service account's key comes from the PLAY_SERVICE_ACCOUNT_JSON environment variable (a GitHub secret);
 * it is never printed or written to disk. Uses only Node's own crypto and fetch: no third-party code gets the key.
 * Google Play Developer API v3: edits.insert -> edits.bundles.upload -> edits.tracks.update -> edits.commit.
 */
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';
const UPLOAD = 'https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const NOTES_MAX = 500;      // Play's limit for one language's release notes

const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** The signed request for an access token (a JWT), from the service account key. Pure apart from the signing. */
export function signedAssertion(key, now = Math.floor(Date.now() / 1000)) {
  if (!key?.client_email || !key?.private_key) throw new Error('PLAY_SERVICE_ACCOUNT_JSON is not a service account key (no client_email or private_key).');
  const head = b64url({ alg: 'RS256', typ: 'JWT' });
  const claims = b64url({ iss: key.client_email, scope: SCOPE, aud: key.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sign = createSign('RSA-SHA256');
  sign.update(`${head}.${claims}`);
  return `${head}.${claims}.${sign.sign(key.private_key).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}`;
}

/**
 * The release notes as Play wants them: the lines given with " | " between them become "• " lines, cut to Play's 500
 * characters. Empty notes give a plain default.
 */
export function releaseNotes(text) {
  const lines = String(text || '').split(/\s*\|\s*|\n/).map((s) => s.trim().replace(/^[•\-*]\s*/, '')).filter(Boolean);
  const out = (lines.length ? lines : ['Fixes and improvements.']).map((s) => `• ${s}`).join('\n');
  return out.length <= NOTES_MAX ? out : `${out.slice(0, NOTES_MAX - 1).replace(/\s+\S*$/, '')}…`;
}

/** What the Internal testing track is set to: this one release, rolled out to every internal tester. */
export const trackBody = (versionCode, name, notes) => ({
  track: 'internal',
  releases: [{ name, versionCodes: [String(versionCode)], status: 'completed', releaseNotes: [{ language: 'en-IN', text: notes }] }],
});

async function call(url, opts, what) {
  const r = await fetch(url, opts);
  const text = await r.text();
  if (!r.ok) {
    let msg = text;
    try { msg = JSON.parse(text)?.error?.message || text; } catch { /* plain text */ }
    throw new Error(`${what} failed (${r.status}): ${String(msg).slice(0, 600)}`);
  }
  return text ? JSON.parse(text) : {};
}

async function main() {
  const [aab, pkg, name, notesText] = process.argv.slice(2);
  if (!aab || !pkg || !name) throw new Error('Usage: play-upload.mjs <file.aab> <package> <release name> [notes]');
  let key;
  try { key = JSON.parse(process.env.PLAY_SERVICE_ACCOUNT_JSON || ''); } catch { throw new Error('PLAY_SERVICE_ACCOUNT_JSON is not valid JSON: paste the whole key file into the secret.'); }

  const tok = await call(key.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedAssertion(key) }),
  }, 'Signing in with the service account');
  const auth = { Authorization: `Bearer ${tok.access_token}` };

  const edit = await call(`${API}/${pkg}/edits`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{}' }, 'Opening a Play edit');
  console.log('Uploading the bundle to Google Play…');
  const bundle = await call(`${UPLOAD}/${pkg}/edits/${edit.id}/bundles?uploadType=media`, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/octet-stream' }, body: readFileSync(aab),
  }, 'Uploading the bundle');
  const notes = releaseNotes(notesText);
  await call(`${API}/${pkg}/edits/${edit.id}/tracks/internal`, {
    method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(trackBody(bundle.versionCode, name, notes)),
  }, 'Setting the Internal testing release');
  await call(`${API}/${pkg}/edits/${edit.id}:commit`, { method: 'POST', headers: auth }, 'Publishing the release');
  console.log(`Done: release "${name}" (version code ${bundle.versionCode}) is rolling out to internal testers.`);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((e) => { console.log(`::error::${e.message}`); process.exit(1); });
}
