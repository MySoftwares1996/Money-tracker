/**
 * The rules of the protection the Cards and Passwords tools share (pure, tested in tests/suites/secure-vaults.mjs): what the settings are
 * and their defaults, the growing wait after wrong unlocks, the lock after no touch, the recovery key, and how strong a backup
 * passphrase is. No React, no storage and no phone calls in here.
 */

/* ---------- the settings (all kept in the app's settings, every one has a safe default) ---------- */

export const IDLE_OPTIONS = [[15, '15 seconds'], [30, '30 seconds'], [60, '1 minute'], [120, '2 minutes']];
export const HIDE_OPTIONS = [[10, '10 seconds'], [15, '15 seconds'], [30, '30 seconds']];
export const CLIP_OPTIONS = [[10, '10 seconds'], [15, '15 seconds'], [30, '30 seconds']];
export const IDLE_DEFAULT = 30;
export const HIDE_DEFAULT = 15;
export const CLIP_DEFAULT = 15;

const pick = (options, value, fallback) => (options.some(([n]) => n === Number(value)) ? Number(value) : fallback);
/** Seconds of no touch before a tool locks itself while it is open. */
export const idleSeconds = (s) => pick(IDLE_OPTIONS, s?.secIdleSec, IDLE_DEFAULT);
/** Seconds a shown number, CVV or password stays shown. */
export const hideSeconds = (s) => pick(HIDE_OPTIONS, s?.secHideSec, HIDE_DEFAULT);
/** Seconds a copied secret stays on the clipboard. */
export const clipSeconds = (s) => pick(CLIP_OPTIONS, s?.secClipSec, CLIP_DEFAULT);
/** Screenshots, screen recording and the recent-apps picture are blank unless switched off. */
export const shotsBlocked = (s) => s?.vaultBlockShots !== false;
/** Cards and passwords go into backups (only ever locked) unless switched off. */
export const backupIncludes = (s) => s?.secBackupInclude !== false;
export const optionLabel = (options, n) => (options.find(([v]) => v === n) || options[0])[1];

/* ---------- wrong unlocks: the wait grows ---------- */

/** How long to wait after this many wrong unlocks in a row: none for the first two, then 30 s, 1 min, 5 min and 15 min for every one after. */
export const WAITS_MS = [0, 0, 0, 30000, 60000, 300000];
export const MAX_WAIT_MS = 900000;
export const lockoutMs = (fails) => {
  const n = Math.max(0, Math.floor(Number(fails) || 0));
  return n >= WAITS_MS.length ? MAX_WAIT_MS : WAITS_MS[n];
};
export const FRESH_LOCK = { fails: 0, until: 0 };
/** The state after one more wrong unlock. */
export function recordFail(state, now) {
  const fails = Math.max(0, Math.floor(Number(state?.fails) || 0)) + 1;
  const wait = lockoutMs(fails);
  return { fails, until: wait ? now + wait : 0 };
}
/** The state after a right unlock: everything forgotten. */
export const recordSuccess = () => ({ ...FRESH_LOCK });
/** Milliseconds still to wait (0 = unlock may be tried). A clock set back never stretches the wait past the longest one. */
export function waitLeft(state, now) {
  const left = Number(state?.until || 0) - now;
  return left > 0 ? Math.min(left, MAX_WAIT_MS) : 0;
}
/** "30 seconds", "1 minute 5 seconds", "5 minutes". */
export function waitText(ms) {
  const total = Math.max(1, Math.ceil(ms / 1000));
  if (total < 60) return `${total} second${total === 1 ? '' : 's'}`;
  const m = Math.floor(total / 60); const s = total % 60;
  return `${m} minute${m === 1 ? '' : 's'}${s ? ` ${s} second${s === 1 ? '' : 's'}` : ''}`;
}
/** A cancelled prompt is not a wrong try; only a real failure counts. */
export const countsAsFail = (res) => !!res && !res.ok && !res.cancelled;

/* ---------- lock after no touch ---------- */

/** True when the last touch was `idleSec` seconds ago or more. */
export const idleExpired = (lastTouch, now, idleSec) => !!lastTouch && now - lastTouch >= Number(idleSec) * 1000;

/* ---------- the recovery key ---------- */

/** No 0/O or 1/I/L: a key that is read out or typed from paper is never misread. */
export const KEY_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const KEY_LENGTH = 24;
export const KEY_GROUP = 4;

/** A new 24-character key from secure random bytes, as six groups of four: XXXX-XXXX-XXXX-XXXX-XXXX-XXXX. `randomBytes(n)` -> Uint8Array. */
export function makeRecoveryKey(randomBytes) {
  const out = [];
  const limit = 256 - (256 % KEY_ALPHABET.length);          // no modulo bias: bytes above this are skipped
  while (out.length < KEY_LENGTH) {
    const bytes = randomBytes(KEY_LENGTH * 2);
    for (const b of bytes) {
      if (b < limit) out.push(KEY_ALPHABET[b % KEY_ALPHABET.length]);
      if (out.length === KEY_LENGTH) break;
    }
  }
  return out.join('');
}
/** Capital letters and digits only: what a person types back (dashes, spaces and case do not matter). */
export const normalizeRecoveryKey = (k) => String(k ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const formatRecoveryKey = (k) => (normalizeRecoveryKey(k).match(new RegExp(`.{1,${KEY_GROUP}}`, 'g')) || []).join('-');
export const validRecoveryKey = (k) => {
  const n = normalizeRecoveryKey(k);
  return n.length === KEY_LENGTH && [...n].every((c) => KEY_ALPHABET.includes(c));
};
/** What the backup key is made from: the passphrase and the recovery key together (neither alone opens a backup). */
export const backupSecret = (passphrase, recoveryKey) => `${String(passphrase ?? '')}\u0001${normalizeRecoveryKey(recoveryKey)}`;

/* ---------- how strong a backup passphrase is ---------- */

export const BACKUP_MIN = 12;
const COMMON = /^(password|passw0rd|qwerty|letmein|welcome|admin|iloveyou|abc123|123456|111111|000000)/i;
/** { ok, level: 'weak' | 'fair' | 'strong', problem } for a backup passphrase: 12 or more characters, not a single repeated character, not a common word, and a mix. */
export function backupPassphraseStrength(p) {
  const s = String(p ?? '');
  if (s.length < BACKUP_MIN) return { ok: false, level: 'weak', problem: `Use at least ${BACKUP_MIN} characters` };
  if (new Set(s).size < 5) return { ok: false, level: 'weak', problem: 'Use more different characters' };
  if (COMMON.test(s) || /^(.{1,3})\1+$/.test(s)) return { ok: false, level: 'weak', problem: 'That is too easy to guess' };
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(s)).length;
  if (kinds >= 3 || s.length >= 20) return { ok: true, level: 'strong', problem: '' };
  return { ok: true, level: 'fair', problem: '' };
}
