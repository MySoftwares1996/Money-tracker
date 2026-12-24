/**
 * Unusual charge alerts, worked out on the phone from your own entries (Dashboard "Needs attention", the tags in the transactions list,
 * an optional notification):
 *   - a possible double charge: the same shop, the same amount, from the same account, within 10 minutes;
 *   - higher than usual: far above what that shop usually costs (5 or more earlier entries; the usual is the middle one, the median).
 * Levels (settings.unusual): 'off' | 'big' (3x the usual and ₹500 more; the default) | 'all' (2x and ₹200 more).
 * Answers you gave ("It's fine", "Keep both") are kept in settings.unusualOk so they are not asked again.
 *
 *   unusualAlerts(db, now)  -> [{ key, kind: 'double' | 'high', txn, other?, minutes?, usual?, count? }] newest first (last 7 days)
 *   unusualFlags(alerts)    -> { [txn id]: { kind: 'double' | 'high', usual? } } for the row tags
 * Pure, no React.
 */
import { payeeKey } from './expenseSmart';

const DAY = 86400000;
export const UNUSUAL_LEVELS = [['off', 'Off'], ['big', 'Big ones only'], ['all', 'All']];
export const LEVEL_RULES = { big: { times: 3, more: 500 }, all: { times: 2, more: 200 } };
export const DOUBLE_WINDOW_MIN = 10;
export const RECENT_DAYS = 7;
export const MIN_HISTORY = 5;
export const OK_CAP = 300;

export const unusualLevel = (settings) => (['off', 'big', 'all'].includes(settings?.unusual) ? settings.unusual : 'big');
const counted = (x) => x && x.type === 'spend' && !x.needsReview && !x.link && !x.splitId && !x.refundOf && Number(x.amount) > 0;
const median = (list) => { const s = [...list].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function unusualAlerts(db, now = new Date(), level = unusualLevel(db?.settings)) {
  if (level === 'off') return [];
  const ok = new Set(db?.settings?.unusualOk || []);
  const txns = (db?.expenses?.txns || []).filter(counted);
  const since = now.getTime() - RECENT_DAYS * DAY;
  const byShop = new Map();
  for (const x of txns) {
    const k = payeeKey(x.party);
    if (!k || k === 'unknown') continue;
    if (!byShop.has(k)) byShop.set(k, []);
    byShop.get(k).push({ x, t: new Date(x.at).getTime(), amt: Number(x.amount) });
  }
  const out = [];
  const rule = LEVEL_RULES[level] || LEVEL_RULES.big;
  for (const list of byShop.values()) {
    list.sort((a, b) => a.t - b.t);
    // Double charges: neighbours in time with the same amount and account.
    for (let i = 1; i < list.length; i += 1) {
      const a = list[i - 1]; const b = list[i];
      if (b.t < since || b.t > now.getTime()) continue;
      const minutes = Math.round((b.t - a.t) / 60000);
      if (minutes > DOUBLE_WINDOW_MIN || a.amt !== b.amt || (a.x.account || '') !== (b.x.account || '')) continue;
      const key = `double:${a.x.id}|${b.x.id}`;
      if (ok.has(key)) continue;
      out.push({ key, kind: 'double', txn: b.x, other: a.x, minutes, at: b.t });
    }
    // Higher than usual: against the earlier entries of the same shop (the last year).
    for (let i = 0; i < list.length; i += 1) {
      const e = list[i];
      if (e.t < since || e.t > now.getTime()) continue;
      const before = list.slice(0, i).filter((p) => e.t - p.t <= 365 * DAY && p.t < e.t).map((p) => p.amt);
      if (before.length < MIN_HISTORY) continue;
      const usual = median(before);
      if (!(e.amt >= usual * rule.times && e.amt - usual >= rule.more)) continue;
      const key = `high:${e.x.id}`;
      if (ok.has(key)) continue;
      out.push({ key, kind: 'high', txn: e.x, usual: Math.round(usual), count: before.length, at: e.t });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

export function unusualFlags(alerts = []) {
  const out = {};
  for (const a of alerts) if (!out[a.txn.id] || a.kind === 'double') out[a.txn.id] = { kind: a.kind, usual: a.usual };
  return out;
}

/** "It's fine" / "Keep both": the answer remembered (the newest OK_CAP kept). */
export function markOk(settings = {}, key) {
  const list = (settings.unusualOk || []).filter((k) => k !== key);
  return [...list, key].slice(-OK_CAP);
}

/** The alerts not notified yet (settings.unusualNotified keeps their keys), for the optional notification. */
export function toNotify(alerts = [], settings = {}) {
  const done = new Set(settings.unusualNotified || []);
  return alerts.filter((a) => !done.has(a.key));
}

/** The notification's words. */
export function alertWords(a, inr) {
  if (a.kind === 'double') return { title: 'Possible double charge', body: `${a.txn.party} ${inr(a.txn.amount)} twice, ${a.minutes} min apart` };
  return { title: 'Higher than usual', body: `${a.txn.party} ${inr(a.txn.amount)} · usually about ${inr(a.usual)}` };
}
