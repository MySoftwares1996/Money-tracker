import { webcrypto } from 'node:crypto';
import { sealCards, openCards } from '../../src/vaultCrypto.js';
import { cardsEntry, cardsInBackup, passwordProblem, cardsBackupLine, restoreCardsWords } from '../../src/cardsBackupCore.js';

const aes = {
  async seal(key, plain, aad) {
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const k = await webcrypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
    const ct = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, k, plain));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
  },
  async open(key, combined, aad) {
    const k = await webcrypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
    return new Uint8Array(await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: combined.slice(0, 12), additionalData: aad }, k, combined.slice(12)));
  },
};
const deps = { aes, iterations: 10000, randomBytes: (n) => webcrypto.getRandomValues(new Uint8Array(n)) };

export async function run({ ck, section }) {
  section('Saved cards in every app backup, never readable');
  const card = { id: 'c1', type: 'credit', bank: 'Yes Bank', network: 'Visa', number: '4111111111111111', expiry: '12/29', cvv: '123', name: 'TEST' };
  const pass = 'my cards backup pass';
  const seal = (list, p) => sealCards(list, p, deps);
  ck('no cards: nothing in the backup', (await cardsEntry([], pass, seal)) === null);
  const off = await cardsEntry([card], '', seal);
  ck('cards but no password: only how many, no card detail', off.count === 1 && off.locked === false && !JSON.stringify(off).includes('4111') && cardsInBackup({ cards: off }) === 'missing');
  const on = await cardsEntry([card], pass, seal);
  const text = JSON.stringify({ local: { cards: on } });
  ck('with a password: sealed, the number and CVV are not in the file', cardsInBackup({ cards: on }) === 'sealed' && !text.includes('4111111111111111') && !text.includes('"123"') && !text.includes('Yes Bank'));
  const back = await openCards(on.sealed, pass, deps);
  ck('the right password brings the card back whole', back.length === 1 && back[0].number === '4111111111111111' && back[0].cvv === '123');
  let wrong = '';
  try { await openCards(on.sealed, 'not the right password', deps); } catch (e) { wrong = e.message; }
  ck('a wrong password opens nothing', /Wrong passphrase/.test(wrong));
  ck('the same file opens with Cards > Import encrypted file (same format)', JSON.parse(on.sealed).kind === 'cards');
  ck('a backup with no cards part is "none"', cardsInBackup({}) === 'none' && cardsInBackup(null) === 'none');

  section('The words and the password rule');
  ck('under 8 characters is refused, 8 is fine', /at least 8 characters for the password/.test(passwordProblem('1234567', '1234567')) && passwordProblem('12345678', '12345678') === '');
  ck('an 8-character password seals and opens', (await openCards(await sealCards([card], 'abcd1234', deps), 'abcd1234', deps)).length === 1);
  ck('two different passwords are refused', passwordProblem('a long enough one', 'a long enough two') === 'The two passwords are different');
  ck('a good password passes', passwordProblem('a long enough one', 'a long enough one') === '');
  ck('Cards page line: on / off', /^On: your 2 cards go/.test(cardsBackupLine(true, 2)) && /^Off: these 3 cards are not in your backups/.test(cardsBackupLine(false, 3)));
  ck('after a restore: came back / waiting / not in the backup', restoreCardsWords({ added: 2 }) === '2 cards came back.' && /waiting: open Cards/.test(restoreCardsWords({ added: 0, waiting: 1 })) && /not in this backup/.test(restoreCardsWords({ added: 0, waiting: 0, missing: 4 })) && restoreCardsWords(null) === '');
}
