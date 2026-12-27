/**
 * The saved cards inside every app backup (pure parts; the phone side is src/cardsBackup.js). Tested in tests/suites/cards-backup.mjs.
 *
 * The backup file itself is plain JSON in a folder or Google Drive, so card numbers and CVVs never go into it readable: they go in
 * sealed with the cards backup password (the same AES-256-GCM + PBKDF2 file as Cards > Export), at backup.local.cards:
 *   { count, sealed }   the cards, locked with the password the owner set (kept in the phone's secure store for automatic backups);
 *   { count, locked: false }  cards exist but no password is set yet: the file says so (no card details), and the screens warn.
 * A restore opens them with the password saved on this phone, or keeps them waiting until it is typed on the Cards page.
 */
/** The shortest cards backup password (the owner's choice: 8; the sealing itself refuses anything shorter). */
export const CARDS_PASS_MIN = 8;

/** What a backup's local part holds about cards: 'none' | 'sealed' | 'missing' (cards were on the phone but no password was set). */
export function cardsInBackup(local) {
  const c = local && local.cards;
  if (!c || !(Number(c.count) > 0)) return 'none';
  return typeof c.sealed === 'string' && c.sealed.length > 0 ? 'sealed' : 'missing';
}

/** The entry for backup.local.cards: built with `seal(cards, pass)`; null when there are no cards. Never holds a card detail unsealed. */
export async function cardsEntry(cards, pass, seal) {
  const list = Array.isArray(cards) ? cards : [];
  if (!list.length) return null;
  if (!pass) return { count: list.length, locked: false };
  return { count: list.length, sealed: await seal(list, pass) };
}

/** A new cards backup password is long enough and typed the same twice; '' when fine, else the problem in words. */
export function passwordProblem(pass, confirm) {
  if (String(pass ?? '').length < CARDS_PASS_MIN) return `Use at least ${CARDS_PASS_MIN} characters for the password`;
  if (pass !== confirm) return 'The two passwords are different';
  return '';
}

/** The line the Cards page shows about backups. */
export function cardsBackupLine(hasPass, count) {
  if (hasPass) return count ? `On: your ${count === 1 ? 'card goes' : `${count} cards go`} into every backup, locked with your cards backup password` : 'On: cards you add go into every backup, locked with your password';
  return count ? `Off: ${count === 1 ? 'this card is' : `these ${count} cards are`} not in your backups yet. Set a password to include them` : 'Set a password so cards you add go into your backups';
}

/** Words for after a restore, about the cards in the file: '' when there were none. */
export function restoreCardsWords(res) {
  if (!res) return '';
  if (res.added > 0) return `${res.added} ${res.added === 1 ? 'card' : 'cards'} came back.`;
  if (res.waiting > 0) return `${res.waiting} ${res.waiting === 1 ? 'card is' : 'cards are'} waiting: open Cards and enter your cards backup password.`;
  if (res.missing > 0) return `${res.missing} ${res.missing === 1 ? 'card was' : 'cards were'} not in this backup (no cards backup password was set on that phone).`;
  return '';
}
