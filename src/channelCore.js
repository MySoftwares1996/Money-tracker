/**
 * Android notification channels, one per kind of alert, so each can be tuned (or silenced) on its own in the
 * phone's settings. Pure (tested); src/ringtones.js creates them and src/notify.js books onto them.
 *
 *   alarms      MAX, through Do Not Disturb: the alarm clock only (its fallback when the full-screen alarm cannot be booked)
 *   reminders   HIGH: medicines, loans, insurance, documents, vehicles, birthdays, habits, places, budgets
 *   digests     DEFAULT, no heads-up: morning brief, weekly digest, month-end card, daily summary, SIP day, expense review
 *   attendance  DEFAULT: the quiet default for the rest (its id is kept from when it was the office login channel; the phone shows it as "General")
 *   water       DEFAULT: drink reminders
 *   shop        DEFAULT: customers due, low stock
 *   steps, updates: as before
 *
 * 'tasks' was the one channel almost everything rang on (MAX, through Do Not Disturb). Channels Android already
 * made for it stay on the phone (with whatever the person changed in them) but nothing is booked on them any more:
 * a booking still asking for 'tasks' goes to 'reminders'. The removed Messages tool's 'messages' and 'calls' channels are
 * deleted from the phone at start (src/notify.js cancelRemovedToolAlerts).
 */
export const CHANNEL_GROUPS = {
  alarms: { name: 'Alarms', importance: 'MAX', priority: 'MAX', vibrationPattern: [0, 400, 200, 400], bypassDnd: false },
  reminders: { name: 'Reminders', importance: 'HIGH', priority: 'HIGH', vibrationPattern: [0, 300, 150, 300], bypassDnd: false },
  digests: { name: 'Summaries and digests', importance: 'DEFAULT', priority: 'DEFAULT', vibrationPattern: [0, 200], bypassDnd: false },
  attendance: { name: 'General', importance: 'DEFAULT', priority: 'DEFAULT', vibrationPattern: [0, 200], bypassDnd: false },
  water: { name: 'Water reminders', importance: 'DEFAULT', priority: 'DEFAULT', vibrationPattern: [0, 200], bypassDnd: false },
  shop: { name: 'Shopkeeper', importance: 'DEFAULT', priority: 'DEFAULT', vibrationPattern: [0, 200], bypassDnd: false },
  steps: { name: 'Step milestones', importance: 'DEFAULT', priority: 'DEFAULT', vibrationPattern: [0, 200], bypassDnd: false },
  updates: { name: 'App updates', importance: 'HIGH', priority: 'HIGH', vibrationPattern: [0, 250, 150, 250], bypassDnd: false },
};

/** Old group names still asked for by a booking: where they go now. */
const LEGACY_GROUPS = { tasks: 'reminders' };

/** The group a booking really lands on: a known one, an old name's replacement, otherwise 'reminders'. */
export const groupOf = (group) => {
  if (CHANNEL_GROUPS[group]) return group;
  return LEGACY_GROUPS[group] || 'reminders';
};

/** 'MAX' | 'HIGH' | 'DEFAULT': how loudly a notification on this group asks to be shown (heads-up for HIGH and above). */
export const priorityOf = (group) => CHANNEL_GROUPS[groupOf(group)].priority;
