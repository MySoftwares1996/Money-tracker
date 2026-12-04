import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { quiet } from './errorLog';

/**
 * The Cards tool only keeps card numbers now. These two clean-ups remove what it used to share with the rest of the app:
 *  - stripCardLinks(db): pure, for the data upkeep. Daily Expenses forgets that cards exist: no cardId / cardLabel on entries,
 *    no cardAccounts map, the transfers a card tool made kept as ordinary transfers, no add-on stand-in accounts; an account a card made stays as an ordinary
 *    account (name, balance and history kept). Same db back when nothing is left to remove. Runs again harmlessly.
 *  - cleanupOldCardParts(): the scheduled card reminders are cancelled and the old shared copy of the cards (MPT_CARDS_PUBLIC,
 *    readable without unlocking) is deleted from the encrypted store. Idempotent.
 */
export const OLD_CARD_KIND = 'card-reminder';
export const OLD_PUBLIC_KEY = 'MPT_CARDS_PUBLIC';

export function stripCardLinks(db) {
  const ex = db && db.expenses;
  if (!ex || typeof ex !== 'object') return db;
  let changed = false;
  const accounts = Array.isArray(ex.accounts) ? ex.accounts : [];
  const alias = {};
  for (const a of accounts) if (a && a.aliasOf && a.aliasOf !== a.id) alias[a.id] = a.aliasOf;
  let txns = Array.isArray(ex.txns) ? ex.txns : [];
  const next = [];
  for (const x of txns) {
    if (!x || typeof x !== 'object') { next.push(x); continue; }
    let y = x;
    // A "Card payment from Cards" transfer stays as an ordinary transfer (the money history is kept): only the marker that tied it to the Cards tool goes.
    if (y.source === 'card') { const { source, ...rest } = y; y = rest; changed = true; }
    if (y.link && y.link.src === 'card') { const { link, ...rest } = y; y = rest; changed = true; }
    if (alias[x.account] || alias[x.toAccount]) { y = { ...y, account: alias[x.account] || x.account, toAccount: alias[x.toAccount] || x.toAccount }; changed = true; }
    if ('cardId' in y || 'cardLabel' in y) { const { cardId, cardLabel, ...rest } = y; y = rest; changed = true; }
    next.push(y);
  }
  const used = new Set(next.flatMap((x) => (x ? [x.account, x.toAccount] : [])));
  const accts = [];
  for (const a of accounts) {
    if (a && a.aliasOf) { changed = true; if (used.has(a.id)) { const { card, aliasOf, ...rest } = a; accts.push(rest); } continue; }
    if (a && 'card' in a) { const { card, ...rest } = a; accts.push(rest); changed = true; continue; }
    accts.push(a);
  }
  const hasMap = 'cardAccounts' in ex;
  const settings = db.settings || {};
  const hasSetting = 'cardHideInNotes' in settings;
  if (!changed && !hasMap && !hasSetting) return db;
  const { cardAccounts, ...exRest } = ex;
  const out = { ...db, expenses: { ...exRest, txns: next, accounts: accts } };
  if (hasSetting) { const { cardHideInNotes, ...sRest } = settings; out.settings = sRest; }
  return out;
}

let done = false;
export async function cleanupOldCardParts() {
  if (done) return;
  done = true;
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(all.filter((n) => n.content?.data?.kind === OLD_CARD_KIND).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(quiet('cardsCleanup'))));
  } catch (e) { quiet('cardsCleanup')(e); }
  try { await SecureStore.deleteItemAsync(OLD_PUBLIC_KEY); } catch (e) { quiet('cardsCleanup')(e); }
}
