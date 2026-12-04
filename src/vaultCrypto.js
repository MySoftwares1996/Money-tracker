import { checkEntry, cleanEntry, findSame } from './vaultCore';
import { cleanCard, checkCard } from './cardsCore';
import { quiet } from './errorLog';
import { cleanHistory } from './vaultSafetyCore';

/**
 * Encrypted export / import of the saved logins.
 *
 * The file holds the logins sealed with AES-256-GCM. The key comes from the passphrase through
 * PBKDF2-HMAC-SHA256 (random 16-byte salt, written in the file with the iteration count). A wrong passphrase
 * or any change to the file fails the GCM check - nothing readable is produced. Nothing about the
 * logins (not even how many) is visible in the file.
 *
 * AES-GCM is done by the phone's native crypto (src/vaultAes.js) and is passed in as `aes`, so this
 * file stays testable under node. SHA-256 / HMAC / PBKDF2 are written out below because the phone's
 * crypto has no password-based key derivation; tests/suites/vault.mjs checks them against node's own.
 */

const EXPORT_KIND = 'passwords';
const EXPORT_VERSION = 1;
export const KDF_ITERATIONS = 600000;   // for new files; the count is written in each file, so older ones (100,000 and 200,000) still open
const MIN_ITER = 10000;
const MAX_ITER = 2000000;     // a file asking for more is refused, so a crafted file cannot freeze the phone
const SALT_BYTES = 16;
export const MIN_PASSPHRASE = 12;       // asked of a NEW export on screen; opening a file accepts any passphrase
export const LEGACY_MIN_PASSPHRASE = 8;   // the account backups' passphrase rule (src/cloudCrypto.js): unchanged
export const LEGACY_KDF_ITERATIONS = 200000;   // and their round count: unchanged
const SEAL_FLOOR = LEGACY_MIN_PASSPHRASE;                    // what sealing itself refuses below (the account backup's own passphrase is 8 or more)
const aadFor = (iterations) => utf8(`MPT-PASSWORDS-V1|PBKDF2-SHA256|${iterations}`);

/* ---------- bytes ---------- */

export function utf8(str) {
  const out = [];
  for (const ch of String(str)) {
    const c = ch.codePointAt(0);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

export function fromUtf8(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i++];
    let c;
    if (b < 0x80) c = b;
    else if (b < 0xe0) c = ((b & 31) << 6) | (bytes[i++] & 63);
    else if (b < 0xf0) { c = ((b & 15) << 12) | ((bytes[i] & 63) << 6) | (bytes[i + 1] & 63); i += 2; }
    else { c = ((b & 7) << 18) | ((bytes[i] & 63) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63); i += 3; }
    s += String.fromCodePoint(c);
  }
  return s;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}
export function fromBase64(str) {
  const clean = String(str).replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64.indexOf(clean[i]), b = B64.indexOf(clean[i + 1]);
    const c = i + 2 < clean.length ? B64.indexOf(clean[i + 2]) : -1;
    const d = i + 3 < clean.length ? B64.indexOf(clean[i + 3]) : -1;
    out[p++] = (a << 2) | (b >> 4);
    if (c >= 0) out[p++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) out[p++] = ((c & 3) << 6) | d;
  }
  return out.subarray(0, p);
}

/* ---------- SHA-256, HMAC, PBKDF2 ---------- */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const IV0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

/** One 64-byte block: `h` (8 words) is updated in place; `w` holds the block in w[0..15] and is used as scratch. */
function compress(h, w) {
  for (let i = 16; i < 64; i++) {
    const a = w[i - 15], b = w[i - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
  }
  let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
  h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
}

const wordsToBytes = (h) => {
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) { out[i * 4] = h[i] >>> 24; out[i * 4 + 1] = (h[i] >>> 16) & 255; out[i * 4 + 2] = (h[i] >>> 8) & 255; out[i * 4 + 3] = h[i] & 255; }
  return out;
};

export function sha256(bytes) {
  const len = bytes.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[len] = 0x80;
  const bits = len * 8;
  const hi = Math.floor(bits / 0x100000000), lo = bits >>> 0;
  const end = padded.length - 8;
  for (let i = 0; i < 4; i++) { padded[end + i] = (hi >>> (24 - 8 * i)) & 255; padded[end + 4 + i] = (lo >>> (24 - 8 * i)) & 255; }
  const h = Uint32Array.from(IV0);
  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = (padded[off + i * 4] << 24) | (padded[off + i * 4 + 1] << 16) | (padded[off + i * 4 + 2] << 8) | padded[off + i * 4 + 3];
    compress(h, w);
  }
  return wordsToBytes(h);
}

function hmacKeyBlock(key) {
  const k = key.length > 64 ? sha256(key) : key;
  const block = new Uint8Array(64);
  block.set(k);
  return block;
}

export function hmacSha256(key, msg) {
  const kb = hmacKeyBlock(key);
  const inner = new Uint8Array(64 + msg.length);
  const outer = new Uint8Array(64 + 32);
  for (let i = 0; i < 64; i++) { inner[i] = kb[i] ^ 0x36; outer[i] = kb[i] ^ 0x5c; }
  inner.set(msg, 64);
  outer.set(sha256(inner), 64);
  return sha256(outer);
}

/** The state after the first (key) block, so each PBKDF2 round below is exactly two compressions. */
function keyedState(kb, pad) {
  const h = Uint32Array.from(IV0);
  const w = new Uint32Array(64);
  for (let i = 0; i < 16; i++) w[i] = ((kb[i * 4] ^ pad) << 24) | ((kb[i * 4 + 1] ^ pad) << 16) | ((kb[i * 4 + 2] ^ pad) << 8) | (kb[i * 4 + 3] ^ pad);
  compress(h, w);
  return h;
}

/**
 * PBKDF2-HMAC-SHA256, 32 bytes out. Hands control back to the screen every few thousand rounds
 * (so a "Working..." message can show) and reports progress 0..1.
 */
export async function pbkdf2Sha256(password, salt, iterations, onProgress) {
  const kb = hmacKeyBlock(password);
  const istate = keyedState(kb, 0x36);
  const ostate = keyedState(kb, 0x5c);
  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  first[salt.length + 3] = 1;                       // block index 1 (one 32-byte block is all that is needed)
  let u = hmacSha256(password, first);
  const uw = new Uint32Array(8);
  const t = new Uint32Array(8);
  for (let i = 0; i < 8; i++) { uw[i] = (u[i * 4] << 24) | (u[i * 4 + 1] << 16) | (u[i * 4 + 2] << 8) | u[i * 4 + 3]; t[i] = uw[i]; }
  const w = new Uint32Array(64);
  const h = new Uint32Array(8);
  w[8] = 0x80000000; w[9] = 0; w[10] = 0; w[11] = 0; w[12] = 0; w[13] = 0; w[14] = 0; w[15] = 768;   // 96 bytes = (64 key + 32 data) * 8 bits
  // Rounds in small slices, and the screen gets the thread back whenever one has run for BREATH_MS: a fixed 4,000 rounds
  // held it for about a third of a second on a slow phone, enough to make each backup's key-making feel like a hang.
  const SLICE = 250;
  const BREATH_MS = 12;
  let since = Date.now();
  for (let done = 1; done < iterations;) {
    const stop = Math.min(iterations, done + SLICE);
    for (; done < stop; done++) {
      for (let i = 0; i < 8; i++) w[i] = uw[i];
      for (let i = 0; i < 8; i++) h[i] = istate[i];
      compress(h, w);
      for (let i = 0; i < 8; i++) w[i] = h[i];           // the inner hash is the outer message; w[8..15] (padding) is unchanged
      for (let i = 0; i < 8; i++) h[i] = ostate[i];
      compress(h, w);
      for (let i = 0; i < 8; i++) { uw[i] = h[i]; t[i] ^= h[i]; }
    }
    if (done < iterations && Date.now() - since < BREATH_MS) continue;
    if (onProgress) onProgress(done / iterations);
    if (done < iterations) { await new Promise((r) => setTimeout(r, 0)); since = Date.now(); }
  }
  return wordsToBytes(t);
}

/* ---------- the export file ---------- */

/** The passphrase as bytes: composed (NFC) form, so the same word typed on another keyboard still matches. */
function passphraseBytes(passphrase) {
  let p = String(passphrase ?? '');
  try { p = p.normalize('NFC'); } catch { /* keep as typed */ }
  return utf8(p);
}

export const checkPassphrase = (p) => (String(p ?? '').length < MIN_PASSPHRASE ? `Use at least ${MIN_PASSPHRASE} characters for the passphrase` : '');
export const checkLegacyPassphrase = (p) => (String(p ?? '').length < LEGACY_MIN_PASSPHRASE ? `Use at least ${LEGACY_MIN_PASSPHRASE} characters for the passphrase` : '');
const checkFloor = (p) => (String(p ?? '').length < SEAL_FLOOR ? `Use at least ${SEAL_FLOOR} characters for the passphrase` : '');

/* The key from the phone's own PBKDF2 when it has one (about 20 times faster than the JS below), else the JS one. The phone's answer is
   checked once against two known vectors first; anything different and it is not used, so a faulty native build can never seal a file
   that cannot be opened. */
const NATIVE_CHECKS = [
  ['password', 'salt', 4096, 'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a'],
  [`${'x'.repeat(100)}\u00e9`, '0123456789abcdef', 3, '0ec0f50904f050c0214ffe5a02f04f5ccd8c3fec6bf169642637573e34dca8e4'],
];
const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const nativeVerdict = new Map();
function nativeWorks(fn) {
  if (!nativeVerdict.has(fn)) {
    nativeVerdict.set(fn, (async () => {
      try {
        for (const [pw, salt, n, want] of NATIVE_CHECKS) {
          const out = await fn(utf8(pw), utf8(salt), n, 32);
          if (!out || out.length !== 32 || toHex(out) !== want) return false;
        }
        return true;
      } catch (e) { quiet('vaultCrypto')(e); return false; }
    })());
  }
  return nativeVerdict.get(fn);
}
export const __forgetNativeVerdicts = () => nativeVerdict.clear();
async function deriveKey(pass, salt, iterations, deps, onProgress) {
  const nat = deps?.pbkdf2Native || deps?.aes?.pbkdf2;
  if (typeof nat === 'function' && await nativeWorks(nat)) {
    try {
      const out = await nat(pass, salt, iterations, 32);
      if (out && out.length === 32) { if (onProgress) onProgress(1); return Uint8Array.from(out); }
    } catch (e) { quiet('vaultCrypto')(e); }
  }
  return pbkdf2Sha256(pass, salt, iterations, onProgress);
}

/**
 * Seals the logins. `deps`: { aes: { seal(key, plain, aad) -> combined bytes }, randomBytes(n), iterations?, now? }.
 * Returns the file's text.
 */
export async function sealLogins(entries, passphrase, deps, onProgress) {
  const problem = checkFloor(passphrase);
  if (problem) throw new Error(problem);
  const iterations = deps.iterations || KDF_ITERATIONS;
  const salt = deps.randomBytes(SALT_BYTES);
  const key = await deriveKey(passphraseBytes(passphrase), salt, iterations, deps, onProgress);
  const body = { exportedAt: (deps.now ? deps.now() : new Date()).toISOString(), logins: (entries || []).map((x) => ({ ...cleanEntry(x), createdAt: x.createdAt || null, updatedAt: x.updatedAt || null, ...(deps.includeHistory && cleanHistory(x.history).length ? { history: cleanHistory(x.history) } : {}) })) };   // old passwords only when asked for
  const sealed = await deps.aes.seal(key, utf8(JSON.stringify(body)), aadFor(iterations));
  return JSON.stringify({
    app: 'Monthly_Expenses',
    kind: EXPORT_KIND,
    version: EXPORT_VERSION,
    note: 'Encrypted with your passphrase. Without it this file cannot be read.',
    kdf: { name: 'PBKDF2-HMAC-SHA256', iterations, salt: toBase64(salt) },
    cipher: 'AES-256-GCM',
    data: toBase64(sealed),
  }, null, 1);
}

/** The app names a file may carry: this app's own, and the older Personal Tracker app's (its exported cards and password files open here too). */
const KNOWN_APPS = ['Monthly_Expenses', 'My_Personal_Tracker'];

/** What a file claims to be, without opening it: { iterations } or throws a plain-English error. `kind`/`noun` are the password file's by default. */
function readHeaderOf(text, kind, noun) {
  let file;
  try { file = JSON.parse(text); } catch (e) { quiet('vaultCrypto')(e); throw new Error(`This is not a Monthly Expenses ${noun} file`); }
  if (!file || !KNOWN_APPS.includes(file.app) || file.kind !== kind || !file.kdf || typeof file.data !== 'string') {
    throw new Error(`This is not a Monthly Expenses ${noun} file`);
  }
  if (file.version !== EXPORT_VERSION) throw new Error('This file was made by a newer version of the app. Update the app and try again');
  const iterations = Number(file.kdf.iterations);
  if (file.kdf.name !== 'PBKDF2-HMAC-SHA256' || file.cipher !== 'AES-256-GCM' || !Number.isInteger(iterations) || iterations < MIN_ITER || iterations > MAX_ITER) {
    throw new Error(`This ${noun} file uses settings this app does not support`);
  }
  return { file, iterations };
}
export const readHeader = (text) => readHeaderOf(text, EXPORT_KIND, 'password');

/** Opens a file made by sealLogins. `deps`: { aes: { open(key, combined, aad) -> plain bytes } }. Returns the saved logins. */
export async function openLogins(text, passphrase, deps, onProgress) {
  const { file, iterations } = readHeader(text);
  const salt = fromBase64(file.kdf.salt || '');
  if (salt.length < 8) throw new Error('This is not a Monthly Expenses password file');
  const key = await deriveKey(passphraseBytes(passphrase), salt, iterations, deps, onProgress);
  let plain;
  try {
    plain = await deps.aes.open(key, fromBase64(file.data), aadFor(iterations));
  } catch (e) { quiet('vaultCrypto')(e);
    throw new Error('Wrong passphrase, or the file is damaged');
  }
  let body;
  try { body = JSON.parse(fromUtf8(plain)); } catch (e) { quiet('vaultCrypto')(e); throw new Error('The file opened but its contents are unreadable'); }
  // A restored login is kept even when its saved link is unusable (cleanEntry then blanks the link).
  return (Array.isArray(body?.logins) ? body.logins : []).filter((x) => !checkEntry({ ...x, link: '' }))
    .map((x) => ({ ...cleanEntry(x), createdAt: x.createdAt || null, updatedAt: x.updatedAt || null, ...(cleanHistory(x.history).length ? { history: cleanHistory(x.history) } : {}) }));
}

/** Which of the opened logins to add: the ones not already saved (same portal and user name), each once. */
export function mergeLogins(existing, incoming) {
  const add = [];
  let skipped = 0;
  for (const x of incoming || []) {
    if (findSame([...(existing || []), ...add], x)) { skipped++; continue; }
    add.push(x);
  }
  return { add, skipped };
}

/* ---------- the cards export: the same sealing, its own kind and its own authenticated label ---------- */

const CARDS_KIND = 'cards';
const cardsAad = (iterations) => utf8(`MPT-CARDS-V1|PBKDF2-SHA256|${iterations}`);

/** Seals the cards (full details) with a passphrase. Same file layout as the password export, `kind: 'cards'`. */
export async function sealCards(cards, passphrase, deps, onProgress) {
  const problem = checkFloor(passphrase);
  if (problem) throw new Error(problem);
  const iterations = deps.iterations || KDF_ITERATIONS;
  const salt = deps.randomBytes(SALT_BYTES);
  const key = await deriveKey(passphraseBytes(passphrase), salt, iterations, deps, onProgress);
  const body = { exportedAt: (deps.now ? deps.now() : new Date()).toISOString(), cards: (cards || []).map((x) => ({ ...cleanCard(x), createdAt: x.createdAt || null, updatedAt: x.updatedAt || null })) };
  const sealed = await deps.aes.seal(key, utf8(JSON.stringify(body)), cardsAad(iterations));
  return JSON.stringify({
    app: 'Monthly_Expenses',
    kind: CARDS_KIND,
    version: EXPORT_VERSION,
    note: 'Encrypted with your passphrase. Without it this file cannot be read.',
    kdf: { name: 'PBKDF2-HMAC-SHA256', iterations, salt: toBase64(salt) },
    cipher: 'AES-256-GCM',
    data: toBase64(sealed),
  }, null, 1);
}

export const readCardsHeader = (text) => readHeaderOf(text, CARDS_KIND, 'cards');

/** Opens a file made by sealCards. Returns the saved cards (an expired one is still restored). */
export async function openCards(text, passphrase, deps, onProgress) {
  const { file, iterations } = readCardsHeader(text);
  const salt = fromBase64(file.kdf.salt || '');
  if (salt.length < 8) throw new Error('This is not a Monthly Expenses cards file');
  const key = await deriveKey(passphraseBytes(passphrase), salt, iterations, deps, onProgress);
  let plain;
  try {
    plain = await deps.aes.open(key, fromBase64(file.data), cardsAad(iterations));
  } catch (e) { quiet('vaultCrypto')(e);
    throw new Error('Wrong passphrase, or the file is damaged');
  }
  let body;
  try { body = JSON.parse(fromUtf8(plain)); } catch (e) { quiet('vaultCrypto')(e); throw new Error('The file opened but its contents are unreadable'); }
  const now = new Date();
  return (Array.isArray(body?.cards) ? body.cards : []).filter((x) => x && !checkCard({ ...x, link: '' }, now, x))
    .map((x) => ({ ...cleanCard(x), createdAt: x.createdAt || null, updatedAt: x.updatedAt || null }));
}

/* ---------- backups: the cards and the logins sealed with the passphrase AND the recovery key ---------- */

/**
 * The backup copies. The key comes from the backup passphrase and a random recovery key together (securityCore.backupSecret), through
 * 600,000 rounds of PBKDF2-HMAC-SHA256 with a random 16-byte salt written in the file, and the data is sealed with AES-256-GCM; the
 * label below is authenticated with it, so a cards copy cannot be passed off as a logins copy. Neither the passphrase nor the recovery
 * key opens it alone. Nothing readable (not even how many) is in the file.
 */
const BACKUP_KINDS = {
  cards: { kind: 'cards-backup', label: 'MPT-CARDS-BACKUP-V1', noun: 'cards backup', key: 'cards', clean: (x) => ({ ...cleanCard(x), createdAt: x.createdAt || null, updatedAt: x.updatedAt || null }) },
  vault: { kind: 'vault-backup', label: 'MPT-VAULT-BACKUP-V1', noun: 'saved logins backup', key: 'logins', clean: (x) => ({ ...cleanEntry(x), createdAt: x.createdAt || null, updatedAt: x.updatedAt || null, ...(cleanHistory(x.history).length ? { history: cleanHistory(x.history) } : {}) }) },
};
const backupAad = (spec, iterations) => utf8(`${spec.label}|PBKDF2-SHA256|${iterations}`);
export const BACKUP_FILE_KINDS = Object.values(BACKUP_KINDS).map((x) => x.kind);

/** Seals `items` ('cards' or 'vault') with `secret` (backupSecret(passphrase, recoveryKey)). Returns the text to keep inside the backup. */
export async function sealBackup(what, items, secret, deps, onProgress) {
  const spec = BACKUP_KINDS[what];
  if (!spec) throw new Error('Unknown backup part');
  if (String(secret ?? '').length < 30) throw new Error('A backup passphrase and a recovery key are needed');
  const iterations = deps.iterations || KDF_ITERATIONS;
  const salt = deps.randomBytes(SALT_BYTES);
  const key = await deriveKey(passphraseBytes(secret), salt, iterations, deps, onProgress);
  const body = { exportedAt: (deps.now ? deps.now() : new Date()).toISOString(), [spec.key]: (items || []).map(spec.clean) };
  const sealed = await deps.aes.seal(key, utf8(JSON.stringify(body)), backupAad(spec, iterations));
  return JSON.stringify({
    app: 'Monthly_Expenses', kind: spec.kind, version: EXPORT_VERSION,
    note: 'Encrypted. It opens only with the backup passphrase and the recovery key together.',
    kdf: { name: 'PBKDF2-HMAC-SHA256', iterations, salt: toBase64(salt) },
    cipher: 'AES-256-GCM', data: toBase64(sealed),
  });
}

/** Opens a copy made by sealBackup. A wrong passphrase or key (or a changed file) throws and gives nothing. Returns the items. */
export async function openBackup(what, text, secret, deps, onProgress) {
  const spec = BACKUP_KINDS[what];
  if (!spec) throw new Error('Unknown backup part');
  const { file, iterations } = readHeaderOf(typeof text === 'string' ? text : JSON.stringify(text), spec.kind, spec.noun);
  const salt = fromBase64(file.kdf.salt || '');
  if (salt.length < 8) throw new Error(`This is not a Monthly Expenses ${spec.noun}`);
  const key = await deriveKey(passphraseBytes(secret), salt, iterations, deps, onProgress);
  let plain;
  try { plain = await deps.aes.open(key, fromBase64(file.data), backupAad(spec, iterations)); }
  catch (e) { quiet('vaultCrypto')(e); throw new Error('Wrong passphrase or recovery key, or the backup is damaged. Nothing was changed.'); }
  let body;
  try { body = JSON.parse(fromUtf8(plain)); } catch (e) { quiet('vaultCrypto')(e); throw new Error('The backup opened but its contents are unreadable'); }
  const list = Array.isArray(body?.[spec.key]) ? body[spec.key] : [];
  const now = new Date();
  if (what === 'cards') return list.filter((x) => x && !checkCard({ ...x, link: '' }, now, x)).map(spec.clean);
  return list.filter((x) => !checkEntry({ ...x, link: '' })).map(spec.clean);
}
