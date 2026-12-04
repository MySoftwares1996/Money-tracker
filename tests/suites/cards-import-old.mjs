import { webcrypto } from 'node:crypto';
import { sealCards, openCards, readCardsHeader } from '../../src/vaultCrypto.js';

// A small AES-GCM stand-in for the phone's (expo-crypto): the file layout and the key derivation are the app's own.
const aes = {
  async seal(key, plain, aad) {
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const k = await webcrypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
    const ct = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, k, plain));
    const out = new Uint8Array(iv.length + ct.length); out.set(iv); out.set(ct, iv.length); return out;
  },
  async open(key, combined, aad) {
    const k = await webcrypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
    return new Uint8Array(await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: combined.slice(0, 12), additionalData: aad }, k, combined.slice(12)));
  },
};
const deps = { aes, iterations: 10000, randomBytes: (n) => webcrypto.getRandomValues(new Uint8Array(n)) };

export async function run({ ck, section }) {
  section('Cards: an exported cards file from the older Personal Tracker app opens here');
  const card = { bank: 'HDFC', type: 'debit', network: 'visa', number: '4111111111111111', name: 'Ravi Kumar', expiry: '12/30', cvv: '123' };
  const text = await sealCards([card], 'a long enough passphrase 123', deps);
  ck('a file made by this app opens', (await openCards(text, 'a long enough passphrase 123', deps)).length === 1);
  const old = JSON.stringify({ ...JSON.parse(text), app: 'My_Personal_Tracker' });
  ck('the same file marked as the older app\'s is accepted, not refused as "not a cards file"', !!readCardsHeader(old).file);
  const cards = await openCards(old, 'a long enough passphrase 123', deps);
  ck('and it opens with the same passphrase and gives the card back', cards.length === 1 && cards[0].number === '4111111111111111');
  let msg = '';
  try { readCardsHeader(JSON.stringify({ ...JSON.parse(text), app: 'Something_Else' })); } catch (e) { msg = e.message; }
  ck('a file from any other app is still refused', /not a/i.test(msg));
}
