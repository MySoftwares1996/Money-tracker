/**
 * Password manager logic with no storage or screens in it: tidying what was typed, checking it,
 * and grouping the saved logins portal by portal. src/vault.js keeps them in the device's encrypted store.
 */

/** Two spellings of one portal ("Gmail", " gmail ") are the same portal. */
export const portalKey = (name) => String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** A web host a link can point to: a dotted name, an IPv4 address or localhost, with an optional :port. */
const okHost = (h) => /^(localhost|(\d{1,3}\.){3}\d{1,3}|[a-z0-9-]+(\.[a-z0-9-]+)+)(:\d{1,5})?$/i.test(h)
  && (!/^(\d{1,3}\.){3}\d{1,3}/.test(h) || h.split(':')[0].split('.').every((n) => Number(n) <= 255));

/** A portal address as typed ("hdfcbank.com") made openable: https:// added when no scheme is given; only web addresses are kept ('' when unusable). */
export function cleanLink(v) {
  const t = String(v ?? '').trim();
  if (!t) return '';
  const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`;
  const m = /^https?:\/\/([^\s/?#]+)([/?#]\S*)?$/i.exec(full);
  return m && okHost(m[1]) ? full : '';
}

/**
 * A login's portal link, forgiving: spaces typed inside it are taken out ("RBLBank .com" -> rblbank.com), and a link that still cannot
 * be opened ("mpin", "RBL Bank") is left out. Saving a login is never refused because of its link.
 */
export const looseLink = (v) => cleanLink(String(v ?? '').replace(/\s+/g, ''));

/** Something was typed as the portal link but it cannot be opened. */
export const linkIsBad = (v) => !!String(v ?? '').trim() && !cleanLink(v);

/** What was typed, tidied: portal and user name trimmed, the password left exactly as typed (spaces can be part of it). */
export function cleanEntry(input = {}) {
  return {
    portal: String(input.portal ?? '').trim().replace(/\s+/g, ' '),
    username: String(input.username ?? '').trim(),
    password: String(input.password ?? ''),
    link: looseLink(input.link),
  };
}

/** The first thing wrong with an entry, or '' when it can be saved. */
export function checkEntry(input) {
  const e = cleanEntry(input);
  if (!e.portal) return 'Enter the portal name';
  if (!e.username) return 'Enter the user name';
  if (!e.password) return 'Enter the password';
  // A portal link that cannot be opened never stops a save (it is tidied or left out, see looseLink).
  return '';
}

/** A saved entry with the same portal and user name (another one than `ignoreId`), or undefined. */
export function findSame(entries, input, ignoreId) {
  const e = cleanEntry(input);
  return (entries || []).find((x) => (ignoreId == null || x.id !== ignoreId)
    && portalKey(x.portal) === portalKey(e.portal)
    && String(x.username).trim().toLowerCase() === e.username.toLowerCase());
}

/**
 * Entries grouped by portal, portals A-Z. A portal shows under the spelling it was first saved with;
 * its accounts are sorted by user name.
 */
export function groupByPortal(entries) {
  const groups = new Map();
  const oldestFirst = [...(entries || [])].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  for (const x of oldestFirst) {
    const key = portalKey(x.portal);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, { key, portal: String(x.portal).trim(), entries: [] });
    groups.get(key).entries.push(x);
  }
  const out = [...groups.values()];
  for (const g of out) g.entries.sort((a, b) => String(a.username).localeCompare(String(b.username), undefined, { sensitivity: 'base' }));
  return out.sort((a, b) => a.portal.localeCompare(b.portal, undefined, { sensitivity: 'base' }));
}

/** Groups whose portal name or any user name contains the search text. A blank search keeps all. */
export function searchGroups(groups, query) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return groups;
  return groups.filter((g) => g.portal.toLowerCase().includes(q) || g.entries.some((x) => String(x.username).toLowerCase().includes(q)));
}

/** Bullets in place of the password, never more than 12 so the length is not given away exactly. */
export const maskPassword = (pw) => '•'.repeat(Math.min(12, Math.max(6, String(pw ?? '').length)));

/**
 * How long the Password Manager stays open after you leave the app - to copy a login from another app and
 * paste it here, say. 0 locks the moment you leave. Anything longer locks when you come back after that long.
 */
export const VAULT_GRACE_DEFAULT = 0;     // minutes: locks the moment you leave the app (a saved choice is always kept)
export const VAULT_GRACE_OPTIONS = [[0, 'Immediately'], [1, 'After 1 minute'], [2, 'After 2 minutes'], [5, 'After 5 minutes'], [10, 'After 10 minutes']];
export const vaultGraceMin = (settings) => {
  const n = Number(settings?.vaultGraceMin);
  return VAULT_GRACE_OPTIONS.some(([m]) => m === n) ? n : VAULT_GRACE_DEFAULT;
};
export const vaultGraceLabel = (min) => (VAULT_GRACE_OPTIONS.find(([m]) => m === min) || VAULT_GRACE_OPTIONS[1])[1];

/** Whether the vault must lock when the app leaves the screen (grace 0) ... */
export const locksOnLeaving = (graceMin) => Number(graceMin) <= 0;
/** ... or when the app comes back: it was away `graceMin` minutes or more. */
export const locksOnReturn = (leftAt, now, graceMin) => !!leftAt && Number(graceMin) > 0 && now - leftAt >= Number(graceMin) * 60000;

/**
 * Coming back to the vault: lock when the absence reached the grace time. An absence that began with "Open & copy" (the browser
 * opened, so it was not locked on leaving) also locks on return when the grace time is "at once".
 */
export const locksAfterAbsence = (leftAt, now, graceMin, viaLink = false) =>
  locksOnReturn(leftAt, now, graceMin) || (!!viaLink && !!leftAt && Number(graceMin) <= 0);
