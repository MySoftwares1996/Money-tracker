/**
 * Pure helpers for the livelier Settings home: avatar initials, how complete the profile is, how old the last
 * backup is, the small badges on the topic tiles, the health-check score and the search highlight. No React
 * here, so they are tested (tests/suites/settings-ui.mjs).
 */

/** Up to two initials, from the first and last word ("Ravi Kumar" → "RK"); '?' with no name. */
export function initialsOf(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const first = (w) => Array.from(w)[0].toUpperCase();
  return words.length === 1 ? first(words[0]) : first(words[0]) + first(words[words.length - 1]);
}

/**
 * How old the last backup is: { days, word, tone }. `days` is whole calendar days (null = never);
 * `word` is 'Never', 'Today', 'Yesterday' or 'days ago' (shown after the number). Fresh within a week is ok,
 * within a month a warning, older or never is danger.
 */
export function backupAge(iso, now = new Date()) {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return { days: null, word: 'Never', tone: 'danger' };
  const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.max(0, Math.round((day(now) - day(at)) / 86400000));
  const tone = days <= 7 ? 'ok' : days <= 30 ? 'warn' : 'danger';
  return { days, word: days === 0 ? 'Today' : days === 1 ? 'Yesterday' : 'days ago', tone };
}

/** A backup older than this many days (or none) gets a "Back up now" button in the health check. */
export const BACKUP_STALE_DAYS = 7;

/**
 * The phone permissions the health check looks at, each { key, ok }. Only those that apply on this phone are
 * listed: `android` adds exact alarms, location and full-screen; `tracker` (the background service exists) adds
 * the battery exemption.
 */
export function permissionList({ android, tracker, notif, exact, battery, location, fullScreen }) {
  const list = [{ key: 'notif', ok: !!notif }];
  if (android) list.push({ key: 'exact', ok: !!exact });
  if (tracker) list.push({ key: 'battery', ok: !!battery });
  if (android) list.push({ key: 'location', ok: !!location }, { key: 'fullScreen', ok: !!fullScreen });
  return list;
}

/** Which topic page each permission lives on (for the "N off" badge on that tile). */
const PERM_TOPIC = { notif: 'alerts', exact: 'alerts', battery: 'phone', location: 'phone', fullScreen: 'phone' };

/**
 * Badges for the topic tiles: { [topicKey]: { n?, word, tone } } - shown as "1 off", "2 days ago", "On".
 * `tone` is a theme colour name.
 */
export function topicBadges({ perms = [], backup, version }) {
  const out = {};
  for (const topic of ['alerts', 'phone']) {
    const off = perms.filter((p) => PERM_TOPIC[p.key] === topic && !p.ok).length;
    out[topic] = off ? { n: off, word: 'off', tone: 'danger' } : { word: 'OK', tone: 'ok' };
  }
  if (backup) out.backup = { n: backup.word === 'days ago' ? backup.days : undefined, word: backup.word, tone: backup.tone };
  if (version) out.about = { word: `v${version}`, tone: 'textDim', raw: true };
  return out;
}

/**
 * `text` cut into pieces, each { s, hit }, where `hit` marks the parts that match a word of the search
 * (case does not matter; overlapping matches merge).
 */
export function highlightParts(text, query) {
  const s = String(text || '');
  const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!s || !words.length) return [{ s, hit: false }];
  const low = s.toLowerCase();
  const on = new Array(s.length).fill(false);
  for (const w of words) {
    for (let i = low.indexOf(w); i !== -1; i = low.indexOf(w, i + 1)) on.fill(true, i, i + w.length);
  }
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const last = out[out.length - 1];
    if (last && last.hit === on[i]) last.s += s[i];
    else out.push({ s: s[i], hit: on[i] });
  }
  return out;
}

/** The search words a topic matched on besides its title ("why is Security here?"), at most `max`. */
export function matchedWords(topic, query, max = 3) {
  const parts = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!parts.length) return [];
  const words = String(topic?.words || '').split(/\s+/).filter(Boolean);
  return words.filter((w) => parts.some((p) => w.toLowerCase().includes(p))).slice(0, max);
}
