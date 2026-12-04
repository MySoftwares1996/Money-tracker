/**
 * Cryptographically secure random bytes: the engine's own source when it has one, otherwise expo-crypto.
 * Never falls back to Math.random - it throws instead, so a password is never made from guessable numbers.
 * (expo-crypto is loaded on first use: a phone whose installed app predates the module gets this
 * error rather than a crash when the screen opens.)
 */
export function getRandomBytes(n) {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') return c.getRandomValues(new Uint8Array(n));
  try {
    const mod = require('expo-crypto');
    return mod.getRandomBytes(n);
  } catch {
    throw new Error('Secure random numbers are not available in this version of the app. Install the latest app version.');
  }
}
