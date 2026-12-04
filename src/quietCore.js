/**
 * Quiet hours: between two times of day the notices that are only information - step milestones and
 * app-update alerts - are held back and shown when the quiet time ends. Alarms, medicine doses and
 * the bedtime nudge are never held. Pure, so it is tested; src/notify.js applies it.
 */
import { isNight } from './nightModeCore';

export const QUIET_GROUPS = ['steps', 'updates'];
/** Of those, the ones that are dropped rather than held: a step total from last night means nothing at 7 am. */
export const DROP_GROUPS = ['steps'];
export const QUIET_FROM_OPTIONS = ['21:00', '22:00', '23:00', '00:00'];
export const QUIET_TO_OPTIONS = ['05:30', '06:00', '06:30', '07:00', '07:30', '08:00', '09:00'];
export const DEFAULT_QUIET = { enabled: false, from: '22:00', to: '07:00' };

/** The setting at settings.quietHours, each part checked (a bad time falls back to the default). */
export function quietOf(settings) {
  const q = settings?.quietHours || {};
  const ok = (hm) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(hm || ''));
  return { enabled: q.enabled === true, from: ok(q.from) ? q.from : DEFAULT_QUIET.from, to: ok(q.to) ? q.to : DEFAULT_QUIET.to };
}

/** True when a notice of this group should be held back at `now`. */
export const isQuietNow = (cfg, group, now = new Date()) => QUIET_GROUPS.includes(group) && isNight(cfg, now);

/** The moment the quiet time ends after `now`: the next "to" time of day. */
export function quietEnds(cfg, now = new Date()) {
  const [h, m] = String(cfg?.to || DEFAULT_QUIET.to).split(':').map(Number);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h || 0, m || 0, 0, 0);
  if (end.getTime() <= now.getTime()) end.setDate(end.getDate() + 1);
  return end;
}
